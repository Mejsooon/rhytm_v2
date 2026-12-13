import { describe, expect, it } from "vitest";
import type { Habit } from "@/features/habits/model";
import {
  blocksCountLabel,
  todayHabits,
  isoWeekNumber,
  parseQuickRun,
  weekStart,
} from "./model";

// 2026-11-18 to środa; tydzień od pn: 16–22.11, od nd: 15–21.11
const DZIS = "2026-11-18";
const PN = "2026-11-16";

function nawyk(id: string, validFrom: string): Habit {
  return {
    id,
    name: id,
    remindAt: null,
    showOnToday: true,
    createdAt: "2026-01-01T00:00:00Z",
    countsReading: false,
    icon: "act",
    color: "szalwia",
    links: [],
    schedules: [{ validFrom, type: "daily", weekdays: [], timesPerWeek: null }],
  };
}

describe("weekStart i isoWeekNumber", () => {
  it("początek tygodnia od pn i od nd, numer ISO", () => {
    expect(weekStart("2026-11-18", "mon")).toBe("2026-11-16");
    expect(weekStart("2026-11-18", "sun")).toBe("2026-11-15");
    // niedziela przy tygodniu od pn należy do tygodnia, który się kończy
    expect(weekStart("2026-11-22", "mon")).toBe("2026-11-16");
    expect(weekStart("2026-11-22", "sun")).toBe("2026-11-22");
    expect(isoWeekNumber("2026-11-17")).toBe(47);
  });
});

describe("parseQuickRun", () => {
  it("dystans przed km i rodzaj ze słów", () => {
    expect(parseQuickRun("8 km spokojnie")).toEqual({
      distanceKm: 8,
      kind: "easy",
    });
    expect(parseQuickRun("10,5km tempo")).toEqual({
      distanceKm: 10.5,
      kind: "tempo",
    });
    expect(parseQuickRun("długi bieg")).toEqual({
      distanceKm: null,
      kind: "long",
    });
    expect(parseQuickRun("Interwały 6 KM")).toEqual({
      distanceKm: 6,
      kind: "intervals",
    });
    expect(parseQuickRun("zawody 21.1 km")).toEqual({
      distanceKm: 21.1,
      kind: "race",
    });
    // kilka słów rodzaju: wygrywa to, które jest pierwsze w tekście
    expect(parseQuickRun("tempo potem spokojnie").kind).toBe("tempo");
    expect(parseQuickRun("spokojnie, potem tempo").kind).toBe("easy");
    expect(parseQuickRun("12 km długi z interwałami").kind).toBe("long");
    // liczba bez „km” nie jest dystansem
    expect(parseQuickRun("bieg o 7")).toEqual({
      distanceKm: null,
      kind: "easy",
    });
  });
});

describe("todayHabits", () => {
  const tpt: Habit = {
    ...nawyk("x", "2026-01-01"),
    schedules: [
      {
        validFrom: "2026-01-01",
        type: "times_per_week",
        weekdays: [],
        timesPerWeek: 2,
      },
    ],
  };
  // środa 18.11 ma numer 3; nawyk tylko pn
  const tylkoPn: Habit = {
    ...nawyk("pn", "2026-01-01"),
    schedules: [
      {
        validFrom: "2026-01-01",
        type: "weekdays",
        weekdays: [1],
        timesPerWeek: null,
      },
    ],
  };
  const przyszly = nawyk("p", "2026-12-01");

  it("zaplanowane dziś + X/tydz., w kolejności wejścia, z passą i etykietą", () => {
    const codzienny = nawyk("d", "2026-01-01");
    const wynik = todayHabits({
      today: DZIS,
      weekStart: "mon",
      habits: [codzienny, tylkoPn, tpt, przyszly],
      checks: new Map([
        ["d", new Set(["2026-11-15", "2026-11-16", "2026-11-17", DZIS])],
        ["x", new Set(["2026-11-17"])],
      ]),
    });
    expect(wynik.map((h) => h.id)).toEqual(["d", "x"]);
    // 18, 17, 16, 15 odhaczone; 14 nie → passa 4 (dziś odhaczone)
    expect(wynik[0]).toEqual({
      id: "d",
      name: "d",
      done: true,
      streak: { value: 4, unit: "days" },
      streakLabel: "4 dni z rzędu",
      hot: true,
    });
    // X/tydz.: 1 odhaczenie z 2 w bieżącym tygodniu (niespełniony nie przerywa), wcześniej brak
    expect(wynik[1]).toMatchObject({
      done: false,
      streak: { value: 0, unit: "weeks" },
      streakLabel: "zacznij passę",
      hot: false,
    });
  });

  it("etykiety: 1 dzień, tygodnie, próg „hot” przy 3", () => {
    const d = nawyk("d", "2026-01-01");
    const jeden = todayHabits({
      today: DZIS,
      weekStart: "mon",
      habits: [d],
      checks: new Map([["d", new Set(["2026-11-17"])]]),
    })[0];
    expect(jeden.streakLabel).toBe("1 dzień z rzędu");
    expect(jeden.hot).toBe(false);
    const trzy = todayHabits({
      today: DZIS,
      weekStart: "mon",
      habits: [d],
      checks: new Map([
        ["d", new Set(["2026-11-15", "2026-11-16", "2026-11-17"])],
      ]),
    })[0];
    expect(trzy.streakLabel).toBe("3 dni z rzędu");
    expect(trzy.hot).toBe(true);
    // X/tydz. spełnione w bieżącym tygodniu (pn i dziś) → 1 tydzień
    const tyg = todayHabits({
      today: DZIS,
      weekStart: "mon",
      habits: [tpt],
      checks: new Map([["x", new Set(["2026-11-16", DZIS])]]),
    })[0];
    expect(tyg.streak).toEqual({ value: 1, unit: "weeks" });
    expect(tyg.streakLabel).toBe("1 tyg. z rzędu");
  });

  it("X/tydz. z celem spełnionym w tym tygodniu znika, chyba że jest odhaczony dziś", () => {
    const lista = (...dni: string[]) =>
      todayHabits({ today: DZIS, weekStart: "mon", habits: [tpt], checks: new Map([["x", new Set(dni)]]) }).map((h) => h.done);
    expect(lista("2026-11-16", "2026-11-17")).toEqual([]);
    expect(lista("2026-11-16", "2026-11-17", DZIS)).toEqual([true]);
    // niedziela 15.11 to poprzedni tydzień
    expect(lista("2026-11-15", "2026-11-17")).toEqual([false]);
  });

  it("pomija nawyki z wyłączonym „pokaż na Dziś”", () => {
    const wynik = todayHabits({
      today: DZIS,
      weekStart: "mon",
      habits: [
        nawyk("a", "2026-01-01"),
        { ...nawyk("b", "2026-01-01"), showOnToday: false },
        { ...tpt, showOnToday: false },
      ],
      checks: new Map(),
    });
    expect(wynik.map((h) => h.id)).toEqual(["a"]);
  });

  it("dzień zaplanowany tylko w poniedziałek pojawia się w poniedziałek", () => {
    const wynik = todayHabits({
      today: PN,
      weekStart: "mon",
      habits: [tylkoPn],
      checks: new Map(),
    });
    expect(wynik.map((h) => h.id)).toEqual(["pn"]);
  });
});

describe("blocksCountLabel", () => {
  it("odmiana", () => {
    expect(
      [0, 1, 2, 4, 5, 11, 12, 14, 15, 21, 22, 24, 25, 112].map(
        blocksCountLabel,
      ),
    ).toEqual([
      "0 bloków",
      "1 blok",
      "2 bloki",
      "4 bloki",
      "5 bloków",
      "11 bloków",
      "12 bloków",
      "14 bloków",
      "15 bloków",
      "21 bloków",
      "22 bloki",
      "24 bloki",
      "25 bloków",
      "112 bloków",
    ]);
  });
});
