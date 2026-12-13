"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { formatDatePl, type IsoDate } from "@/components/controls/calendar-math";
import { BLAD_ZAPISU } from "@/features/pages/messages";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { formatClockTime } from "@/lib/time/timezones";
import type { Database, Json } from "@/types/database";
import { blockLabel } from "./blocks-model";
import { loadProjects } from "./load-projects";
import { dm, type Priority, type Project, type ProjectsData, type Task, type TaskBlock, type TaskStatus } from "./model";
import type { SaveResult } from "./project-actions";
import type { BlockOp, SaveChange } from "./project-change";
import { idSchema, taskInputSchema, taskSeenSchema, taskStatusSchema } from "./schemas";

const BRAK_PROJEKTU = "Nie znaleziono projektu.";
const BRAK_ZADANIA = "Nie znaleziono zadania.";
const BLOK_ZMIENIONY = "Blok zmienił się w Kalendarzu. Odśwież stronę.";

export type TaskInput = {
  title: string;
  milestoneId: string | null;
  status: TaskStatus;
  priority: Priority;
  due: IsoDate | null;
  note: string;
  block: { date: IsoDate; startMin: number; endMin: number } | null;
};

type Klient = SupabaseClient<Database>;
type Wczytane = { ok: true; supabase: Klient; userId: string; p: Project; t: ProjectsData };

async function zaloguj() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

function odswiez() {
  for (const adres of ["/projekty", "/kalendarz", "/dzis", "/ustawienia/kosz"]) revalidatePath(adres);
  revalidatePath("/projekty/[id]", "page");
}

async function wczytajProjekt(id: string): Promise<Wczytane | { ok: false; message: string }> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_PROJEKTU };
  const t = await loadProjects(supabase, userId, id).catch(() => null);
  if (!t) return { ok: false, message: BLAD_ZAPISU };
  const p = t.projects[0];
  return p ? { ok: true, supabase, userId, p, t } : { ok: false, message: BRAK_PROJEKTU };
}

async function wczytajZadanie(id: string): Promise<(Wczytane & { z: Task }) | { ok: false; message: string }> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_ZADANIA };
  const { data, error } = await supabase.from("project_tasks").select("project_id").eq("id", id).eq("user_id", userId).is("deleted_at", null).maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: BRAK_ZADANIA };
  const w = await wczytajProjekt(data.project_id);
  if (!w.ok) return w;
  const z = w.p.tasks.find((x) => x.id === id);
  return z ? { ...w, z } : { ok: false, message: BRAK_ZADANIA };
}

// To, czego schemat nie wie: kamień tego projektu, start i „teraz”. `z`: zadanie sprzed zmiany, jego termin może zostać.
function bladZadania(i: Omit<TaskInput, "block">, nowyBlok: TaskInput["block"], p: Project, t: ProjectsData, z: Task | null): string | null {
  if (i.milestoneId !== null && !p.milestones.some((m) => m.id === i.milestoneId)) return "Nie znaleziono kamienia. Odśwież stronę.";
  if (i.due !== null && i.due !== z?.due && p.start !== null && i.due < p.start) return `Termin zadania nie może być przed startem projektu (${formatDatePl(p.start)}).`;
  if (nowyBlok && (nowyBlok.date < t.today || (nowyBlok.date === t.today && nowyBlok.startMin <= t.nowMin)))
    return `Blok w przeszłości: teraz jest ${dm(t.today)}, ${godzina(t.nowMin)}.`;
  return null;
}

const godzina = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, "24");
const tenSamTermin = (a: TaskInput["block"], b: TaskInput["block"]) =>
  a === b || (a !== null && b !== null && a.date === b.date && a.startMin === b.startMin && a.endMin === b.endMin);
const termin = (b: NonNullable<TaskInput["block"]>) => ({ start_local: `${b.date}T${godzina(b.startMin)}`, duration_min: b.endMin - b.startMin });
const kolumny = (i: Omit<TaskInput, "block">) => ({ title: i.title, milestone_id: i.milestoneId, status: i.status, priority: i.priority, due_on: i.due, note: i.note });

// Reguły 25 i 27: własny blok zmienia termin albo znika, z cudzego schodzi samo zadanie. null = błąd odczytu.
async function operacjeBloku({ supabase, userId, t }: Wczytane, z: Task, b: TaskBlock | null, nowy: TaskInput["block"]): Promise<BlockOp[] | null> {
  const dodaj: BlockOp[] = nowy ? [{ op: "add", task_id: z.id, ...termin(nowy), timezone: t.timezone }] : [];
  if (!b) return dodaj;
  if (b.own) {
    // Blok, który był kiedyś serią, może mieć zadania z dni sprzed okna odczytu
    const { count, error } = await supabase.from("tasks").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("block_id", b.blockId).neq("id", b.rowId);
    if (error) return null;
    if (!count) return [nowy ? { op: "move", block: b.blockId, ...termin(nowy) } : { op: "delete", block: b.blockId }];
  }
  return [{ op: "detach", task_row: b.rowId }, ...dodaj];
}

// Wpisy od najstarszego; „kamień zrobiony”, gdy to było jego ostatnie otwarte zadanie
function dziennikStatusu(p: Project, z: Task, i: Pick<TaskInput, "title" | "status" | "milestoneId">): string[] {
  if (i.status === z.status) return [];
  if (i.status !== "done") return [`${i.status === "doing" ? "w toku" : "do zrobienia"}: ${i.title}`];
  const kamien = i.milestoneId === z.milestoneId && p.milestones.find((m) => m.id === z.milestoneId);
  const ostatnie = p.tasks.every((x) => x.id === z.id || x.milestoneId !== z.milestoneId || x.status === "done");
  return [`zrobione: ${i.title}`, ...(kamien && ostatnie ? [`kamień zrobiony: ${kamien.name}`] : [])];
}

async function zapisz({ supabase, p }: Wczytane, id: string, zmiana: SaveChange): Promise<SaveResult> {
  // Zapis zadań nie zmienia wersji projektu, więc baza jej nie sprawdza
  const { data, error } = await supabase.rpc("save_project", { p_id: p.id, p_expected: null, p_change: zmiana as Json });
  if (error) {
    const blok = ["block_not_found", "block_recurring"].includes(error.message);
    return { ok: false, message: blok ? BLOK_ZMIENIONY : error.message === "project_not_found" ? BRAK_PROJEKTU : BLAD_ZAPISU };
  }
  odswiez();
  return { ok: true, id, undo: data, updatedAt: (data as { tasks_after: Record<string, string> }).tasks_after[id] };
}

// updatedAt w wynikach tego pliku to wersja zadania. „Cofnij” każdej zmiany = undoProject.
export async function addTask(projectId: string, i: TaskInput): Promise<SaveResult> {
  const w = await wczytajProjekt(projectId);
  if (!w.ok) return w;
  const parsed = taskInputSchema.safeParse(i);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const n = parsed.data;
  const message = bladZadania(n, n.block, w.p, w.t, null);
  if (message) return { ok: false, message };
  // Id nadane tutaj, żeby blok z tego samego zapisu mógł wskazać zadanie
  const id = crypto.randomUUID();
  return zapisz(w, id, {
    tasks: [{ id, ...kolumny(n) }],
    blocks: n.block ? [{ op: "add", task_id: id, ...termin(n.block), timezone: w.t.timezone }] : [],
    log: [`dodano: ${n.title}`, ...(n.block ? [`blok: ${n.title} ${blockLabel(n.block, w.t.today)}`] : [])],
  });
}

// seen: wersja i blok zadania z otwarcia okna. Zmiana bloku w Kalendarzu nie zmienia wersji zadania, więc blok, którego
// okno nie ruszyło, zostaje taki, jaki jest teraz.
export async function saveTask(id: string, i: TaskInput, seen: { updatedAt: string; block: TaskInput["block"] }): Promise<SaveResult> {
  const w = await wczytajZadanie(id);
  if (!w.ok) return w;
  const { z } = w;
  const parsed = taskInputSchema.safeParse(i);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const n = parsed.data;
  const widziane = taskSeenSchema.safeParse(seen);
  if (!widziane.success) return { ok: false, message: BLAD_ZAPISU };
  if (widziane.data.updatedAt !== z.updatedAt) return { ok: false, message: "Zadanie zmieniło się w innym oknie. Odśwież stronę." };
  const nowyTermin = !tenSamTermin(n.block, widziane.data.block);
  if (nowyTermin && !tenSamTermin(z.block, widziane.data.block)) return { ok: false, message: BLOK_ZMIENIONY };
  const message = bladZadania(n, nowyTermin ? n.block : null, w.p, w.t, z);
  if (message) return { ok: false, message };
  const blocks = nowyTermin ? await operacjeBloku(w, z, z.block, n.block) : [];
  if (!blocks) return { ok: false, message: BLAD_ZAPISU };
  // Tylko zmienione pola: odhaczenie z Dziś w trakcie zapisu ma zostać
  const stare = kolumny(z);
  const zmienione = Object.fromEntries(Object.entries(kolumny(n)).filter(([k, v]) => v !== stare[k as keyof typeof stare]));
  if (blocks.length === 0 && Object.keys(zmienione).length === 0) return { ok: true, id, updatedAt: z.updatedAt };
  const wpisBloku = blocks.length === 0 ? [] : [n.block ? `blok: ${n.title} ${blockLabel(n.block, w.t.today)}` : `zdjęto blok: ${n.title}`];
  return zapisz(w, id, { tasks: [{ id, ...zmienione }], blocks, log: [...dziennikStatusu(w.p, z, n), ...wpisBloku] });
}

// Liczone od stanu w bazie, bez wersji: przy szybkim klikaniu wygrywa ostatnia akcja
export async function setTaskStatus(id: string, to: TaskStatus): Promise<SaveResult> {
  const w = await wczytajZadanie(id);
  if (!w.ok) return w;
  const status = taskStatusSchema.safeParse(to);
  if (!status.success) return { ok: false, message: BLAD_ZAPISU };
  if (status.data === w.z.status) return { ok: true, id, updatedAt: w.z.updatedAt };
  return zapisz(w, id, { tasks: [{ id, status: status.data }], log: dziennikStatusu(w.p, w.z, { ...w.z, status: status.data }) });
}

export async function deleteTask(id: string): Promise<SaveResult> {
  const w = await wczytajZadanie(id);
  if (!w.ok) return w;
  const blocks: BlockOp[] = [];
  for (const b of w.z.future) {
    const operacje = await operacjeBloku(w, w.z, b, null);
    if (!operacje) return { ok: false, message: BLAD_ZAPISU };
    blocks.push(...operacje);
  }
  return zapisz(w, id, { delete_tasks: [id], blocks, log: [`usunięto: ${w.z.title}`] });
}

// Z Kosza, bez bloku
export async function restoreTask(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_ZADANIA };
  const { data, error } = await supabase
    .from("project_tasks")
    .update({ deleted_at: null })
    .eq("id", id)
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: BRAK_ZADANIA };
  odswiez();
  return { ok: true };
}

// Tylko z Kosza
export async function deleteTaskForever(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_ZADANIA };
  const { data, error } = await supabase
    .from("project_tasks")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: BRAK_ZADANIA };
  odswiez();
  return { ok: true };
}
