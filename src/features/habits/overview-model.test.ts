import { describe, expect, it } from "vitest";
import { addDays } from "@/features/calendar/view-range";
import type { Checks, Habit, ScheduleVersion } from "./model";
import { dayAxis, dayLead, dueToday, habitHistory, habitReadouts } from "./overview-model";
import type { SleepLog } from "./sleep";

// 2026-11-17 is a Tuesday
const TODAY = "2026-11-17";

const daily: ScheduleVersion = { validFrom: "2026-01-01", type: "daily", weekdays: [], timesPerWeek: null };

const makeHabit = (id: string, remindAt: string | null = null, schedules: ScheduleVersion[] = [daily]): Habit => ({
  id,
  name: id,
  remindAt,
  showOnToday: true,
  createdAt: "2026-01-01T00:00:00Z",
  countsReading: false,
  icon: "act",
  color: "szalwia",
  links: [],
  schedules,
});

const makeNight = (date: string, sleptAt: string, wokeAt: string): SleepLog => ({ date, sleptAt, wokeAt, feeling: null, tags: [], note: null, wakeups: null });

const daysFrom = (from: string, count: number) => Array.from({ length: count }, (_, i) => addDays(from, i));

const base = { today: TODAY, nowMin: 600, weekStart: "mon" as const, clock: "24" as const, range: 7 as const, goalMin: 480 };

describe("habitReadouts on the design data", () => {
  const water = makeHabit("Woda", "08:00");
  const reading = makeHabit("Czytanie", "21:00");
  const supplements = makeHabit("Suplementy");
  const checks: Checks = new Map([
    ["Woda", new Set([TODAY])],
    ["Czytanie", new Set<string>()],
    ["Suplementy", new Set(daysFrom("2026-10-28", 21))],
  ]);
  const sleepLogs = [makeNight("2026-11-17", "23:30", "07:00"), makeNight("2026-11-16", "23:30", "07:00"), makeNight("2026-11-10", "23:30", "06:51"), makeNight("2026-11-09", "23:30", "06:51")];
  const r = habitReadouts({ ...base, habits: [water, reading, supplements], checks, sleepLogs });

  it("returns six numbers in the design order", () => {
    expect(r.map((x) => x.k)).toEqual(["Dziś", "Najsłabszy nawyk", "Ten tydzień", "Najdłuższa seria", "Sen, średnio", "Ostatnia noc"]);
  });

  it("today: x/y, the bar and the next habit with a time", () => {
    expect(r[0]).toMatchObject({ v: "2/3", u: "nawyków", bar: 67, note: "następny o 21:00" });
    expect(r[0].tip.rows).toEqual([
      { k: "Odhaczone dziś", v: "2 z 3" },
      { k: "Następny", v: "Czytanie" },
      { k: "Godzina", v: "21:00 · za 11 h" },
    ]);
  });

  it("the weakest habit: the lowest rate in 30 days", () => {
    expect(r[1]).toMatchObject({ v: "0", u: "%", sub: "Czytanie", subEnd: " · 30 dni" });
  });

  it("this week: compared with the same days of the previous one", () => {
    expect(r[2]).toMatchObject({ v: "50", u: "%", sub: "od pn do dziś", tri: { dir: "up", h: "+17 pkt więcej niż w poprzednim tygodniu" } });
    expect(r[2].tip.rows).toEqual([
      { k: "Od pn do dziś", v: "50%" },
      { k: "Poprzedni tydzień", v: "33%" },
    ]);
  });

  it("the longest streak: name, length and first day", () => {
    expect(r[3]).toMatchObject({ v: "21", u: "dni", sub: "Suplementy", subEnd: " · od 28.10" });
    expect(r[3].tip.rows).toEqual([
      { k: "Nawyk", v: "Suplementy" },
      { k: "Dni z rzędu", v: "21" },
      { k: "Od", v: "28.10" },
    ]);
  });

  it("average sleep: the average of the range and the difference from the previous period", () => {
    expect(r[4]).toMatchObject({ v: "7:30", u: "h", sub: "ostatnie 7 nocy", subEnd: " · cel 8 h", tri: { dir: "up", h: "+9 min więcej niż w poprzednim okresie" } });
  });

  it("last night: length, times and what is missing to the goal", () => {
    expect(r[5]).toMatchObject({ v: "7:30", u: "h", note: "−30 min do celu", sub: "23:30–07:00" });
    expect(r[5].tip.rows[0]).toEqual({ k: "Noc", v: "16/17.11" });
  });
});

describe("habitReadouts: today with X per week, clock, range, weekly streak, archive", () => {
  const weekly: ScheduleVersion = { validFrom: "2026-01-01", type: "times_per_week", weekdays: [], timesPerWeek: 2 };

  it("today counts X per week with an unmet goal the same way as the axis, together with the next habit", () => {
    const d = makeHabit("D");
    const x = makeHabit("X", "15:00", [weekly]);
    const r = habitReadouts({ ...base, habits: [d, x], checks: new Map(), sleepLogs: [] });
    expect(r[0]).toMatchObject({ v: "0/2", bar: 0, note: "następny o 15:00" });
    const axis = dayAxis({ habits: [d, x], checks: new Map(), sleep: null, bedtime: "23:30", today: TODAY, nowMin: 600, weekStart: "mon" });
    expect(axis.allDay.length + axis.timed.length).toBe(2);
    // the goal was met earlier in the week: X leaves today
    const met: Checks = new Map([["X", new Set(["2026-11-16"])]]);
    expect(habitReadouts({ ...base, habits: [d, makeHabit("X", "15:00", [{ ...weekly, timesPerWeek: 1 }])], checks: met, sleepLogs: [] })[0].v).toBe("0/1");
  });

  it("last night uses the profile clock", () => {
    const r = habitReadouts({ ...base, clock: "12", habits: [], checks: new Map(), sleepLogs: [makeNight(TODAY, "23:30", "07:00")] });
    expect(r[5].sub).toBe("11:30 PM–7:00 AM");
    expect(r[5].tip.rows.slice(1, 3)).toEqual([{ k: "Zaśnięcie", v: "11:30 PM" }, { k: "Pobudka", v: "7:00 AM" }]);
  });

  it("average sleep: the caption has the range, not the number of entries", () => {
    const logs = [makeNight(TODAY, "23:00", "07:00")];
    expect(habitReadouts({ ...base, range: 30, habits: [], checks: new Map(), sleepLogs: logs })[4].sub).toBe("ostatnie 30 nocy");
  });

  it("a weekly streak: its start is the first day of its first week", () => {
    const x = makeHabit("X", null, [{ ...weekly, timesPerWeek: 1 }]);
    const checks: Checks = new Map([["X", new Set(["2026-11-04", "2026-11-10", TODAY])]]);
    const r = habitReadouts({ ...base, habits: [x], checks, sleepLogs: [] });
    expect(r[3]).toMatchObject({ v: "3", u: "tyg.", sub: "X", subEnd: " · od 02.11" });
  });

  it("an archived habit does not count in today, the weakest, the longest streak or on the axis", () => {
    const archivedSchedules: ScheduleVersion[] = [daily, { ...daily, type: "paused", validFrom: "2026-11-10" }];
    const archivedHabit = makeHabit("Stary", null, archivedSchedules);
    const archivedHabit2 = makeHabit("Stary2", null, archivedSchedules);
    const water = makeHabit("Woda");
    const checks: Checks = new Map([
      ["Stary", new Set(daysFrom("2026-10-01", 40))],
      ["Woda", new Set([TODAY, "2026-11-16"])],
    ]);
    const r = habitReadouts({ ...base, habits: [archivedHabit, archivedHabit2, water], checks, sleepLogs: [] });
    expect(r[0].v).toBe("1/1");
    expect(r[1].sub).toBe("Woda");
    expect(r[3]).toMatchObject({ sub: "Woda", subEnd: " · od 16.11" });
    const axis = dayAxis({ habits: [archivedHabit, archivedHabit2, water], checks, sleep: null, bedtime: "23:30", today: TODAY, nowMin: 600, weekStart: "mon" });
    expect(axis.allDay.map((x) => x.habit.id)).toEqual(["Woda"]);
  });
});

describe("habitReadouts without data", () => {
  it("an account with a habit added today: no NaN and no comparison badge", () => {
    const fresh = makeHabit("Nowy", null, [{ ...daily, validFrom: TODAY }]);
    const r = habitReadouts({ ...base, habits: [fresh], checks: new Map(), sleepLogs: [] });
    expect(JSON.stringify(r)).not.toMatch(/NaN|Infinity|undefined/);
    expect(r[2].tri).toBeUndefined();
    expect(r[2].v).toBe("0");
    expect(r[1].v).toBe("—"); // fewer than 7 planned days
    expect(r[3].v).toBe("—");
    expect(r[4].v).toBe("—");
    expect(r[5].v).toBe("—");
  });

  it("a single sleep entry: there is an average and no badge", () => {
    const r = habitReadouts({ ...base, habits: [], checks: new Map(), sleepLogs: [makeNight(TODAY, "23:00", "07:00")] });
    expect(JSON.stringify(r)).not.toMatch(/NaN|Infinity|undefined/);
    expect(r[4]).toMatchObject({ v: "8:00" });
    expect(r[4].tri).toBeUndefined();
    expect(r[0].v).toBe("—");
  });

  it("no entry for today gives —, not an older night", () => {
    const r = habitReadouts({ ...base, habits: [], checks: new Map(), sleepLogs: [makeNight("2026-11-16", "23:00", "07:00")] });
    expect(r[5].v).toBe("—");
  });
});

describe("this week: a drop", () => {
  const a = makeHabit("A");
  const b = makeHabit("B");
  const earlier = ["2026-11-09", "2026-11-10"];
  const checks = (todayDone: boolean): Checks =>
    new Map([
      ["A", new Set([...earlier, "2026-11-16", ...(todayDone ? [TODAY] : [])])],
      ["B", new Set([...earlier, ...(todayDone ? [TODAY] : [])])],
    ]);

  it("the week drop only after checking today's plan", () => {
    const before = habitReadouts({ ...base, habits: [a, b], checks: checks(false), sleepLogs: [] });
    expect(before[2].v).toBe("25");
    expect(before[2].tri).toBeUndefined();
    const after = habitReadouts({ ...base, habits: [a, b], checks: checks(true), sleepLogs: [] });
    expect(after[2]).toMatchObject({ v: "75", tri: { dir: "dn", h: "−25 pkt mniej niż w poprzednim tygodniu" } });
  });

  it("an equal result has \"=\"", () => {
    const equalChecks: Checks = new Map([["A", new Set([...earlier, "2026-11-16", TODAY])]]);
    const r = habitReadouts({ ...base, habits: [a], checks: equalChecks, sleepLogs: [] });
    expect(r[2].tri).toMatchObject({ dir: "eq", h: "Tyle samo co w poprzednim tygodniu" });
  });

  it("average sleep different by less than 5 minutes is \"=\"", () => {
    const night = (date: string, wokeAt: string) => makeNight(date, "23:00", wokeAt);
    const badge = (wokeAt: string) =>
      habitReadouts({ ...base, habits: [], checks: new Map(), sleepLogs: [night("2026-11-08", "07:00"), night("2026-11-16", wokeAt)] })[4].tri;
    expect([badge("07:04")?.dir, badge("07:05")?.dir, badge("06:55")?.dir]).toEqual(["eq", "up", "dn"]);
  });

  it("a week from Sunday: the caption and numbers from Sunday, not from Monday", () => {
    // Sunday 15 November (a week from Sunday): 3/3 days; before, 8–10 November: only 8 November (1/3)
    const checks: Checks = new Map([["A", new Set(["2026-11-15", "2026-11-16", TODAY, "2026-11-08"])]]);
    const r = habitReadouts({ ...base, weekStart: "sun", habits: [a], checks, sleepLogs: [] });
    expect(r[2]).toMatchObject({ v: "100", sub: "od nd do dziś", tri: { dir: "up", h: "+67 pkt więcej niż w poprzednim tygodniu" } });
    expect(r[2].tip.rows).toEqual([{ k: "Od nd do dziś", v: "100%" }, { k: "Poprzedni tydzień", v: "33%" }]);
  });
});

describe("dayAxis", () => {
  const axisFor = (sleep: SleepLog | null, habits: Habit[] = [], checks: Checks = new Map()) =>
    dayAxis({ habits, checks, sleep, bedtime: "23:30", today: TODAY, nowMin: 600, weekStart: "mon" });

  it("sleep 00:40–08:10 lies from 40 to 490", () => {
    const axis = axisFor(makeNight(TODAY, "00:40", "08:10"));
    expect([axis.sleepFrom, axis.sleepTo]).toEqual([40, 490]);
  });

  it("sleep 23:40–07:20 lies from −20 to 440", () => {
    const axis = axisFor(makeNight(TODAY, "23:40", "07:20"));
    expect([axis.sleepFrom, axis.sleepTo]).toEqual([-20, 440]);
  });

  it("no sleep, and the plan from bedtime", () => {
    const axis = axisFor(null);
    expect([axis.sleepFrom, axis.sleepTo, axis.planFrom]).toEqual([null, null, 1410]);
  });

  it("habits closer than 150 min get consecutive lanes, a time past 62% of the width is at the end, late ones are marked", () => {
    const hs = [makeHabit("Woda", "08:00"), makeHabit("Ruch", "09:00"), makeHabit("Czytanie", "21:00"), makeHabit("Suplementy")];
    const axis = axisFor(null, hs, new Map([["Ruch", new Set([TODAY])]]));
    expect(axis.timed.map((item) => [item.habit.id, item.min, item.lane, item.end, item.done, item.late])).toEqual([
      ["Woda", 480, 0, false, false, true],
      ["Ruch", 540, 1, false, true, false],
      ["Czytanie", 1260, 0, true, false, false],
    ]);
    expect(axis.allDay.map((item) => item.habit.id)).toEqual(["Suplementy"]);
  });
});

describe("dueToday", () => {
  const weekly: ScheduleVersion = { validFrom: "2026-01-01", type: "times_per_week", weekdays: [], timesPerWeek: 2 };
  const x = makeHabit("X", null, [weekly]);

  it("planned today yes, unplanned no", () => {
    const wt = makeHabit("W", null, [{ ...daily, type: "weekdays", weekdays: [1] }]);
    expect(dueToday(makeHabit("D"), new Map(), TODAY, "mon")).toBe(true);
    expect(dueToday(wt, new Map(), TODAY, "mon")).toBe(false);
  });

  it("X per week: until the goal is met or when checked today", () => {
    expect(dueToday(x, new Map(), TODAY, "mon")).toBe(true);
    const goalMet: Checks = new Map([["X", new Set(["2026-11-16", "2026-11-17"])]]);
    expect(dueToday(x, goalMet, TODAY, "mon")).toBe(true); // checked today
    const once = makeHabit("J", null, [{ ...weekly, timesPerWeek: 1 }]);
    expect(dueToday(once, new Map([["J", new Set(["2026-11-16"])]]), TODAY, "mon")).toBe(false); // the goal was met yesterday
  });
});

describe("dayLead", () => {
  const lead = (habits: Habit[], checks: Checks = new Map(), nowMin = 980) => {
    const axis = dayAxis({ habits, checks, sleep: null, bedtime: "23:30", today: TODAY, nowMin, weekStart: "mon" });
    return dayLead({ due: [...axis.allDay, ...axis.timed], nowMin, clock: "24", bedtime: "23:30" });
  };

  it("inflects the number and gives the next habit with a time", () => {
    expect(lead([makeHabit("Czytanie", "21:30"), makeHabit("Woda")])).toEqual({
      left: "Zostały 2 nawyki na dziś",
      next: "następny: Czytanie o 21:30 · za 5 h 10 min",
    });
    expect(lead([makeHabit("A")])).toEqual({ left: "Został 1 nawyk na dziś", next: "pozostałe nawyki nie mają godziny" });
    expect(lead(["A", "B", "C", "D", "E"].map((n) => makeHabit(n))).left).toBe("Zostało 5 nawyków na dziś");
  });

  it("a past time is not a missing time", () => {
    expect(lead([makeHabit("Rano", "08:00")]).next).toBe("na dziś nie ma już kolejnej godziny");
    const [todayReadout] = habitReadouts({ ...base, nowMin: 980, habits: [makeHabit("Rano", "08:00")], checks: new Map(), sleepLogs: [] });
    expect(todayReadout.note).toBe("pora minęła");
  });

  it("all done and a day without a plan", () => {
    expect(lead([makeHabit("A")], new Map([["A", new Set([TODAY])]]))).toEqual({
      left: "Komplet na dziś",
      next: "wszystko odhaczone — zostaje tylko sen o 23:30",
    });
    expect(lead([])).toEqual({ left: "Dziś nic nie jest zaplanowane", next: "" });
  });
});

describe("habitHistory", () => {
  const history = (habits: Habit[], habit: Habit | null, checks: Checks) =>
    habitHistory({ habits, habit, checks, today: TODAY, weekStart: "mon" });
  const day = (h: ReturnType<typeof history>, date: string) => h.weeks.flat().find((d) => d.date === date);

  it("all: the average daily share, also with an archived habit", () => {
    const a = makeHabit("A", null, [{ ...daily, validFrom: "2026-11-16" }]);
    const b = makeHabit("B", null, [{ ...daily, validFrom: "2026-11-16" }, { ...daily, validFrom: TODAY, type: "paused" }]);
    // 16 November: 1 of 2, 17 November: 1 of 1 (B is already archived)
    const h = history([a, b], null, new Map([["A", new Set(["2026-11-16", TODAY])]]));
    expect(h.percent).toBe(75);
    expect(h.weeks).toHaveLength(26);
    expect(day(h, "2026-11-16")).toMatchObject({ level: 2, text: "16.11: 1 z 2 nawyków" });
    expect(day(h, TODAY)).toMatchObject({ level: 4, text: "17.11: 1 z 1 nawyku" });
    expect(day(h, "2026-11-15")).toMatchObject({ level: null, text: "15.11: nie w planie" });
    expect(day(h, "2026-11-18")).toMatchObject({ level: null, text: "18.11: jeszcze przed nami" });
  });

  it("one habit: planned days, and X per week against the expected ones", () => {
    const monWed = makeHabit("R", null, [{ validFrom: "2026-11-09", type: "weekdays", weekdays: [1, 3], timesPerWeek: null }]);
    const h = history([], monWed, new Map([["R", new Set(["2026-11-09", "2026-11-16"])]]));
    expect(h.percent).toBe(67);
    expect(day(h, "2026-11-11")?.text).toBe("11.11: niezrobione");
    expect(day(h, "2026-11-12")?.text).toBe("12.11: nie w planie");

    // 14 days × 3/7 = 6 expected, 3 done
    const x = makeHabit("X", null, [{ validFrom: "2026-11-04", type: "times_per_week", weekdays: [], timesPerWeek: 3 }]);
    expect(history([], x, new Map([["X", new Set(["2026-11-05", "2026-11-06", "2026-11-12"])]])).percent).toBe(50);
  });

  it("without habits there is no percentage", () => {
    expect(history([], null, new Map()).percent).toBeNull();
  });
});
