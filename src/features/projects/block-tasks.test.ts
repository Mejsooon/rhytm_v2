import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { loadProjects, loadOccurrence, getUser } = vi.hoisted(() => ({ loadProjects: vi.fn(), loadOccurrence: vi.fn(), getUser: vi.fn() }));
let tabele: Record<string, ReturnType<typeof fakeTable>>;
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from: (t: string) => tabele[t] }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("./load-projects", () => ({ loadProjects }));
vi.mock("@/features/calendar/load-occurrence", () => ({ loadOccurrence }));
vi.mock("@/features/calendar/load-calendar", () => ({ loadCalendarProfile: async () => ({ timezone: "UTC" }), minutesNow: () => 720 }));
vi.mock("@/components/controls/calendar-math", async (oryginal) => ({ ...(await oryginal<object>()), todayIso: () => "2026-11-17" }));

import { loadBlockTaskOptions, setBlockTasks, undoBlockTasks } from "./block-tasks";
import type { Project, Task, TaskBlock } from "./model";

const id = (n: number) => `a1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [P, INNY, BLOK, BLOK2] = [id(1), id(2), id(3), id(4)];
const DZIEN = "2026-11-18";
const blokZadania = (n: number, date: string): TaskBlock => ({ blockId: BLOK2, rowId: id(n), date, startMin: 600, endMin: 660, own: false });
const zadanie = (n: number, o: Partial<Task> = {}): Task => ({
  id: id(n), title: `Zadanie ${n}`, milestoneId: null, status: "todo", priority: "mid", due: null, doneOn: null, note: "", updatedAt: "", block: o.future?.[0] ?? null, future: [], ...o,
});
const wiersz = (n: number, task: number, o = {}) => ({
  id: id(n), block_id: BLOK, occurrence_date: DZIEN, due_date: DZIEN, title: `Zadanie ${task}`, position: 0, done: false, project_task_id: id(task), project_tasks: { project_id: P }, ...o,
});
const projekt = (tasks: Task[], o: Partial<Project> = {}) =>
  loadProjects.mockResolvedValue({
    today: "2026-11-17", nowMin: 720,
    projects: [{ id: P, status: "wip", milestones: [{ id: id(20), name: "Makiety", from: "2026-11-01", to: "2026-11-20" }, { id: id(21), name: "Telefon", from: "2026-11-20", to: "2026-12-01" }], tasks, ...o }],
  });
const termin = (date: string, startMin = 600) => loadOccurrence.mockResolvedValue({ block: {}, occurrence: { date, startMin, durationMin: 60 } });

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  termin(DZIEN);
  tabele = { tasks: fakeTable({ data: [] }), project_blocks: fakeTable({ single: { project_id: P } }), block_statuses: fakeTable({ data: [] }) };
});

describe("loadBlockTaskOptions", () => {
  it("otwarte zadania według kamieni, z terminem i tym, gdzie stoją; zrobione pomija", async () => {
    projekt([
      zadanie(10),
      zadanie(11, { milestoneId: id(21), due: "2026-12-10" }),
      zadanie(12, { milestoneId: id(20), due: "2026-11-18", future: [blokZadania(30, "2026-11-20")] }),
      zadanie(13, { milestoneId: id(20), status: "done" }),
      zadanie(14, { milestoneId: id(20) }),
    ]);
    tabele.tasks = fakeTable({ data: [wiersz(30, 12, { block_id: BLOK2 }), wiersz(31, 14), wiersz(32, 11, { block_id: BLOK2, due_date: "2026-11-10" })] });
    const w = await loadBlockTaskOptions(P, { blockId: BLOK, date: DZIEN });
    expect(w).toMatchObject({ ok: true, pinned: [id(14)] });
    expect(w.ok && w.options.map((o) => [o.id, o.milestone, o.sub, o.moves])).toEqual([
      [id(12), "Makiety", "do 18.11 · teraz pt. 20.11", true],
      [id(14), "Makiety", "", false],
      [id(11), "Telefon", "do 10.12 · niezrobione wt. 10.11", false],
      [id(10), "Bez kamienia", "", false],
    ]);
  });

  it("wstrzymany projekt nie ma nic do zaplanowania, a błąd odczytu daje komunikat", async () => {
    projekt([zadanie(10)], { status: "hold" });
    expect(await loadBlockTaskOptions(P, null)).toMatchObject({ ok: true, options: [] });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    loadProjects.mockRejectedValue(new Error("sieć"));
    expect(await loadBlockTaskOptions(P, null)).toMatchObject({ ok: false });
    log.mockRestore();
  });
});

describe("setBlockTasks", () => {
  it("zadanie z innego nadchodzącego bloku przenosi ten sam wiersz, a nowe dopisuje", async () => {
    projekt([zadanie(10), zadanie(12, { future: [blokZadania(30, "2026-11-20")] })]);
    const przed = { id: id(30), block_id: BLOK2, occurrence_date: "2026-11-20", due_date: "2026-11-20", title: "Zadanie 12", position: 0, project_task_id: id(12) };
    // Kolejne odczyty tabeli: lista bloku, otwarte wiersze zadań, wiersz sprzed przeniesienia, zapis, dopisanie
    const odczyty = [fakeTable({ data: [] }), fakeTable({ data: [przed] }), fakeTable({ data: [przed] }), fakeTable(), fakeTable({ data: [{ id: id(40) }] })];
    const kolejka = [...odczyty];
    Object.defineProperty(tabele, "tasks", { get: () => kolejka.shift() });
    const w = await setBlockTasks({ blockId: BLOK, date: DZIEN, taskIds: [id(10), id(12)], mode: "add" });
    expect(w).toEqual({
      ok: true, added: 2, moved: 1,
      undo: { inserted: [id(40)], moved: [{ id: id(30), block_id: BLOK2, occurrence_date: "2026-11-20", due_date: "2026-11-20" }], deleted: [] },
    });
    expect(odczyty[3].update).toHaveBeenCalledWith({ block_id: BLOK, occurrence_date: DZIEN, due_date: DZIEN });
    expect(odczyty[3].in).toHaveBeenCalledWith("id", [id(30)]);
    expect(odczyty[4].insert).toHaveBeenCalledWith([expect.objectContaining({ project_task_id: id(10), block_id: BLOK, occurrence_date: DZIEN, user_id: "u1" })]);
  });

  it("zadanie z bloku, który właśnie trwa, też jest przenoszone, a nie dublowane", async () => {
    projekt([zadanie(10)]);
    loadOccurrence.mockImplementation(async (_s: unknown, blok: string) => ({ block: {}, occurrence: blok === BLOK2 ? { date: "2026-11-17", startMin: 660, durationMin: 120 } : { date: DZIEN, startMin: 600, durationMin: 60 } }));
    const trwa = { id: id(30), block_id: BLOK2, occurrence_date: "2026-11-17", due_date: "2026-11-17", title: "Zadanie 10", position: 0, project_task_id: id(10) };
    const odczyty = [fakeTable({ data: [] }), fakeTable({ data: [trwa] }), fakeTable({ data: [trwa] }), fakeTable()];
    Object.defineProperty(tabele, "tasks", { get: () => odczyty.shift() });
    expect(await setBlockTasks({ blockId: BLOK, date: DZIEN, taskIds: [id(10)], mode: "add" })).toMatchObject({ ok: true, added: 1, moved: 1, undo: { inserted: [] } });
  });

  it("„set” odpina odznaczone, a z całej serii zadania innego projektu; zrobione i minione zostają", async () => {
    projekt([]);
    tabele.tasks = fakeTable({
      data: [
        wiersz(30, 10),
        wiersz(31, 11),
        wiersz(32, 12, { done: true }),
        wiersz(33, 13, { occurrence_date: "2026-11-25", due_date: "2026-11-25", project_tasks: { project_id: INNY } }),
        wiersz(34, 14, { occurrence_date: "2026-11-11", due_date: "2026-11-11", project_tasks: { project_id: INNY } }),
        wiersz(35, 15, { occurrence_date: "2026-11-25", due_date: "2026-11-25" }),
      ],
    });
    const w = await setBlockTasks({ blockId: BLOK, date: DZIEN, taskIds: [id(10)], mode: "set" });
    expect(tabele.tasks.in).toHaveBeenCalledWith("id", [id(31), id(33)]);
    expect(w.ok && w.undo.deleted.map((x) => x.id)).toEqual([id(31), id(33)]);
    expect(tabele.tasks.insert).not.toHaveBeenCalled();
  });

  it("nie przypina do skończonego bloku, zrobionego zadania ani zadania innego projektu", async () => {
    projekt([zadanie(10), zadanie(11, { status: "done" })]);
    for (const taskIds of [[id(11)], [id(99)]]) expect(await setBlockTasks({ blockId: BLOK, date: DZIEN, taskIds, mode: "add" })).toMatchObject({ ok: false });
    termin("2026-11-17", 600);
    expect(await setBlockTasks({ blockId: BLOK, date: "2026-11-17", taskIds: [id(10)], mode: "add" })).toEqual({ ok: false, message: "Ten blok już się skończył." });
    expect(tabele.tasks.insert).not.toHaveBeenCalled();
    expect(tabele.tasks.update).not.toHaveBeenCalled();
  });

  it("bez sesji przekierowuje, a zły identyfikator odrzuca", async () => {
    expect(await setBlockTasks({ blockId: "x", date: DZIEN, taskIds: [], mode: "add" })).toMatchObject({ ok: false });
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(setBlockTasks({ blockId: BLOK, date: DZIEN, taskIds: [], mode: "add" })).rejects.toThrow("REDIRECT:/logowanie");
  });
});

describe("undoBlockTasks", () => {
  it("usuwa dopisane, oddaje przeniesione i odtwarza odpięte", async () => {
    const miejsce = { block_id: BLOK2, occurrence_date: "2026-11-20", due_date: "2026-11-20" };
    const odpiete = { id: id(31), title: "X", position: 0, project_task_id: id(11), ...miejsce };
    expect(await undoBlockTasks({ inserted: [id(40)], moved: [{ id: id(30), ...miejsce }], deleted: [odpiete] })).toEqual({ ok: true });
    expect(tabele.tasks.in).toHaveBeenCalledWith("id", [id(40)]);
    expect(tabele.tasks.update).toHaveBeenCalledWith(miejsce);
    expect(tabele.tasks.insert).toHaveBeenCalledWith([{ ...odpiete, user_id: "u1" }]);
  });
});
