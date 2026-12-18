import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { loadProjects, loadOccurrence, getUser } = vi.hoisted(() => ({ loadProjects: vi.fn(), loadOccurrence: vi.fn(), getUser: vi.fn() }));
let tables: Record<string, ReturnType<typeof fakeTable>>;
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from: (t: string) => tables[t] }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("./load-projects", () => ({ loadProjects }));
vi.mock("@/features/calendar/load-occurrence", () => ({ loadOccurrence }));
vi.mock("@/features/calendar/load-calendar", () => ({ loadCalendarProfile: async () => ({ timezone: "UTC" }), minutesNow: () => 720 }));
vi.mock("@/components/controls/calendar-math", async (original) => ({ ...(await original<object>()), todayIso: () => "2026-11-17" }));

import { loadBlockTaskOptions, setBlockTasks, undoBlockTasks } from "./block-tasks";
import type { Project, Task, TaskBlock } from "./model";

const id = (n: number) => `a1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [P, OTHER, BLOCK, BLOCK2] = [id(1), id(2), id(3), id(4)];
const DAY = "2026-11-18";
const taskBlock = (n: number, date: string): TaskBlock => ({ blockId: BLOCK2, rowId: id(n), date, startMin: 600, endMin: 660, own: false });
const makeTask = (n: number, o: Partial<Task> = {}): Task => ({
  id: id(n), title: `Zadanie ${n}`, milestoneId: null, status: "todo", priority: "mid", due: null, doneOn: null, note: "", updatedAt: "", block: o.future?.[0] ?? null, future: [], ...o,
});
const row = (n: number, task: number, o = {}) => ({
  id: id(n), block_id: BLOCK, occurrence_date: DAY, due_date: DAY, title: `Zadanie ${task}`, position: 0, done: false, project_task_id: id(task), project_tasks: { project_id: P }, ...o,
});
const makeProject = (tasks: Task[], o: Partial<Project> = {}) =>
  loadProjects.mockResolvedValue({
    today: "2026-11-17", nowMin: 720,
    projects: [{ id: P, status: "wip", milestones: [{ id: id(20), name: "Makiety", from: "2026-11-01", to: "2026-11-20" }, { id: id(21), name: "Telefon", from: "2026-11-20", to: "2026-12-01" }], tasks, ...o }],
  });
const due = (date: string, startMin = 600) => loadOccurrence.mockResolvedValue({ block: {}, occurrence: { date, startMin, durationMin: 60 } });

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  due(DAY);
  tables = { tasks: fakeTable({ data: [] }), project_blocks: fakeTable({ single: { project_id: P } }), block_statuses: fakeTable({ data: [] }) };
});

describe("loadBlockTaskOptions", () => {
  it("open tasks by milestone, with the due date and where they are planned; skips done ones", async () => {
    makeProject([
      makeTask(10),
      makeTask(11, { milestoneId: id(21), due: "2026-12-10" }),
      makeTask(12, { milestoneId: id(20), due: "2026-11-18", future: [taskBlock(30, "2026-11-20")] }),
      makeTask(13, { milestoneId: id(20), status: "done" }),
      makeTask(14, { milestoneId: id(20) }),
    ]);
    tables.tasks = fakeTable({ data: [row(30, 12, { block_id: BLOCK2 }), row(31, 14), row(32, 11, { block_id: BLOCK2, due_date: "2026-11-10" })] });
    const result = await loadBlockTaskOptions(P, { blockId: BLOCK, date: DAY });
    expect(result).toMatchObject({ ok: true, pinned: [id(14)] });
    expect(result.ok && result.options.map((o) => [o.id, o.milestone, o.sub, o.moves])).toEqual([
      [id(12), "Makiety", "do 18.11 · teraz pt. 20.11", true],
      [id(14), "Makiety", "", false],
      [id(11), "Telefon", "do 10.12 · niezrobione wt. 10.11", false],
      [id(10), "Bez kamienia", "", false],
    ]);
  });

  it("a project on hold has nothing to plan, and a read error gives a message", async () => {
    makeProject([makeTask(10)], { status: "hold" });
    expect(await loadBlockTaskOptions(P, null)).toMatchObject({ ok: true, options: [] });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    loadProjects.mockRejectedValue(new Error("sieć"));
    expect(await loadBlockTaskOptions(P, null)).toMatchObject({ ok: false });
    log.mockRestore();
  });
});

describe("setBlockTasks", () => {
  it("a task from another upcoming block moves the same row, a new one is inserted", async () => {
    makeProject([makeTask(10), makeTask(12, { future: [taskBlock(30, "2026-11-20")] })]);
    const before = { id: id(30), block_id: BLOCK2, occurrence_date: "2026-11-20", due_date: "2026-11-20", title: "Zadanie 12", position: 0, project_task_id: id(12) };
    // Consecutive reads of the table: block list, open task rows, the row before the move, the save, the insert
    const reads = [fakeTable({ data: [] }), fakeTable({ data: [before] }), fakeTable({ data: [before] }), fakeTable(), fakeTable({ data: [{ id: id(40) }] })];
    const queue = [...reads];
    Object.defineProperty(tables, "tasks", { get: () => queue.shift() });
    const result = await setBlockTasks({ blockId: BLOCK, date: DAY, taskIds: [id(10), id(12)], mode: "add" });
    expect(result).toEqual({
      ok: true, added: 2, moved: 1,
      undo: { inserted: [id(40)], moved: [{ id: id(30), block_id: BLOCK2, occurrence_date: "2026-11-20", due_date: "2026-11-20" }], deleted: [] },
    });
    expect(reads[3].update).toHaveBeenCalledWith({ block_id: BLOCK, occurrence_date: DAY, due_date: DAY });
    expect(reads[3].in).toHaveBeenCalledWith("id", [id(30)]);
    expect(reads[4].insert).toHaveBeenCalledWith([expect.objectContaining({ project_task_id: id(10), block_id: BLOCK, occurrence_date: DAY, user_id: "u1" })]);
  });

  it("a task from a block that is running right now is moved too, not duplicated", async () => {
    makeProject([makeTask(10)]);
    loadOccurrence.mockImplementation(async (_s: unknown, block: string) => ({ block: {}, occurrence: block === BLOCK2 ? { date: "2026-11-17", startMin: 660, durationMin: 120 } : { date: DAY, startMin: 600, durationMin: 60 } }));
    const pending = { id: id(30), block_id: BLOCK2, occurrence_date: "2026-11-17", due_date: "2026-11-17", title: "Zadanie 10", position: 0, project_task_id: id(10) };
    const reads = [fakeTable({ data: [] }), fakeTable({ data: [pending] }), fakeTable({ data: [pending] }), fakeTable()];
    Object.defineProperty(tables, "tasks", { get: () => reads.shift() });
    expect(await setBlockTasks({ blockId: BLOCK, date: DAY, taskIds: [id(10)], mode: "add" })).toMatchObject({ ok: true, added: 1, moved: 1, undo: { inserted: [] } });
  });

  it("\"set\" unpins the unchecked ones, and another project's tasks from the whole series; done and past ones stay", async () => {
    makeProject([]);
    tables.tasks = fakeTable({
      data: [
        row(30, 10),
        row(31, 11),
        row(32, 12, { done: true }),
        row(33, 13, { occurrence_date: "2026-11-25", due_date: "2026-11-25", project_tasks: { project_id: OTHER } }),
        row(34, 14, { occurrence_date: "2026-11-11", due_date: "2026-11-11", project_tasks: { project_id: OTHER } }),
        row(35, 15, { occurrence_date: "2026-11-25", due_date: "2026-11-25" }),
      ],
    });
    const result = await setBlockTasks({ blockId: BLOCK, date: DAY, taskIds: [id(10)], mode: "set" });
    expect(tables.tasks.in).toHaveBeenCalledWith("id", [id(31), id(33)]);
    expect(result.ok && result.undo.deleted.map((x) => x.id)).toEqual([id(31), id(33)]);
    expect(tables.tasks.insert).not.toHaveBeenCalled();
  });

  it("does not pin to a finished block, nor a done task or a task of another project", async () => {
    makeProject([makeTask(10), makeTask(11, { status: "done" })]);
    for (const taskIds of [[id(11)], [id(99)]]) expect(await setBlockTasks({ blockId: BLOCK, date: DAY, taskIds, mode: "add" })).toMatchObject({ ok: false });
    due("2026-11-17", 600);
    expect(await setBlockTasks({ blockId: BLOCK, date: "2026-11-17", taskIds: [id(10)], mode: "add" })).toEqual({ ok: false, message: "Ten blok już się skończył." });
    expect(tables.tasks.insert).not.toHaveBeenCalled();
    expect(tables.tasks.update).not.toHaveBeenCalled();
  });

  it("redirects without a session and rejects a bad identifier", async () => {
    expect(await setBlockTasks({ blockId: "x", date: DAY, taskIds: [], mode: "add" })).toMatchObject({ ok: false });
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(setBlockTasks({ blockId: BLOCK, date: DAY, taskIds: [], mode: "add" })).rejects.toThrow("REDIRECT:/logowanie");
  });
});

describe("undoBlockTasks", () => {
  it("deletes inserted rows, returns moved ones and recreates unpinned ones", async () => {
    const place = { block_id: BLOCK2, occurrence_date: "2026-11-20", due_date: "2026-11-20" };
    const unpinned = { id: id(31), title: "X", position: 0, project_task_id: id(11), ...place };
    expect(await undoBlockTasks({ inserted: [id(40)], moved: [{ id: id(30), ...place }], deleted: [unpinned] })).toEqual({ ok: true });
    expect(tables.tasks.in).toHaveBeenCalledWith("id", [id(40)]);
    expect(tables.tasks.update).toHaveBeenCalledWith(place);
    expect(tables.tasks.insert).toHaveBeenCalledWith([{ ...unpinned, user_id: "u1" }]);
  });
});
