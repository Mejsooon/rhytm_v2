"use server";

// Zadania projektu na liście bloku (CMBlockTasks). Zadanie jest jedno, a wiersz `tasks` tylko na nie wskazuje: odhaczanie
// i tytuł wiążą wyzwalacze z 20261223100000_projekty.sql. Zadanie stoi najwyżej w jednym nadchodzącym bloku, więc
// wybranie go w innym przenosi ten sam wiersz.
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { loadCalendarProfile, minutesNow } from "@/features/calendar/load-calendar";
import { loadOccurrence } from "@/features/calendar/load-occurrence";
import { isoDateSchema } from "@/features/calendar/schemas";
import { weekdayOf } from "@/features/calendar/view-range";
import { BLAD_ZAPISU } from "@/features/pages/messages";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import { loadProjects } from "./load-projects";
import { DNI, dm, milestoneLabel, type Project } from "./model";
import { idSchema } from "./schemas";

const BLAD_LISTY = "Nie udało się wczytać zadań projektu.";
const PO_BLOKU = "Ten blok już się skończył.";

// `sub`: „do 18.11 · teraz pt. 20.11”; moves = zadanie stoi w innym nadchodzącym bloku
export type BlockTaskOption = { id: string; title: string; milestone: string; sub: string; moves: boolean };
type Wystapienie = { blockId: string; date: IsoDate };

const wierszSchema = z.object({ id: idSchema, block_id: idSchema, occurrence_date: isoDateSchema, due_date: isoDateSchema.nullable() });
const undoSchema = z.object({
  inserted: z.array(idSchema).max(500),
  moved: z.array(wierszSchema).max(500),
  deleted: z.array(wierszSchema.extend({ title: z.string().min(1).max(200), position: z.number().int(), project_task_id: idSchema })).max(500),
});
export type BlockTasksUndo = z.infer<typeof undoSchema>;

const zapisSchema = z.object({
  blockId: idSchema,
  // ORYGINALNA data wystąpienia
  date: isoDateSchema,
  taskIds: z.array(idSchema).max(200),
  // add: dopina do listy; set: lista zadań projektu ma być dokładnie taka, a zadania innego projektu schodzą z bloku
  mode: z.enum(["add", "set"]),
});

async function zaloguj() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

function odswiez() {
  for (const adres of ["/kalendarz", "/dzis", "/nawyki", "/projekty"]) revalidatePath(adres);
  revalidatePath("/projekty/[id]", "page");
}

async function teraz(supabase: SupabaseClient<Database>, userId: string) {
  const { timezone } = await loadCalendarProfile(supabase, userId);
  return { today: todayIso(timezone), nowMin: minutesNow(timezone) };
}

// Otwarte zadania żywego projektu: według kamieni, na końcu bez kamienia
const otwarte = (p: Project) =>
  p.status !== "wip" && p.status !== "plan"
    ? []
    : [...p.milestones.map((m) => m.id), null].flatMap((m) => p.tasks.filter((t) => t.status !== "done" && t.milestoneId === m));

type Wiersz = { id: string; block_id: string; occurrence_date: string; due_date: string | null; project_task_id: string | null };

// Otwarte wiersze z dzisiejszych bloków, które właśnie trwają i nie mają decyzji: takie zadanie też już gdzieś stoi
async function zTrwajacych<T extends Wiersz>(supabase: SupabaseClient<Database>, wiersze: T[], today: IsoDate, nowMin: number): Promise<T[]> {
  const dzisiejsze = wiersze.filter((w) => w.due_date === today);
  if (dzisiejsze.length === 0) return [];
  const { data: decyzje } = await supabase
    .from("block_statuses")
    .select("block_id, occurrence_date")
    .in("block_id", [...new Set(dzisiejsze.map((w) => w.block_id))])
    .not("status", "is", null);
  const trwa = await Promise.all(
    dzisiejsze.map(async (w) => {
      if (decyzje?.some((d) => d.block_id === w.block_id && d.occurrence_date === w.occurrence_date)) return false;
      const o = (await loadOccurrence(supabase, w.block_id, w.occurrence_date))?.occurrence;
      return o !== undefined && o.date === today && o.startMin <= nowMin && nowMin < o.startMin + o.durationMin;
    }),
  );
  return dzisiejsze.filter((_, i) => trwa[i]);
}

// Lista „Dodaj z projektu”. `at`: wystąpienie edytowanego bloku; `pinned` to jego otwarte zadania z tej listy.
export async function loadBlockTaskOptions(
  projectId: string,
  at: Wystapienie | null,
): Promise<{ ok: true; options: BlockTaskOption[]; pinned: string[]; today: IsoDate; nowMin: number } | { ok: false; message: string }> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(projectId).success) return { ok: false, message: BLAD_LISTY };
  try {
    const dane = await loadProjects(supabase, userId, projectId);
    const p = dane.projects[0];
    if (!p) return { ok: false, message: BLAD_LISTY };
    const zadania = otwarte(p);
    const { data: wiersze, error } = await supabase
      .from("tasks")
      .select("id, block_id, occurrence_date, due_date, project_task_id")
      .eq("user_id", userId)
      .eq("done", false)
      .in("project_task_id", zadania.map((t) => t.id))
      .order("due_date", { ascending: false });
    if (error) return { ok: false, message: BLAD_LISTY };
    const tutaj = (w: { block_id: string | null; occurrence_date: string | null }) => at !== null && w.block_id === at.blockId && w.occurrence_date === at.date;
    const pinned = new Set(wiersze.filter(tutaj).map((w) => w.project_task_id));
    const trwajace = await zTrwajacych(supabase, wiersze.filter((w) => !tutaj(w)), dane.today, dane.nowMin);
    const dzien = (d: IsoDate) => `${DNI[weekdayOf(d)]} ${dm(d)}`;
    return {
      ok: true,
      today: dane.today,
      nowMin: dane.nowMin,
      pinned: zadania.filter((t) => pinned.has(t.id)).map((t) => t.id),
      options: zadania.map((t) => {
        const kamien = p.milestones.find((m) => m.id === t.milestoneId);
        const gdzie = pinned.has(t.id) ? null : (t.block?.date ?? (trwajace.some((w) => w.project_task_id === t.id) ? dane.today : null));
        // Miniony blok pamięta niezrobione zadanie, a ono jest znów do zaplanowania
        const minione = gdzie || pinned.has(t.id) ? undefined : wiersze.find((w) => w.project_task_id === t.id && w.due_date !== null && w.due_date < dane.today);
        return {
          id: t.id,
          title: t.title,
          milestone: kamien ? milestoneLabel(kamien, p.milestones) : "Bez kamienia",
          sub: [t.due && `do ${dm(t.due)}`, gdzie ? `teraz ${dzien(gdzie)}` : minione ? `niezrobione ${dzien(minione.due_date!)}` : null].filter(Boolean).join(" · "),
          moves: gdzie !== null,
        };
      }),
    };
  } catch (e) {
    console.error("loadBlockTaskOptions", e);
    return { ok: false, message: BLAD_LISTY };
  }
}

export async function setBlockTasks(
  input: z.input<typeof zapisSchema>,
): Promise<{ ok: true; added: number; moved: number; undo: BlockTasksUndo } | { ok: false; message: string }> {
  const { supabase, userId } = await zaloguj();
  const parsed = zapisSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const { blockId, date, mode } = parsed.data;
  const wybrane = new Set(parsed.data.taskIds);

  const wczytane = await loadOccurrence(supabase, blockId, date);
  if (!wczytane) return { ok: false, message: "Nie znaleziono tego wystąpienia." };
  const { occurrence: o } = wczytane;
  const { today, nowMin } = await teraz(supabase, userId);
  const poBloku = o.date < today || (o.date === today && o.startMin + o.durationMin <= nowMin);

  const [powiazanie, lista] = await Promise.all([
    supabase.from("project_blocks").select("project_id").eq("block_id", blockId).maybeSingle(),
    supabase.from("tasks").select("id, block_id, occurrence_date, due_date, title, position, done, project_task_id, project_tasks(project_id)").eq("user_id", userId).eq("block_id", blockId).not("project_task_id", "is", null),
  ]);
  if (powiazanie.error || lista.error) return { ok: false, message: BLAD_ZAPISU };
  const projekt = powiazanie.data?.project_id ?? null;

  const undo: BlockTasksUndo = { inserted: [], moved: [], deleted: [] };
  const naLiscie = lista.data.filter((w) => w.occurrence_date === date);
  const doDodania = [...wybrane].filter((id) => !naLiscie.some((w) => w.project_task_id === id));
  let przeniesione = 0;

  if (doDodania.length > 0) {
    if (poBloku) return { ok: false, message: PO_BLOKU };
    const dane = projekt === null ? null : await loadProjects(supabase, userId, projekt).catch(() => null);
    const zadania = dane?.projects[0] ? otwarte(dane.projects[0]).filter((t) => doDodania.includes(t.id)) : [];
    if (zadania.length < doDodania.length) return { ok: false, message: "Lista zadań się zmieniła. Otwórz ją jeszcze raz." };

    const { data: otwarteWiersze, error: bladWierszy } = await supabase
      .from("tasks")
      .select("id, block_id, occurrence_date, due_date, project_task_id")
      .eq("user_id", userId)
      .eq("done", false)
      .in("project_task_id", doDodania);
    if (bladWierszy) return { ok: false, message: BLAD_ZAPISU };
    const trwajace = await zTrwajacych(supabase, otwarteWiersze, today, nowMin);
    // Gdzie zadanie stoi teraz: trwający blok i nadchodzące
    const miejsca = new Map(zadania.map((t) => [t.id, [...trwajace.filter((w) => w.project_task_id === t.id).map((w) => w.id), ...t.future.map((b) => b.rowId)]]));
    const przenoszone = zadania.filter((t) => miejsca.get(t.id)!.length > 0);
    const nadmiarowe = przenoszone.flatMap((t) => miejsca.get(t.id)!.slice(1));
    if (przenoszone.length > 0) {
      const idy = przenoszone.map((t) => miejsca.get(t.id)![0]);
      const { data: przed, error } = await supabase.from("tasks").select("id, block_id, occurrence_date, due_date, title, position, project_task_id").in("id", [...idy, ...nadmiarowe]);
      if (error) return { ok: false, message: BLAD_ZAPISU };
      const { error: blad } = await supabase.from("tasks").update({ block_id: blockId, occurrence_date: date, due_date: o.date }).in("id", idy);
      if (blad) return { ok: false, message: BLAD_ZAPISU };
      undo.moved = z.array(wierszSchema).parse(przed.filter((w) => idy.includes(w.id)));
      przeniesione = idy.length;
      if (nadmiarowe.length > 0) {
        const { error: bladUsuniecia } = await supabase.from("tasks").delete().in("id", nadmiarowe);
        if (bladUsuniecia) return wycofaj(supabase, userId, undo);
        undo.deleted = undoSchema.shape.deleted.parse(przed.filter((w) => nadmiarowe.includes(w.id)));
      }
    }

    const nowe = zadania.filter((t) => miejsca.get(t.id)!.length === 0);
    if (nowe.length > 0) {
      const { data, error } = await supabase
        .from("tasks")
        .insert(nowe.map((t) => ({ user_id: userId, title: t.title, block_id: blockId, occurrence_date: date, due_date: o.date, project_task_id: t.id })))
        .select("id");
      if (error) return wycofaj(supabase, userId, undo);
      undo.inserted = data.map((w) => w.id);
    }
  }

  if (mode === "set") {
    // Odznaczone schodzą z tego terminu, a zadania innego projektu z całej reszty bloku. Zrobione i minione zostają.
    const zbedne = lista.data.filter((w) => {
      if (w.done || w.project_task_id === null) return false;
      const ten = w.occurrence_date === date;
      if (ten ? poBloku : w.due_date === null || w.due_date < today) return false;
      return w.project_tasks?.project_id !== projekt || (ten && !wybrane.has(w.project_task_id));
    });
    if (zbedne.length > 0) {
      const { error } = await supabase.from("tasks").delete().in("id", zbedne.map((w) => w.id));
      if (error) return wycofaj(supabase, userId, undo);
      undo.deleted.push(...undoSchema.shape.deleted.parse(zbedne));
    }
  }

  odswiez();
  return { ok: true, added: doDodania.length, moved: przeniesione, undo };
}

// Błąd w połowie zapisu: oddajemy to, co już poszło, i pokazujemy zwykły błąd
async function wycofaj(supabase: SupabaseClient<Database>, userId: string, undo: BlockTasksUndo) {
  await przywroc(supabase, userId, undo);
  return { ok: false as const, message: BLAD_ZAPISU };
}

async function przywroc(supabase: SupabaseClient<Database>, userId: string, undo: BlockTasksUndo): Promise<boolean> {
  let ok = true;
  // Odhaczone w międzyczasie zostaje na liście bloku
  if (undo.inserted.length > 0) ok = !(await supabase.from("tasks").delete().in("id", undo.inserted).eq("done", false)).error && ok;
  for (const { id, ...miejsce } of undo.moved) ok = !(await supabase.from("tasks").update(miejsce).eq("id", id)).error && ok;
  if (undo.deleted.length > 0)
    ok = !(await supabase.from("tasks").insert(undo.deleted.map((w) => ({ ...w, user_id: userId })))).error && ok;
  return ok;
}

// „Cofnij” po przypięciu, odpięciu i po zapisie okna bloku
export async function undoBlockTasks(undo: BlockTasksUndo): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  const parsed = undoSchema.safeParse(undo);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const ok = await przywroc(supabase, userId, parsed.data);
  odswiez();
  return ok ? { ok: true } : { ok: false, message: BLAD_ZAPISU };
}
