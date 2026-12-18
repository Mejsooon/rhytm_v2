"use server";

// A task exists once and a `tasks` row only points to it: triggers from `20261223100000_projekty.sql` link the check and
// the title. A task is in at most one upcoming block, so choosing it in another one moves the same row.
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
import { DAYS, dm, milestoneLabel, type Project } from "./model";
import { idSchema } from "./schemas";

const LIST_ERROR = "Nie udało się wczytać zadań projektu.";
const BLOCK_OVER = "Ten blok już się skończył.";

// `sub`: "do 18.11 · teraz pt. 20.11"; moves = the task is in another upcoming block
export type BlockTaskOption = { id: string; title: string; milestone: string; sub: string; moves: boolean };
type OccurrenceRef = { blockId: string; date: IsoDate };

const rowSchema = z.object({ id: idSchema, block_id: idSchema, occurrence_date: isoDateSchema, due_date: isoDateSchema.nullable() });
const undoSchema = z.object({
  inserted: z.array(idSchema).max(500),
  moved: z.array(rowSchema).max(500),
  deleted: z.array(rowSchema.extend({ title: z.string().min(1).max(200), position: z.number().int(), project_task_id: idSchema })).max(500),
});
export type BlockTasksUndo = z.infer<typeof undoSchema>;

const saveSchema = z.object({
  blockId: idSchema,
  // The ORIGINAL date of the occurrence
  date: isoDateSchema,
  taskIds: z.array(idSchema).max(200),
  // add: pins to the list; set: the project's list is to be exactly this, and other projects' tasks leave the block
  mode: z.enum(["add", "set"]),
});

async function authenticate() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

function refresh() {
  for (const path of ["/kalendarz", "/dzis", "/nawyki", "/projekty"]) revalidatePath(path);
  revalidatePath("/projekty/[id]", "page");
}

async function loadNow(supabase: SupabaseClient<Database>, userId: string) {
  const { timezone } = await loadCalendarProfile(supabase, userId);
  return { today: todayIso(timezone), nowMin: minutesNow(timezone) };
}

const openTasks = (p: Project) =>
  p.status !== "wip" && p.status !== "plan"
    ? []
    : [...p.milestones.map((m) => m.id), null].flatMap((m) => p.tasks.filter((t) => t.status !== "done" && t.milestoneId === m));

type Row = { id: string; block_id: string; occurrence_date: string; due_date: string | null; project_task_id: string | null };

// Open rows from today's blocks that are running right now without a decision: such a task already has its place too
async function ongoingRows<T extends Row>(supabase: SupabaseClient<Database>, rows: T[], today: IsoDate, nowMin: number): Promise<T[]> {
  const dueToday = rows.filter((row) => row.due_date === today);
  if (dueToday.length === 0) return [];
  const { data: decisions } = await supabase
    .from("block_statuses")
    .select("block_id, occurrence_date")
    .in("block_id", [...new Set(dueToday.map((row) => row.block_id))])
    .not("status", "is", null);
  const pending = await Promise.all(
    dueToday.map(async (row) => {
      if (decisions?.some((d) => d.block_id === row.block_id && d.occurrence_date === row.occurrence_date)) return false;
      const o = (await loadOccurrence(supabase, row.block_id, row.occurrence_date))?.occurrence;
      return o !== undefined && o.date === today && o.startMin <= nowMin && nowMin < o.startMin + o.durationMin;
    }),
  );
  return dueToday.filter((_, i) => pending[i]);
}

// `at`: the occurrence of the edited block; `pinned` are its open tasks from this list
export async function loadBlockTaskOptions(
  projectId: string,
  at: OccurrenceRef | null,
): Promise<{ ok: true; options: BlockTaskOption[]; pinned: string[]; today: IsoDate; nowMin: number } | { ok: false; message: string }> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(projectId).success) return { ok: false, message: LIST_ERROR };
  try {
    const projectData = await loadProjects(supabase, userId, projectId);
    const p = projectData.projects[0];
    if (!p) return { ok: false, message: LIST_ERROR };
    const tasks = openTasks(p);
    const { data: rows, error } = await supabase
      .from("tasks")
      .select("id, block_id, occurrence_date, due_date, project_task_id")
      .eq("user_id", userId)
      .eq("done", false)
      .in("project_task_id", tasks.map((t) => t.id))
      .order("due_date", { ascending: false });
    if (error) return { ok: false, message: LIST_ERROR };
    const isHere = (row: { block_id: string | null; occurrence_date: string | null }) => at !== null && row.block_id === at.blockId && row.occurrence_date === at.date;
    const pinned = new Set(rows.filter(isHere).map((row) => row.project_task_id));
    const ongoing = await ongoingRows(supabase, rows.filter((row) => !isHere(row)), projectData.today, projectData.nowMin);
    const dayLabel = (d: IsoDate) => `${DAYS[weekdayOf(d)]} ${dm(d)}`;
    return {
      ok: true,
      today: projectData.today,
      nowMin: projectData.nowMin,
      pinned: tasks.filter((t) => pinned.has(t.id)).map((t) => t.id),
      options: tasks.map((t) => {
        const milestone = p.milestones.find((m) => m.id === t.milestoneId);
        const plannedOn = pinned.has(t.id) ? null : (t.block?.date ?? (ongoing.some((row) => row.project_task_id === t.id) ? projectData.today : null));
        // A past block remembers a task that was not done, and that task is to be planned again
        const pastRow = plannedOn || pinned.has(t.id) ? undefined : rows.find((row) => row.project_task_id === t.id && row.due_date !== null && row.due_date < projectData.today);
        return {
          id: t.id,
          title: t.title,
          milestone: milestone ? milestoneLabel(milestone, p.milestones) : "Bez kamienia",
          sub: [t.due && `do ${dm(t.due)}`, plannedOn ? `teraz ${dayLabel(plannedOn)}` : pastRow ? `niezrobione ${dayLabel(pastRow.due_date!)}` : null].filter(Boolean).join(" · "),
          moves: plannedOn !== null,
        };
      }),
    };
  } catch (e) {
    console.error("loadBlockTaskOptions", e);
    return { ok: false, message: LIST_ERROR };
  }
}

export async function setBlockTasks(
  input: z.input<typeof saveSchema>,
): Promise<{ ok: true; added: number; moved: number; undo: BlockTasksUndo } | { ok: false; message: string }> {
  const { supabase, userId } = await authenticate();
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const { blockId, date, mode } = parsed.data;
  const chosen = new Set(parsed.data.taskIds);

  const loaded = await loadOccurrence(supabase, blockId, date);
  if (!loaded) return { ok: false, message: "Nie znaleziono tego wystąpienia." };
  const { occurrence: o } = loaded;
  const { today, nowMin } = await loadNow(supabase, userId);
  const isOver = o.date < today || (o.date === today && o.startMin + o.durationMin <= nowMin);

  const [link, list] = await Promise.all([
    supabase.from("project_blocks").select("project_id").eq("block_id", blockId).maybeSingle(),
    supabase.from("tasks").select("id, block_id, occurrence_date, due_date, title, position, done, project_task_id, project_tasks(project_id)").eq("user_id", userId).eq("block_id", blockId).not("project_task_id", "is", null),
  ]);
  if (link.error || list.error) return { ok: false, message: BLAD_ZAPISU };
  const projectId = link.data?.project_id ?? null;

  const undo: BlockTasksUndo = { inserted: [], moved: [], deleted: [] };
  const onList = list.data.filter((row) => row.occurrence_date === date);
  const toAdd = [...chosen].filter((id) => !onList.some((row) => row.project_task_id === id));
  let movedCount = 0;

  if (toAdd.length > 0) {
    if (isOver) return { ok: false, message: BLOCK_OVER };
    const projectData = projectId === null ? null : await loadProjects(supabase, userId, projectId).catch(() => null);
    const tasks = projectData?.projects[0] ? openTasks(projectData.projects[0]).filter((t) => toAdd.includes(t.id)) : [];
    if (tasks.length < toAdd.length) return { ok: false, message: "Lista zadań się zmieniła. Otwórz ją jeszcze raz." };

    const { data: openRows, error: rowsError } = await supabase
      .from("tasks")
      .select("id, block_id, occurrence_date, due_date, project_task_id")
      .eq("user_id", userId)
      .eq("done", false)
      .in("project_task_id", toAdd);
    if (rowsError) return { ok: false, message: BLAD_ZAPISU };
    const ongoing = await ongoingRows(supabase, openRows, today, nowMin);
    const places = new Map(tasks.map((t) => [t.id, [...ongoing.filter((row) => row.project_task_id === t.id).map((row) => row.id), ...t.future.map((b) => b.rowId)]]));
    const toMove = tasks.filter((t) => places.get(t.id)!.length > 0);
    const surplus = toMove.flatMap((t) => places.get(t.id)!.slice(1));
    if (toMove.length > 0) {
      const ids = toMove.map((t) => places.get(t.id)![0]);
      const { data: rowsBefore, error } = await supabase.from("tasks").select("id, block_id, occurrence_date, due_date, title, position, project_task_id").in("id", [...ids, ...surplus]);
      if (error) return { ok: false, message: BLAD_ZAPISU };
      const { error: moveError } = await supabase.from("tasks").update({ block_id: blockId, occurrence_date: date, due_date: o.date }).in("id", ids);
      if (moveError) return { ok: false, message: BLAD_ZAPISU };
      undo.moved = z.array(rowSchema).parse(rowsBefore.filter((row) => ids.includes(row.id)));
      movedCount = ids.length;
      if (surplus.length > 0) {
        const { error: deleteError } = await supabase.from("tasks").delete().in("id", surplus);
        if (deleteError) return rollBack(supabase, userId, undo);
        undo.deleted = undoSchema.shape.deleted.parse(rowsBefore.filter((row) => surplus.includes(row.id)));
      }
    }

    const fresh = tasks.filter((t) => places.get(t.id)!.length === 0);
    if (fresh.length > 0) {
      const { data, error } = await supabase
        .from("tasks")
        .insert(fresh.map((t) => ({ user_id: userId, title: t.title, block_id: blockId, occurrence_date: date, due_date: o.date, project_task_id: t.id })))
        .select("id");
      if (error) return rollBack(supabase, userId, undo);
      undo.inserted = data.map((row) => row.id);
    }
  }

  if (mode === "set") {
    // Unchecked tasks leave this date, another project's tasks leave the whole rest of the block. Done and past ones
    // stay.
    const redundant = list.data.filter((row) => {
      if (row.done || row.project_task_id === null) return false;
      const sameDay = row.occurrence_date === date;
      if (sameDay ? isOver : row.due_date === null || row.due_date < today) return false;
      return row.project_tasks?.project_id !== projectId || (sameDay && !chosen.has(row.project_task_id));
    });
    if (redundant.length > 0) {
      const { error } = await supabase.from("tasks").delete().in("id", redundant.map((row) => row.id));
      if (error) return rollBack(supabase, userId, undo);
      undo.deleted.push(...undoSchema.shape.deleted.parse(redundant));
    }
  }

  refresh();
  return { ok: true, added: toAdd.length, moved: movedCount, undo };
}

// An error halfway through: return what has already been written and show a generic error
async function rollBack(supabase: SupabaseClient<Database>, userId: string, undo: BlockTasksUndo) {
  await restoreRows(supabase, userId, undo);
  return { ok: false as const, message: BLAD_ZAPISU };
}

async function restoreRows(supabase: SupabaseClient<Database>, userId: string, undo: BlockTasksUndo): Promise<boolean> {
  let ok = true;
  // A task checked in the meantime stays on the block list
  if (undo.inserted.length > 0) ok = !(await supabase.from("tasks").delete().in("id", undo.inserted).eq("done", false)).error && ok;
  for (const { id, ...place } of undo.moved) ok = !(await supabase.from("tasks").update(place).eq("id", id)).error && ok;
  if (undo.deleted.length > 0)
    ok = !(await supabase.from("tasks").insert(undo.deleted.map((row) => ({ ...row, user_id: userId })))).error && ok;
  return ok;
}

export async function undoBlockTasks(undo: BlockTasksUndo): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  const parsed = undoSchema.safeParse(undo);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const ok = await restoreRows(supabase, userId, parsed.data);
  refresh();
  return ok ? { ok: true } : { ok: false, message: BLAD_ZAPISU };
}
