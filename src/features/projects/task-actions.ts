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

const PROJECT_NOT_FOUND = "Nie znaleziono projektu.";
const TASK_NOT_FOUND = "Nie znaleziono zadania.";
const BLOCK_CHANGED = "Blok zmienił się w Kalendarzu. Odśwież stronę.";

export type TaskInput = {
  title: string;
  milestoneId: string | null;
  status: TaskStatus;
  priority: Priority;
  due: IsoDate | null;
  note: string;
  block: { date: IsoDate; startMin: number; endMin: number } | null;
};

type Client = SupabaseClient<Database>;
type Loaded = { ok: true; supabase: Client; userId: string; p: Project; data: ProjectsData };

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

async function loadProject(id: string): Promise<Loaded | { ok: false; message: string }> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(id).success) return { ok: false, message: PROJECT_NOT_FOUND };
  const data = await loadProjects(supabase, userId, id).catch(() => null);
  if (!data) return { ok: false, message: BLAD_ZAPISU };
  const p = data.projects[0];
  return p ? { ok: true, supabase, userId, p, data } : { ok: false, message: PROJECT_NOT_FOUND };
}

async function loadTask(id: string): Promise<(Loaded & { task: Task }) | { ok: false; message: string }> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(id).success) return { ok: false, message: TASK_NOT_FOUND };
  const { data, error } = await supabase.from("project_tasks").select("project_id").eq("id", id).eq("user_id", userId).is("deleted_at", null).maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: TASK_NOT_FOUND };
  const loaded = await loadProject(data.project_id);
  if (!loaded.ok) return loaded;
  const task = loaded.p.tasks.find((x) => x.id === id);
  return task ? { ...loaded, task } : { ok: false, message: TASK_NOT_FOUND };
}

// What the schema does not know: a milestone of this project, the start and "now". `task`: the task before the change,
// its due date may stay.
function taskError(i: Omit<TaskInput, "block">, newBlock: TaskInput["block"], p: Project, data: ProjectsData, task: Task | null): string | null {
  if (i.milestoneId !== null && !p.milestones.some((m) => m.id === i.milestoneId)) return "Nie znaleziono kamienia. Odśwież stronę.";
  if (i.due !== null && i.due !== task?.due && p.start !== null && i.due < p.start) return `Termin zadania nie może być przed startem projektu (${formatDatePl(p.start)}).`;
  if (newBlock && (newBlock.date < data.today || (newBlock.date === data.today && newBlock.startMin <= data.nowMin)))
    return `Blok w przeszłości: teraz jest ${dm(data.today)}, ${clock(data.nowMin)}.`;
  return null;
}

const clock = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, "24");
const sameSlot = (a: TaskInput["block"], b: TaskInput["block"]) =>
  a === b || (a !== null && b !== null && a.date === b.date && a.startMin === b.startMin && a.endMin === b.endMin);
const slotColumns = (b: NonNullable<TaskInput["block"]>) => ({ start_local: `${b.date}T${clock(b.startMin)}`, duration_min: b.endMin - b.startMin });
const columns = (i: Omit<TaskInput, "block">) => ({ title: i.title, milestone_id: i.milestoneId, status: i.status, priority: i.priority, due_on: i.due, note: i.note });

// Its own block changes its time or disappears, a block that is not its own loses only the task. null = a read error.
async function blockOps({ supabase, userId, data }: Loaded, task: Task, b: TaskBlock | null, nextBlock: TaskInput["block"]): Promise<BlockOp[] | null> {
  const add: BlockOp[] = nextBlock ? [{ op: "add", task_id: task.id, ...slotColumns(nextBlock), timezone: data.timezone }] : [];
  if (!b) return add;
  if (b.own) {
    // A block that used to be a series may have tasks from days before the read window
    const { count, error } = await supabase.from("tasks").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("block_id", b.blockId).neq("id", b.rowId);
    if (error) return null;
    if (!count) return [nextBlock ? { op: "move", block: b.blockId, ...slotColumns(nextBlock) } : { op: "delete", block: b.blockId }];
  }
  return [{ op: "detach", task_row: b.rowId }, ...add];
}

// Entries from the oldest; "kamień zrobiony" when this was its last open task
function statusLog(p: Project, task: Task, i: Pick<TaskInput, "title" | "status" | "milestoneId">): string[] {
  if (i.status === task.status) return [];
  if (i.status !== "done") return [`${i.status === "doing" ? "w toku" : "do zrobienia"}: ${i.title}`];
  const milestoneDone = i.milestoneId === task.milestoneId && p.milestones.find((m) => m.id === task.milestoneId);
  const isLast = p.tasks.every((x) => x.id === task.id || x.milestoneId !== task.milestoneId || x.status === "done");
  return [`zrobione: ${i.title}`, ...(milestoneDone && isLast ? [`kamień zrobiony: ${milestoneDone.name}`] : [])];
}

async function saveChange({ supabase, p }: Loaded, id: string, change: SaveChange): Promise<SaveResult> {
  // Saving tasks does not change the project version, so the database does not check it
  const { data, error } = await supabase.rpc("save_project", { p_id: p.id, p_expected: null, p_change: change as Json });
  if (error) {
    const blockGone = ["block_not_found", "block_recurring"].includes(error.message);
    return { ok: false, message: blockGone ? BLOCK_CHANGED : error.message === "project_not_found" ? PROJECT_NOT_FOUND : BLAD_ZAPISU };
  }
  refresh();
  return { ok: true, id, undo: data, updatedAt: (data as { tasks_after: Record<string, string> }).tasks_after[id] };
}

// updatedAt in the results of this file is the task version. Undoing any change = undoProject.
export async function addTask(projectId: string, i: TaskInput): Promise<SaveResult> {
  const loaded = await loadProject(projectId);
  if (!loaded.ok) return loaded;
  const parsed = taskInputSchema.safeParse(i);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const n = parsed.data;
  const message = taskError(n, n.block, loaded.p, loaded.data, null);
  if (message) return { ok: false, message };
  // The id is assigned here, so that a block from the same save can point to the task
  const id = crypto.randomUUID();
  return saveChange(loaded, id, {
    tasks: [{ id, ...columns(n) }],
    blocks: n.block ? [{ op: "add", task_id: id, ...slotColumns(n.block), timezone: loaded.data.timezone }] : [],
    log: [`dodano: ${n.title}`, ...(n.block ? [`blok: ${n.title} ${blockLabel(n.block, loaded.data.today)}`] : [])],
  });
}

// seen: the version and block of the task from when the dialog opened. A block change in the calendar does not change
// the task version, so a block the dialog did not touch stays as it is now.
export async function saveTask(id: string, i: TaskInput, seen: { updatedAt: string; block: TaskInput["block"] }): Promise<SaveResult> {
  const loaded = await loadTask(id);
  if (!loaded.ok) return loaded;
  const { task } = loaded;
  const parsed = taskInputSchema.safeParse(i);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const n = parsed.data;
  const parsedSeen = taskSeenSchema.safeParse(seen);
  if (!parsedSeen.success) return { ok: false, message: BLAD_ZAPISU };
  if (parsedSeen.data.updatedAt !== task.updatedAt) return { ok: false, message: "Zadanie zmieniło się w innym oknie. Odśwież stronę." };
  const slotChanged = !sameSlot(n.block, parsedSeen.data.block);
  if (slotChanged && !sameSlot(task.block, parsedSeen.data.block)) return { ok: false, message: BLOCK_CHANGED };
  const message = taskError(n, slotChanged ? n.block : null, loaded.p, loaded.data, task);
  if (message) return { ok: false, message };
  const blocks = slotChanged ? await blockOps(loaded, task, task.block, n.block) : [];
  if (!blocks) return { ok: false, message: BLAD_ZAPISU };
  // Only the changed fields: a check from Today during the save has to stay
  const before = columns(task);
  const changed = Object.fromEntries(Object.entries(columns(n)).filter(([k, v]) => v !== before[k as keyof typeof before]));
  if (blocks.length === 0 && Object.keys(changed).length === 0) return { ok: true, id, updatedAt: task.updatedAt };
  const blockLog = blocks.length === 0 ? [] : [n.block ? `blok: ${n.title} ${blockLabel(n.block, loaded.data.today)}` : `zdjęto blok: ${n.title}`];
  return saveChange(loaded, id, { tasks: [{ id, ...changed }], blocks, log: [...statusLog(loaded.p, task, n), ...blockLog] });
}

// Counted from the state in the database, without a version: with quick clicking the last action wins
export async function setTaskStatus(id: string, to: TaskStatus): Promise<SaveResult> {
  const loaded = await loadTask(id);
  if (!loaded.ok) return loaded;
  const status = taskStatusSchema.safeParse(to);
  if (!status.success) return { ok: false, message: BLAD_ZAPISU };
  if (status.data === loaded.task.status) return { ok: true, id, updatedAt: loaded.task.updatedAt };
  return saveChange(loaded, id, { tasks: [{ id, status: status.data }], log: statusLog(loaded.p, loaded.task, { ...loaded.task, status: status.data }) });
}

export async function deleteTask(id: string): Promise<SaveResult> {
  const loaded = await loadTask(id);
  if (!loaded.ok) return loaded;
  const blocks: BlockOp[] = [];
  for (const b of loaded.task.future) {
    const ops = await blockOps(loaded, loaded.task, b, null);
    if (!ops) return { ok: false, message: BLAD_ZAPISU };
    blocks.push(...ops);
  }
  return saveChange(loaded, id, { delete_tasks: [id], blocks, log: [`usunięto: ${loaded.task.title}`] });
}

// From the trash, without the block
export async function restoreTask(id: string): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(id).success) return { ok: false, message: TASK_NOT_FOUND };
  const { data, error } = await supabase
    .from("project_tasks")
    .update({ deleted_at: null })
    .eq("id", id)
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: TASK_NOT_FOUND };
  refresh();
  return { ok: true };
}

// Only from the trash
export async function deleteTaskForever(id: string): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(id).success) return { ok: false, message: TASK_NOT_FOUND };
  const { data, error } = await supabase
    .from("project_tasks")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: TASK_NOT_FOUND };
  refresh();
  return { ok: true };
}
