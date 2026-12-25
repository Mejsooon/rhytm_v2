import type { Entry } from "~/data/changes";

import { readDay, withChanges } from "./day";
import { at, habit, LOADED_AT, sampleDay, TUESDAY } from "./sample-day";

const entry = (thing: Entry["thing"], target: Entry["target"], savedAt: number | null = null) => ({ thing, target, at: "2026-11-17T15:30:00Z", savedAt }) as Entry;
const read = (time: string, change?: Parameters<typeof sampleDay>[0], entries: Entry[] = [], postponed: string[] = []) => readDay(withChanges(sampleDay(change), entries, LOADED_AT), at(time), postponed)!;

test("a check-off from the queue changes the block, the numbers and the habits at once", () => {
  const before = read("16:22");
  expect(before.live).toMatchObject({ title: "Bieg 10 km", tasksDone: 1, tasksTotal: 3 });
  const after = read("16:22", {}, [
    entry({ kind: "task", id: "t2" } as Entry["thing"], { done: true }),
    entry({ kind: "block", blockId: "lecture", date: TUESDAY } as Entry["thing"], { status: "done", reason: null }),
    entry({ kind: "habit", habitId: "read", date: TUESDAY } as Entry["thing"], { done: true, amount: null }),
  ]);
  expect(after.live).toMatchObject({ tasksDone: 2 });
  expect(after.counts.done).toBe(before.counts.done + 1);
  expect(before.toConfirm.map((b) => b.title)).toContain("Wykład — SO");
  expect(after.toConfirm).toEqual([]);
  expect(after.habits.find((h) => h.id === "read")).toMatchObject({ done: true, streak: { value: 7 } });
});

test("a change saved before the copy was loaded is not laid over it again", () => {
  const change = entry({ kind: "task", id: "t2" } as Entry["thing"], { done: true }, LOADED_AT - 1);
  expect(read("16:22", {}, [change]).live).toMatchObject({ tasksDone: 1 });
  expect(read("16:22", {}, [{ ...change, savedAt: LOADED_AT + 1 }]).live).toMatchObject({ tasksDone: 2 });
});

test('a block that ended asks once, and after "Później" waits in the list', () => {
  expect(read("17:10").asked?.title).toBe("Bieg 10 km");
  const later = read("17:10", {}, [], [`run:${TUESDAY}`]);
  expect(later.asked).toBeNull();
  expect(later.toConfirm.map((b) => b.title)).toEqual(["Wykład — SO", "Bieg 10 km"]);
});

test("the running block and the ones to confirm are not repeated in the plan of the day", () => {
  const day = read("16:22");
  const titles = [...day.past, ...day.flowList].map((row) => row.title);
  expect(titles).not.toContain("Bieg 10 km");
  expect(titles).not.toContain("Wykład — SO");
  expect(titles).toContain("Nauka do kolokwium");
});

test("with nothing going on the plan of the day keeps habits and sleep", () => {
  const titles = read("15:00").flowList.map((row) => row.title);
  expect(titles).toEqual(["Bieg 10 km", "Nauka do kolokwium", "Czytanie", "Czytanie 20 min", "Bez telefonu po 23:00", "Sen"]);
});

test("an evening block with a better time gets a proposal", () => {
  const day = read("16:22");
  expect(day.insight).toMatchObject({ best: { from: 10, done: 24, n: 26 }, evening: { n: 13 } });
  expect(day.candidate).toMatchObject({ block: { title: "Nauka do kolokwium" }, slot: { date: "2026-11-18", startMin: 600 } });
});

test("without the health consent there is no sleep in the day", () => {
  expect(read("16:22").rows.some((row) => row.kind === "sleep")).toBe(true);
  expect(read("16:22", { hasHealth: false }).rows.some((row) => row.kind === "sleep")).toBe(false);
});

test("in the evening the running block is on the list, because its card is not there", () => {
  const day = read("21:35");
  expect(day).toMatchObject({ mode: "evening", live: { title: "Czytanie" } });
  expect(day.flowList.map((row) => row.title)).toContain("Czytanie");
});

test("a day without blocks is free, and for an empty account it starts with the first steps", () => {
  const empty = { occurrences: [], statuses: [], tasks: [], meals: 0 };
  expect(read("16:20", empty).mode).toBe("free");
  const steps = { hidden: false, done: { blok: false, nawyk: false, sen: false, trening: false, push: false } };
  expect(read("16:20", { ...empty, hasStats: false, firstSteps: steps, habits: [habit("a", "A")] }).mode).toBe("new");
});

test("the copy from yesterday opens on the next day, and one older than its data says nothing", () => {
  const data = withChanges(sampleDay(), [], LOADED_AT);
  expect(readDay(data, at("08:00", "2026-11-18"))).toMatchObject({ today: "2026-11-18", meals: 0 });
  expect(readDay(data, at("08:00", "2026-11-24"))).toBeNull();
});

