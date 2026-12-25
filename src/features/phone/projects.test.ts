import { beforeEach, expect, it, vi } from "vitest";

import { setBlockTasks, undoBlockTasks } from "@/features/projects/block-tasks";
import { undoProject } from "@/features/projects/project-actions";
import { addTask, saveTask } from "@/features/projects/task-actions";

import { type PhoneTaskInput, saveProjectTask, undoProjectTask } from "./projects";

vi.mock("server-only", () => ({}));
vi.mock("@/features/projects/load-projects", () => ({ loadProjects: vi.fn() }));
vi.mock("@/features/projects/block-tasks", () => ({ setBlockTasks: vi.fn(), undoBlockTasks: vi.fn() }));
vi.mock("@/features/projects/project-actions", () => ({ undoProject: vi.fn() }));
vi.mock("@/features/projects/task-actions", () => ({ addTask: vi.fn(), saveTask: vi.fn() }));

const task = { title: "Wykresy", milestoneId: null, status: "todo" as const, priority: "mid" as const, due: null, note: "" };
const slot = { date: "2026-11-19", startMin: 1080, endMin: 1200 };
const seen = { updatedAt: "v1", block: slot };
const pin = { kind: "pin" as const, blockId: "b1", date: "2026-11-18" };
const input = (change: Partial<PhoneTaskInput> = {}): PhoneTaskInput => ({ id: "t1", projectId: "p", task, seen, place: { kind: "same" }, ...change });
const placeUndo = { inserted: ["r1"], moved: [], deleted: [] };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(saveTask).mockResolvedValue({ ok: true, id: "t1", undo: "u" });
  vi.mocked(addTask).mockResolvedValue({ ok: true, id: "t2", undo: "u" });
  vi.mocked(setBlockTasks).mockResolvedValue({ ok: true, added: 1, moved: 0, undo: placeUndo });
  vi.mocked(undoBlockTasks).mockResolvedValue({ ok: true });
  vi.mocked(undoProject).mockResolvedValue({ ok: true });
});

it("keeps, takes off and moves the block of a task", async () => {
  await saveProjectTask(input());
  await saveProjectTask(input({ place: { kind: "none" } }));
  await saveProjectTask(input({ place: { kind: "new", slot: { ...slot, startMin: 600, endMin: 660 } } }));
  expect(vi.mocked(saveTask).mock.calls.map(([, { block }]) => block)).toEqual([slot, null, { ...slot, startMin: 600, endMin: 660 }]);
  expect(setBlockTasks).not.toHaveBeenCalled();
});

it("pins a new task to a block from the calendar", async () => {
  expect(await saveProjectTask(input({ id: null, seen: null, place: pin }))).toEqual({ ok: true, id: "t2", undo: { project: "u", blockTasks: placeUndo } });
  expect(addTask).toHaveBeenCalledWith("p", { ...task, block: null });
  expect(setBlockTasks).toHaveBeenCalledWith({ blockId: "b1", date: "2026-11-18", taskIds: ["t2"], mode: "add" });
});

it("takes the task back when it cannot be pinned", async () => {
  vi.mocked(setBlockTasks).mockResolvedValue({ ok: false, message: "Ten blok już się skończył." });
  expect(await saveProjectTask(input({ place: pin }))).toEqual({ ok: false, message: "Ten blok już się skończył." });
  expect(undoProject).toHaveBeenCalledWith("u");
});

it("does not plan a finished task", async () => {
  await saveProjectTask(input({ task: { ...task, status: "done" }, place: pin }));
  expect(vi.mocked(saveTask).mock.calls[0][1].block).toEqual(slot);
  expect(setBlockTasks).not.toHaveBeenCalled();
});

it("undoes the place before the task", async () => {
  const order: string[] = [];
  vi.mocked(undoBlockTasks).mockImplementation(async () => (order.push("place"), { ok: true }));
  vi.mocked(undoProject).mockImplementation(async () => (order.push("task"), { ok: true }));
  expect(await undoProjectTask({ project: "u", blockTasks: placeUndo })).toEqual({ ok: true });
  expect(order).toEqual(["place", "task"]);
  expect(await undoProjectTask({ project: null, blockTasks: null })).toEqual({ ok: true });
});
