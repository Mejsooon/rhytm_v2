import { describe, expect, it } from "vitest";

import type { Project, SeriesDay } from "./model";
import { leaveQuestion, milestoneStarts, newProjectChange, projectChange, type ProjectInput } from "./project-change";
import { TODAY, makeProject, makeTasks } from "./test-data";

const NOW = { today: TODAY, nowMin: 980, timezone: "Europe/Warsaw", weekStart: "mon" as const };
const DUE = "2026-12-15";
const SERIES = { blockId: "s1", days: [2, 4], startMin: 1140, durationMin: 90, until: DUE, ended: false, firstDay: "2026-11-03" };
const PLAN = { days: [2, 4], startMin: 1140 };
const MILESTONES = [
  { id: "m1", name: "Makiety Data Design", from: "2026-11-01", to: "2026-11-24" },
  { id: "m2", name: "Komponenty w kodzie", from: "2026-11-25", to: "2026-12-05" },
];
const active = (o: Partial<Project> = {}) => makeProject({ title: "rhytm v3", start: "2026-11-01", due: DUE, series: SERIES, plan: PLAN, milestones: MILESTONES, ...o });
const onHold = (o: Partial<Project> = {}) => active({ status: "hold", series: null, plan: PLAN, ...o });
const seriesDay = (o: Partial<SeriesDay>): SeriesDay => ({ blockId: "s1", day: "2026-11-24", date: o.day ?? "2026-11-24", settled: false, foreign: 0, ...o });
const values = (p: Project, o: Partial<ProjectInput> = {}): ProjectInput => ({
  title: p.title, areaId: p.areaId, status: p.status, start: p.start, due: p.due, repo: p.repo, description: p.description, planHours: p.planHours,
  series: p.series ? { days: p.series.days, startMin: p.series.startMin } : p.status === "wip" ? null : p.plan, milestones: p.milestones, ...o,
});
const edit = (p: Project, o: Partial<ProjectInput> = {}, leave?: { closeOpen: boolean; removeCalendar: boolean }) =>
  projectChange(p, { kind: "edit", values: values(p, o), leave }, NOW);
const changeStatus = (p: Project, to: Project["status"], leave?: { closeOpen: boolean; removeCalendar: boolean }) => projectChange(p, { kind: "status", to, leave }, NOW);

const NEW_SERIES = { op: "series", start_local: "2026-11-17T19:00", duration_min: 90, days: [2, 4], until: DUE, timezone: "Europe/Warsaw", skip: [], from: null };
const END = { op: "end", now: "2026-11-17T16:20", origins: ["series", "project"], keep_foreign: true };
const END_SERIES = { ...END, origins: ["series"], keep_foreign: false };

describe("entering \"W toku\"", () => {
  it("resumes the series until the due date and counts the pace from today", () => {
    expect(changeStatus(onHold(), "wip")).toEqual({
      change: { project: { status: "wip", finished_on: null, resumed_on: TODAY }, blocks: [NEW_SERIES], log: ["stan → w toku"] },
      lostTasks: 0,
      notice: null,
    });
  });

  it("a start in the future moves to today, an old one is not touched", () => {
    const planned = onHold({ status: "plan", start: "2027-01-05", due: "2027-02-15", plan: null });
    expect(changeStatus(planned, "wip").change).toMatchObject({ project: { start_on: TODAY }, blocks: [], log: ["start projektu → 17.11", "stan → w toku"] });
    expect(changeStatus(onHold(), "wip").change.project).not.toHaveProperty("start_on");
  });

  it("skips days that still have an occurrence of the old series, and does not start on one", () => {
    const seriesDays = [
      seriesDay({ day: "2026-11-17", settled: true }),
      seriesDay({ day: "2026-12-01", foreign: 2 }),
      // moved from Thursday to Tuesday it occupies both days
      seriesDay({ day: "2026-11-26", date: "2026-11-24", foreign: 1 }),
    ];
    const { change, lostTasks } = changeStatus(onHold({ seriesDays }), "wip");
    expect(change.blocks).toEqual([{ ...NEW_SERIES, start_local: "2026-11-19T19:00", skip: ["2026-11-17", "2026-11-24", "2026-11-26", "2026-12-01"] }]);
    expect(lostTasks).toBe(0);
  });

  it("after the due date creates no series and says so; on the last day it still does", () => {
    const after = changeStatus(onHold({ due: "2026-11-16" }), "wip");
    expect(after).toMatchObject({ change: { project: { status: "wip" }, blocks: [] }, notice: "due-passed" });
    expect(changeStatus(onHold({ due: "2026-11-16", plan: null }), "wip").notice).toBeNull();
    expect(changeStatus(onHold({ due: TODAY }), "wip")).toMatchObject({ change: { blocks: [{ until: TODAY }] }, notice: null });
    // today's time has passed, and tomorrow is already after the due date
    expect(changeStatus(onHold({ due: TODAY, plan: { days: [2], startMin: 600 } }), "wip")).toMatchObject({ change: { blocks: [] }, notice: "due-passed" });
  });

  it("without a due date the series has no end", () => {
    expect(changeStatus(onHold({ due: null }), "wip").change.blocks).toEqual([{ ...NEW_SERIES, until: null }]);
  });

  it("restoring a finished project clears the finish date and creates no blocks", () => {
    const finished = active({ status: "done", series: null, plan: null, finishedOn: "2026-11-10" });
    expect(changeStatus(finished, "wip").change).toEqual({ project: { status: "wip", finished_on: null, resumed_on: TODAY }, blocks: [], log: ["stan → w toku"] });
  });

  it("the same status saves nothing", () => {
    expect(changeStatus(active(), "wip")).toEqual({ change: {}, lostTasks: 0, notice: null });
  });
});

describe("leaving, finishing and deleting", () => {
  it("putting on hold and \"Planowany\" end the project's blocks and remember the live series", () => {
    for (const to of ["hold", "plan"] as const) {
      expect(changeStatus(active(), to).change).toEqual({
        project: { status: to, finished_on: null, block_plan: PLAN },
        blocks: [END],
        log: [to === "hold" ? "stan → wstrzymany" : "stan → planowany"],
      });
      // a series deleted in the calendar: the old remembered slot disappears
      expect(changeStatus(active({ series: null, plan: PLAN }), to).change.project).toMatchObject({ block_plan: null });
    }
  });

  it("consent for calendar blocks deletes them together with those that have a foreign task", () => {
    expect(changeStatus(active(), "hold", { closeOpen: false, removeCalendar: true }).change.blocks).toEqual([
      { ...END, origins: ["series", "project", "calendar"], keep_foreign: false },
    ]);
  });

  it("on hold → planned does not touch the blocks left in the calendar", () => {
    expect(changeStatus(onHold(), "plan").change).toEqual({ project: { status: "plan", finished_on: null, block_plan: PLAN }, blocks: [], log: ["stan → planowany"] });
    // a planned project may have task blocks, so putting it on hold frees them
    expect(changeStatus(onHold({ status: "plan" }), "hold").change.blocks).toEqual([END]);
  });

  it("finishing closes tasks only when chosen", () => {
    const p = active({ tasks: [...makeTasks(14, { doneOn: "2026-11-10" }), ...makeTasks(10)] });
    expect(changeStatus(p, "done").change).toEqual({
      project: { status: "done", finished_on: TODAY, block_plan: null },
      blocks: [END],
      log: ["projekt zakończony · 14/24 · pominięto 10"],
    });
    expect(changeStatus(p, "done", { closeOpen: true, removeCalendar: false }).change).toMatchObject({ close_open: true, log: ["projekt zakończony · 24/24"] });
    expect(changeStatus(active(), "done").change.log).toEqual(["projekt zakończony"]);
    // the consent to close tasks does not work outside finishing
    expect(changeStatus(p, "hold", { closeOpen: true, removeCalendar: false }).change).not.toHaveProperty("close_open");
  });

  it("deleting ends the same blocks", () => {
    expect(projectChange(active(), { kind: "delete" }, NOW)).toEqual({ change: { project: { deleted_at: "now" }, blocks: [END] }, lostTasks: 0, notice: null });
    expect(projectChange(active(), { kind: "delete", leave: { closeOpen: false, removeCalendar: true } }, NOW).change.blocks).toMatchObject([{ keep_foreign: false }]);
  });
});

describe("editing the series", () => {
  it("the due date alone moves the end of the series, unless the calendar changed it", () => {
    expect(edit(active(), { due: "2027-01-10" }).change.blocks).toEqual([{ op: "until", block: "s1", until: "2027-01-10" }]);
    expect(edit(active(), { due: null }).change.blocks).toEqual([{ op: "until", block: "s1", until: null }]);
    expect(edit(active({ series: { ...SERIES, until: "2026-12-01" } }), { due: "2027-01-10" }).change.blocks).toEqual([]);
  });

  it("an earlier due date also cuts a series that goes on longer or without an end in the calendar", () => {
    for (const until of ["2027-03-01", null]) {
      const p = active({ series: { ...SERIES, until }, seriesDays: [seriesDay({ day: "2026-12-01", foreign: 2 }), seriesDay({ foreign: 1 })] });
      expect(edit(p, { due: "2026-11-30" })).toMatchObject({ lostTasks: 2, change: { blocks: [{ op: "until", block: "s1", until: "2026-11-30" }] } });
      // the description alone does not shorten it to the due date
      expect(edit(p, { description: "x" }).change.blocks).toEqual([]);
    }
    // ends earlier than the new due date: it stays
    expect(edit(active({ series: { ...SERIES, until: "2026-11-26" } }), { due: "2026-11-30" }).change.blocks).toEqual([]);
  });

  it("a due date before the first block deletes the whole series and says so", () => {
    const p = active({ series: { ...SERIES, firstDay: "2026-12-01" } });
    expect(edit(p, { due: "2026-11-30" })).toMatchObject({ notice: "due-passed", change: { blocks: [{ op: "until", block: "s1", until: "2026-11-30" }] } });
    // the first block still fits, the series is already running or its block is settled ahead of time
    expect(edit(p, { due: "2026-12-01" }).notice).toBeNull();
    expect(edit(active(), { due: "2026-11-18" }).notice).toBeNull();
    expect(edit({ ...p, seriesDays: [seriesDay({ day: "2026-12-01", settled: true })] }, { due: "2026-11-30" }).notice).toBeNull();
  });

  it("an earlier due date counts the foreign tasks that will be lost", () => {
    const p = active({
      seriesDays: [
        seriesDay({ day: "2026-11-24", foreign: 1 }),
        seriesDay({ day: "2026-12-01", foreign: 2 }),
        seriesDay({ day: "2026-12-08", foreign: 4, settled: true }),
        seriesDay({ day: "2026-12-10", foreign: 8, blockId: "earlier" }),
      ],
    });
    expect(edit(p, { due: "2026-11-30" }).lostTasks).toBe(2);
    expect(edit(p, { due: "2027-01-10" }).lostTasks).toBe(0);
  });

  it("other days, time or length create the series anew, with the tasks of the old one", () => {
    const takenOver = { ...NEW_SERIES, from: "s1" };
    expect(edit(active(), { series: { days: [5, 1], startMin: 1140 } }).change.blocks).toEqual([END_SERIES, { ...takenOver, days: [1, 5], start_local: "2026-11-20T19:00" }]);
    expect(edit(active(), { series: { days: [2, 4], startMin: 1200 } }).change.blocks).toEqual([END_SERIES, { ...takenOver, start_local: "2026-11-17T20:00" }]);
    expect(edit(active(), { planHours: 4 }).change.blocks).toEqual([END_SERIES, { ...takenOver, duration_min: 120 }]);
    // together with the due date and a start in the future
    expect(edit(active(), { series: { days: [2, 4], startMin: 1200 }, due: "2027-01-10", start: "2026-12-01" }).change.blocks).toMatchObject([
      END_SERIES,
      { start_local: "2026-12-01T20:00", until: "2027-01-10" },
    ]);
  });

  it("without changes in the series does not touch the blocks, also after changes in the calendar", () => {
    expect(edit(active(), { description: "Nowy opis" }).change.blocks).toEqual([]);
    expect(edit(active({ series: { ...SERIES, startMin: 1200, durationMin: 60 } }), { title: "Inna nazwa" }).change.blocks).toEqual([]);
    expect(edit(active({ series: null }), { planHours: 5 }).change.blocks).toEqual([]);
  });

  it("counts tasks from days that drop out, and does not duplicate settled days", () => {
    const p = active({
      seriesDays: [
        seriesDay({ day: "2026-11-19", settled: true, foreign: 16 }),
        seriesDay({ day: "2026-11-24", foreign: 1 }),
        seriesDay({ day: "2026-11-26", foreign: 2 }),
        // left after putting on hold; the series takes over tasks only from the current one
        seriesDay({ day: "2026-12-01", foreign: 4, blockId: "earlier" }),
      ],
    });
    const { change, lostTasks } = edit(p, { series: { days: [2, 5], startMin: 1140 } });
    expect(lostTasks).toBe(2 + 4);
    expect(change.blocks![1]).toMatchObject({ skip: ["2026-11-19"] });
    // the time alone: all days stay
    expect(edit({ ...p, seriesDays: p.seriesDays.slice(0, 3) }, { series: { days: [2, 4], startMin: 1200 } }).lostTasks).toBe(0);
  });

  it("today's block whose new time has already passed is lost together with its task", () => {
    const p = active({ seriesDays: [seriesDay({ day: TODAY, foreign: 1 })] });
    expect(edit(p, { series: { days: [2, 4], startMin: 900 } })).toMatchObject({ lostTasks: 1, change: { blocks: [END_SERIES, { start_local: "2026-11-19T15:00" }] } });
  });

  it("switching off leaves occurrences with foreign tasks and does not ask", () => {
    const p = active({ seriesDays: [seriesDay({ foreign: 3 })] });
    expect(edit(p, { series: null })).toMatchObject({ lostTasks: 0, change: { blocks: [{ ...END_SERIES, keep_foreign: true }], log: ["stałe bloki wyłączone"] } });
    // Finishing ends the series by itself, so the log does not mention it
    expect(edit(p, { status: "done", series: null }).change.log!.join()).not.toContain("stałe bloki");
  });

  it("a series that came to its end starts anew after the due date moves, without days in the past", () => {
    const endedSeries = (due: string, o: Partial<Project> = {}) => active({ due, series: { ...SERIES, until: due, ended: true }, ...o });
    // the last block was today, due tomorrow
    const endedToday = endedSeries("2026-11-18", { seriesDays: [seriesDay({ day: TODAY, settled: true })] });
    expect(edit(endedToday, { due: "2027-01-10" })).toEqual({
      change: expect.objectContaining({ blocks: [{ ...NEW_SERIES, start_local: "2026-11-19T19:00", until: "2027-01-10", skip: [TODAY] }], log: ["termin projektu → 10.01"] }),
      lostTasks: 0,
      notice: null,
    });
    const longAgo = endedSeries("2026-11-03");
    expect(edit(longAgo, { due: null }).change.blocks).toEqual([{ ...NEW_SERIES, until: null }]);
    expect(edit(longAgo, { due: "2027-01-10", series: { days: [3], startMin: 1140 } }).change.blocks).toMatchObject([{ op: "series", days: [3], from: null }]);
    // without a change of the due date and series, after switching off and after shortening there is nothing to touch
    expect(edit(longAgo, { description: "Nowy opis" })).toMatchObject({ change: { blocks: [], log: ["zapisano dane projektu"] }, notice: null });
    expect(edit(longAgo, { series: null, due: "2027-01-10" }).change.blocks).toEqual([]);
    expect(edit(endedToday, { due: TODAY })).toMatchObject({ change: { blocks: [] }, notice: null });
  });

  it("putting on hold after the due date remembers the plan", () => {
    const p = active({ due: "2026-11-03", series: { ...SERIES, until: "2026-11-03", ended: true }, future: [{ blockId: "b", day: "2026-11-20", title: "B", taskTitle: null, date: "2026-11-20", startMin: 540, endMin: 600, origin: "calendar", foreign: false }] });
    expect(changeStatus(p, "hold").change.project).toMatchObject({ block_plan: PLAN });
    expect(leaveQuestion(p, "hold")).toMatchObject({ series: false });
  });

  it("for \"W toku\" a remembered plan means \"switched on\": switching on, a change and switching off are saved", () => {
    const plan = (p: Project, o: Partial<ProjectInput>) => edit(p, o).change.project!.block_plan;
    const switchedOff = active({ series: null, plan: null });
    expect(plan(switchedOff, { series: PLAN })).toEqual(PLAN);
    expect(plan(active(), { series: { days: [5, 1], startMin: 600 } })).toEqual({ days: [1, 5], startMin: 600 });
    expect(plan(active(), { series: null })).toBeNull();
    // also when the series came to its end and there is nothing to touch in the calendar
    const after = active({ due: "2026-11-03", series: { ...SERIES, until: "2026-11-03", ended: true } });
    expect(edit(after, { series: null }).change).toMatchObject({ project: { block_plan: null }, blocks: [], log: ["stałe bloki wyłączone"] });
    // resuming with the switch turned off
    expect(plan(onHold(), { status: "wip", series: null })).toBeNull();
    for (const p of [active(), switchedOff, active({ series: null })]) {
      expect(edit(p, { description: "x", due: "2027-01-10" }).change.project).not.toHaveProperty("block_plan");
    }
  });

  it("no room before the due date does not erase the remembered plan", () => {
    const p = active({ due: "2026-11-18" });
    const otherSeries = { days: [5], startMin: 1140 };
    expect(edit(p, { series: otherSeries })).toMatchObject({ notice: "due-passed", change: { project: { block_plan: otherSeries } } });
    expect(changeStatus(onHold({ due: "2026-11-16" }), "wip").change.project).not.toHaveProperty("block_plan");
    expect(newProjectChange({ ...values(p), series: otherSeries }, NOW)).toMatchObject({ notice: "due-passed", change: { project: { block_plan: otherSeries } } });
  });

  it("a series without room before the due date does not get into the log", () => {
    const p = active({ due: "2026-11-18", series: null });
    expect(edit(p, { series: { days: [5], startMin: 1140 } })).toMatchObject({ change: { blocks: [], log: ["zapisano dane projektu"] }, notice: "due-passed" });
  });

  it("switching on midway skips the days left behind", () => {
    const p = active({ series: null, seriesDays: [seriesDay({ foreign: 3 })] });
    expect(edit(p, { series: PLAN })).toMatchObject({ lostTasks: 0, change: { blocks: [{ ...NEW_SERIES, skip: ["2026-11-24"] }] } });
  });

  it("outside \"W toku\" the series is only remembered", () => {
    expect(edit(onHold(), { series: { days: [5, 1], startMin: 600 } }).change).toMatchObject({
      project: { block_plan: { days: [1, 5], startMin: 600 } },
      blocks: [],
      log: ["stałe bloki → pn i pt, 10:00"],
    });
    expect(edit(active(), { status: "hold", series: null }).change).toMatchObject({ project: { block_plan: null }, blocks: [END] });
  });
});

describe("editing the rest", () => {
  it("saves fields and milestones with positions", () => {
    const p = active();
    const { change } = edit(p, { areaId: "a2", repo: "r", description: "o", milestones: [{ id: null, name: "Telefon i wydanie", from: "2026-12-06", to: DUE }, MILESTONES[0]] });
    expect(change.project).toEqual({ title: "rhytm v3", area_id: "a2", start_on: "2026-11-01", due_on: DUE, repo: "r", description: "o", plan_hours: 3 });
    expect(change.milestones).toEqual([
      { id: null, name: "Telefon i wydanie", start_on: "2026-12-06", end_on: DUE, position: 0 },
      { id: "m1", name: "Makiety Data Design", start_on: "2026-11-01", end_on: "2026-11-24", position: 1 },
    ]);
  });

  it("the hours plan applies from the start of the week, earlier ones stay", () => {
    const p = active({ planHistory: [{ from: "2026-11-02", h: 8 }, { from: "2026-11-16", h: 3 }] });
    expect(edit(p, { planHours: 5 }).change.project!.plan_history).toEqual([{ from: "2026-11-02", h: 8 }, { from: "2026-11-16", h: 5 }]);
    expect(projectChange(p, { kind: "edit", values: values(p, { planHours: 5 }) }, { ...NOW, weekStart: "sun" }).change.project!.plan_history).toEqual([
      { from: "2026-11-02", h: 8 },
      { from: "2026-11-15", h: 5 },
    ]);
  });

  it("the status in the dialog works as in the menu, but does not move the entered start", () => {
    const p = onHold({ start: "2026-12-01" });
    expect(edit(p, { status: "wip" }).change).toMatchObject({
      project: { status: "wip", resumed_on: TODAY, start_on: "2026-12-01" },
      blocks: [{ ...NEW_SERIES, start_local: "2026-12-01T19:00" }],
    });
    const withTask = active({ tasks: makeTasks(1) });
    expect(edit(withTask, { status: "done", due: "2026-12-20" }, { closeOpen: true, removeCalendar: false }).change).toMatchObject({
      project: { status: "done", finished_on: TODAY, block_plan: null },
      close_open: true,
      blocks: [END],
      log: ["termin projektu → 20.12", "projekt zakończony · 1/1"],
    });
    // saving a finished project does not change the finish date
    expect(edit(active({ status: "done", series: null, finishedOn: "2026-11-10" }), { description: "x" }).change.project).not.toHaveProperty("finished_on");
  });

  it("the log has the texts from the mockup, in the order of events", () => {
    const { change } = edit(active(), {
      title: "rhytm v4", start: "2026-11-03", due: null, planHours: 8, status: "hold", series: { days: [3], startMin: 1200 },
      milestones: [{ ...MILESTONES[1], to: "2026-12-10" }, { id: null, name: "Telefon", from: "2026-12-11", to: DUE }],
    });
    expect(change.log).toEqual([
      "termin projektu → brak",
      "start projektu → 03.11",
      "nazwa → rhytm v4",
      "stan → wstrzymany",
      "plan czasu → 8 h/tydz.",
      "stałe bloki → śr, 20:00",
      "nowy kamień: Telefon",
      "usunięto kamień: Makiety Data Design",
      "kamień Komponenty → 25.11–10.12",
    ]);
    expect(edit(active(), { description: "Nowy opis" }).change.log).toEqual(["zapisano dane projektu"]);
    // milestones with the same first word have full names in the log
    const stages = MILESTONES.map((m, i) => ({ ...m, name: `Etap ${i + 1}` }));
    expect(edit(active({ milestones: stages }), { milestones: [stages[0], { ...stages[1], to: "2026-12-10" }] }).change.log).toEqual(["kamień Etap 2 → 25.11–10.12"]);
  });
});

describe("the question before leaving", () => {
  const block = (origin: "series" | "project" | "calendar", foreign = false) => ({ blockId: "b", day: "2026-11-20", title: "B", taskTitle: null, date: "2026-11-20", startMin: 540, endMin: 600, origin, foreign });

  it("does not ask when there is nothing to ask about", () => {
    const p = active({ future: [block("series"), block("project")], tasks: makeTasks(2) });
    expect(leaveQuestion({ ...p, tasks: makeTasks(2, { doneOn: TODAY }) }, "done")).toBeNull();
    // open tasks count only when finishing
    for (const to of ["hold", "plan", "delete"] as const) expect(leaveQuestion(p, to)).toBeNull();
    expect(leaveQuestion(p, "done")).toEqual({ open: 2, calendar: 0, own: 1, series: true });
  });

  it("an occurrence with a foreign task counts as a calendar block", () => {
    const p = active({ future: [block("series", true), block("project", true), block("project"), block("calendar"), block("calendar", true)], series: null });
    expect(leaveQuestion(p, "hold")).toEqual({ open: 0, calendar: 4, own: 1, series: false });
  });

  it("does not ask again about blocks left when putting on hold", () => {
    const p = onHold({ future: [block("calendar")] });
    expect(leaveQuestion(p, "plan")).toBeNull();
    expect(leaveQuestion(p, "delete")).toMatchObject({ calendar: 1 });
  });
});

describe("new project", () => {
  const addProject = (o: Partial<ProjectInput> = {}) => newProjectChange({ ...values(active()), milestones: [{ ...MILESTONES[0], id: null, name: "Start" }], ...o }, NOW);

  it("\"W toku\" gets the series at once, a planned one remembers it", () => {
    expect(addProject()).toEqual({ notice: null, change: {
      project: {
        title: "rhytm v3", area_id: "Własne", start_on: "2026-11-01", due_on: DUE, repo: "", description: "", plan_hours: 3,
        status: "wip", plan_history: [{ from: "2026-11-16", h: 3 }], resumed_on: TODAY, block_plan: PLAN,
      },
      milestones: [{ id: null, name: "Start", start_on: "2026-11-01", end_on: "2026-11-24", position: 0 }],
      blocks: [NEW_SERIES],
    } });
    expect(addProject({ start: "2026-11-24" }).change.blocks).toEqual([{ ...NEW_SERIES, start_local: "2026-11-24T19:00" }]);
    expect(addProject({ status: "plan", due: TODAY, series: { days: [3], startMin: 1140 } })).toMatchObject({ change: { project: { block_plan: { days: [3] } }, blocks: [] }, notice: null });
    expect(addProject({ series: null })).toMatchObject({ change: { blocks: [] }, notice: null });
    expect(addProject({ due: TODAY, series: { days: [3], startMin: 1140 } })).toMatchObject({ change: { blocks: [] }, notice: "due-passed" });
  });
});

describe("milestone starts", () => {
  const starts = (ends: string[], start: string | null) => milestoneStarts(ends.map((to, i) => ({ name: `K${i}`, to })), start).map((m) => [m.from, m.to]);

  it("the day after the previous one, the first from the start", () => {
    expect(starts(["2026-12-08", "2027-01-12"], "2026-11-24")).toEqual([["2026-11-24", "2026-12-08"], ["2026-12-09", "2027-01-12"]]);
  });

  it("never starts after its own end", () => {
    expect(starts(["2026-12-08", "2026-12-01", "2026-12-20"], "2026-12-10")).toEqual([["2026-12-08", "2026-12-08"], ["2026-12-01", "2026-12-01"], ["2026-12-02", "2026-12-20"]]);
    expect(starts(["2026-12-08"], null)).toEqual([["2026-12-08", "2026-12-08"]]);
  });
});
