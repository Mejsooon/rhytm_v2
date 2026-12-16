"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { formatDatePl, todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { minutesNow } from "@/features/calendar/load-calendar";
import type { BusySlot } from "@/features/learn/course-model";
import { loadBusy } from "@/features/learn/load-learn";
import { limitResult } from "@/features/plan/limits";
import { BLAD_ZAPISU } from "@/features/pages/messages";
import { plPlural } from "@/features/sport/model";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { formatClockTime, safeTimezone } from "@/lib/time/timezones";
import type { Database, Json } from "@/types/database";
import { blockLabel, seriesLabel, seriesLength, seriesValid } from "./blocks-model";
import { loadProjects } from "./load-projects";
import { PROJECT_COLORS, type Project, type SeriesPlan } from "./model";
import { newProjectChange, projectChange, type ChangeTime, type ProjectChange, type ProjectInput, type SaveChange } from "./project-change";
import { idSchema, projectChangeSchema, projectInputSchema, projectUndoSchema, repoOk, slotsSchema, ZLA_GODZINA, ZLE_REPO } from "./schemas";

const BRAK_PROJEKTU = "Nie znaleziono projektu.";
const BRAK_OBSZARU = "Wybierz obszar z listy.";
const PROJEKT_ZMIENIONY = "Projekt zmienił się w innym oknie. Odśwież stronę.";
const BLOK_ZMIENIONY = "Blok zmienił się w Kalendarzu. Odśwież stronę.";

// undo: dla undoProject; bez niego nic się nie zmieniło. updatedAt: wersja projektu po zapisie (w task-actions wersja zadania), surowy tekst.
// confirmLost: ile zadań spoza projektu przepadnie; nic nie zapisano, okno pyta i woła jeszcze raz z tą liczbą w acceptLost.
// notice: projekt zapisany, ale bez stałego bloku, bo termin minął albo jest za blisko.
export type SaveResult = ActionResult & { id?: string; undo?: Json; updatedAt?: string; confirmLost?: number; notice?: "termin-minal" };

type Klient = SupabaseClient<Database>;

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

// Chwila w strefie profilu; null przy błędzie odczytu (akcja zwraca wtedy błąd, zamiast liczyć w strefie serwera)
async function wczytajTeraz(supabase: Klient, userId: string): Promise<ChangeTime | null> {
  const { data, error } = await supabase.from("profiles").select("timezone, week_start").eq("user_id", userId).maybeSingle();
  if (error) return null;
  const timezone = safeTimezone(data?.timezone);
  return { timezone, today: todayIso(timezone), nowMin: minutesNow(timezone), weekStart: data?.week_start === "sun" ? "sun" : "mon" };
}

async function zapisz(supabase: Klient, id: string | null, wersja: string | null, zmiana: SaveChange): Promise<SaveResult> {
  const { data, error } = await supabase.rpc("save_project", { p_id: id, p_expected: wersja, p_change: zmiana as Json });
  if (error) {
    const komunikaty: Record<string, string> = {
      project_changed: PROJEKT_ZMIENIONY,
      project_not_found: BRAK_PROJEKTU,
      block_not_found: BLOK_ZMIENIONY,
      block_not_recurring: BLOK_ZMIENIONY,
    };
    return limitResult(error) ?? { ok: false, message: komunikaty[error.message] ?? BLAD_ZAPISU };
  }
  odswiez();
  const zapisany = data as { id: string; saved_at: string };
  return { ok: true, id: zapisany.id, undo: data, updatedAt: zapisany.saved_at };
}

// Wspólne dla dodania i edycji. `p` (przy edycji) pozwala zostawić to, co już zapisano: długą nazwę, miniony termin,
// przejęte repo, stały blok przesunięty w Kalendarzu.
function bladProjektu(i: ProjectInput, p: Project | null, today: IsoDate): string | null {
  if (i.title.length > 120 && i.title !== p?.title) return "Nazwa projektu może mieć maksymalnie 120 znaków.";
  if (i.start !== null && i.due !== null && i.due < i.start) return "Termin nie może być przed startem.";
  if (i.due !== null && i.due !== p?.due && i.due < today) return `Termin nie może być w przeszłości (dziś ${formatDatePl(today)}).`;
  if (i.repo !== "" && i.repo !== p?.repo) {
    if (i.repo.length > 500) return "Repozytorium może mieć maksymalnie 500 znaków.";
    if (p) {
      if (/\s/.test(i.repo)) return "Bez spacji, np. rhytm-v3.";
    } else if (!repoOk(i.repo)) {
      return ZLE_REPO;
    }
  }

  if (!p) {
    if (i.milestones.some((m) => m.name === "")) return "Każdy kamień z datą potrzebuje nazwy.";
    if (i.milestones.some((m) => m.from > m.to || (i.start !== null && m.from < i.start) || (i.due !== null && m.to > i.due)))
      return "Kamienie muszą mieścić się między startem a terminem.";
  } else {
    for (const [nr, m] of i.milestones.entries()) {
      if (m.name === "") return `Kamień ${nr + 1}: wpisz nazwę.`;
      if (m.to < m.from) return `Kamień ${nr + 1}: „do” jest przed „od”.`;
      if (i.start !== null && m.from < i.start) return `Kamień ${nr + 1}: zaczyna się przed startem projektu.`;
    }
    for (const m of p.milestones) {
      const n = p.tasks.filter((z) => z.milestoneId === m.id).length;
      if (n > 0 && !i.milestones.some((x) => x.id === m.id)) return `Kamień „${m.name}” ma ${plPlural(n, "zadanie", "zadania", "zadań")}. Przenieś je do innego kamienia, zanim go usuniesz.`;
    }
  }
  // Baza po cichu pominęłaby kamień innego projektu
  if (i.milestones.some((m) => m.id !== null && !p?.milestones.some((x) => x.id === m.id))) return BLAD_ZAPISU;

  const dlugosc = (s: SeriesPlan, h: number) => seriesLength(h, s.days.length);
  const bezZmian = (s: SeriesPlan | null | undefined) =>
    p && s && i.series && seriesLabel(s) === seriesLabel(i.series) && dlugosc(s, p.planHours) === dlugosc(i.series, i.planHours);
  if (i.series && !bezZmian(p?.series) && !bezZmian(p?.plan) && !seriesValid(i.series, i.planHours).time) return ZLA_GODZINA;
  return null;
}

// „Cofnij” każdej zmiany, także nowego projektu i usunięcia = undoProject
export async function addProject(i: ProjectInput): Promise<SaveResult> {
  const { supabase, userId } = await zaloguj();
  const parsed = projectInputSchema.safeParse(i);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const [teraz, obszar, ile] = await Promise.all([
    wczytajTeraz(supabase, userId),
    supabase.from("project_areas").select("id").eq("id", parsed.data.areaId).eq("user_id", userId).maybeSingle(),
    supabase.from("projects").select("id", { count: "exact", head: true }).eq("user_id", userId),
  ]);
  if (!teraz || obszar.error || ile.error) return { ok: false, message: BLAD_ZAPISU };
  if (!obszar.data) return { ok: false, message: BRAK_OBSZARU };
  const message = bladProjektu(parsed.data, null, teraz.today);
  if (message) return { ok: false, message };
  const { change, notice } = newProjectChange(parsed.data, teraz);
  const wynik = await zapisz(supabase, null, null, { ...change, project: { ...change.project, color: (ile.count ?? 0) % PROJECT_COLORS.length } });
  return wynik.ok && notice ? { ...wynik, notice } : wynik;
}

// seenUpdatedAt: wersja projektu z ekranu. Zmianę liczymy ze świeżego odczytu: zadanie dopisane w Kalendarzu nie zmienia
// wersji projektu, a decyduje o tym, co przepadnie. acceptLost: na ile zadań jest zgoda; gdy przybyło ich więcej, pyta znowu.
export async function changeProject(id: string, ch: ProjectChange, seenUpdatedAt: string, acceptLost = 0): Promise<SaveResult> {
  const { supabase, userId } = await zaloguj();
  const parsed = projectChangeSchema.safeParse(ch);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_PROJEKTU };
  const dane = await loadProjects(supabase, userId, id).catch(() => null);
  if (!dane) return { ok: false, message: BLAD_ZAPISU };
  const p = dane.projects[0];
  if (!p) return { ok: false, message: BRAK_PROJEKTU };
  if (seenUpdatedAt !== p.updatedAt) return { ok: false, message: PROJEKT_ZMIENIONY };
  if (parsed.data.kind === "edit") {
    const { values } = parsed.data;
    if (!dane.areas.some((a) => a.id === values.areaId)) return { ok: false, message: BRAK_OBSZARU };
    const message = bladProjektu(values, p, dane.today);
    if (message) return { ok: false, message };
  }

  const { change, lostTasks, notice } = projectChange(p, parsed.data, dane);
  if (Object.keys(change).length === 0) return { ok: true, id, updatedAt: p.updatedAt };
  // Zapamiętana godzina może pochodzić z Kalendarza, gdzie blok był krótszy niż plan
  if (change.blocks?.some((b) => b.op === "series" && Number(b.start_local.slice(11, 13)) * 60 + Number(b.start_local.slice(14, 16)) + b.duration_min > 1440))
    return { ok: false, message: "Stały blok wyszedłby za północ. Zmień jego godzinę w „Edytuj”." };
  if (lostTasks > acceptLost) return { ok: false, message: `Z Kalendarza zniknęłyby Twoje zadania wpisane do tych bloków: ${lostTasks}.`, confirmLost: lostTasks };
  const wynik = await zapisz(supabase, id, p.updatedAt, change);
  return wynik.ok && notice ? { ...wynik, notice } : wynik;
}

// Cofa wynik każdego zapisu z project-actions i task-actions
export async function undoProject(undo: Json): Promise<ActionResult> {
  const { supabase } = await zaloguj();
  if (!projectUndoSchema.safeParse(undo).success) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.rpc("undo_project", { p_undo: undo });
  if (error) {
    const message = error.message === "project_changed" ? "Dane są nowsze, nie można cofnąć." : error.message === "project_not_found" ? BRAK_PROJEKTU : BLAD_ZAPISU;
    return limitResult(error) ?? { ok: false, message };
  }
  odswiez();
  return { ok: true };
}

// Z Kosza; bloków nie odtwarza. „W toku” zaczyna się od nowa, więc tempo liczy się od dziś, a stały blok jest wyłączony.
export async function restoreProject(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_PROJEKTU };
  const [teraz, stary] = await Promise.all([
    wczytajTeraz(supabase, userId),
    supabase.from("projects").select("status").eq("id", id).eq("user_id", userId).not("deleted_at", "is", null).maybeSingle(),
  ]);
  if (!teraz || stary.error) return { ok: false, message: BLAD_ZAPISU };
  if (!stary.data) return { ok: false, message: BRAK_PROJEKTU };
  const { data, error } = await supabase
    .from("projects")
    .update({ deleted_at: null, ...(stary.data.status === "wip" && { resumed_on: teraz.today, block_plan: null }) })
    .eq("id", id)
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
    .select("id")
    .maybeSingle();
  if (error) return limitResult(error) ?? { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: BRAK_PROJEKTU };
  odswiez();
  return { ok: true };
}

// Tylko z Kosza, razem z zadaniami, kamieniami i dziennikiem
export async function deleteProjectForever(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_PROJEKTU };
  const { data, error } = await supabase
    .from("projects")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: BRAK_PROJEKTU };
  odswiez();
  return { ok: true };
}

// „Wymaga uwagi”: bloki po 2 h w podanych terminach (freeSlots), każdy z kolejnym otwartym zadaniem bez bloku.
// Terminów ponad liczbę takich zadań nie zapisuje.
export async function planAttention(id: string, slots: { date: IsoDate; startMin: number }[]): Promise<SaveResult> {
  const { supabase, userId } = await zaloguj();
  const parsed = slotsSchema.safeParse(slots);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_PROJEKTU };
  const dane = await loadProjects(supabase, userId, id).catch(() => null);
  if (!dane) return { ok: false, message: BLAD_ZAPISU };
  const p = dane.projects[0];
  if (!p) return { ok: false, message: BRAK_PROJEKTU };
  if (p.status !== "wip") return { ok: false, message: PROJEKT_ZMIENIONY };
  if (parsed.data.some((s) => s.date <= dane.today)) return { ok: false, message: "Te terminy już minęły. Odśwież stronę." };
  const zadania = p.tasks.filter((z) => z.status !== "done" && !z.block).sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
  if (parsed.data.some((s) => p.due !== null && s.date > p.due)) return { ok: false, message: "Termin projektu się zmienił. Odśwież stronę." };
  if (zadania.length === 0) return { ok: false, message: "Wszystkie otwarte zadania mają już bloki." };
  const pary = parsed.data
    .sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin)
    .slice(0, zadania.length)
    .map((s, i) => ({ ...s, zadanie: zadania[i] }));
  return zapisz(supabase, id, null, {
    blocks: pary.map((s) => ({
      op: "add",
      task_id: s.zadanie.id,
      start_local: `${s.date}T${formatClockTime(Math.floor(s.startMin / 60), s.startMin % 60, "24")}`,
      duration_min: 120,
      timezone: dane.timezone,
    })),
    log: pary.map((s) => `blok: ${s.zadanie.title} ${blockLabel({ ...s, endMin: s.startMin + 120 }, dane.today)}`),
  });
}

// Zajęte terminy na 60 dni: podpowiedź i ostrzeżenia stałego bloku, wolne terminy. Z projectId (okno edycji) bez jego stałego bloku.
export async function loadProjectBusy(projectId?: string): Promise<{ ok: true; busy: BusySlot[] } | { ok: false }> {
  const { supabase, userId } = await zaloguj();
  if (projectId !== undefined && !idSchema.safeParse(projectId).success) return { ok: false };
  try {
    const teraz = await wczytajTeraz(supabase, userId);
    if (!teraz) return { ok: false };
    const stale = projectId ? await supabase.from("project_blocks").select("block_id").eq("user_id", userId).eq("project_id", projectId).eq("origin", "series") : null;
    if (stale?.error) return { ok: false };
    return { ok: true, busy: await loadBusy(supabase, userId, teraz, 60, (stale?.data ?? []).map((x) => x.block_id)) };
  } catch {
    return { ok: false };
  }
}
