import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, revalidatePath, loadProjects } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  loadProjects: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from, rpc }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("./load-projects", () => ({ loadProjects }));

import type { Project, ProjectsData, Task, TaskBlock, TaskStatus } from "./model";
import { addTask, deleteTask, deleteTaskForever, restoreTask, saveTask, setTaskStatus, type TaskInput } from "./task-actions";
import { makeProject, makeTask } from "./test-data";

const uuid = (n: number) => `c1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [P, TASK, MILESTONE, BLOCK, ROW, FOREIGN] = [1, 2, 3, 4, 5, 6].map(uuid);
// Tuesday, 16:20
const TODAY = "2026-11-17";
const V = "2026-11-16T10:00:00.123456+00:00";
const V2 = "2026-11-17T15:20:00.654321+00:00";
const newTask: TaskInput = { title: " Projekty ", milestoneId: MILESTONE, status: "todo", priority: "hi", due: "2026-12-30", note: "", block: null };
const DUE = { date: "2026-11-19", startMin: 1080, endMin: 1200 };
const MOVED = { date: "2026-11-20", startMin: 600, endMin: 660 };
const block = (own: boolean): TaskBlock => ({ blockId: BLOCK, rowId: ROW, ...DUE, own });

let p: Project;
let tables: Record<string, ReturnType<typeof fakeTable>>;
const setCurrent = (t: Partial<Task> = {}, otherTasks: Task[] = []) =>
  (p = makeProject({
    id: P, start: "2026-11-01", due: "2026-12-15",
    milestones: [{ id: MILESTONE, name: "Makiety", from: "2026-11-01", to: "2026-11-24" }],
    tasks: [makeTask({ id: TASK, title: "Projekty", milestoneId: MILESTONE, priority: "hi", updatedAt: V, ...t }), ...otherTasks],
  }));
const input = (o: Partial<TaskInput> = {}): TaskInput => {
  const { title, milestoneId, status, priority, due, note, block } = p.tasks[0];
  return { title, milestoneId, status, priority, due, note, block: block && { date: block.date, startMin: block.startMin, endMin: block.endMin }, ...o };
};
const save = (o: Partial<TaskInput> = {}) => saveTask(TASK, input(o), { updatedAt: V, block: input().block });
const lastChange = () => rpc.mock.calls.at(-1)![1].p_change;

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  setCurrent();
  tables = { project_tasks: fakeTable({ single: { id: TASK, project_id: P } }), tasks: fakeTable({ count: 0 }) };
  from.mockImplementation((t: string) => tables[t]);
  loadProjects.mockImplementation(
    async (_s: unknown, _u: string, id: string): Promise<ProjectsData> => ({
      today: TODAY, nowMin: 980, timezone: "Europe/Warsaw", clock: "24", weekStart: "mon", lastAreaId: null, areas: [], projects: id === P ? [structuredClone(p)] : [],
    }),
  );
  rpc.mockImplementation(async (_n: string, { p_change: ch }) => ({
    data: { id: P, saved_at: V, tasks_after: Object.fromEntries([...(ch.tasks ?? []).map((t: { id: string }) => t.id), ...(ch.delete_tasks ?? [])].map((id) => [id, V2])) },
    error: null,
  }));
});

describe("new task", () => {
  it("redirects to /logowanie without a session", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(addTask(P, newTask)).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("with a block: one id in the task and the block, the log and a refresh", async () => {
    const outcome = await addTask(P, { ...newTask, block: DUE });
    expect(outcome).toMatchObject({ ok: true, updatedAt: V2, undo: { id: P } });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("save_project", {
      p_id: P,
      p_expected: null,
      p_change: {
        tasks: [{ id: outcome.id, title: "Projekty", milestone_id: MILESTONE, status: "todo", priority: "hi", due_on: "2026-12-30", note: "" }],
        blocks: [{ op: "add", task_id: outcome.id, start_local: "2026-11-19T18:00", duration_min: 120, timezone: "Europe/Warsaw" }],
        log: ["dodano: Projekty", "blok: Projekty czw. 19.11 · 18:00–20:00"],
      },
    });
    for (const a of ["/projekty", "/kalendarz", "/dzis", "/ustawienia/kosz"]) expect(revalidatePath).toHaveBeenCalledWith(a);
  });

  it("rejected inputs save nothing", async () => {
    const invalid: [object, string?][] = [
      [{ title: " " }, "Wpisz nazwę zadania."], [{ title: "x".repeat(201) }], [{ status: "x" }], [{ priority: "x" }], [{ note: "x".repeat(5001) }],
      // A milestone of another project: the database checks only the owner
      [{ milestoneId: FOREIGN }, "Nie znaleziono kamienia. Odśwież stronę."],
      [{ due: "2026-10-31" }, "Termin zadania nie może być przed startem projektu (01.11.2026)."], [{ due: "2026-02-30" }],
      [{ block: { date: TODAY, startMin: 980, endMin: 1040 } }, "Blok w przeszłości: teraz jest 17.11, 16:20."], [{ block: { date: "2026-11-16", startMin: 1200, endMin: 1260 } }],
      [{ block: { ...DUE, endMin: 1080 } }, "Podaj godziny gg:mm, koniec po początku."], [{ block: { ...DUE, endMin: 1094 } }, "Blok musi trwać co najmniej 15 minut."],
      [{ block: { ...DUE, endMin: 1441 } }],
    ];
    for (const [overrides, text] of invalid) {
      const outcome = await addTask(P, { ...newTask, ...overrides } as TaskInput);
      expect([overrides, outcome.ok]).toEqual([overrides, false]);
      if (text) expect(outcome).toEqual({ ok: false, message: text });
    }
    for (const id of [FOREIGN, "x"]) expect(await addTask(id, newTask)).toEqual({ ok: false, message: "Nie znaleziono projektu." });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("saving a task and its block", () => {
  it("without a block: fields without calendar operations and without a log entry; without changes saves nothing", async () => {
    expect(await save({ note: "x" })).toMatchObject({ ok: true, id: TASK, updatedAt: V2 });
    // Only the changed field: a check from Today during the save stays
    expect(lastChange()).toEqual({ tasks: [{ id: TASK, note: "x" }], blocks: [], log: [] });
    expect(await save()).toEqual({ ok: true, id: TASK, updatedAt: V });
    expect(rpc).toHaveBeenCalledOnce();
  });

  it("moves or deletes its own block, leaves an unchanged one", async () => {
    setCurrent({ block: block(true) });
    await save({ note: "x" });
    expect(lastChange().blocks).toEqual([]);
    await save({ block: MOVED });
    expect(lastChange()).toMatchObject({
      blocks: [{ op: "move", block: BLOCK, start_local: "2026-11-20T10:00", duration_min: 60 }],
      log: ["blok: Projekty pt. 20.11 · 10:00–11:00"],
    });
    await save({ block: null });
    expect(lastChange()).toMatchObject({ blocks: [{ op: "delete", block: BLOCK }], log: ["zdjęto blok: Projekty"] });
  });

  it("a block that is not its own loses only the task, a new slot creates a new block", async () => {
    setCurrent({ block: block(false) });
    await save({ block: null });
    expect(lastChange().blocks).toEqual([{ op: "detach", task_row: ROW }]);
    await save({ block: MOVED });
    expect(lastChange().blocks).toMatchObject([{ op: "detach", task_row: ROW }, { op: "add", task_id: TASK, start_local: "2026-11-20T10:00" }]);
    await deleteTask(TASK);
    expect(lastChange().blocks).toEqual([{ op: "detach", task_row: ROW }]);
  });

  it("its own block with an old task the loader does not see is treated as not its own", async () => {
    setCurrent({ block: block(true) });
    tables.tasks = fakeTable({ count: 1 });
    await save({ block: MOVED });
    expect(lastChange().blocks.map((b: { op: string }) => b.op)).toEqual(["detach", "add"]);
    await save({ block: null });
    expect(lastChange().blocks).toEqual([{ op: "detach", task_row: ROW }]);
    await deleteTask(TASK);
    expect(lastChange().blocks).toEqual([{ op: "detach", task_row: ROW }]);
    expect(tables.tasks.eq).toHaveBeenCalledWith("block_id", BLOCK);
    expect(tables.tasks.neq).toHaveBeenCalledWith("id", ROW);
    tables.tasks = fakeTable({ error: { message: "x" } });
    expect((await save({ block: null })).ok).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("an old dialog does not touch a block changed elsewhere", async () => {
    const outdated = { updatedAt: V, block: null };
    // A block added in another tab, one moved in the calendar and one that has already started
    setCurrent({ block: block(true) });
    const started = { date: TODAY, startMin: 960, endMin: 1080 };
    for (const block of [null, MOVED, started]) {
      expect((await saveTask(TASK, input({ note: "x", block }), { updatedAt: V, block })).ok).toBe(true);
      expect(lastChange()).toEqual({ tasks: [{ id: TASK, note: "x" }], blocks: [], log: [] });
    }
    for (const [i, seen] of [[MOVED, null], [null, MOVED]] as const) {
      expect(await saveTask(TASK, input({ note: "x", block: i }), { updatedAt: V, block: seen })).toEqual({ ok: false, message: "Blok zmienił się w Kalendarzu. Odśwież stronę." });
    }
    expect((await saveTask(TASK, input(), { ...outdated, block: { ...DUE, endMin: 1 } })).ok).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("an older version, someone else's task and a task from outside the project do not save", async () => {
    expect(await saveTask(TASK, input({ note: "x" }), { updatedAt: "2026-11-15T10:00:00+00:00", block: null })).toEqual({ ok: false, message: "Zadanie zmieniło się w innym oknie. Odśwież stronę." });
    tables.project_tasks = fakeTable({ single: null });
    for (const id of [FOREIGN, "x"]) {
      expect(await saveTask(id, input(), { updatedAt: V, block: null })).toEqual({ ok: false, message: "Nie znaleziono zadania." });
      expect((await setTaskStatus(id, "done")).ok).toBe(false);
      expect((await deleteTask(id)).ok).toBe(false);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("a due date from before a moved start stays, a changed one is checked", async () => {
    setCurrent({ due: "2026-10-20" });
    expect((await save({ note: "x" })).ok).toBe(true);
    expect((await save({ due: "2026-10-21" })).ok).toBe(false);
  });

  it("a block deleted in the calendar in the meantime", async () => {
    setCurrent({ block: block(true) });
    rpc.mockResolvedValue({ data: null, error: { code: "P0002", message: "block_not_found" } });
    expect(await save({ block: MOVED })).toEqual({ ok: false, message: "Blok zmienił się w Kalendarzu. Odśwież stronę." });
  });
});

describe("status", () => {
  const log = async (to: TaskStatus) => (await setTaskStatus(TASK, to), lastChange().log);

  it("counts from the state in the database: the same status is a success without a save", async () => {
    rpc.mockImplementation(async (_n: string, { p_change: ch }) => {
      p.tasks[0].status = ch.tasks[0].status;
      return { data: { tasks_after: { [TASK]: V2 } }, error: null };
    });
    expect(await setTaskStatus(TASK, "done")).toMatchObject({ ok: true, id: TASK, updatedAt: V2 });
    expect(lastChange()).toEqual({ tasks: [{ id: TASK, status: "done" }], log: ["zrobione: Projekty", "kamień zrobiony: Makiety"] });
    expect(await setTaskStatus(TASK, "done")).toEqual({ ok: true, id: TASK, updatedAt: V });
    expect((await setTaskStatus(TASK, "todo")).ok).toBe(true);
    expect([rpc.mock.calls.length, p.tasks[0].status]).toEqual([2, "todo"]);
    expect((await setTaskStatus(TASK, "x" as TaskStatus)).ok).toBe(false);
  });

  it("the milestone is done only after its last task", async () => {
    setCurrent({}, [makeTask({ id: FOREIGN, milestoneId: MILESTONE })]);
    expect(await log("done")).toEqual(["zrobione: Projekty"]);
    setCurrent({ milestoneId: null });
    expect(await log("done")).toEqual(["zrobione: Projekty"]);
    expect(await log("doing")).toEqual(["w toku: Projekty"]);
  });

  it("a status change in the dialog together with a block logs both events", async () => {
    await save({ status: "done", block: DUE });
    expect(lastChange().log).toEqual(["zrobione: Projekty", "kamień zrobiony: Makiety", "blok: Projekty czw. 19.11 · 18:00–20:00"]);
  });
});

describe("deleting and trash", () => {
  it("soft-deletes together with its own future block", async () => {
    setCurrent({ block: block(true) });
    expect(await deleteTask(TASK)).toMatchObject({ ok: true, id: TASK, undo: { id: P } });
    expect(lastChange()).toEqual({ delete_tasks: [TASK], blocks: [{ op: "delete", block: BLOCK }], log: ["usunięto: Projekty"] });
    setCurrent();
    await deleteTask(TASK);
    expect(lastChange().blocks).toEqual([]);
    setCurrent({ block: block(true), future: [block(true), { ...block(false), blockId: FOREIGN, rowId: MILESTONE }] });
    await deleteTask(TASK);
    expect(lastChange().blocks).toEqual([{ op: "delete", block: BLOCK }, { op: "detach", task_row: MILESTONE }]);
  });

  it("restoring and deleting forever only from the trash", async () => {
    expect(await restoreTask(TASK)).toEqual({ ok: true });
    expect(tables.project_tasks.update).toHaveBeenCalledWith({ deleted_at: null });
    expect(await deleteTaskForever(TASK)).toEqual({ ok: true });
    expect(tables.project_tasks.not.mock.calls).toEqual([["deleted_at", "is", null], ["deleted_at", "is", null]]);
    tables.project_tasks = fakeTable({ single: null });
    for (const action of [restoreTask, deleteTaskForever]) expect(await action(TASK)).toEqual({ ok: false, message: "Nie znaleziono zadania." });
  });
});
