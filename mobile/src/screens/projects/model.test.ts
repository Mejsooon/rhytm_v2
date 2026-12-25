import { makeProject, makeTask, makeTasks, TODAY } from "@/features/projects/test-data";

import { atNow, axisRows, chartOf, checkText, keyOf, listedBlocks, logText, nearRows, overview, projectBar, projectList, slotsOf, stateOf, taskGroups, taskRow, timeRows, weekSummary, withoutBlocks } from "./model";
import { NOW, projects as data } from "./sample-projects";

const byId = (id: string) => data.projects.find((project) => project.id === id)!;
const [v3, drones] = [byId("v3"), byId("dr")];
const block = { blockId: "b1", rowId: "w1", date: "2026-11-18", startMin: 540, endMin: 660, own: true };

it.each([
  ["v3", "Na czas", "Koniec ok. 28.11, 17 dni przed terminem."],
  ["dr", "Zagrożony", "Koniec ok. 01.12, 11 dni po terminie."],
  ["cl", "Za wcześnie", "Tempo ocenimy 21.11, po tygodniu pracy."],
  ["ns", "Planowany", "Start 05.01.2027, termin 15.02.2027."],
  ["lr", "Wstrzymany", "Zadania czekają, kondycja się nie liczy."],
  ["v2", "Oddany", "13.11, w terminie."],
])("says how %s goes", (id, label, text) => {
  expect(stateOf(byId(id), TODAY)).toMatchObject({ label, text });
});
it.each([
  [{}, "Bez zadań", "Dodaj pierwsze zadanie."],
  [{ tasks: makeTasks(1) }, "Bez terminu", "Dodaj termin, a policzymy prognozę."],
  [{ tasks: makeTasks(2, { doneOn: "2026-11-10" }) }, "Gotowy", "Wszystkie zadania są zrobione."],
  [{ due: "2026-11-15", tasks: makeTasks(2) }, "Po terminie", "Termin minął 15.11, zostały 2 zadania."],
  [{ due: "2026-12-15", start: "2026-10-01", tasks: makeTasks(2) }, "Zagrożony", "Od dwóch tygodni nic nie jest zamknięte."],
  [{ status: "done" as const, finishedOn: "2026-11-16", due: "2026-11-15", tasks: makeTasks(1) }, "Oddany", "16.11, 1 dzień po terminie. Pominięte: 1 zadanie."],
])("says how a project like %j goes", (part, label, text) => {
  expect(stateOf(makeProject(part), TODAY)).toMatchObject({ label, text });
});

it("offers an hour for each open task before the due date", () => {
  expect(slotsOf(drones, [], TODAY)).toEqual([
    { date: "2026-11-18", startMin: 1020, endMin: 1140, title: "Procedury i wyzwalacze" },
    { date: "2026-11-19", startMin: 1020, endMin: 1140, title: "Raport końcowy" },
  ]);
  expect(slotsOf(drones, null, TODAY)).toEqual([]);
  const { alarms, others } = overview(data, []);
  expect(alarms.map(({ project }) => project.id)).toEqual(["dr"]);
  expect(alarms[0]).toMatchObject({ offer: "Zostały 2 zadania. Znajdziemy na nie wolne godziny przed terminem.", planned: "" });
  expect(others.map(({ id }) => id)).toEqual(["fb", "v3", "cl"]);
});
it("says which days are planned when every task has a block", () => {
  const planned = { ...drones, tasks: drones.tasks.map((task) => ({ ...task, block })), future: [{ ...v3.future[0] }] };
  expect(overview({ ...data, projects: [planned] }, []).alarms[0]).toMatchObject({ offer: "", planned: "1 blok w Kalendarzu: jutro" });
});

it("lists what is due within a week, with what is late", () => {
  const rows = nearRows(data);
  expect(rows.map(({ title }) => title)).toEqual(["Procedury i wyzwalacze", "Raport końcowy", "Oferta", "Projekty", "Projekt z baz danych — drony", "Ustawienia i kosz", "Makiety Data Design"]);
  expect(rows[4].detail).toBe("termin projektu, 3 z 5 zadań");
  expect(rows[6].detail).toBe("kamień, rhytm v3, 6 z 8 zadań");
});
it("tells how close a task is", () => {
  const row = (due: string) => taskRow(makeTask({ due }), v3, data, true);
  expect(row("2026-11-16")).toMatchObject({ when: "po terminie", isUrgent: true });
  expect(row("2026-11-20")).toMatchObject({ when: "za 3 dni", isUrgent: true });
  expect(row("2026-11-21")).toMatchObject({ when: "za 4 dni", isUrgent: false });
  expect(row("2026-11-24")).toMatchObject({ when: "24.11" });
  expect(taskRow(v3.tasks[6], v3, data, false)).toMatchObject({ detail: "rhytm v3, w toku, blok jutro, 09:00", isHigh: true });
  expect(taskRow(makeTask(), makeProject({ status: "done" }), data, true)).toMatchObject({ when: "pominięte", isDimmed: true });
});

it("sums up the week of projects with a plan", () => {
  expect(weekSummary(data)).toMatchObject({ lead: "tydzień 16–22 listopada", time: "4 h", plan: "z 16 h planu", left: expect.stringMatching(/^zostało \d+ do niedzieli$/) });
});

it("says what a check changes", () => {
  const [last, other] = [makeTask({ id: "a", title: "Testy", milestoneId: "m" }), makeTask({ id: "b", title: "Opis" })];
  const project = makeProject({ title: "Sklep", milestones: [{ id: "m", name: "Pierwsza wersja", from: TODAY, to: TODAY }], tasks: [last, other] });
  expect(checkText(project, last, "done", TODAY)).toBe("Kamień zrobiony: Pierwsza wersja");
  expect(checkText({ ...project, tasks: [last] }, last, "done", TODAY)).toBe("Wszystkie zadania zrobione: Sklep");
  expect(checkText(project, other, "done", TODAY)).toBe("Zrobione: Opis");
  expect(checkText(v3, v3.tasks[9], "todo", TODAY)).toBe(`Znów otwarte: ${v3.tasks[9].title}`);
});

it("searches in all statuses, also by the area", () => {
  const filter = { status: "wip" as const, areaId: null, isByDue: false };
  expect(projectList(data, filter, "").counts).toEqual({ wip: 4, plan: 1, hold: 2, done: 1 });
  expect(projectList(data, filter, "KLIENT").found.map(({ id }) => id)).toEqual(["fb"]);
  expect(projectList(data, filter, "password").found.map(({ id }) => id)).toEqual(["pm"]);
  expect(projectList(data, { ...filter, isByDue: true }, "").found.map(({ id }) => id)).toEqual(["dr", "fb", "v3", "cl"]);
});

it("draws the project up to the later of the due date and the forecast", () => {
  const bar = projectBar(drones, stateOf(drones, TODAY), data)!;
  expect(bar.due).toBeCloseTo((32 / 43) * 100);
  expect(bar.forecast && bar.forecast.left).toBeLessThan(100);
  expect(projectBar(v3, stateOf(v3, TODAY), data)).toMatchObject({ due: null, startText: "01.11", dueText: "termin 15.12" });
  expect(projectBar(byId("lr"), stateOf(byId("lr"), TODAY), data)).toBeNull();
});
it("counts tasks left on any day of the chart", () => {
  const chart = chartOf(v3, stateOf(v3, TODAY), TODAY)!;
  expect(chart.at(0)).toMatchObject({ left: 24 });
  expect(chart.at(16)).toMatchObject({ left: 10, label: "Dziś" });
  expect(chart.at(chart.count - 1)).toMatchObject({ left: 0, label: "Wt. 15.12, prognoza" });
  expect(chart.fact.at(-1)![1]).toBeCloseTo(100 - (10 / 24) * 94);
});

it("keeps tasks of a deleted milestone", () => {
  const project = makeProject({ milestones: [{ id: "m", name: "Etap", from: TODAY, to: TODAY }], tasks: [makeTask({ id: "a", milestoneId: "m" }), makeTask({ id: "b", milestoneId: "gone" })] });
  expect(taskGroups(project, "all", TODAY).groups.map(({ name, tasks }) => [name, tasks.length])).toEqual([["Etap", 1], ["Bez kamienia", 1]]);
  expect(taskGroups(project, "m", TODAY).groups).toHaveLength(1);
});

it("shows the time from the first week with a plan", () => {
  expect(timeRows(v3, v3.weeks).map(({ title, text }) => [title, text])).toEqual([["Ten tydzień", "2 h 30 min z 8 h"], ["09.11–15.11", "9 h 30 min z 8 h"], ["02.11–08.11", "7 h z 8 h"], ["26.10–01.11", "1 h 30 min"]]);
});

it("hides a deleted block and gives its task the next one", () => {
  const next = { ...block, blockId: "b3", date: "2026-11-21", startMin: 840, endMin: 960 };
  const task = { ...v3.tasks[6], future: [block, next] };
  const project = { ...v3, tasks: [task] };
  const [hidden] = withoutBlocks({ ...data, projects: [project] }, (key) => key === keyOf(project.future[0])).projects;
  expect(hidden.future.map(({ blockId }) => blockId)).toEqual(["b2", "b3"]);
  expect(hidden.tasks[0].block).toEqual(next);
});
it("moves an old copy to the present", () => {
  const later = atNow(data, new Date("2026-11-18T09:30:00+01:00"));
  expect(later.today).toBe("2026-11-18");
  expect(later.projects[0].future.map(({ blockId }) => blockId)).toEqual(["b2", "b3"]);
  const nextWeek = atNow(data, new Date("2026-11-24T09:30:00+01:00"));
  expect(nextWeek.projects[0].weeks.at(-1)).toEqual({ from: "2026-11-23", done: 0 });
  expect(nextWeek.projects[0].doneWeek).toEqual([]);
  expect(atNow(data, NOW).projects[0].weeks).toHaveLength(6);
});
it("lists a block of the series only when it has a task", () => {
  const series = { ...v3.future[0], origin: "series" as const };
  expect(listedBlocks({ ...v3, future: [series, { ...series, taskTitle: null }] })).toEqual([series]);
});

it("reads the log without the signs of the web", () => {
  expect(logText("termin projektu → 05.12")).toBe("termin projektu: 05.12");
  expect(logText("projekt zakończony · 14/24 · pominięto 10")).toBe("projekt zakończony, 14 z 24, pominięto 10");
});
it("names the months of the axis", () => {
  expect(axisRows(data).lead).toBe("listopad 2026 do lutego 2027");
});
