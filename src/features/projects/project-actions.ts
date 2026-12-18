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
import { idSchema, projectChangeSchema, projectInputSchema, projectUndoSchema, repoOk, slotsSchema, BAD_TIME, BAD_REPO } from "./schemas";

const PROJECT_NOT_FOUND = "Nie znaleziono projektu.";
const AREA_NOT_FOUND = "Wybierz obszar z listy.";
const PROJECT_CHANGED = "Projekt zmienił się w innym oknie. Odśwież stronę.";
const BLOCK_CHANGED = "Blok zmienił się w Kalendarzu. Odśwież stronę.";

// undo: for undoProject; without it nothing changed. updatedAt: the project version after the save (in task-actions the
// task version), raw text. confirmLost: how many tasks from outside the project will be lost; nothing was saved, the
// dialog asks and calls again with this number in acceptLost. notice: the project was saved, but without the series,
// because the due date has passed or is too close.
export type SaveResult = ActionResult & { id?: string; undo?: Json; updatedAt?: string; confirmLost?: number; notice?: "due-passed" };

type Client = SupabaseClient<Database>;

async function authenticate() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

function refresh() {
  for (const path of ["/projekty", "/kalendarz", "/dzis", "/ustawienia/kosz"]) revalidatePath(path);
  revalidatePath("/projekty/[id]", "page");
}

// The moment in the profile time zone; null on a read error (the action then returns an error instead of counting in
// the server's zone)
async function loadNow(supabase: Client, userId: string): Promise<ChangeTime | null> {
  const { data, error } = await supabase.from("profiles").select("timezone, week_start").eq("user_id", userId).maybeSingle();
  if (error) return null;
  const timezone = safeTimezone(data?.timezone);
  return { timezone, today: todayIso(timezone), nowMin: minutesNow(timezone), weekStart: data?.week_start === "sun" ? "sun" : "mon" };
}

async function saveChange(supabase: Client, id: string | null, version: string | null, change: SaveChange): Promise<SaveResult> {
  const { data, error } = await supabase.rpc("save_project", { p_id: id, p_expected: version, p_change: change as Json });
  if (error) {
    const messages: Record<string, string> = {
      project_changed: PROJECT_CHANGED,
      project_not_found: PROJECT_NOT_FOUND,
      block_not_found: BLOCK_CHANGED,
      block_not_recurring: BLOCK_CHANGED,
    };
    return limitResult(error) ?? { ok: false, message: messages[error.message] ?? BLAD_ZAPISU };
  }
  refresh();
  const saved = data as { id: string; saved_at: string };
  return { ok: true, id: saved.id, undo: data, updatedAt: saved.saved_at };
}

// Shared by adding and editing. `p` (when editing) allows keeping what is already saved: a long name, a past due date,
// an imported repo, a series moved in the calendar.
function projectError(i: ProjectInput, p: Project | null, today: IsoDate): string | null {
  if (i.title.length > 120 && i.title !== p?.title) return "Nazwa projektu może mieć maksymalnie 120 znaków.";
  if (i.start !== null && i.due !== null && i.due < i.start) return "Termin nie może być przed startem.";
  if (i.due !== null && i.due !== p?.due && i.due < today) return `Termin nie może być w przeszłości (dziś ${formatDatePl(today)}).`;
  if (i.repo !== "" && i.repo !== p?.repo) {
    if (i.repo.length > 500) return "Repozytorium może mieć maksymalnie 500 znaków.";
    if (p) {
      if (/\s/.test(i.repo)) return "Bez spacji, np. rhytm-v3.";
    } else if (!repoOk(i.repo)) {
      return BAD_REPO;
    }
  }

  if (!p) {
    if (i.milestones.some((m) => m.name === "")) return "Każdy kamień z datą potrzebuje nazwy.";
    if (i.milestones.some((m) => m.from > m.to || (i.start !== null && m.from < i.start) || (i.due !== null && m.to > i.due)))
      return "Kamienie muszą mieścić się między startem a terminem.";
  } else {
    for (const [index, m] of i.milestones.entries()) {
      if (m.name === "") return `Kamień ${index + 1}: wpisz nazwę.`;
      if (m.to < m.from) return `Kamień ${index + 1}: „do” jest przed „od”.`;
      if (i.start !== null && m.from < i.start) return `Kamień ${index + 1}: zaczyna się przed startem projektu.`;
    }
    for (const m of p.milestones) {
      const n = p.tasks.filter((task) => task.milestoneId === m.id).length;
      if (n > 0 && !i.milestones.some((x) => x.id === m.id)) return `Kamień „${m.name}” ma ${plPlural(n, "zadanie", "zadania", "zadań")}. Przenieś je do innego kamienia, zanim go usuniesz.`;
    }
  }
  // The database would silently skip a milestone of another project
  if (i.milestones.some((m) => m.id !== null && !p?.milestones.some((x) => x.id === m.id))) return BLAD_ZAPISU;

  const seriesMinutes = (s: SeriesPlan, h: number) => seriesLength(h, s.days.length);
  const unchanged = (s: SeriesPlan | null | undefined) =>
    p && s && i.series && seriesLabel(s) === seriesLabel(i.series) && seriesMinutes(s, p.planHours) === seriesMinutes(i.series, i.planHours);
  if (i.series && !unchanged(p?.series) && !unchanged(p?.plan) && !seriesValid(i.series, i.planHours).time) return BAD_TIME;
  return null;
}

// Undoing any change, also a new project and a delete = undoProject
export async function addProject(i: ProjectInput): Promise<SaveResult> {
  const { supabase, userId } = await authenticate();
  const parsed = projectInputSchema.safeParse(i);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const [now, area, count] = await Promise.all([
    loadNow(supabase, userId),
    supabase.from("project_areas").select("id").eq("id", parsed.data.areaId).eq("user_id", userId).maybeSingle(),
    supabase.from("projects").select("id", { count: "exact", head: true }).eq("user_id", userId),
  ]);
  if (!now || area.error || count.error) return { ok: false, message: BLAD_ZAPISU };
  if (!area.data) return { ok: false, message: AREA_NOT_FOUND };
  const message = projectError(parsed.data, null, now.today);
  if (message) return { ok: false, message };
  const { change, notice } = newProjectChange(parsed.data, now);
  const result = await saveChange(supabase, null, null, { ...change, project: { ...change.project, color: (count.count ?? 0) % PROJECT_COLORS.length } });
  return result.ok && notice ? { ...result, notice } : result;
}

// seenUpdatedAt: the project version from the screen. The change is computed from a fresh read: a task added in the
// calendar does not change the project version, yet it decides what will be lost. acceptLost: how many tasks the
// consent covers; when there are more, it asks again.
export async function changeProject(id: string, ch: ProjectChange, seenUpdatedAt: string, acceptLost = 0): Promise<SaveResult> {
  const { supabase, userId } = await authenticate();
  const parsed = projectChangeSchema.safeParse(ch);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  if (!idSchema.safeParse(id).success) return { ok: false, message: PROJECT_NOT_FOUND };
  const data = await loadProjects(supabase, userId, id).catch(() => null);
  if (!data) return { ok: false, message: BLAD_ZAPISU };
  const p = data.projects[0];
  if (!p) return { ok: false, message: PROJECT_NOT_FOUND };
  if (seenUpdatedAt !== p.updatedAt) return { ok: false, message: PROJECT_CHANGED };
  if (parsed.data.kind === "edit") {
    const { values } = parsed.data;
    if (!data.areas.some((a) => a.id === values.areaId)) return { ok: false, message: AREA_NOT_FOUND };
    const message = projectError(values, p, data.today);
    if (message) return { ok: false, message };
  }

  const { change, lostTasks, notice } = projectChange(p, parsed.data, data);
  if (Object.keys(change).length === 0) return { ok: true, id, updatedAt: p.updatedAt };
  // The remembered time may come from the calendar, where the block was shorter than the plan
  if (change.blocks?.some((b) => b.op === "series" && Number(b.start_local.slice(11, 13)) * 60 + Number(b.start_local.slice(14, 16)) + b.duration_min > 1440))
    return { ok: false, message: "Stały blok wyszedłby za północ. Zmień jego godzinę w „Edytuj”." };
  if (lostTasks > acceptLost) return { ok: false, message: `Z Kalendarza zniknęłyby Twoje zadania wpisane do tych bloków: ${lostTasks}.`, confirmLost: lostTasks };
  const result = await saveChange(supabase, id, p.updatedAt, change);
  return result.ok && notice ? { ...result, notice } : result;
}

// Undoes the result of every save from project-actions and task-actions
export async function undoProject(undo: Json): Promise<ActionResult> {
  const { supabase } = await authenticate();
  if (!projectUndoSchema.safeParse(undo).success) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.rpc("undo_project", { p_undo: undo });
  if (error) {
    const message = error.message === "project_changed" ? "Dane są nowsze, nie można cofnąć." : error.message === "project_not_found" ? PROJECT_NOT_FOUND : BLAD_ZAPISU;
    return limitResult(error) ?? { ok: false, message };
  }
  refresh();
  return { ok: true };
}

// From the trash; does not recreate blocks. "W toku" starts anew, so the pace counts from today and the series is
// switched off.
export async function restoreProject(id: string): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(id).success) return { ok: false, message: PROJECT_NOT_FOUND };
  const [now, old] = await Promise.all([
    loadNow(supabase, userId),
    supabase.from("projects").select("status").eq("id", id).eq("user_id", userId).not("deleted_at", "is", null).maybeSingle(),
  ]);
  if (!now || old.error) return { ok: false, message: BLAD_ZAPISU };
  if (!old.data) return { ok: false, message: PROJECT_NOT_FOUND };
  const { data, error } = await supabase
    .from("projects")
    .update({ deleted_at: null, ...(old.data.status === "wip" && { resumed_on: now.today, block_plan: null }) })
    .eq("id", id)
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
    .select("id")
    .maybeSingle();
  if (error) return limitResult(error) ?? { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: PROJECT_NOT_FOUND };
  refresh();
  return { ok: true };
}

// Only from the trash, together with tasks, milestones and the log
export async function deleteProjectForever(id: string): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(id).success) return { ok: false, message: PROJECT_NOT_FOUND };
  const { data, error } = await supabase
    .from("projects")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: PROJECT_NOT_FOUND };
  refresh();
  return { ok: true };
}

// 2 h blocks in the given slots (freeSlots), each with the next open task without a block. Slots beyond the number of
// such tasks are not saved.
export async function planAttention(id: string, slots: { date: IsoDate; startMin: number }[]): Promise<SaveResult> {
  const { supabase, userId } = await authenticate();
  const parsed = slotsSchema.safeParse(slots);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  if (!idSchema.safeParse(id).success) return { ok: false, message: PROJECT_NOT_FOUND };
  const data = await loadProjects(supabase, userId, id).catch(() => null);
  if (!data) return { ok: false, message: BLAD_ZAPISU };
  const p = data.projects[0];
  if (!p) return { ok: false, message: PROJECT_NOT_FOUND };
  if (p.status !== "wip") return { ok: false, message: PROJECT_CHANGED };
  if (parsed.data.some((s) => s.date <= data.today)) return { ok: false, message: "Te terminy już minęły. Odśwież stronę." };
  const tasks = p.tasks.filter((task) => task.status !== "done" && !task.block).sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
  if (parsed.data.some((s) => p.due !== null && s.date > p.due)) return { ok: false, message: "Termin projektu się zmienił. Odśwież stronę." };
  if (tasks.length === 0) return { ok: false, message: "Wszystkie otwarte zadania mają już bloki." };
  const pairs = parsed.data
    .sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin)
    .slice(0, tasks.length)
    .map((s, i) => ({ ...s, task: tasks[i] }));
  return saveChange(supabase, id, null, {
    blocks: pairs.map((s) => ({
      op: "add",
      task_id: s.task.id,
      start_local: `${s.date}T${formatClockTime(Math.floor(s.startMin / 60), s.startMin % 60, "24")}`,
      duration_min: 120,
      timezone: data.timezone,
    })),
    log: pairs.map((s) => `blok: ${s.task.title} ${blockLabel({ ...s, endMin: s.startMin + 120 }, data.today)}`),
  });
}

// Busy slots for 60 days: the suggestion and warnings of the series, free slots. With projectId (the edit dialog)
// without its own series.
export async function loadProjectBusy(projectId?: string): Promise<{ ok: true; busy: BusySlot[] } | { ok: false }> {
  const { supabase, userId } = await authenticate();
  if (projectId !== undefined && !idSchema.safeParse(projectId).success) return { ok: false };
  try {
    const now = await loadNow(supabase, userId);
    if (!now) return { ok: false };
    const ownSeries = projectId ? await supabase.from("project_blocks").select("block_id").eq("user_id", userId).eq("project_id", projectId).eq("origin", "series") : null;
    if (ownSeries?.error) return { ok: false };
    return { ok: true, busy: await loadBusy(supabase, userId, now, 60, (ownSeries?.data ?? []).map((x) => x.block_id)) };
  } catch {
    return { ok: false };
  }
}
