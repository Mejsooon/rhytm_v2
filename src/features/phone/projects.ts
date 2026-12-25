import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { IsoDate } from "@/components/controls/calendar-math";
import { setBlockTasks, undoBlockTasks, type BlockTasksUndo } from "@/features/projects/block-tasks";
import { loadProjects } from "@/features/projects/load-projects";
import type { Project } from "@/features/projects/model";
import { undoProject, type SaveResult } from "@/features/projects/project-actions";
import { addTask, saveTask, type TaskInput } from "@/features/projects/task-actions";
import type { ActionResult } from "@/lib/action-result";
import type { Database, Json } from "@/types/database";

// same: the block stays as it is; pin: the task joins an occurrence that already is in the calendar
export type TaskPlace = { kind: "same" } | { kind: "none" } | { kind: "new"; slot: NonNullable<TaskInput["block"]> } | { kind: "pin"; blockId: string; date: IsoDate };
export type PhoneTaskInput = {
  // null: a new task
  id: string | null;
  projectId: string;
  task: Omit<TaskInput, "block">;
  // The task as the form saw it when it opened; null for a new one
  seen: { updatedAt: string; block: TaskInput["block"] } | null;
  place: TaskPlace;
};
export type PhoneTaskUndo = { project: Json | null; blockTasks: BlockTasksUndo | null };
export type PhoneTaskResult = ActionResult & { id?: string; undo?: PhoneTaskUndo };
export type ProjectHistory = Pick<Project, "weeks" | "log" | "logCount">;

const LOG_ROWS = 200;

export async function loadProjectHistory(supabase: SupabaseClient<Database>, userId: string, id: string): Promise<ProjectHistory> {
  const { projects } = await loadProjects(supabase, userId, id, LOG_ROWS);
  const { weeks, log, logCount } = projects[0] ?? { weeks: [], log: [], logCount: 0 };
  return { weeks, log, logCount };
}

// The task and its place in the calendar: both are saved or none
export async function saveProjectTask({ id, projectId, task, seen, place }: PhoneTaskInput): Promise<PhoneTaskResult> {
  // A finished task cannot be planned, so its block stays
  const at = place.kind === "pin" && task.status === "done" ? { kind: "same" as const } : place;
  const block = at.kind === "new" ? at.slot : at.kind === "same" ? (seen?.block ?? null) : null;
  const saved: SaveResult = id && seen ? await saveTask(id, { ...task, block }, seen) : await addTask(projectId, { ...task, block });
  if (!saved.ok) return { ok: false, message: saved.message };
  const project = saved.undo ?? null;
  if (at.kind !== "pin") return { ok: true, id: saved.id, undo: { project, blockTasks: null } };
  const pinned = await setBlockTasks({ blockId: at.blockId, date: at.date, taskIds: [saved.id!], mode: "add" });
  if (pinned.ok) return { ok: true, id: saved.id, undo: { project, blockTasks: pinned.undo } };
  if (project) await undoProject(project);
  return { ok: false, message: pinned.message };
}

// The place first: a new task would take its rows with it
export async function undoProjectTask({ project, blockTasks }: PhoneTaskUndo): Promise<ActionResult> {
  if (blockTasks) {
    const result = await undoBlockTasks(blockTasks);
    if (!result.ok) return result;
  }
  return project === null ? { ok: true } : undoProject(project);
}
