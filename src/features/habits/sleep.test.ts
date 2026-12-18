import { describe, expect, it } from "vitest";
import {
  nightTitle,
  sleepMinutes,
  sleepStats,
  sleepSummary,
  nightLog,
  nightToLog,
  eveningReminder,
  sleepWindow,
  sleepRegularity,
  type SleepLog,
} from "./sleep";

describe("sleepMinutes", () => {
  it("counts across midnight and returns null for equal times", () => {
    expect(sleepMinutes("23:30", "00:15")).toBe(45);
    expect(sleepMinutes("00:30", "07:00")).toBe(390);
    expect(sleepMinutes("23:48", "07:00")).toBe(432);
    expect(sleepMinutes("07:00", "07:00")).toBeNull();
  });
});

describe("nightTitle", () => {
  it("\"ze\" before \"środy\"", () => {
    expect(nightTitle("2026-11-19")).toBe("Noc ze środy na czwartek");
    expect(nightTitle("2026-11-18")).toBe("Noc z wtorku na środę");
  });

  it("weekdays", () => {
    expect(nightTitle("2026-11-17")).toBe("Noc z poniedziałku na wtorek");
    expect(nightTitle("2026-11-15")).toBe("Noc z soboty na niedzielę");
  });
});

describe("sleepStats", () => {
  const entry = (date: string, sleptAt: string, wokeAt: string): SleepLog => ({
    date,
    sleptAt,
    wokeAt,
    wakeups: null,
    feeling: null,
    tags: [],
    note: null,
  });

  it("the average only from days with an entry", () => {
    const logs = [
      entry("2026-11-17", "23:00", "07:00"), // 480
      entry("2026-11-15", "00:00", "07:00"), // 420
      entry("2026-10-01", "22:00", "08:00"), // outside the range
    ];
    const s = sleepStats(logs, "2026-11-17", 14, 450);
    expect(s.avg).toBe(450);
    expect(s.metGoal).toBe(1);
    expect(s.bars).toHaveLength(14);
    expect(s.bars[0].date).toBe("2026-11-04");
    expect(s.bars[13]).toEqual({ date: "2026-11-17", minutes: 480, met: true });
    expect(s.bars[12]).toEqual({
      date: "2026-11-16",
      minutes: null,
      met: false,
    });
    expect(s.bars[11]).toEqual({
      date: "2026-11-15",
      minutes: 420,
      met: false,
    });
  });

  it("no entries: avg null", () => {
    const s = sleepStats([], "2026-11-17", 30, 480);
    expect(s.avg).toBeNull();
    expect(s.metGoal).toBe(0);
    expect(s.bars).toHaveLength(30);
  });
});

describe("regularity", () => {
  it("times on both sides of midnight lie next to each other", () => {
    expect(sleepRegularity(["23:30", "00:30"])).toBe(30);
    expect(sleepRegularity([])).toBeNull();
  });
});

describe("a 7-day range and nightLog", () => {
  const entry = (date: string): SleepLog => ({ date, sleptAt: "23:00", wokeAt: "07:00", feeling: null, tags: [], note: null, wakeups: null });

  it("sleepStats and sleepSummary count a 7-day window", () => {
    const logs = [entry("2026-11-17"), entry("2026-11-11"), entry("2026-11-10")];
    expect(sleepStats(logs, "2026-11-17", 7, 480).bars).toHaveLength(7);
    expect(sleepSummary(logs, "2026-11-17", 7, 480).nights).toBe(2);
  });

  it("nightLog returns only an entry with today's wake-up date", () => {
    expect(nightLog([entry("2026-11-16")], "2026-11-17")).toBeNull();
    expect(nightLog([entry("2026-11-16"), entry("2026-11-17")], "2026-11-17")?.date).toBe("2026-11-17");
  });

  it("a new entry: the latest night without one among the last three, and today's when all have one", () => {
    expect(nightToLog([], "2026-11-17")).toBe("2026-11-17");
    expect(nightToLog([entry("2026-11-17"), entry("2026-11-15")], "2026-11-17")).toBe("2026-11-16");
    expect(nightToLog(["2026-11-17", "2026-11-16", "2026-11-15"].map(entry), "2026-11-17")).toBe("2026-11-17");
  });
});

it("eveningReminder: half an hour before sleep, 23:55 at the latest", () => {
  expect(["23:00", "00:15", "00:30", "01:00"].map(eveningReminder)).toEqual(["22:30", "23:45", "23:55", "23:55"]);
});

it("sleepWindow: 21:00–9:00, wider by full hours for nights and a plan outside it", () => {
  expect(sleepWindow("23:00", [{ startMin: null, minutes: null }])).toEqual({ from: 540, to: 1260 });
  // 20:40–4:40 and 3:40–12:20 → 20:00–13:00
  expect(sleepWindow("23:00", [{ startMin: 520, minutes: 480 }, { startMin: 940, minutes: 520 }])).toEqual({ from: 480, to: 1500 });
  expect(sleepWindow("20:30", [])).toEqual({ from: 480, to: 1260 });
});
