import type { Occurrence } from "@/features/calendar/occurrences";

import { canSave, canUndo, changesText, draftOf, errorOf, hasProjectField, hasEarlyEnd, hintOf, limitsOf, needsTasks, newDraft, type Original, originalOf, patchOf, recurrenceOf, repeatText, tasksToSet, undoPatchOf, withRepeat, withStart } from "./form-model";

const occurrence = (change: Partial<Occurrence> = {}): Occurrence => ({ key: "b2:2026-11-17", blockId: "b2", date: "2026-11-17", startMin: 600, durationMin: 150, title: "rhytm — kod", categoryId: "projects", note: null, remind: true, recurring: true, recurrence: { freq: "weekly" }, modified: false, ...change });
const project = { id: "p3", title: "rhytm v3", status: "wip" as const, color: 0, origin: "project" as const };
const original = (change: Partial<Occurrence> = {}, more: Partial<Original> = {}): Original => ({ occurrence: occurrence(change), date: "2026-11-17", project, isFirst: false, ...more });
const WEEKLY = "Zmiana dnia działa dla tego wystąpienia albo dla całej serii tygodniowej.";

test("an untouched form has nothing to save", () => {
  const block = original({ recurrence: { freq: "custom", byWeekday: [3, 1], until: "2026-12-23" } });
  expect(patchOf(block, draftOf(block), project)).toEqual({});
});

test("a change takes only its own fields, and the undo has what they were", () => {
  const block = original();
  const patch = patchOf(block, { ...draftOf(block), title: " Kod ", startMin: 660, endMin: 720, note: "x" }, null);
  expect(patch).toEqual({ title: "Kod", startMin: 660, durationMin: 60, note: "x", project: null });
  expect(undoPatchOf(block, patch)).toEqual({ title: "rhytm — kod", startMin: 600, durationMin: 150, note: "", project: { id: "p3", origin: "project" } });
});

test("an occurrence moved to another day is the first one by its original day", () => {
  const moved = originalOf({ blockProjects: {}, seriesStarts: { b2: "2026-11-17" } }, occurrence({ date: "2026-11-19" }));
  expect(moved).toMatchObject({ date: "2026-11-17", isFirst: true, project: null });
});

test("what a series refuses for one day, for the following ones and for all", () => {
  expect(limitsOf(original(), { startMin: 60 })).toEqual({});
  expect(limitsOf(original(), { categoryId: null })).toEqual({ this: "Kategoria, notatka i przypomnienie zmieniają się dla całej serii." });
  expect(limitsOf(original(), { note: "", project: null }).this).toMatch(/projekt/);
  expect(limitsOf(original(), { recurrence: null }).this).toBe("Powtarzanie zmienia się dla całej serii.");
  expect(limitsOf(original(), { date: "2026-11-18" })).toEqual({ following: "Zmiana dnia działa dla tego wystąpienia albo dla całej serii." });
  expect(limitsOf(original({}, { isFirst: true }), { date: "2026-11-18" })).toEqual({});
  expect(limitsOf(original({ recurrence: { freq: "daily" } }), { date: "2026-11-18" })).toEqual({ following: WEEKLY, all: WEEKLY });
});

test("an undo only where nothing else is lost", () => {
  const single = original({ recurring: false, recurrence: null });
  expect(canUndo(original(), {}, "this")).toBe(true);
  expect(canUndo(original(), {}, "all")).toBe(false);
  expect(canUndo(single, { startMin: 60 }, "all")).toBe(true);
  expect(canUndo(single, { recurrence: { freq: "daily" } }, "all")).toBe(false);
});

test("the changes are named in one sentence", () => {
  expect(changesText(original(), { date: "2026-11-18", startMin: 660 }, {}, "2026-11-17", "24")).toBe("nowy dzień jutro, nowa godzina 11:00–13:30");
  expect(changesText(original(), { categoryId: "s", project: null, recurrence: { freq: "weekdays" } }, { category: "Studia" }, "2026-11-17", "24")).toBe("kategoria Studia, bez projektu, powtarzanie: w dni robocze");
});

test("another start keeps the length until midnight, and the hours a wheel passes do not shorten it", () => {
  const draft = newDraft({ date: "2026-11-18", startMin: 1080 });
  expect(withStart({ ...draft, endMin: 1440, startMin: 1380 }, 600, 90)).toMatchObject({ startMin: 600, endMin: 690 });
  expect(withStart(draft, 1425, 60).endMin).toBe(1440);
});

test("a day after the end of the series cannot be saved, unless it was there already", () => {
  const until = "2026-11-20";
  const block = original({ date: "2026-11-21", recurrence: { freq: "weekly", until } });
  expect(hasEarlyEnd({ date: "2026-11-21", until }, null)).toBe(true);
  expect(hasEarlyEnd({ date: "2026-11-20", until }, null)).toBe(false);
  expect(hasEarlyEnd(draftOf(block), block)).toBe(false);
  expect(canSave({ ...draftOf(block), date: "2026-11-22" }, block)).toBe(false);
});

test("a series with a project needs its tasks before its days change", () => {
  expect(needsTasks(original(), { date: "2026-11-18" }, project)).toBe(true);
  expect(needsTasks(original(), { startMin: 60 }, project)).toBe(false);
  expect(needsTasks(original(), { date: "2026-11-18" }, null)).toBe(false);
});

test("chosen days start from the day of the block and at least one has to stay", () => {
  const draft = withRepeat(newDraft({ date: "2026-11-18", startMin: 60, title: "Nauka" }), "custom");
  expect(recurrenceOf(draft)).toEqual({ freq: "custom", byWeekday: [3] });
  expect(canSave(draft)).toBe(true);
  expect(canSave({ ...draft, weekdays: [] })).toBe(false);
  expect(repeatText({ ...draft, weekdays: [3, 1], until: "2026-12-23" })).toBe("pn, śr, do 23.12");
});

test("the end has to be later than the start", () => {
  expect(errorOf({ startMin: 600, endMin: 600 })).toBe("Koniec musi być później niż początek.");
  expect(errorOf({ startMin: 600, endMin: 610 })).toMatch(/15 minut/);
  expect(errorOf({ startMin: 1425, endMin: 1440 })).toBeNull();
});

test("the hint moves a late block and praises a good time", () => {
  const insight = { ready: true, best: { from: 10, to: 13, done: 11, n: 12, rate: 92 }, evening: { done: 5, n: 8, rate: 62 } } as Parameters<typeof hintOf>[0];
  expect(hintOf(insight, { startMin: 1080, endMin: 1170 })?.fix).toEqual({ startMin: 600, endMin: 690 });
  expect(hintOf(insight, { startMin: 660, endMin: 720 })).toMatchObject({ fix: null });
  expect(hintOf(insight, { startMin: 840, endMin: 900 })).toBeNull();
});

test("the project shows with its category, and with the old one of a linked block", () => {
  const data = { categories: [{ id: "projects", name: "Projekty" }, { id: "home", name: "Dom" }], projects: [project], projectCategoryId: null } as unknown as Parameters<typeof hasProjectField>[0];
  expect(hasProjectField(data, null, "projects")).toBe(true);
  expect(hasProjectField(data, null, "home")).toBe(false);
  expect(hasProjectField(data, original({ categoryId: "home" }), "home")).toBe(true);
  expect(hasProjectField({ ...data, categories: [] }, null, null)).toBe(true);
  expect(hasProjectField({ ...data, projects: [] }, null, "projects")).toBe(false);
});

test("tasks of the project follow a block of a series to its new day", () => {
  const list = { ids: ["a", "b"], pinned: ["a"], today: "2026-11-17", nowMin: 540 };
  const draft = draftOf(original());
  expect(tasksToSet(original(), draft, {}, list)).toBeNull();
  expect(tasksToSet(original(), { ...draft, date: "2026-11-18" }, { date: "2026-11-18" }, list)).toEqual(["a"]);
  expect(tasksToSet(original(), { ...draft, tasks: ["a", "b"] }, {}, list)).toEqual(["a", "b"]);
  // Over already: the list of the past stays
  expect(tasksToSet(original(), { ...draft, tasks: [] }, {}, { ...list, nowMin: 800 })).toBeNull();
  expect(tasksToSet(original(), draft, { project: null }, null)).toEqual([]);
});
