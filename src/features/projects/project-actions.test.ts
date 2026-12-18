import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, revalidatePath, loadProjects, loadCalendar } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  loadProjects: vi.fn(),
  loadCalendar: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from, rpc }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("./load-projects", () => ({ loadProjects }));
vi.mock("@/features/calendar/load-calendar", async (original) => ({ ...(await original<object>()), loadCalendar }));

import type { Project, ProjectsData } from "./model";
import { addProject, changeProject, deleteProjectForever, loadProjectBusy, planAttention, restoreProject, undoProject } from "./project-actions";
import type { ProjectInput } from "./project-change";
import { makeProject, makeTask } from "./test-data";

const ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const CHANGED = "Projekt zmienił się w innym oknie. Odśwież stronę.";
const BAD_TIME = "Wpisz godzinę jako gg:mm. Blok musi skończyć się przed północą.";
const uuid = (n: number) => `c1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [P, AREA, MILESTONE, BLOCK, FOREIGN] = [1, 2, 3, 4, 5].map(uuid);

// Tuesday, 16:20
const TODAY = "2026-11-17";
const V = "2026-11-16T10:00:00.123456+00:00";
const V2 = "2026-11-17T15:20:00.654321+00:00";
const newProject: ProjectInput = {
  title: " Sieci ", areaId: AREA, status: "plan", start: "2026-11-24", due: "2027-01-12", repo: "sieci-lab", description: " Opis ", planHours: 3, series: null,
  milestones: [{ id: null, name: " VLAN ", from: "2026-11-24", to: "2026-12-08" }],
};
const result = (o = {}) => ({
  id: P, created: false, saved_at: V2, before: { id: P }, milestones: null, tasks_before: [], tasks_after: {}, tasks_created: [], log_ids: [uuid(90)],
  blocks_before: [], blocks_created: [], habits_before: [], titles_before: {}, ...o,
});

let p: Project;
let tables: Record<string, ReturnType<typeof fakeTable>>;
const setProject = (o: Partial<Project> = {}) => (p = makeProject({ id: P, areaId: AREA, updatedAt: V, ...o }));
const lastChange = () => rpc.mock.calls.at(-1)![1].p_change;
const valuesOf = (o: Partial<ProjectInput> = {}): ProjectInput => ({
  title: p.title, areaId: p.areaId, status: p.status, start: p.start, due: p.due, repo: p.repo, description: p.description, planHours: p.planHours,
  series: p.series && { days: p.series.days, startMin: p.series.startMin }, milestones: p.milestones, ...o,
});
const edit = (o: Partial<ProjectInput> = {}) => changeProject(P, { kind: "edit", values: valuesOf(o) }, V);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T15:20:00Z`));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  setProject();
  tables = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw", week_start: "mon" } }),
    project_areas: fakeTable({ single: { id: AREA } }),
    projects: fakeTable({ count: 8, single: { id: P } }),
    project_blocks: fakeTable({ data: [] }),
  };
  from.mockImplementation((t: string) => tables[t]);
  loadProjects.mockImplementation(
    async (_s: unknown, _u: string, id: string): Promise<ProjectsData> => ({
      today: TODAY, nowMin: 980, timezone: "Europe/Warsaw", clock: "24", weekStart: "mon", lastAreaId: null,
      areas: [{ id: AREA, name: "Własne" }], projects: id === P ? [structuredClone(p)] : [],
    }),
  );
  rpc.mockImplementation(async (name: string, a) =>
    name === "save_project" ? { data: result(a.p_id === null ? { created: true, before: null } : {}), error: null } : { data: null, error: null },
  );
});
afterEach(() => vi.useRealTimers());

describe("new project", () => {
  it("redirects to /logowanie without a session", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(addProject(newProject)).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("saves trimmed fields with the next colour and refreshes the screens", async () => {
    expect(await addProject(newProject)).toMatchObject({ ok: true, id: P, updatedAt: V2, undo: { created: true } });
    expect(rpc.mock.calls[0]).toMatchObject(["save_project", { p_id: null, p_expected: null }]);
    expect(lastChange()).toMatchObject({
      project: { title: "Sieci", description: "Opis", status: "plan", area_id: AREA, color: 2 },
      milestones: [{ id: null, name: "VLAN", start_on: "2026-11-24", end_on: "2026-12-08", position: 0 }],
      blocks: [],
    });
    for (const a of ["/projekty", "/kalendarz", "/dzis", "/ustawienia/kosz"]) expect(revalidatePath).toHaveBeenCalledWith(a);
    expect(revalidatePath).toHaveBeenCalledWith("/projekty/[id]", "page");
  });

  it("in progress creates the series; without room before the due date returns a notice", async () => {
    const series = { days: [2, 4], startMin: 1140 };
    expect((await addProject({ ...newProject, status: "wip", start: TODAY, series })).notice).toBeUndefined();
    expect(lastChange().blocks).toMatchObject([{ op: "series", start_local: `${TODAY}T19:00`, duration_min: 90 }]);
    expect(await addProject({ ...newProject, status: "wip", start: TODAY, due: TODAY, milestones: [], series: { days: [1], startMin: 600 } })).toMatchObject({ ok: true, notice: "due-passed" });
  });

  it("rejected inputs save nothing and have the text from the mockup", async () => {
    const milestone = (o = {}) => [{ id: null, name: "K", from: "2026-11-24", to: "2026-12-08", ...o }];
    const invalid: [object, string?][] = [
      [{ title: " " }, "Podaj nazwę projektu."], [{ title: "x".repeat(121) }], [{ areaId: "x" }, "Wybierz obszar z listy."], [{ status: "x" }],
      [{ due: "2026-11-23" }, "Termin nie może być przed startem."], [{ start: null, milestones: [], due: "2026-11-16" }, "Termin nie może być w przeszłości (dziś 17.11.2026)."],
      [{ due: "2026-02-30" }], [{ planHours: 0 }], [{ planHours: 41 }], [{ planHours: NaN }], [{ description: "x".repeat(2001) }],
      [{ repo: "sieci lab" }, "Wpisz np. sieci-lab, Mejsooon/sieci-lab albo framer.com/strona — bez spacji."], [{ repo: "javascript:alert(1)" }],
      [{ milestones: milestone({ name: " " }) }, "Każdy kamień z datą potrzebuje nazwy."], [{ milestones: milestone({ name: "x".repeat(81) }) }],
      [{ milestones: milestone({ to: "2027-01-13" }) }, "Kamienie muszą mieścić się między startem a terminem."], [{ milestones: milestone({ from: "2026-11-23" }) }],
      [{ milestones: milestone({ from: "2026-12-09" }) }], [{ milestones: milestone({ id: MILESTONE }) }],
      [{ series: { days: [], startMin: 600 } }, "Wybierz przynajmniej jeden dzień."], [{ series: { days: [2, 2], startMin: 600 } }], [{ series: { days: [8], startMin: 600 } }],
      [{ series: { days: [2], startMin: 1261 } }, BAD_TIME],
    ];
    for (const [overrides, text] of invalid) {
      const outcome = await addProject({ ...newProject, ...overrides } as ProjectInput);
      expect([overrides, outcome.ok]).toEqual([overrides, false]);
      if (text) expect(outcome).toEqual({ ok: false, message: text });
    }
    tables.project_areas = fakeTable({ single: null });
    expect(await addProject(newProject)).toEqual({ ok: false, message: "Wybierz obszar z listy." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("accepts every repo shape from the hint, empty dates and a block until midnight", async () => {
    for (const repo of ["", "sieci-lab", "Mejsooon/sieci-lab", "framer.com/strona", "https://github.com/a/b?c=1"]) {
      expect([repo, (await addProject({ ...newProject, repo, start: null, due: null, milestones: [], series: { days: [2], startMin: 1260 } })).ok]).toEqual([repo, true]);
    }
  });
});

describe("changing a project", () => {
  it("computes from a fresh read and saves with the version from the database", async () => {
    setProject({ status: "plan" });
    expect(await changeProject(P, { kind: "status", to: "wip" }, V)).toMatchObject({ ok: true, updatedAt: V2, undo: { saved_at: V2 } });
    expect(loadProjects).toHaveBeenCalledWith(expect.anything(), "u1", P);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_id: P, p_expected: V, p_change: { project: { status: "wip", resumed_on: TODAY }, log: ["stan → w toku"] } });
  });

  it("an older version from the screen and a change between the read and the save give the same message", async () => {
    expect(await changeProject(P, { kind: "status", to: "hold" }, "2026-11-15T10:00:00+00:00")).toEqual({ ok: false, message: CHANGED });
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "project_changed" } });
    expect(await changeProject(P, { kind: "status", to: "hold" }, V)).toEqual({ ok: false, message: CHANGED });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("the same status is a success without a save", async () => {
    expect(await changeProject(P, { kind: "status", to: "wip" }, V)).toEqual({ ok: true, id: P, updatedAt: V });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("someone else's or deleted project, a read error and a database error", async () => {
    for (const id of [FOREIGN, "x"]) expect(await changeProject(id, { kind: "delete" }, V)).toEqual({ ok: false, message: "Nie znaleziono projektu." });
    expect((await changeProject(P, { kind: "other" } as never, V)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "x" } });
    expect(await changeProject(P, { kind: "delete" }, V)).toEqual({ ok: false, message: ERROR });
    loadProjects.mockRejectedValue(new Error("x"));
    expect(await changeProject(P, { kind: "delete" }, V)).toEqual({ ok: false, message: ERROR });
  });

  it("tasks about to be lost: first a question without a save, a save after consent", async () => {
    setProject({
      due: "2026-12-15",
      plan: { days: [2], startMin: 1140 },
      series: { blockId: BLOCK, days: [2], startMin: 1140, durationMin: 180, until: "2026-12-15", ended: false, firstDay: "2026-11-03" },
      seriesDays: [{ blockId: BLOCK, day: "2026-11-24", date: "2026-11-24", settled: false, foreign: 2 }],
    });
    const values = valuesOf({ series: { days: [4], startMin: 1140 } });
    expect(await changeProject(P, { kind: "edit", values }, V)).toMatchObject({ ok: false, confirmLost: 2 });
    expect(rpc).not.toHaveBeenCalled();
    // The consent was for one task, and another was added in the meantime
    expect(await changeProject(P, { kind: "edit", values }, V, 1)).toMatchObject({ ok: false, confirmLost: 2 });
    expect(rpc).not.toHaveBeenCalled();
    expect((await changeProject(P, { kind: "edit", values }, V, 2)).ok).toBe(true);
    expect(lastChange().blocks.map((b: { op: string }) => b.op)).toEqual(["end", "series"]);
  });

  it("rejects only what changed: an imported name, repo and past due date stay", async () => {
    setProject({ title: "x".repeat(150), repo: "stare repo ze spacją", due: "2026-11-01" });
    expect((await edit({ description: "new" })).ok).toBe(true);
    expect((await edit({ title: "y".repeat(121) })).ok).toBe(false);
    expect(await edit({ repo: "inne repo" })).toEqual({ ok: false, message: "Bez spacji, np. rhytm-v3." });
    expect((await edit({ due: "2026-11-02" })).ok).toBe(false);
    expect((await edit({ start: "2026-11-02" })).ok).toBe(false);
    expect(await edit({ areaId: FOREIGN })).toEqual({ ok: false, message: "Wybierz obszar z listy." });
    expect(rpc).toHaveBeenCalledOnce();
  });

  it("milestones in the edit: texts from the mockup, also after the due date; not deletable with tasks", async () => {
    setProject({
      start: "2026-11-01", due: "2026-12-01",
      milestones: [{ id: MILESTONE, name: "Makiety", from: "2026-11-01", to: "2026-12-24" }],
      tasks: [makeTask({ id: "a", milestoneId: MILESTONE }), makeTask({ id: "b", milestoneId: MILESTONE, doneOn: TODAY })],
    });
    expect((await edit({ description: "new" })).ok).toBe(true);
    const [k] = p.milestones;
    for (const [m, text] of [
      [{ ...k, name: "" }, "Kamień 1: wpisz nazwę."],
      [{ ...k, to: "2026-10-01" }, "Kamień 1: „do” jest przed „od”."],
      [{ ...k, from: "2026-10-31" }, "Kamień 1: zaczyna się przed startem projektu."],
    ] as const) expect(await edit({ milestones: [m] })).toEqual({ ok: false, message: text });
    expect(await edit({ milestones: [] })).toEqual({ ok: false, message: "Kamień „Makiety” ma 2 zadania. Przenieś je do innego kamienia, zanim go usuniesz." });
    // A milestone of another project
    expect((await edit({ milestones: [k, { ...k, id: FOREIGN }] })).ok).toBe(false);
    expect(rpc).toHaveBeenCalledOnce();
    setProject({ ...p, tasks: [] });
    expect((await edit({ milestones: [] })).ok).toBe(true);
  });

  it("a series moved in the calendar to 23:00 does not block a change of the description, a changed one is checked", async () => {
    const s = { days: [2], startMin: 1380 };
    setProject({ plan: s, series: { ...s, blockId: BLOCK, durationMin: 60, until: null, ended: false, firstDay: "2026-11-03" } });
    expect((await edit({ description: "new" })).ok).toBe(true);
    expect(lastChange().blocks).toEqual([]);
    expect(await edit({ series: { days: [3], startMin: 1380 } })).toEqual({ ok: false, message: BAD_TIME });
    expect(await edit({ planHours: 8 })).toEqual({ ok: false, message: BAD_TIME });
    expect((await edit({ series: { days: [], startMin: 600 } })).ok).toBe(false);
    // Resuming with such a remembered plan would break a database rule
    setProject({ status: "hold", plan: s });
    expect(await changeProject(P, { kind: "status", to: "wip" }, V)).toEqual({ ok: false, message: "Stały blok wyszedłby za północ. Zmień jego godzinę w „Edytuj”." });
    expect(rpc).toHaveBeenCalledOnce();
  });
});

describe("undo and trash", () => {
  it("returns the result of a save without losing unknown fields", async () => {
    const undo = result({ fresh: 1 });
    expect(await undoProject(undo)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("undo_project", { p_undo: undo });
    expect(revalidatePath).toHaveBeenCalledWith("/projekty");
  });

  it("newer data → a message; a bad shape does not reach the database", async () => {
    for (const invalid of [null, {}, result({ saved_at: "yesterday" }), result({ created: true }), result({ blocks_before: [{}] })]) expect((await undoProject(invalid)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "project_changed" } });
    expect(await undoProject(result())).toEqual({ ok: false, message: "Dane są nowsze, nie można cofnąć." });
  });

  it("restoring and deleting forever only from the trash", async () => {
    expect(await restoreProject(P)).toEqual({ ok: true });
    expect(tables.projects.update).toHaveBeenCalledWith({ deleted_at: null });
    // "W toku" enters this status anew, without the series
    tables.projects = fakeTable({ single: { id: P, status: "wip" } });
    expect(await restoreProject(P)).toEqual({ ok: true });
    expect(tables.projects.update).toHaveBeenCalledWith({ deleted_at: null, resumed_on: TODAY, block_plan: null });
    expect(await deleteProjectForever(P)).toEqual({ ok: true });
    expect(tables.projects.not.mock.calls).toEqual(Array(3).fill(["deleted_at", "is", null]));
    tables.projects = fakeTable({ single: null });
    for (const action of [restoreProject, deleteProjectForever]) {
      expect(await action(P)).toEqual({ ok: false, message: "Nie znaleziono projektu." });
      expect((await action("x")).ok).toBe(false);
    }
  });
});

describe("\"Wymaga uwagi\"", () => {
  const slots = [{ date: "2026-11-19", startMin: 1020 }, { date: "2026-11-18", startMin: 960 }];
  it("the next open tasks without a block by due date, one per slot", async () => {
    const block = { blockId: BLOCK, rowId: "w", date: "2026-11-20", startMin: 600, endMin: 720, own: true };
    setProject({
      tasks: [
        makeTask({ id: "none" }), makeTask({ id: "later", title: "Później", due: "2026-12-01" }), makeTask({ id: "withBlock", due: "2026-11-18", block }),
        makeTask({ id: "done", doneOn: TODAY, due: "2026-11-18" }), makeTask({ id: "urgent", title: "Pilne", due: "2026-11-19" }),
      ],
    });
    expect(await planAttention(P, slots)).toMatchObject({ ok: true, undo: { id: P } });
    expect(rpc.mock.calls[0][1]).toEqual({
      p_id: P,
      p_expected: null,
      p_change: {
        blocks: [
          { op: "add", task_id: "urgent", start_local: "2026-11-18T16:00", duration_min: 120, timezone: "Europe/Warsaw" },
          { op: "add", task_id: "later", start_local: "2026-11-19T17:00", duration_min: 120, timezone: "Europe/Warsaw" },
        ],
        log: ["blok: Pilne śr. 18.11 · 16:00–18:00", "blok: Później czw. 19.11 · 17:00–19:00"],
      },
    });
  });

  it("without free tasks, with a slot in the past, outside \"W toku\" and in someone else's project saves nothing", async () => {
    expect((await planAttention(P, slots)).ok).toBe(false);
    setProject({ tasks: [makeTask()] });
    for (const invalid of [[], [{ date: TODAY, startMin: 960 }], [{ date: "2026-11-18", startMin: 1380 }], Array(15).fill(slots[0])]) expect((await planAttention(P, invalid)).ok).toBe(false);
    expect((await planAttention(FOREIGN, slots)).ok).toBe(false);
    setProject({ due: "2026-11-18", tasks: [makeTask()] });
    expect(await planAttention(P, slots)).toEqual({ ok: false, message: "Termin projektu się zmienił. Odśwież stronę." });
    setProject({ status: "hold", tasks: [makeTask()] });
    expect((await planAttention(P, slots)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("busy slots", () => {
  it("60 days of blocks and workouts, without the series of the edited project", async () => {
    const block = (id: string, title: string) => ({ id, title, start_local: "2027-01-15T09:00:00", duration_min: 60, recurrence: null });
    loadCalendar.mockResolvedValue({
      blocks: [block(BLOCK, "Projekt"), block(FOREIGN, "Praca")], exceptions: [],
      sport: [{ key: "s", title: "Push", date: "2026-11-18", startMin: 480, durationMin: 60, planned: true, skippedAt: null }],
    });
    tables.project_blocks = fakeTable({ data: [{ block_id: BLOCK }] });
    const outcome = await loadProjectBusy(P);
    expect(outcome.ok && outcome.busy.map((b) => [b.title, b.day])).toEqual([["Praca", "2027-01-15"], ["Push", "2026-11-18"]]);
    expect(loadCalendar.mock.calls[0][2]).toEqual({ from: "2026-11-16", to: "2027-01-15" });
    expect(tables.project_blocks.eq).toHaveBeenCalledWith("origin", "series");
    const without = await loadProjectBusy();
    expect(without.ok && without.busy).toHaveLength(3);
  });

  it("a bad project and read errors", async () => {
    expect(await loadProjectBusy("x")).toEqual({ ok: false });
    loadCalendar.mockRejectedValue(new Error("x"));
    expect(await loadProjectBusy()).toEqual({ ok: false });
    tables.profiles = fakeTable({ error: { message: "x" } });
    expect(await loadProjectBusy()).toEqual({ ok: false });
  });
});
