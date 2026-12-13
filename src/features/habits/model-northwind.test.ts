import { describe, expect, it } from "vitest";
import { addDays } from "@/features/calendar/view-range";
import {
  habitInitials,
  lastSevenDays,
  weeklyRates,
  weeksBefore,
  type Checks,
  type Habit,
  type ScheduleVersion,
} from "./model";
import { sleepSummary, sleepTimeBars, type SleepLog } from "./sleep";

// 2026-11-17 to wtorek
const DZIS = "2026-11-17";

function nawyk(id: string, schedules: ScheduleVersion[], name = id): Habit {
  return { id, name, remindAt: null, showOnToday: true, createdAt: "2026-01-01T00:00:00Z", countsReading: false, icon: "act", color: "szalwia", links: [], schedules };
}
const codziennie = (validFrom: string): ScheduleVersion => ({ validFrom, type: "daily", weekdays: [], timesPerWeek: null });
const dni = (validFrom: string, weekdays: number[]): ScheduleVersion => ({ validFrom, type: "weekdays", weekdays, timesPerWeek: null });
const razy = (validFrom: string, n: number): ScheduleVersion => ({ validFrom, type: "times_per_week", weekdays: [], timesPerWeek: n });
const odh = (id: string, ...daty: string[]): Checks => new Map([[id, new Set(daty)]]);

describe("habitInitials", () => {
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
  it("zmiana harmonogramu w niedzielę: tydzień liczy się celem z większości dni", () => {
    const h = nawyk("a", [razy("2026-10-01", 3), dni("2026-11-01", [1, 3, 5])]);
    const t = weeklyRates(h, odh("a", "2026-10-27", "2026-10-29"), DZIS, "mon", 4);
    expect(t.map((x) => x.target)).toEqual([3, 3, 3, 3]);
    expect(t[0]).toEqual({ from: "2026-10-26", done: 2, target: 3 });
  });

  it("zmiana w niedzielę z „codziennie” na 2× zostawia cel z dni", () => {
    const h = nawyk("a", [codziennie("2026-10-01"), razy("2026-11-15", 2)]);
    const dniPrzed = ["09", "10", "11", "12", "13", "14"].map((d) => `2026-11-${d}`);
    expect(weeklyRates(h, odh("a", ...dniPrzed), DZIS, "mon", 2)).toEqual([
      { from: "2026-11-09", done: 6, target: 6 },
      { from: "2026-11-16", done: 0, target: 2 },
    ]);
  });

  it("archiwizacja: X/tydz. pod koniec tygodnia zostawia cel, na początku nie; dni z planu liczą się do przerwy", () => {
    const cel = (v: ScheduleVersion, od: string) => weeklyRates(nawyk("a", [v, { ...codziennie(od), type: "paused" }]), new Map(), DZIS, "mon", 2)[0].target;
    expect(cel(razy("2026-10-01", 3), "2026-11-13")).toBe(3);
    expect(cel(razy("2026-10-01", 3), "2026-11-10")).toBe(0);
    expect(cel(dni("2026-10-01", [1, 3, 5]), "2026-11-12")).toBe(2);
  });

  it("przywrócenie w środku tygodnia nie zeruje celu", () => {
    const h = nawyk("a", [razy("2026-10-01", 3), { ...codziennie("2026-11-01"), type: "paused" }, razy("2026-11-14", 3)]);
    expect(weeklyRates(h, new Map(), DZIS, "mon", 2)[0].target).toBe(3);
  });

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

it("weeksBefore liczy 84 dni do dnia przed archiwizacją, od najstarszego tygodnia", () => {
  const wszystkie = Array.from({ length: 100 }, (_, i) => addDays(DZIS, i - 90));
  const tygodnie = weeksBefore(odh("a", ...wszystkie), "a", DZIS);
  expect(tygodnie).toEqual(Array(12).fill(7));
  // Pierwszy i ostatni dzień okna; dzień archiwizacji i 85. dzień wstecz już poza nim
  const brzegi = odh("a", addDays(DZIS, -85), addDays(DZIS, -84), addDays(DZIS, -1), DZIS);
  expect(weeksBefore(brzegi, "a", DZIS)).toEqual([1, ...Array(10).fill(0), 1]);
  expect(weeksBefore(new Map(), "a", DZIS)).toEqual(Array(12).fill(0));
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
