import { withChanges } from "../today/day";
import { at, TUESDAY } from "../today/sample-day";
import { amountHint, canSave, draftOf, inputOf, newDraft, scheduleHint } from "./form-model";
import { amountOn, type LoadedHabits, readDay, readHabits, readNumbers, readPlan, readStats, stateFor, statusOn } from "./model";
import { fullHabits, sampleHabits } from "./sample-habits";

const load = (data = sampleHabits()): LoadedHabits => withChanges({ ...data, tasks: [], statuses: [] }, [], 1);
const read = (data: LoadedHabits, time = "16:20", day = TUESDAY) => readHabits(data, at(time, day));
const habitOf = (data: LoadedHabits, id: string) => data.habits.find((habit) => habit.id === id)!;

it("reads today: what is left, the next one and what is out of the plan", () => {
  const data = load();
  const day = readDay(data, read(data), TUESDAY);
  expect(day).toMatchObject({ done: 3, planned: 5, lead: "Następny o 21:30, za 5 h 10 min" });
  expect(day.rows.map(({ habit, detail }) => `${habit.id}: ${detail}`)).toEqual(["supplements: 21 dni z rzędu", "water: 12 dni z rzędu", "reading: dziś o 21:30, 6 dni z rzędu", "phone: dziś o 22:45, 1 dzień z rzędu", "sweets: 2 dni z rzędu"]);
  expect(day.off).toMatchObject([{ habit: { id: "stretching" }, detail: "następny raz jutro o 07:25" }]);
});

it("changes the lead with the hour and the day", () => {
  const data = load();
  const lead = (time: string, day = TUESDAY) => readDay(data, read(data, time), day).lead;
  expect(lead("21:30")).toBe("Następny o 21:30, teraz");
  expect(lead("23:30")).toBe("Pora pozostałych już minęła");
  expect(lead("16:20", "2026-11-16")).toBe("Komplet");
  expect(lead("16:20", "2026-11-15")).toBe("Możesz jeszcze odhaczyć zaległe");
});

it("leaves archived habits out of today, but not out of the past", () => {
  const data = load();
  const habits = read(data);
  expect(habits.archived.map(({ habit, since }) => [habit.id, since])).toEqual([["meditation", "2026-11-02"], ["journal", "2026-10-18"], ["shower", "2026-09-01"]]);
  expect(readDay(data, habits, "2026-10-31").rows.some(({ habit }) => habit.id === "meditation")).toBe(true);
  expect(readDay(data, habits, "2026-11-02").off.some(({ habit }) => habit.id === "meditation")).toBe(false);
});

it("knows the Free limit", () => {
  expect(read(load(fullHabits())).isFull).toBe(true);
  expect(read(load({ ...fullHabits(), plan: "pro" })).isFull).toBe(false);
  // The plan could not be read: the server decides
  expect(read(load({ ...fullHabits(), plan: null })).isFull).toBe(false);
});

it("says nothing about a worse week before the day is over", () => {
  const data = load();
  const { today, active } = read(data);
  const worse = new Map(data.checks);
  worse.set("supplements", new Set([...data.checks.get("supplements")!].filter((day) => day < "2026-11-16")));
  worse.set("water", new Set([...data.checks.get("water")!].filter((day) => day < "2026-11-16")));
  expect(readStats({ ...data, checks: worse }, { today, active }).weekNote).toBe("od poniedziałku do dziś");
  expect(readStats(data, { today, active })).toMatchObject({ week: "82%", streak: "21 dni", streakNote: "Suplementy" });
});

it("counts the numbers of one habit", () => {
  const data = load();
  const numbers = readNumbers(data, habitOf(data, "stretching"), "30", TUESDAY);
  expect(numbers.map(({ value }) => value)).toEqual(["3 razy", "71%", "18 razy", "3 razy"]);
  const fresh = { ...habitOf(data, "water"), id: "fresh", schedules: [{ validFrom: TUESDAY, type: "daily" as const, weekdays: [], timesPerWeek: null }] };
  expect(readNumbers(data, fresh, "30", TUESDAY)).toMatchObject([{ value: "0 dni" }, { value: "0%", note: "z 1 dnia z planu" }, { value: "0 razy", note: "od dziś" }, { note: "po pierwszym odhaczeniu" }]);
});

it("compares a habit only with a whole earlier period, and no drop before the day is over", () => {
  const data = load();
  const water = habitOf(data, "water");
  const note = (habit: typeof water, checks = data.checks) => readNumbers({ ...data, checks }, habit, "7", TUESDAY)[1].note;
  const days = Array.from({ length: 14 }, (_, i) => new Date(Date.UTC(2026, 10, 17 - i)).toISOString().slice(0, 10));
  const checks = (from: number) => new Map([["water", new Set(days.slice(from))]]);
  expect(note(water, checks(1))).toBe("z 7 dni z planu");
  expect(note(water, checks(0))).toContain("wcześniej");
  const young = { ...water, schedules: [{ ...water.schedules[0], validFrom: "2026-11-05" }] };
  expect(note(young, checks(0))).toBe("z 7 dni z planu");
});

it("describes days and the plan", () => {
  const data = load();
  const stretching = habitOf(data, "stretching");
  expect(["2026-11-16", "2026-11-09", TUESDAY, "2026-11-18"].map((day) => statusOn(data, stretching, day, TUESDAY))).toEqual(["zrobione", "niezrobione", "poza planem", "przed Tobą"]);
  expect(readPlan(data, stretching, TUESDAY)).toEqual([
    { title: "Następny raz jutro", detail: "w bloku Poranna rutyna, 07:00, przypomnienie\u00a007:25" },
    { title: "Pn, śr, pt", detail: "od 01.11" },
    { title: "3 razy w tygodniu", detail: "01.10–31.10" },
  ]);
});

it("saves amounts the way the server does", () => {
  const data = load();
  const reading = habitOf(data, "reading");
  expect(amountOn(data, reading, "2026-11-16", TUESDAY)).toEqual({ qty: 20, goal: 20, unit: "min" });
  expect([0, 10, 25].map((qty) => stateFor(reading, qty))).toEqual([{ done: false, amount: null }, { done: false, amount: 10 }, { done: true, amount: 25 }]);
  expect(stateFor({ ...reading, goalUnit: "stron" }, 25)).toEqual({ done: true, amount: null });
});

it("turns the form into what the server takes", () => {
  const data = load();
  const reading = habitOf(data, "reading");
  const draft = draftOf(reading, data.series, TUESDAY);
  expect(inputOf(draft, reading, "read")).toMatchObject({ goal: { qty: 20, unit: "min" }, countsReading: true, remindAt: "21:30", blockId: undefined, schedule: { type: "daily", weekdays: [], timesPerWeek: null } });
  // Clearing the goal has to be said aloud, and reading goes with it
  expect(inputOf({ ...draft, hasAmount: false, blockId: null, hasReminder: false }, reading, "read")).toMatchObject({ goal: null, countsReading: false, blockId: null, remindAt: null });
  expect(inputOf({ ...newDraft(0), name: " Spacer " }, null, null)).toMatchObject({ name: "Spacer", goal: undefined, blockId: undefined, showOnToday: true });
  expect(newDraft(5).showOnToday).toBe(false);
});

it("checks the form and explains it", () => {
  const draft = { ...newDraft(0), name: "Spacer" };
  expect(canSave(draft)).toBe(true);
  expect(canSave({ ...draft, name: " " })).toBe(false);
  expect(canSave({ ...draft, hasAmount: true, qty: "0" })).toBe(false);
  expect(canSave({ ...draft, hasAmount: true, qty: "2,5", unit: "km" })).toBe(true);
  expect(canSave({ ...draft, hasAmount: true, qty: "100001" })).toBe(false);
  const weekdays = { ...draft, schedule: "weekdays" as const, weekdays: [3] };
  expect(scheduleHint(weekdays, false, TUESDAY)).toBe("Seria liczy tylko zaznaczone dni. Pierwszy raz: środa 18.11.");
  expect(canSave({ ...weekdays, weekdays: [] })).toBe(false);
  expect(amountHint({ ...draft, hasAmount: true, qty: "20" })).toBe("Możesz odhaczać częściowo, np. 10 z 20 min. Dzień liczy się po osiągnięciu celu.");
});
