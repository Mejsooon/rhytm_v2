import { describe, expect, it } from "vitest";

import type { Readout } from "@/features/learn/model";
import {
  axisPct,
  burndown,
  condition,
  conditionTip,
  currentMilestone,
  deadlines,
  filterAreas,
  milestoneState,
  planFor,
  portfolioReadout,
  projectAxis,
  projectReadout,
  timeline,
  timelineAxis,
  timelineMonths,
  weekTasks,
  type Project,
} from "./model";
import { TODAY, AREAS, PROJECTS, projectsData, makeProject, makeTasks, makeTask } from "./test-data";

const cards = (r: Readout[]) => r.map((x) => `${x.k}: ${[x.v, x.u].filter(Boolean).join(" ")} | ${x.d}${x.dEnd ?? ""} | ${x.sub}`);
const rows = (r: Readout) => r.rows.map((x) => `${x.k}: ${x.v}`);
const p = (id: string) => PROJECTS.find((x) => x.id === id)!;
const conditionOf = (x: Project) => condition(x, TODAY);
const withProject = (id: string, o: Partial<Project>) => projectsData({ projects: PROJECTS.map((x) => (x.id === id ? { ...x, ...o } : x)) });
const emptyProject = makeProject({ title: "Pusty" });

describe("condition", () => {
  it("rhytm v3: on time, forecast 28.11", () => {
    const c = conditionOf(p("v3"));
    expect(c).toEqual({
      key: "ok", label: "Na czas", pace: 6.5, closed: 13, span: 14, from: "2026-11-01", open: 10, done: 14, total: 24,
      forecast: "2026-11-28", slack: 17, evalOn: null,
    });
    expect(conditionTip(c, p("v3"), TODAY)).toBe("Tempo z ostatnich 14 dni: 6,5 zad./tydz. · zostało 10 · prognoza 28.11 · termin 15.12 · zapas 17 dni");
  });

  it("drones: at risk, 11 days short", () => {
    const c = conditionOf(p("dr"));
    expect(c).toMatchObject({ key: "risk", label: "Zagrożony", pace: 1, closed: 2, open: 2, forecast: "2026-12-01", slack: -11 });
    expect(conditionTip(c, p("dr"), TODAY)).toContain("prognoza 01.12 · termin 20.11 · brakuje 11 dni");
  });

  it("a young project: too early, but being past the due date wins", () => {
    const c = conditionOf(p("cl"));
    expect(c).toMatchObject({ key: "new", label: "Za wcześnie", forecast: null, slack: null, evalOn: "2026-11-21" });
    expect(conditionTip(c, p("cl"), TODAY)).toBe("Za mało dni, żeby ocenić tempo. Kondycję policzymy 21.11, 7 dni po starcie. Zostało 5 · termin 10.01.");
    expect(conditionOf({ ...p("cl"), due: "2026-11-16" })).toMatchObject({ key: "late", label: "Po terminie", evalOn: null });
    // on the due date it is not past it yet
    expect(conditionOf({ ...p("cl"), due: TODAY }).key).toBe("new");
  });

  it("window: 7 days are enough for a verdict, 14 at most, today adds up but does not lower it", () => {
    const conditionFrom = (start: string, doneOn: string[] = []) =>
      conditionOf(makeProject({ start, due: "2027-01-31", tasks: [...makeTasks(2), ...doneOn.map((d, i) => makeTask({ id: `d${i}`, doneOn: d }))] }));
    expect(conditionFrom("2026-11-11")).toMatchObject({ key: "new", span: 6 });
    expect(conditionFrom("2026-11-10")).toMatchObject({ key: "risk", span: 7, evalOn: null });
    expect(conditionFrom("2026-10-28").span).toBe(14);
    expect(conditionFrom("2026-10-28", ["2026-11-02", "2026-11-03"]).closed).toBe(1);
    expect(conditionFrom("2026-11-10", ["2026-11-10", TODAY])).toMatchObject({ span: 7, closed: 2, pace: 2, key: "ok" });
    expect(conditionFrom(TODAY, [TODAY])).toMatchObject({ key: "new", span: 1, pace: 7 });
  });

  it("a resume later than the start wins, earlier tasks do not count", () => {
    const x = makeProject({ start: "2026-09-01", resumedOn: "2026-11-12", due: "2026-12-20", tasks: [...makeTasks(3), makeTask({ id: "a", doneOn: "2026-11-11" }), makeTask({ id: "b", doneOn: "2026-11-12" })] });
    expect(conditionOf(x)).toMatchObject({ from: "2026-11-12", closed: 1, key: "new", evalOn: "2026-11-19" });
    expect(conditionTip(conditionOf(x), x, TODAY)).toContain("7 dni po wznowieniu");
    expect(conditionOf({ ...x, start: "2026-11-13" }).from).toBe("2026-11-13");
  });

  it("3 days before the due date is still on time, 2 is not; without a pace there is no forecast", () => {
    // 2 closed and 2 open in 14 days: forecast 01.12
    const x = (due: string) => conditionOf({ ...p("dr"), due });
    expect(x("2026-12-04")).toMatchObject({ key: "ok", slack: 3 });
    expect(x("2026-12-03")).toMatchObject({ key: "risk", slack: 2 });
    const withoutPace = makeProject({ start: "2026-10-01", due: "2026-12-20", tasks: makeTasks(2) });
    expect(conditionOf(withoutPace)).toMatchObject({ key: "risk", pace: 0, forecast: null, slack: null });
    expect(conditionTip(conditionOf(withoutPace), withoutPace, TODAY)).toContain("prognoza brak (tempo 0) · termin 20.12 · bez prognozy");
  });

  it("everything done: ready, also after the due date and in the first week", () => {
    const ready = makeProject({ start: "2026-10-01", due: "2026-11-10", tasks: makeTasks(2, { doneOn: "2026-11-09" }) });
    expect(conditionOf(ready)).toMatchObject({ key: "all", label: "Gotowy", forecast: null });
    expect(conditionOf({ ...ready, start: TODAY, due: "2026-12-31" }).key).toBe("all");
  });

  it("no verdict: on hold, planned, without a due date, without tasks", () => {
    const tip = (x: Project) => [conditionOf(x).key, conditionOf(x).label, conditionTip(conditionOf(x), x, TODAY)];
    expect(tip(p("lr"))).toEqual(["none", "—", "Wstrzymany — kondycji nie liczymy, bloki w Kalendarzu są zwolnione."]);
    expect(tip(p("ns"))).toEqual(["none", "—", "Planowany — kondycję policzymy od startu 05.01."]);
    expect(tip(makeProject({ status: "plan", start: "2026-11-01" }))[2]).toBe("Planowany — kondycję policzymy po „Zacznij teraz”.");
    expect(tip(makeProject({ status: "plan" }))[2]).toBe("Planowany, bez dat — dodaj start i termin.");
    expect(tip(emptyProject)[2]).toBe("Bez terminu — dodaj termin, żeby rhytm policzył kondycję.");
    expect(tip(makeProject({ due: "2026-11-01" }))).toEqual(["none", "—", "Brak zadań — dodaj je na stronie projektu, żeby policzyć tempo."]);
  });

  it("finished: with a score when something was skipped; an imported one has no date or tasks", () => {
    const x: Project = { ...p("v3"), status: "done", finishedOn: TODAY };
    expect(conditionOf(x)).toMatchObject({ key: "done", label: "Oddany · 14/24", forecast: null });
    expect(conditionTip(conditionOf(x), x, TODAY)).toBe("Oddany 17.11 · 14/24 zadań zamkniętych, pominięte: 10.");
    expect(conditionOf(p("v2")).label).toBe("Oddany");
    const importedProject = makeProject({ status: "done" });
    expect([conditionOf(importedProject).label, conditionTip(conditionOf(importedProject), importedProject, TODAY)]).toEqual(["Oddany", "Oddany."]);
  });
});

describe("week and plan", () => {
  it("done out of planned, together with overdue ones", () => {
    expect(["v3", "dr", "fb", "cl"].map((id) => weekTasks(p(id), TODAY, "mon"))).toEqual([
      { done: 1, planned: 3 }, { done: 1, planned: 3 }, { done: 2, planned: 3 }, { done: 0, planned: 0 },
    ]);
  });

  it("starting on Sunday the week is 15–21.11", () => {
    const x = makeProject({ tasks: [makeTask({ id: "a", doneOn: "2026-11-15" }), makeTask({ id: "b", due: "2026-11-22" }), makeTask({ id: "c", due: "2026-11-21" })] });
    expect(weekTasks(x, TODAY, "sun")).toEqual({ done: 1, planned: 2 });
    expect(weekTasks(x, TODAY, "mon")).toEqual({ done: 0, planned: 2 });
  });

  it("the plan from the week in which it applied", () => {
    const x = makeProject({ planHours: 8, planHistory: [{ from: "2026-10-19", h: 4 }, { from: "2026-11-09", h: 8 }] });
    expect(["2026-10-12", "2026-10-19", "2026-11-02", "2026-11-09", "2026-11-16"].map((conditionFrom) => planFor(x, conditionFrom))).toEqual([null, 240, 240, 480, 480]);
  });
});

describe("milestones", () => {
  const milestone = (id: string, from: string, to: string) => ({ id, name: id, from, to });

  it("the current one skips finished and empty past ones", () => {
    expect(currentMilestone(p("v3"), TODAY)?.id).toBe("m1");
    const x = makeProject({
      milestones: [milestone("finished", "2026-10-01", "2026-10-10"), milestone("empty", "2026-10-11", "2026-10-20"), milestone("now", "2026-10-21", "2026-11-30")],
      tasks: [makeTask({ milestoneId: "finished", doneOn: "2026-10-09" })],
    });
    expect(currentMilestone(x, TODAY)?.id).toBe("now");
    // an overdue one with an open task is still the current one
    expect(currentMilestone({ ...x, tasks: [makeTask({ milestoneId: "empty" })] }, TODAY)?.id).toBe("empty");
    // one done before its end is skipped too, an empty and unfinished one is not
    const before = { ...x, milestones: [milestone("zrobiony", "2026-11-01", "2026-11-30"), milestone("next", "2026-12-01", "2026-12-10")], tasks: [makeTask({ milestoneId: "zrobiony", doneOn: TODAY })] };
    expect(currentMilestone(before, TODAY)?.id).toBe("next");
    expect(currentMilestone(emptyProject, TODAY)).toBeNull();
  });

  it("states as in the mockup, \"niepełny\" in a finished project", () => {
    const states = (x: Project) => x.milestones.map((m) => milestoneState(x, m, TODAY));
    expect(states(p("v3"))).toEqual([
      { done: 6, total: 8, label: "w toku" }, { done: 6, total: 9, label: "zaczęty" }, { done: 2, total: 7, label: "planowany" },
    ]);
    expect(states({ ...p("v3"), status: "done" }).map((s) => s.label)).toEqual(["niepełny", "niepełny", "niepełny"]);
    const x = makeProject({ milestones: [milestone("a", "2026-11-01", "2026-11-16"), milestone("b", "2026-11-17", "2026-11-17")], tasks: [makeTask({ milestoneId: "b", doneOn: TODAY })] });
    expect(states(x).map((s) => s.label)).toEqual(["po terminie", "zrobiony"]);
  });

  it("project axis: a milestone after the due date extends it, without dates there is none", () => {
    expect(projectAxis(p("v3"))).toEqual({ from: "2026-11-01", to: "2026-12-15" });
    expect(projectAxis({ ...p("v3"), due: "2026-12-01" })).toEqual({ from: "2026-11-01", to: "2026-12-15" });
    expect([projectAxis(emptyProject), projectAxis(makeProject({ start: TODAY })), projectAxis(makeProject({ due: TODAY }))]).toEqual([null, null, null]);
    // due date before the start: there is no axis, unless it reaches a later milestone
    const reversed = makeProject({ start: "2026-11-10", due: "2026-11-09", tasks: makeTasks(1) });
    expect(projectAxis(reversed)).toBeNull();
    expect(projectAxis({ ...reversed, milestones: [milestone("a", "2026-11-01", "2026-11-05")] })).toBeNull();
    expect(projectAxis({ ...reversed, milestones: [milestone("a", "2026-11-11", "2026-11-12")] })).toEqual({ from: "2026-11-10", to: "2026-11-12" });
    expect(projectReadout(reversed, projectsData())[2].sub).toBe("start 10.11");
    expect(JSON.stringify(projectReadout(reversed, projectsData()))).not.toMatch(/NaN|Infinity|null dni/);
    const axis = { from: "2026-11-01", to: "2026-11-10" };
    expect([axisPct(axis, "2026-10-01"), axisPct(axis, "2026-11-01"), axisPct(axis, "2026-11-05", 1), axisPct(axis, "2026-11-10", 1), axisPct(axis, "2026-12-01")]).toEqual([0, 0, 50, 100, 100]);
  });
});

describe("deadlines", () => {
  it("the five nearest as in the mockup", () => {
    expect(deadlines(projectsData()).map((x) => [x.date, x.title, x.sub, x.days, x.projectId])).toEqual([
      ["2026-11-18", "Projekty", "zadanie · rhytm v3 · blok jutro 9:00", 1, "v3"],
      ["2026-11-20", "Projekt z baz danych — drony", "termin projektu · zostały 2 zadania", 3, "dr"],
      ["2026-11-22", "Ustawienia i kosz", "zadanie · rhytm v3 · blok pt. 20.11 9:00", 5, "v3"],
      ["2026-11-24", "Makiety Data Design", "kamień · rhytm v3 · 6/8", 7, "v3"],
      ["2026-11-30", "Strona Fanaberia", "termin projektu · zostały 2 zadania", 13, "fb"],
    ]);
  });

  it("only projects in progress, without past and done ones and without repeating the project due date", () => {
    const x = makeProject({
      due: "2026-11-20",
      milestones: [
        { id: "k", name: "Ostatni", from: TODAY, to: "2026-11-20" },
        { id: "z", name: "Zrobiony", from: TODAY, to: "2026-11-19" },
      ],
      tasks: [makeTask({ id: "a", title: "Dziś", due: TODAY }), makeTask({ id: "b", due: "2026-11-16" }), makeTask({ id: "c", milestoneId: "z", due: "2026-11-18", doneOn: TODAY })],
    });
    const titles = (...projects: Project[]) => deadlines(projectsData({ projects })).map((d) => d.title);
    expect(titles(x)).toEqual(["Dziś", "Projekt"]);
    expect(titles({ ...x, status: "plan" }, { ...x, status: "hold" }, { ...x, status: "done" }, emptyProject)).toEqual([]);
  });
});

describe("timeline", () => {
  const row = (o: Partial<Project>) => timeline(projectsData({ projects: [makeProject({ tasks: makeTasks(1), ...o })] }), null)[0];

  it("4 months from the current one", () => {
    expect(timelineAxis(TODAY)).toEqual({ from: "2026-11-01", to: "2027-02-28" });
    expect(timelineMonths(TODAY).map((m) => [m.label, Math.round(m.left)])).toEqual([["lis", 0], ["gru", 25], ["sty 2027", 51], ["lut", 77]]);
  });

  it("order, area and caption from the mockup", () => {
    expect(timeline(projectsData(), null).map((r) => r.project.id)).toEqual(["dr", "fb", "v3", "cl", "ns"]);
    expect(timeline(projectsData(), "Studia").map((r) => r.project.id)).toEqual(["dr"]);
    const v3 = timeline(projectsData(), null)[2];
    expect(v3.tip).toBe("01.11 → 15.12 · 14/24 zadań · prognoza 28.11 · na czas · kamienie: 24.11, 05.12, 15.12");
    expect(v3.bar).toMatchObject({ left: 0, cutStart: false, cutEnd: false });
    expect([v3.fill, v3.milestones.length, v3.over]).toEqual([58, 3, null]);
    expect(timeline(projectsData(), null).map((r) => r.tip.split(" · ").slice(2, 4).join(" · "))).toEqual([
      "prognoza 01.12 · zagrożony", "prognoza 26.11 · na czas", "prognoza 28.11 · na czas", "za wcześnie na ocenę · kamienie: 10.01", "planowany",
    ]);
  });

  it("cuts on both sides and shows the delay", () => {
    const r = row({ start: "2026-09-01", due: "2027-06-30" });
    expect(r.bar).toEqual({ left: 0, width: 100, cutStart: true, cutEnd: true });
    const drones = timeline(projectsData(), "Studia")[0];
    expect(drones.bar).toMatchObject({ left: 0, cutStart: true, cutEnd: false });
    expect(drones.over!.left).toBeCloseTo(drones.bar!.width);
    expect(drones.over!.left + drones.over!.width).toBeCloseTo(drones.forecast!);
    // entirely off the axis: the bar stays within its bounds
    expect(row({ start: "2027-05-01", due: "2027-06-01" }).bar).toMatchObject({ left: 99, width: 1 });
    expect(row({ start: "2026-05-01", due: "2026-06-01" }).bar).toMatchObject({ left: 0, width: 1 });
  });

  it("without dates there is no bar, only the reason", () => {
    expect([row({}), row({ status: "plan" }), row({ due: "2026-12-01" })].map((r) => [r.bar, r.none])).toEqual([
      [null, "bez terminu"], [null, "bez dat · dodaj start i termin"], [null, "bez startu"],
    ]);
    expect(row({}).tip).toBe("Brak dat — nie ma paska na osi.");
  });
});

describe("burndown", () => {
  it("the start, days with a change and today", () => {
    const b = burndown(p("v3"), TODAY)!;
    expect(b.actual.slice(0, 6)).toEqual([["2026-11-01", 24], ["2026-11-02", 23], ["2026-11-03", 22], ["2026-11-04", 21], ["2026-11-05", 20], ["2026-11-06", 18]]);
    expect(b.actual.slice(-2)).toEqual([["2026-11-16", 10], [TODAY, 10]]);
    const x = makeProject({ start: "2026-11-01", due: "2026-12-01", tasks: [...makeTasks(1), ...["2026-10-01", "2026-11-01", TODAY].map((doneOn) => makeTask({ doneOn }))] });
    expect(burndown(x, TODAY)!.actual).toEqual([["2026-11-01", 2], [TODAY, 1]]);
    expect(b.forecastEnd).toBe("2026-11-28");
  });

  it("a finished one ends on its finish day, one that starts later is empty, without dates there is no chart", () => {
    expect(burndown(p("v2"), TODAY)!.actual.at(-1)).toEqual(["2026-11-13", 0]);
    expect(burndown(p("v2"), TODAY)!.forecastEnd).toBeNull();
    expect(burndown(p("ns"), TODAY)).toEqual({ actual: [], forecastEnd: null });
    expect([burndown(emptyProject, TODAY), burndown(makeProject({ start: TODAY }), TODAY), burndown(makeProject({ due: TODAY }), TODAY)]).toEqual([null, null, null]);
  });
});

describe("portfolio readout", () => {
  it("numbers from the mockup", () => {
    const r = portfolioReadout(projectsData());
    expect(cards(r)).toEqual([
      "W toku: 4 z 8 | 2 na czas | 1 planowane · 2 wstrz.",
      "Zagrożone: 1 | Projekt z baz danych — drony · prognoza 01.12 | termin 20.11 · +11 dni",
      "Najbliższy termin: 3 dni | Projekt z baz danych — drony · 20.11 | zostały 2 · zagrożony",
      "Zadania w tygodniu: 4 / 9 | 44% planu tygodnia | zostało 5 do niedzieli",
      "Czas w tygodniu: 4:00 / 16 h | 25% · zostało 12:00 | ",
      "Oddane w 2026: 1 | rhytm v2 · 13.11 | 2/2 zadań",
    ]);
    expect(rows(r[3])).toEqual(["rhytm v3: 1/3", "Projekt z baz danych — drony: 1/3", "Strona Fanaberia: 2/3", "Chainlock: 0/0"]);
    expect(rows(r[4])[0]).toBe("rhytm v3: 2:30/8:00");
    expect(r.map((x) => x.tone)).toEqual([null, "dn", null, null, null, null]);
  });

  it("a week starting on Sunday ends on Saturday; slack under 3 days is not a delay", () => {
    expect(portfolioReadout(projectsData({ weekStart: "sun" }))[3].sub).toContain("do soboty");
    expect(portfolioReadout(withProject("dr", { due: "2026-12-03" }))[1].sub).toBe("termin 03.12 · zapas 2 dni");
  });

  it("an empty account and a project without dates give no NaN", () => {
    expect(cards(portfolioReadout(projectsData({ projects: [] })))).toEqual([
      "W toku: 0 z 0 | 0 na czas | 0 planowane · 0 wstrz.",
      "Zagrożone: 0 | wszystko na czas | ",
      "Najbliższy termin: — | brak terminów | ",
      "Zadania w tygodniu: 0 / 0 | 0% planu tygodnia | zostało 0 do niedzieli",
      "Czas w tygodniu: 0:00 / 0 h | 0% · zostało 0:00 | ",
      "Oddane w 2026: 0 | jeszcze żaden | ",
    ]);
    expect(JSON.stringify(portfolioReadout(projectsData({ projects: [emptyProject] })))).not.toMatch(/NaN|undefined|null dni/);
  });
});

describe("project readout", () => {
  const readoutOf = (x: Project) => projectReadout(x, projectsData());

  it("rhytm v3 as in the mockup", () => {
    const r = readoutOf(p("v3"));
    expect(cards(r)).toEqual([
      "Postęp: 14 / 24 | 58% · 10 otwartych | Makiety 6/8",
      "Kondycja: Na czas | prognoza 28.11 | zapas 17 dni do 15.12",
      "Termin: 15.12 | za 28 dni | start 01.11 · dzień 17 z 45",
      "Tempo: 6,5 zad./tydz. | 13 zadań w 14 dni | potrzeba 2,5/tydz.",
      "Czas w tygodniu: 2:30 / 8 h | 31% · zostało 5:30 | tydz. 16–22.11",
      "Następny blok: 09:00 jutro | rhytm v3 · Projekty | 18.11, 09:00–11:00 · 2 h",
    ]);
    expect(rows(r[1])).toEqual(["Tempo: 6,5 zad./tydz.", "Zostało: 10", "Prognoza: 28.11", "Termin: 15.12", "Zapas: 17 dni"]);
    expect(rows(r[3])).toEqual(["Okres: 03.11–16.11 i dziś", "Zamknięte: 13", "Podzielone przez: 2 tyg."]);
    expect(rows(r[4])).toEqual(["Wykonane: 2:30", "Zaplanowane: 7:00", "Plan: 8:00"]);
    expect(rows(r[5])).toEqual(["Zadanie: Projekty", "Kolejne: pt. 20.11 09:00, sob. 21.11 14:00"]);
  });

  it("young, at risk, ready and finished", () => {
    expect(cards(readoutOf(p("cl"))).slice(1, 4)).toEqual([
      "Kondycja: Za wcześnie | bez oceny | ocena od 21.11",
      "Termin: 10.01 | za 54 dni | start 14.11 · dzień 4 z 58",
      "Tempo: — | za wcześnie | potrzeba 0,6/tydz.",
    ]);
    expect(cards(readoutOf(p("dr")))[1]).toBe("Kondycja: Zagrożony | prognoza 01.12 | spóźnienie 11 dni");
    const ready: Project = { ...p("v3"), tasks: makeTasks(2, { doneOn: "2026-11-16" }) };
    expect(cards(readoutOf(ready))[1]).toBe("Kondycja: Gotowy | wszystko zrobione | można zakończyć");
    const finished = cards(readoutOf({ ...p("v3"), status: "done", finishedOn: TODAY }));
    expect(finished.slice(0, 3)).toEqual([
      "Postęp: 14 / 24 | 58% · 10 pominiętych | Makiety 6/8",
      "Kondycja: Oddany | pominięto 10 zadań | oddany 17.11",
      "Termin: 15.12 | 28 dni przed czasem | start 01.11",
    ]);
  });

  it("without dates, milestones, tasks and blocks: dashes instead of NaN", () => {
    for (const status of ["plan", "wip", "hold", "done"] as const) {
      const r = readoutOf({ ...emptyProject, status });
      expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
      expect([r[0], r[2], r[3], r[5]].map((x) => x.v)).toEqual(["—", "—", "—", "—"]);
    }
    expect(cards(readoutOf(emptyProject))[1]).toBe("Kondycja: — | bez oceny | bez terminu");
  });

  it("under 7 days only \"Za wcześnie\" promises a verdict", () => {
    const pace = (o: Partial<Project>) => readoutOf({ ...p("cl"), ...o })[3];
    expect(rows(pace({}))).toContain("Ocena od: 21.11");
    for (const o of [{ status: "hold" }, { status: "plan" }, { status: "done" }, { tasks: makeTasks(2, { doneOn: TODAY }) }] as Partial<Project>[]) {
      expect(pace(o)).toMatchObject({ v: "—", d: "bez oceny", rows: [] });
    }
    expect(pace({ due: "2026-11-16" })).toMatchObject({ v: "2,3", d: "1 zadanie w 3 dni" });
  });

  it("relative dates and a reached plan", () => {
    expect([TODAY, "2026-11-18", "2026-11-16"].map((due) => readoutOf({ ...p("v3"), due })[2].d)).toEqual(["dziś", "jutro", "1 dzień po terminie"]);
    const full = { ...p("v3"), weeks: [{ from: "2026-11-16", done: 600 }] };
    expect(readoutOf(full)[4]).toMatchObject({ d: "125% · plan osiągnięty", bar: 100 });
  });
});

describe("area filter", () => {
  const areas = ["A", "B", "C", "D", "E", "F", "empty"].map((name) => ({ id: name, name }));
  const d = projectsData({ areas, projects: ["A", "B", "C", "D", "E", "F"].map((areaId) => makeProject({ id: areaId, areaId })) });
  const titles = (selected: string | null) => {
    const { top, rest } = filterAreas(d, selected);
    return [top, rest].map((l) => l.map((a) => a.id).join(""));
  };

  it("from the fifth on under \"Więcej\", the selected one always on top, an empty one nowhere", () => {
    expect(titles(null)).toEqual(["ABCD", "EF"]);
    expect(titles("F")).toEqual(["ABCF", "DE"]);
    expect(titles("B")).toEqual(["ABCD", "EF"]);
    expect(titles("empty")).toEqual(["ABCD", "EF"]);
    expect(filterAreas(projectsData(), null)).toEqual({ top: AREAS.slice(0, 3), rest: [] });
  });
});
