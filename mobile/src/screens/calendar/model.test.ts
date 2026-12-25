import { addDays } from "@/features/calendar/view-range";
import type { PhoneCalendar } from "@/features/phone/contract";

import { at, occurrence } from "~/screens/today/sample-day";

import { addMonths, dayBars, dayIndex, daySummary, doneText, listDays, monthDays, rangeOf, readCalendar, search } from "./model";
import { MONDAY, sampleCalendar, sampleTrip, TODAY } from "./sample-calendar";

const read = (change: Partial<PhoneCalendar> = {}, time = "16:20", unfolded: string[] = []) => {
  const data = sampleCalendar(change);
  return readCalendar({ ...data, checks: new Map() }, at(time), new Set(unfolded));
};
const FEBRUARY = rangeOf("2027-02-12");
const inFebruary = (unfolded: string[] = [], change: Partial<PhoneCalendar> = {}) => read({ range: FEBRUARY, trips: sampleTrip(), ...change }, "16:20", unfolded);
const titles = (items: { title: string }[]) => items.map((item) => item.title);

test("a day counts blocks and workouts, a coming one also their hours", () => {
  const calendar = read();
  expect(daySummary(calendar.dayOf(TODAY), TODAY)).toBe("2 z 6 bloków");
  expect(doneText(calendar.dayOf(MONDAY), TODAY)).toBe("Zrobione 3 z 4 bloków");
  const wednesday = calendar.dayOf("2026-11-18");
  expect(daySummary(wednesday, TODAY)).toBe("5 bloków, 7,5 h");
  expect(doneText(wednesday, TODAY)).toBe("");
  expect(titles(wednesday.infos)[0]).toMatch(/^Netflix, 43,00\szł$/);
});

test("the passing time changes the status without a new answer", () => {
  const statusAt = (time: string) => read({}, time).dayOf(TODAY).items.find((item) => item.title === "Bieg 10 km")?.status;
  expect([statusAt("15:59"), statusAt("16:20"), statusAt("17:00")]).toEqual(["planned", "running", "pending"]);
});

test("overlapping entries stand side by side, a block past midnight ends with the day", () => {
  const calendar = read({ sport: [], statuses: [], occurrences: [occurrence("x", TODAY, 600, 60, "A", null), occurrence("y", TODAY, 630, 60, "B", null), occurrence("z", TODAY, 1380, 120, "C", null)] });
  expect(calendar.dayOf(TODAY).items.map(({ col, cols, durationMin }) => [col, cols, durationMin])).toEqual([
    [0, 2, 60],
    [1, 2, 60],
    [0, 1, 60],
  ]);
});

test("workouts go away with the layer and with the health consent", () => {
  const monday = (change: Partial<PhoneCalendar>) => titles(read(change).dayOf(MONDAY).items);
  expect(monday({})).toContain("Siłownia — plecy");
  expect(monday({ layers: { showSport: false, showRenewals: true, showPages: true } })).not.toContain("Siłownia — plecy");
  expect(monday({ hasHealth: false })).not.toContain("Siłownia — plecy");
  expect(read({ layers: { showSport: true, showRenewals: false, showPages: false } }).dayOf("2026-11-18").infos).toEqual([]);
});

test("a trip stands on all its days, and an overnight flight has two parts on the axis and one in rows", () => {
  const calendar = inFebruary();
  expect(titles(calendar.dayOf("2027-02-11").infos)[0]).toMatch(/^Zapłać: Casa Alfama, 620/);
  for (const day of ["2027-02-12", "2027-02-14", "2027-02-16"]) expect(titles(calendar.dayOf(day).infos)).toContain("Lizbona");
  expect(titles(calendar.dayOf("2027-02-17").infos)).not.toContain("Lizbona");
  const flights = (days: { items: { title: string; status: string }[] }[]) => days.map((day) => day.items.filter((item) => item.status === "trip").length);
  expect(flights([calendar.dayOf("2027-02-16"), calendar.dayOf("2027-02-17")])).toEqual([1, 1]);
  expect(flights(listDays(calendar, "2027-02-16", 2))).toEqual([1, 0]);
  expect(flights(listDays(calendar, "2027-02-17", 1))).toEqual([1]);
});

test("what a trip skips shows only when asked for and never counts", () => {
  const skipped = (calendar: ReturnType<typeof read>) => calendar.dayOf("2027-02-12").items.filter((item) => item.status === "skipped");
  expect(skipped(inFebruary())).toEqual([]);
  expect(titles(skipped(inFebruary(["lis"])))).toEqual(["rhytm — kod", "Siłownia — klatka"]);
  expect(titles(skipped(inFebruary(["lis"], { hasHealth: false })))).toEqual(["rhytm — kod"]);
  expect(inFebruary(["lis"]).dayOf("2027-02-12").total).toBe(inFebruary().dayOf("2027-02-12").total);
});

test("a month has only the weeks it needs, from the first day of the week of the user", () => {
  const november = monthDays(TODAY, "mon");
  expect([november.length, november[0].date, november[41].date]).toEqual([42, "2026-10-26", "2026-12-06"]);
  expect(monthDays("2027-02-10", "mon")).toHaveLength(28);
  expect(monthDays(TODAY, "sun")[0]).toEqual({ date: "2026-11-01", isOutside: false });
  expect([addMonths("2026-12-31", 1), addMonths("2027-01-31", -1)]).toEqual(["2027-01-01", "2026-12-01"]);
});

test("the range covers the grid of the month and does not leave the calendar", () => {
  expect(rangeOf(TODAY)).toEqual({ from: "2026-10-04", to: "2026-12-28" });
  expect(rangeOf("2099-12-31").to).toBe("2099-12-31");
  expect(read().has("2026-12-29")).toBe(false);
});

test("the longest list fits in one question to the server and is covered by its answer", () => {
  for (let month = "2026-01-31"; month < "2029-01"; month = addDays(addMonths(month, 2), -1)) {
    const { from, to } = rangeOf(month, 3);
    // MOST_DAYS in functions.ts of the server
    expect(dayIndex(to, from)).toBeLessThanOrEqual(171);
    expect(dayIndex(to, month)).toBeGreaterThanOrEqual(16 * 7 - 1);
  }
});

test("search does not mind Polish letters and gives the coming days first", () => {
  const calendar = read();
  const days = search(calendar, " SILOWNIA ").map((day) => day.date);
  expect(days.slice(0, 2)).toEqual(["2026-11-18", "2026-11-20"]);
  expect(days.at(-1)! < days.at(-2)!).toBe(true);
  expect(titles(search(calendar, "netflix")[0].infos)).toHaveLength(1);
  expect(search(calendar, "   ")).toEqual([]);
});

test("the bars under a day add up the hours of a category", () => {
  const widths = dayBars(read().dayOf(TODAY)).map((bar) => Math.round(bar.width * 10) / 10);
  expect(widths).toEqual([3, 6.4, 7.6, 3]);
});
