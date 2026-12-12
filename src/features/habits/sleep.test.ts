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
  it("liczy przez północ i zwraca null dla równych godzin", () => {
    expect(sleepMinutes("23:30", "00:15")).toBe(45);
    expect(sleepMinutes("00:30", "07:00")).toBe(390);
    expect(sleepMinutes("23:48", "07:00")).toBe(432);
    expect(sleepMinutes("07:00", "07:00")).toBeNull();
  });
});

describe("nightTitle", () => {
  it("„ze” przed „środy”", () => {
    expect(nightTitle("2026-11-19")).toBe("Noc ze środy na czwartek");
    expect(nightTitle("2026-11-18")).toBe("Noc z wtorku na środę");
  });

  it("dni tygodnia", () => {
    expect(nightTitle("2026-11-17")).toBe("Noc z poniedziałku na wtorek");
    expect(nightTitle("2026-11-15")).toBe("Noc z soboty na niedzielę");
  });
});

describe("sleepStats", () => {
  const wpis = (date: string, sleptAt: string, wokeAt: string): SleepLog => ({
    date,
    sleptAt,
    wokeAt,
    wakeups: null,
    feeling: null,
    tags: [],
    note: null,
  });

  it("średnia tylko z dni z wpisem", () => {
    const logs = [
      wpis("2026-11-17", "23:00", "07:00"), // 480
      wpis("2026-11-15", "00:00", "07:00"), // 420
      wpis("2026-10-01", "22:00", "08:00"), // poza zakresem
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

  it("brak wpisów: avg null", () => {
    const s = sleepStats([], "2026-11-17", 30, 480);
    expect(s.avg).toBeNull();
    expect(s.metGoal).toBe(0);
    expect(s.bars).toHaveLength(30);
  });
});

describe("regularność", () => {
  it("godziny po obu stronach północy leżą obok siebie", () => {
    expect(sleepRegularity(["23:30", "00:30"])).toBe(30);
    expect(sleepRegularity([])).toBeNull();
  });
});

describe("zakres 7 dni i nightLog", () => {
  const wpis = (date: string): SleepLog => ({ date, sleptAt: "23:00", wokeAt: "07:00", feeling: null, tags: [], note: null, wakeups: null });

  it("sleepStats i sleepSummary liczą okno 7 dni", () => {
    const logs = [wpis("2026-11-17"), wpis("2026-11-11"), wpis("2026-11-10")];
    expect(sleepStats(logs, "2026-11-17", 7, 480).bars).toHaveLength(7);
    expect(sleepSummary(logs, "2026-11-17", 7, 480).nights).toBe(2);
  });

  it("nightLog zwraca tylko wpis z dzisiejszą datą pobudki", () => {
    expect(nightLog([wpis("2026-11-16")], "2026-11-17")).toBeNull();
    expect(nightLog([wpis("2026-11-16"), wpis("2026-11-17")], "2026-11-17")?.date).toBe("2026-11-17");
  });

  it("„Nowy wpis”: najnowsza noc bez wpisu z trzech ostatnich, a gdy wszystkie są — dzisiejsza", () => {
    expect(nightToLog([], "2026-11-17")).toBe("2026-11-17");
    expect(nightToLog([wpis("2026-11-17"), wpis("2026-11-15")], "2026-11-17")).toBe("2026-11-16");
    expect(nightToLog(["2026-11-17", "2026-11-16", "2026-11-15"].map(wpis), "2026-11-17")).toBe("2026-11-17");
  });
});

it("eveningReminder: pół godziny przed snem, najpóźniej 23:55", () => {
  expect(["23:00", "00:15", "00:30", "01:00"].map(eveningReminder)).toEqual(["22:30", "23:45", "23:55", "23:55"]);
});

it("sleepWindow: 21:00–9:00, szerzej o pełne godziny dla nocy i planu spoza okna", () => {
  expect(sleepWindow("23:00", [{ startMin: null, minutes: null }])).toEqual({ from: 540, to: 1260 });
  // 20:40–4:40 i 3:40–12:20 → 20:00–13:00
  expect(sleepWindow("23:00", [{ startMin: 520, minutes: 480 }, { startMin: 940, minutes: 520 }])).toEqual({ from: 480, to: 1500 });
  expect(sleepWindow("20:30", [])).toEqual({ from: 480, to: 1260 });
});
