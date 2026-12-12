import { describe, expect, it } from "vitest";
import {
  HABIT_COLORS,
  habitColor,
  habitInitials,
  habitsKpis,
  lastSevenDays,
  weeklyRates,
  type Checks,
  type Habit,
  type ScheduleVersion,
} from "./model";
import { sleepSummary, sleepTimeBars, type SleepLog } from "./sleep";

// 2026-11-17 to wtorek
const DZIS = "2026-11-17";

function nawyk(id: string, schedules: ScheduleVersion[], name = id): Habit {
  return { id, name, remindAt: null, showOnToday: true, createdAt: "2026-01-01T00:00:00Z", icon: "act", color: "szalwia", links: [], schedules };
}
const codziennie = (validFrom: string): ScheduleVersion => ({ validFrom, type: "daily", weekdays: [], timesPerWeek: null });
const dni = (validFrom: string, weekdays: number[]): ScheduleVersion => ({ validFrom, type: "weekdays", weekdays, timesPerWeek: null });
const razy = (validFrom: string, n: number): ScheduleVersion => ({ validFrom, type: "times_per_week", weekdays: [], timesPerWeek: n });
const odh = (id: string, ...daty: string[]): Checks => new Map([[id, new Set(daty)]]);

describe("kolor i inicjały", () => {
  it("ta sama nazwa daje ten sam kolor z palety 6", () => {
    expect(habitColor("Woda 2 l")).toBe(habitColor("  woda 2 L "));
    expect(HABIT_COLORS).toContain(habitColor("Cokolwiek"));
    expect(HABIT_COLORS).toHaveLength(6);
  });
  it("inicjały", () => {
    expect(habitInitials("Czytanie 20 min")).toBe("CZ");
    expect(habitInitials("Bez telefonu po 23:00")).toBe("BT");
    expect(habitInitials("Woda 2 l")).toBe("WO");
    expect(habitInitials("Woda")).toBe("WO");
    expect(habitInitials("  ")).toBe("?");
  });
});

describe("lastSevenDays", () => {
  it("pn · śr · pt: dni poza harmonogramem to off, niezrobione z planem missed, dziś bez odhaczenia future", () => {
    const h = nawyk("r", [dni("2026-10-01", [1, 3, 5])]); // pn, śr, pt
    // okno: śr 11 … wt 17
    const stany = lastSevenDays(h, odh("r", "2026-11-11", "2026-11-13"), DZIS);
    expect(stany).toEqual(["done", "off", "done", "off", "off", "missed", "off"]);
  });
  it("dzień planowy dziś bez odhaczenia = future; nawyk założony w środku okna ma wcześniejsze dni off", () => {
    const h = nawyk("w", [codziennie("2026-11-15")]);
    expect(lastSevenDays(h, new Map(), DZIS)).toEqual(["off", "off", "off", "off", "missed", "missed", "future"]);
  });
});

describe("weeklyRates", () => {
  it("3× w tygodniu z 2 odhaczeniami → done 2, target 3; tygodnie przed założeniem mają target 0", () => {
    const h = nawyk("x", [razy("2026-11-02", 3)]);
    const w = weeklyRates(h, odh("x", "2026-11-16", "2026-11-17"), DZIS, "mon", 3);
    expect(w).toEqual([
      { from: "2026-11-02", done: 0, target: 3 },
      { from: "2026-11-09", done: 0, target: 3 },
      { from: "2026-11-16", done: 2, target: 3 },
    ]);
    expect(weeklyRates(h, new Map(), DZIS, "mon", 4)[0]).toEqual({ from: "2026-10-26", done: 0, target: 0 });
  });
  it("pn · śr · pt ma cel 3 w pełnym tygodniu", () => {
    const h = nawyk("r", [dni("2026-10-01", [1, 3, 5])]);
    expect(weeklyRates(h, new Map(), DZIS, "mon", 1)[0].target).toBe(3);
  });
});

describe("habitsKpis", () => {
  const baza = { today: DZIS, weekStart: "mon" as const, range: "week" as const, avgSleepMin: null, prevAvgSleepMin: null, goalMin: 480 };
  it("brak nawyków: bez NaN, kreski i „brak danych”", () => {
    const k = habitsKpis({ ...baza, habits: [], checks: new Map() });
    expect(k).toHaveLength(4);
    expect(k[0]).toMatchObject({ value: "—", delta: "brak danych" });
    expect(k[2].value).toBe("—");
    expect(JSON.stringify(k)).not.toContain("NaN");
  });
  it("dziś 1/2 → „zostało 1”; sen z różnicą", () => {
    const hs = [nawyk("a", [codziennie("2026-11-01")]), nawyk("b", [codziennie("2026-11-01")])];
    const k = habitsKpis({ ...baza, habits: hs, checks: odh("a", DZIS), avgSleepMin: 445, prevAvgSleepMin: 441 });
    expect(k[0]).toMatchObject({ value: "1/2", delta: "zostało 1", tone: "eq" });
    expect(k[3]).toMatchObject({ value: "7:25", unit: "/ 8:00", delta: "+4 min", tone: "up" });
  });
  it("miesiąc: etykieta to nazwa miesiąca", () => {
    const k = habitsKpis({ ...baza, range: "month", habits: [nawyk("a", [codziennie("2026-11-01")])], checks: new Map() });
    expect(k[2].label).toBe("Listopad");
  });
});

describe("sleep: pory i podsumowanie", () => {
  const log = (date: string, sleptAt: string, wokeAt: string): SleepLog => ({ date, sleptAt, wokeAt, wakeups: null, feeling: null, tags: [], note: null });
  it("słupki pór: 23:40→07:20 i po północy leży później; brak wpisu = null", () => {
    const b = sleepTimeBars([log("2026-11-17", "23:40", "07:20"), log("2026-11-16", "00:30", "08:00")], DZIS, 14);
    expect(b).toHaveLength(14);
    expect(b[13]).toEqual({ date: DZIS, startMin: 700, minutes: 460 });
    expect(b[12].startMin).toBe(750);
    expect(b[0]).toEqual({ date: "2026-11-04", startMin: null, minutes: null });
  });
  it("sleepSummary bez wpisów: same null", () => {
    expect(sleepSummary([], DZIS, 14, 480)).toEqual({ avg: null, metGoal: 0, nights: 0, regularity: null, avgSleptAt: null, avgWokeAt: null });
  });
  it("sleepSummary: średnie godziny", () => {
    const s = sleepSummary([log("2026-11-17", "23:00", "07:00"), log("2026-11-16", "23:00", "07:00")], DZIS, 14, 480);
    expect(s).toMatchObject({ avg: 480, metGoal: 2, nights: 2, regularity: 0, avgSleptAt: 1380, avgWokeAt: 420 });
  });
});
