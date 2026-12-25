import type { BlockItem } from "@/features/projects/model";
import { projectInputSchema } from "@/features/projects/schemas";
import { AREAS, BUSY, makeProject, makeTask, makeTasks, TODAY } from "@/features/projects/test-data";

import { areaProblem, blockBefore, blockChange, blockClash, blockDraft, blockProblem, leaveText, leftText, newBlock, newProject, newTask, placesOf, projectDraft, readProject, readTask, seriesDetail, seriesOf, seriesText, taskDraft, withMilestone } from "./form-model";
import { projects as data } from "./sample-projects";

const v3 = data.projects[0];
const draft = { ...newProject(data, null), title: " Sklep " };
const plan = { days: [2, 4], startMin: 1140 };

it("puts a new project in the filtered area, then in the last one, then in the common one", () => {
  expect(newProject(data, "Klient").areaId).toBe("Klient");
  expect(newProject({ ...data, lastAreaId: "Praca" }, null).areaId).toBe("Praca");
  expect(newProject(data, "gone").areaId).toBe("Własne");
});
it("says what a project still needs", () => {
  const problem = (part: object, series = plan) => readProject({ ...draft, ...part }, series).problem;
  const milestones = [{ key: "a", id: null, name: "Start", from: null, to: "2026-11-10" }];
  expect(problem({ title: " " })).toBe("Wpisz nazwę projektu");
  expect(problem({ milestones })).toBe("Kamień „Start” jest poza terminem");
  expect(problem({ milestones: [{ ...milestones[0], to: "2026-12-30" }], due: "2026-12-01" })).toBe("Kamień „Start” jest poza terminem");
  expect(problem({ repo: "a b" })).toBe("Wpisz link bez spacji");
  expect(problem({ hasSeries: true }, { ...plan, days: [] })).toBe("Wybierz dzień bloku");
  expect(problem({ hasSeries: true }, { ...plan, startMin: 1410 })).toBe("Blok kończy się po północy");
  expect(problem({})).toBe("");
});
it("keeps an old link with a space", () => {
  const old = makeProject({ repo: "stary link" });
  expect(readProject(projectDraft(old), null).problem).toBe("");
});
it("sends a project that the server accepts", () => {
  const id = "3f2b8c1e-0a4d-4c55-9d0a-6f1f2a7b9c10";
  const full = withMilestone({ ...draft, areaId: id, due: "2026-12-20", hasSeries: true }, { at: null, name: "Pierwsza wersja", from: null, to: "2026-12-01" });
  const { input } = readProject(full, plan);
  expect(projectInputSchema.parse(input)).toMatchObject({ title: "Sklep", series: plan, milestones: [{ id: null, from: "2026-12-01", to: "2026-12-01" }] });
});
it("follows the plan until the hours are chosen by hand", () => {
  expect(seriesOf({ ...draft, planHours: 2 }, BUSY, TODAY)!.days).toHaveLength(1);
  expect(seriesOf({ ...draft, planHours: 6 }, BUSY, TODAY)!.days).toHaveLength(3);
  expect(seriesOf({ ...draft, series: plan }, null, TODAY)).toBe(plan);
  expect(seriesOf(draft, null, TODAY)).toBeNull();
});
it("sums up the fixed hours", () => {
  expect(seriesText({ ...draft, planHours: 3 }, plan, [], data)).toEqual({ text: "Wt i czw, 19:00–20:30, razem 3 h", clash: null });
  expect(seriesText({ ...draft, planHours: 3 }, plan, BUSY, data).clash).toContain("zajmuje „Sprzątanie”");
  expect(seriesDetail(draft)).toBe("zaplanuj stałe godziny");
  expect(seriesDetail(projectDraft(v3))).toBe("teraz w Kalendarzu: 3 bloki, 7 h");
});
it("keeps milestones in the order of their days", () => {
  const one = withMilestone(draft, { at: null, name: "Druga", from: "2026-12-05", to: "2026-12-10" });
  const two = withMilestone(one, { at: null, name: "Pierwsza", from: "2026-12-04", to: "2026-12-01" });
  expect(two.milestones.map(({ name, from }) => [name, from])).toEqual([["Pierwsza", "2026-12-01"], ["Druga", "2026-12-05"]]);
  const renamed = withMilestone(two, { ...two.milestones[0], at: two.milestones[0].key, name: "Start" });
  expect(renamed.milestones.map(({ name }) => name)).toEqual(["Start", "Druga"]);
});

it("offers the block a task has now, the other ones and a new one", () => {
  const task = taskDraft(v3.tasks[6], v3);
  expect(task.place).toBe("same");
  expect(placesOf(task, v3, data).map(({ value }) => value)).toEqual(["none", "same", "b2:2026-11-20", "b3:2026-11-21", "new"]);
  expect(readTask({ ...task, place: "b3:2026-11-21" }, v3).input.place).toEqual({ kind: "pin", blockId: "b3", date: "2026-11-21" });
  expect(readTask({ ...task, place: "none" }, v3).input).toMatchObject({ place: { kind: "none" }, seen: { updatedAt: v3.tasks[6].updatedAt, block: { date: "2026-11-18", startMin: 540, endMin: 660 } } });
});
it("starts a new task in the milestone being worked on", () => {
  expect(newTask(v3, TODAY, true).milestoneId).toBe("m1");
  expect(readTask(newTask(v3, TODAY, true), v3).problem).toBe("Wpisz nazwę zadania");
});

it("checks the hours of a block", () => {
  const block = newBlock(v3, TODAY);
  expect(block).toMatchObject({ date: "2026-11-18", startMin: 1080, endMin: 1200 });
  expect(newBlock({ ...v3, due: TODAY }, TODAY).date).toBe("2026-11-18");
  expect(blockProblem({ ...block, date: TODAY, startMin: 900 }, data)).toBe("Ta godzina już minęła");
  expect(blockProblem({ ...block, endMin: 1000 }, data)).toBe("Koniec jest przed początkiem");
  expect(blockProblem({ ...block, endMin: 1090 }, data)).toBe("Blok musi trwać co najmniej 15 minut");
  expect(blockProblem({ ...block, endMin: 1500 }, data)).toBe("Blok kończy się po północy");
});
it("says what stands at that hour, also from the night before, but not the block itself", () => {
  const block = { ...newBlock(v3, TODAY), date: "2026-11-19" };
  expect(blockClash(block, BUSY, "24")).toBe("Czw 19:00–20:00 zajmuje „Sprzątanie”. Możesz zapisać mimo to.");
  expect(blockClash({ ...block, startMin: 0, endMin: 60 }, [{ day: "2026-11-18", startMin: 1380, endMin: 1500, title: "Noc" }], "24")).toContain("„Noc”");
  const own: BlockItem = v3.future[0];
  expect(blockClash(blockDraft(own, v3), [{ day: own.date, startMin: own.startMin, endMin: own.endMin, title: own.title }], "24")).toBeNull();
});
it("sends only what changed in a block, and the way back", () => {
  const own = v3.future[0];
  const same = blockDraft(own, v3);
  expect(blockChange(same, v3)).toEqual({ patch: {}, taskIds: null });
  const { patch, taskIds } = blockChange({ ...same, startMin: 600, endMin: 780, taskIds: ["t7", "t8"] }, v3);
  expect(patch).toEqual({ startMin: 600, durationMin: 180 });
  expect(taskIds).toEqual(["t7", "t8"]);
  expect(blockBefore(own, patch)).toEqual({ startMin: 540, durationMin: 120 });
});

it("asks about open tasks and blocks from the calendar", () => {
  const text = leaveText({ project: v3, to: "done" }, TODAY);
  expect(text).toMatchObject({ title: "Zakończyć „rhytm v3”?", subtitle: "Zostało: 10 zadań z 24.", asksTasks: true, calendar: 1, note: "Znikną też 2 bloki z tego projektu." });
  expect(leaveText({ project: { ...v3, future: v3.future.slice(1) }, to: "hold" }, TODAY)).toMatchObject({ asksTasks: false, note: "Zniknie też 1 blok z tego projektu." });
});
it("says how many blocks went away", () => {
  const leave = { project: v3, closeOpen: false };
  expect(leftText({ ...leave, to: "done", removeCalendar: true })).toBe("Oddany: rhytm v3, usunięto 3 bloki");
  expect(leftText({ ...leave, to: "hold", removeCalendar: false })).toBe("Wstrzymany: rhytm v3, usunięto 2 bloki");
  expect(leftText({ ...leave, project: makeProject({ title: "A", status: "hold", tasks: makeTasks(1) }), to: "plan", removeCalendar: false })).toBe("Planowany: A");
});

it("does not take the name of another area", () => {
  expect(areaProblem({ edit: null, name: " studia " }, AREAS)).toBe("Taki obszar już jest");
  expect(areaProblem({ edit: AREAS[0], name: "studia" }, AREAS)).toBe("");
  expect(areaProblem({ edit: null, name: "Wszystkie" }, AREAS)).toBe("Taki obszar już jest");
  expect(areaProblem({ edit: null, name: "" }, AREAS)).toBe("Wpisz nazwę obszaru");
});
it("does not lose a task without a milestone", () => {
  expect(taskDraft(makeTask({ note: "a" }), v3)).toMatchObject({ milestoneId: null, place: "none", note: "a" });
});
