import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { ensureProjects } = vi.hoisted(() => ({ ensureProjects: vi.fn() }));
vi.mock("./ensure-projects", () => ({ ensureProjects }));

import { loadProjectCount, loadProjectOptions, loadProjects } from "./load-projects";
import { projectChange } from "./project-change";

// Tuesday, 13:00 in Warsaw; the week starts on Monday 16.11
const TODAY = "2026-11-17";
const P = "a1000000-0000-4000-8000-000000000001";
const PLAN = { days: [2, 4], startMin: 1140 };
const OTHER = "a1000000-0000-4000-8000-000000000002";

const projectRow = (o = {}) => ({
  id: P, title: "rhytm", area_id: "own", status: "wip", start_on: null, due_on: "2026-12-15", finished_on: null, resumed_on: null, repo: "", description: "",
  plan_hours: 8, plan_history: [{ from: "2026-11-02", h: 8 }], block_plan: null, color: 2, updated_at: "2026-11-16T10:00:00.123456+00:00", project_milestones: [], ...o,
});
const row = projectRow;
const makeTask = (id: string, o = {}) => ({
  id, project_id: P, milestone_id: null, title: `Zadanie ${id}`, status: "todo", priority: "mid", due_on: null, done_on: null, note: "", updated_at: "2026-11-16T10:00:00+00:00", ...o,
});
const oneOff = (id: string, start: string, o = {}) => ({ id, title: "rhytm", category_id: null, start_local: `${start}:00`, duration_min: 120, recurrence: null as object | null, note: null, remind: true, ...o });
// Tuesdays and Thursdays at 19:00, until the project due date
const seriesBlock = (id = "s", rec = {}, o = {}) => oneOff(id, "2026-11-03T19:00", { recurrence: { freq: "custom", byWeekday: [2, 4], until: "2026-12-15", ...rec }, ...o });
const onList = (id: string, block_id: string, occurrence_date: string, project_task_id: string | null = null) => ({
  id, block_id, occurrence_date, project_task_id, title: id, done: false, done_at: null, due_date: occurrence_date, position: 0,
});
const decision = (block_id: string, occurrence_date: string, status = "done") => ({ block_id, occurrence_date, status });
const cancelled = (block_id: string, occurrence_date: string) => ({ block_id, occurrence_date, kind: "cancelled", new_start_local: null, new_duration_min: null, new_title: null });
const moved = (block_id: string, occurrence_date: string, start: string) => ({ ...cancelled(block_id, occurrence_date), kind: "modified", new_start_local: `${start}:00` });

let tables: Record<string, ReturnType<typeof fakeTable>>;
const supabase = { from: (t: string) => tables[t] } as never;
const seed = (table: string, ...data: object[]) => (tables[table] = fakeTable({ data }));
// First read: from the start of the window; second: under the original date of moved occurrences
const twoReads = (table: string, inWindow: object[], beforeWindow: object[]) => {
  const reads = [inWindow, beforeWindow].map((data) => fakeTable({ data }));
  Object.defineProperty(tables, table, { get: () => reads.shift() });
};
const blocks = (...pairs: [origin: string, block: object][]) => seed("project_blocks", ...pairs.map(([origin, blocks]) => ({ project_id: P, origin, blocks })));
const loadProject = async (id?: string) => (await loadProjects(supabase, "u1", id)).projects[0];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-11-17T12:00:00Z"), toFake: ["Date"] });
  ensureProjects.mockReset().mockResolvedValue(true);
  tables = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw", week_start: "mon", clock: "24", block_status_since: "2026-11-01" } }),
    project_log: fakeTable({ data: [], count: 0 }),
  };
  seed("project_areas", { id: "studia", name: "Studia" }, { id: "own", name: "Własne" });
  seed("projects", row());
  for (const t of ["project_tasks", "project_blocks", "block_exceptions", "block_statuses", "tasks", "blocks"]) seed(t);
});
afterEach(() => vi.useRealTimers());

describe("loadProjects: project", () => {
  it("puts together the profile, areas and a project with milestones and tasks; updatedAt to the microsecond", async () => {
    seed("projects", row({ block_plan: { days: [2], startMin: 600 }, project_milestones: [{ id: "m", name: "Makiety", start_on: "2026-11-01", end_on: "2026-11-24" }] }));
    seed("project_tasks", makeTask("a", { milestone_id: "m", status: "done", done_on: "2026-11-16", priority: "hi" }));
    const d = await loadProjects(supabase, "u1");
    expect(d).toMatchObject({ today: TODAY, nowMin: 780, clock: "24", weekStart: "mon", lastAreaId: "own" });
    expect(d.areas.map((a) => a.name)).toEqual(["Studia", "Własne"]);
    expect(d.projects[0]).toMatchObject({
      title: "rhytm", due: "2026-12-15", planHours: 8, color: 2, plan: { days: [2], startMin: 600 }, series: null, updatedAt: "2026-11-16T10:00:00.123456+00:00",
      milestones: [{ id: "m", name: "Makiety", from: "2026-11-01", to: "2026-11-24" }],
      tasks: [{ id: "a", milestoneId: "m", status: "done", doneOn: "2026-11-16", priority: "hi", block: null }],
      weeks: [{ from: "2026-11-16", done: 0 }], log: [],
    });
    expect(tables.project_tasks.is).toHaveBeenCalledWith("deleted_at", null);
  });

  it("all 1500 tasks get in", async () => {
    const all = Array.from({ length: 1500 }, (_, i) => makeTask(`z${i}`));
    tables.project_tasks = fakeTable({ pages: [all.slice(0, 1000), all.slice(1000)] });
    expect((await loadProject()).tasks).toHaveLength(1500);
  });

  it("project page: 6 weeks, the newest log entries and the count of all of them", async () => {
    tables.project_log = fakeTable({ data: [{ day: TODAY, text: "newer" }, { day: TODAY, text: "older" }], count: 1200 });
    const p = await loadProject(P);
    expect([p.weeks.length, p.weeks[0].from, p.weeks[5].from]).toEqual([6, "2026-10-12", "2026-11-16"]);
    expect([p.log.map((l) => l.text), p.logCount]).toEqual([["newer", "older"], 1200]);
    expect(tables.projects.eq).toHaveBeenCalledWith("id", P);
  });

  it("a missing project and an address that is not an id give an empty list", async () => {
    seed("projects");
    expect((await loadProjects(supabase, "u1", P)).projects).toEqual([]);
    expect((await loadProjects(supabase, "u1", "abc")).projects).toEqual([]);
  });

  it("a module that is not set up and a read error throw", async () => {
    tables.tasks = fakeTable({ error: { message: "x" } });
    await expect(loadProject()).rejects.toThrow("x");
    ensureProjects.mockResolvedValue(false);
    await expect(loadProject()).rejects.toThrow();
    await expect(loadProjectCount(supabase, "u1")).rejects.toThrow();
  });
});

describe("loadProjects: time", () => {
  it("counts done and partial blocks at full length, not planned and skipped ones; also in a finished project", async () => {
    seed("projects", row({ status: "done", finished_on: TODAY }));
    blocks(["calendar", oneOff("a", "2026-11-16T08:00")], ["project", oneOff("b", "2026-11-17T09:00")], ["project", oneOff("c", "2026-11-17T11:00")], ["project", oneOff("d", "2026-11-18T09:00")]);
    seed("block_statuses", decision("a", "2026-11-16"), decision("b", TODAY, "partial"), decision("c", TODAY, "missed"));
    const p = await loadProject();
    expect(p.weeks).toEqual([{ from: "2026-11-16", done: 240 }]);
    expect(p.doneWeek.map((b) => [b.date, b.startMin, b.endMin])).toEqual([["2026-11-16", 480, 600], [TODAY, 540, 660]]);
  });

  it("a block moved to another day counts under the new date, also from a day before the window", async () => {
    blocks(["series", seriesBlock()]);
    seed("block_exceptions", moved("s", "2026-11-05", "2026-11-16T10:00"));
    twoReads("block_statuses", [], [decision("s", "2026-11-05")]);
    expect((await loadProject()).doneWeek).toEqual([{ key: "s:2026-11-05", title: "rhytm", date: "2026-11-16", startMin: 600, endMin: 720 }]);
  });

  it.each([
    ["mon", "2026-10-26", 60, "2026-11-02", 120],
    ["sun", "2026-10-25", 0, "2026-11-01", 180],
  ])("Sunday and Monday of an older week, week starting on %s", async (week_start, t1, min1, t2, min2) => {
    tables.profiles = fakeTable({ single: { timezone: "Europe/Warsaw", week_start, clock: "24", block_status_since: "2026-10-01" } });
    blocks(["project", oneOff("nd", "2026-11-01T10:00", { duration_min: 60 })], ["project", oneOff("pn", "2026-11-02T10:00")]);
    seed("block_statuses", decision("nd", "2026-11-01"), decision("pn", "2026-11-02"));
    const { weeks } = await loadProject(P);
    expect(weeks.filter((w) => w.from === t1 || w.from === t2)).toEqual([{ from: t1, done: min1 }, { from: t2, done: min2 }]);
    expect(weeks.reduce((sum, w) => sum + w.done, 0)).toBe(180);
  });
});

describe("loadProjects: future blocks", () => {
  it("series 28 days ahead, one-off blocks without a limit; without started, settled and cancelled ones", async () => {
    seed("projects", row({ due_on: null }));
    blocks(["series", seriesBlock("s", { until: undefined })], ["project", oneOff("far", "2027-06-01T10:00")], ["calendar", oneOff("ongoing", "2026-11-17T12:30")]);
    seed("block_exceptions", cancelled("s", "2026-11-19"));
    seed("block_statuses", decision("s", "2026-11-24"));
    const { future } = await loadProject();
    expect(future.map((b) => b.date)).toEqual([TODAY, "2026-11-26", "2026-12-01", "2026-12-03", "2026-12-08", "2026-12-10", "2026-12-15", "2027-06-01"]);
    expect(future[0]).toEqual({ blockId: "s", day: TODAY, title: "rhytm", taskTitle: null, date: TODAY, startMin: 1140, endMin: 1260, origin: "series", foreign: false });
  });

  it("a project task gives the title, a task from outside the project gives foreign", async () => {
    seed("project_tasks", makeTask("a"));
    blocks(["project", oneOff("b", "2026-11-18T09:00")]);
    seed("tasks", onList("foreign", "b", "2026-11-18"), onList("w", "b", "2026-11-18", "a"));
    expect((await loadProject()).future[0]).toMatchObject({ taskTitle: "Zadanie a", foreign: true });
  });
});

describe("loadProjects: task block", () => {
  beforeEach(() => void seed("project_tasks", makeTask("a")));

  it("own only in a one-off project block without other tasks", async () => {
    const loadTaskBlock = async (origin: string, b: object, ...others: object[]) => {
      blocks([origin, b]);
      seed("tasks", onList("w", "b", "2026-11-19", "a"), ...others);
      return (await loadProject()).tasks[0].block;
    };
    const oneOffBlock = oneOff("b", "2026-11-19T09:00");
    expect(await loadTaskBlock("project", oneOffBlock)).toEqual({ blockId: "b", rowId: "w", date: "2026-11-19", startMin: 540, endMin: 660, own: true });
    expect((await loadTaskBlock("project", oneOffBlock, onList("foreign", "b", "2026-11-19")))?.own).toBe(false);
    expect((await loadTaskBlock("project", oneOffBlock, onList("second", "b", "2026-11-19", "b")))?.own).toBe(false);
    expect((await loadTaskBlock("calendar", oneOffBlock))?.own).toBe(false);
    expect((await loadTaskBlock("series", seriesBlock("b")))?.own).toBe(false);
  });

  it("the nearest future occurrence, also further than 28 days and in a block pinned to another project; not past ones", async () => {
    blocks(["project", oneOff("past", "2026-11-16T09:00")], ["calendar", seriesBlock("s", { until: undefined })]);
    seed("tasks", onList("w1", "past", "2026-11-16", "a"));
    expect((await loadProject(P)).tasks[0].block).toBeNull();
    seed("tasks", onList("w1", "past", "2026-11-16", "a"), onList("w2", "s", "2027-01-19", "a"));
    expect((await loadProject(P)).tasks[0].block).toMatchObject({ rowId: "w2", date: "2027-01-19" });
    seed("blocks", oneOff("foreign", "2026-11-20T09:00"));
    seed("tasks", onList("w2", "s", "2027-01-19", "a"), onList("w3", "foreign", "2026-11-20", "a"));
    const { block, future } = (await loadProject(P)).tasks[0];
    expect(block).toMatchObject({ rowId: "w3", date: "2026-11-20", own: false });
    // All future ones from the nearest: deleting a task frees each of them
    expect(future.map((b) => b.rowId)).toEqual(["w3", "w2"]);
  });
});

describe("loadProjects: series", () => {
  const loadSeries = async () => (await loadProject()).series;
  // For "W toku" a remembered plan means "switched on"
  const row = (o = {}) => projectRow({ block_plan: PLAN, ...o });
  beforeEach(() => void seed("projects", row()));
  const foreignTasks = (...days: string[]) => seed("tasks", ...days.map((d) => onList(`foreign-${d}`, "s", d)));

  it("from the calendar, together with changes made there; deleted there or outside \"W toku\" → null", async () => {
    expect(await loadSeries()).toBeNull();
    blocks(["series", seriesBlock("s", {}, { start_local: "2026-11-03T18:00:00", duration_min: 90 })], ["calendar", seriesBlock("manual", {}, { start_local: "2026-11-10T08:00:00" })]);
    expect(await loadSeries()).toEqual({ blockId: "s", days: [2, 4], startMin: 1080, durationMin: 90, until: "2026-12-15", ended: false, firstDay: "2026-11-03" });
    seed("projects", row({ status: "hold" }));
    expect(await loadSeries()).toBeNull();
  });

  it("several alive → the newest; a series that is yet to start is alive too", async () => {
    blocks(["series", seriesBlock("old")], ["series", seriesBlock("new", {}, { start_local: "2026-12-01T19:00:00" })]);
    expect((await loadSeries())?.blockId).toBe("new");
  });

  it("reached the project due date → ended; ending at another time → null; an alive one wins", async () => {
    seed("projects", row({ due_on: "2026-11-13" }));
    blocks(["series", seriesBlock("s", { until: "2026-11-13" })]);
    expect(await loadSeries()).toMatchObject({ blockId: "s", until: "2026-11-13", ended: true });
    // The last occurrence moved to a later day changes nothing
    seed("block_exceptions", moved("s", "2026-11-12", "2026-11-20T10:00"));
    expect((await loadSeries())?.ended).toBe(true);
    blocks(["series", seriesBlock("s", { until: "2026-11-13" })], ["series", seriesBlock("alive", {}, { start_local: "2026-10-01T19:00:00" })]);
    expect(await loadSeries()).toMatchObject({ blockId: "alive", ended: false });
    blocks(["series", seriesBlock("s", { until: "2026-11-11" })]);
    expect(await loadSeries()).toBeNull();
    // The due date is still ahead, but the last block is over
    seed("projects", row({ due_on: "2026-11-18" }));
    seed("block_exceptions");
    seed("block_statuses", decision("s", TODAY));
    blocks(["series", seriesBlock("s", { until: "2026-11-18" })]);
    expect((await loadSeries())?.ended).toBe(true);
  });

  it("a switch turned off stays off although an occurrence with a foreign task remains, and a later due date does not bring the series back", async () => {
    // After switching off a few days ago: the last day stays because of a foreign task, the rest was cancelled
    seed("projects", row({ due_on: "2026-11-19", block_plan: null }));
    blocks(["series", seriesBlock("s", { until: "2026-11-19" })]);
    seed("block_exceptions", cancelled("s", TODAY));
    foreignTasks("2026-11-19");
    const { projects: [p], ...t } = await loadProjects(supabase, "u1");
    expect(p.series).toBeNull();
    expect(projectChange(p, { kind: "edit", values: { ...p, series: null, due: "2027-01-10" } }, t).change.blocks).toEqual([]);
    // The same when the foreign task was deleted in the calendar
    seed("tasks");
    expect(await loadSeries()).toBeNull();
  });

  it("a series until the due date with only cancelled days left is alive, and a later due date extends it", async () => {
    seed("projects", row({ due_on: "2026-11-19", block_plan: PLAN }));
    blocks(["series", seriesBlock("s", { until: "2026-11-19" })]);
    seed("block_exceptions", cancelled("s", TODAY), cancelled("s", "2026-11-19"));
    const { projects: [p], ...t } = await loadProjects(supabase, "u1");
    expect(p.series).toMatchObject({ blockId: "s", ended: false });
    expect(projectChange(p, { kind: "edit", values: { ...p, due: "2027-01-10" } }, t).change.blocks).toEqual([{ op: "until", block: "s", until: "2027-01-10" }]);
  });

  it("an alive series with only foreign tasks stays alive, also when shortened in the calendar", async () => {
    blocks(["series", seriesBlock("s", { until: "2026-11-19" })]);
    foreignTasks(TODAY, "2026-11-19");
    expect(await loadSeries()).toMatchObject({ blockId: "s", ended: false });
  });
});

describe("loadProjects: seriesDays", () => {
  it("settled, started and with a foreign task, without a day limit, from every series and in every project status", async () => {
    seed("projects", row({ status: "hold" }));
    blocks(["series", seriesBlock("s", { until: undefined })], ["series", seriesBlock("earlier", { until: "2026-11-12" })], ["calendar", seriesBlock("k", { until: undefined })]);
    twoReads("block_statuses", [decision("s", "2026-11-19")], []);
    seed("block_exceptions", moved("earlier", "2026-11-12", "2026-11-20T10:00"), moved("s", "2026-11-26", "2026-11-17T08:00"), cancelled("s", "2026-12-01"));
    twoReads(
      "tasks",
      [
        onList("o1", "s", "2027-01-19"), onList("o2", "s", "2027-01-19"), onList("own", "s", "2027-01-21", "a"), onList("cancelled", "s", "2026-12-01"),
        onList("past", "s", "2026-11-16"), onList("calendar", "k", "2026-11-24"),
      ],
      [onList("o3", "earlier", "2026-11-12")],
    );
    expect((await loadProject()).seriesDays).toEqual([
      { blockId: "s", day: "2026-11-19", date: "2026-11-19", settled: true, foreign: 0 },
      { blockId: "s", day: "2026-11-26", date: TODAY, settled: true, foreign: 0 },
      { blockId: "s", day: "2027-01-19", date: "2027-01-19", settled: false, foreign: 2 },
      { blockId: "earlier", day: "2026-11-12", date: "2026-11-20", settled: false, foreign: 1 },
    ]);
  });

  it("today's occurrence gets in once it has started", async () => {
    blocks(["series", seriesBlock("s", {}, { start_local: "2026-11-03T13:00:00" })]);
    expect((await loadProject()).seriesDays).toEqual([{ blockId: "s", day: TODAY, date: TODAY, settled: true, foreign: 0 }]);
    blocks(["series", seriesBlock("s", {}, { start_local: "2026-11-03T13:01:00" })]);
    expect((await loadProject()).seriesDays).toEqual([]);
  });
});

describe("loadProjectCount and loadProjectOptions", () => {
  it("the count is all live projects, the list: in progress before planned", async () => {
    tables.projects = fakeTable({ count: 8 });
    expect(await loadProjectCount(supabase, "u1")).toBe(8);
    seed("projects", { id: OTHER, title: "Plan", status: "plan", color: 1 }, { id: P, title: "Toku", status: "wip", color: 0 });
    expect((await loadProjectOptions(supabase, "u1")).map((p) => p.title)).toEqual(["Toku", "Plan"]);
    expect(tables.projects.in).toHaveBeenCalledWith("status", ["wip", "plan"]);
  });
});
