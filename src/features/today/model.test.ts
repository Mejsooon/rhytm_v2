import { describe, expect, it } from "vitest";
import {
  expandOccurrences,
  type BlockRow,
  type ExceptionRow,
} from "@/features/calendar/occurrences";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import type { Habit } from "@/features/habits/model";
import type { SportItem } from "@/features/sport/model";
import type { TaskRow } from "@/features/tasks/model";
import {
  blocksCountLabel,
  dayPlan,
  todayHabits,
  isoWeekNumber,
  nowItem,
  parseQuickRun,
  quickWhenOptions,
  weekStart,
  type PlanItem,
} from "./model";

// 2026-11-18 to środa; tydzień od pn: 16–22.11, od nd: 15–21.11
const DZIS = "2026-11-18";
const PN = "2026-11-16";

function zadanie(id: string, nadpisz: Partial<TaskRow>): TaskRow {
  return {
    id,
    user_id: "u1",
    title: id,
    block_id: "bx",
    occurrence_date: "2026-11-01",
    due_date: null,
    done: false,
    done_at: null,
    position: 0,
    created_at: null,
    ...nadpisz,
  };
}

function nawyk(id: string, validFrom: string): Habit {
  return {
    id,
    name: id,
    remindAt: null,
    showOnToday: true,
    createdAt: "2026-01-01T00:00:00Z",
    schedules: [{ validFrom, type: "daily", weekdays: [], timesPerWeek: null }],
  };
}

function trening(key: string, nadpisz: Partial<SportItem>): SportItem {
  return {
    key,
    kind: "run",
    sessionId: key,
    templateId: null,
    date: DZIS,
    startMin: 18 * 60,
    durationMin: 60,
    title: "Bieg",
    planned: false,
    showInCalendar: true,
    distanceKm: null,
    durationS: null,
    kcal: null,
    difficulty: null,
    runKind: "easy",
    note: null,
    ...nadpisz,
  };
}

function blok(nadpisz: Partial<BlockRow>): BlockRow {
  return {
    id: "b1",
    user_id: "u1",
    title: "Blok",
    category_id: null,
    note: null,
    start_local: `${DZIS}T08:00:00`,
    duration_min: 60,
    timezone: "Europe/Warsaw",
    recurrence: null,
    remind: false,
    created_at: null,
    updated_at: null,
    ...nadpisz,
  };
}

function kategoria(id: string, name: string, color: string): CategoryRow {
  return {
    id,
    user_id: "u1",
    name,
    color,
    position: 0,
    hidden: false,
    is_system: false,
    created_at: null,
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

describe("dayPlan", () => {
  const categories = [kategoria("k1", "Praca", "#2563eb")];
  const blocks = [
    blok({
      id: "seria",
      title: "Głęboka praca",
      category_id: "k1",
      start_local: "2026-11-02T10:30:00",
      duration_min: 120,
      recurrence: { freq: "daily" },
    }),
    blok({
      id: "odwolany",
      title: "Siłka rano",
      start_local: "2026-11-02T07:00:00",
      recurrence: { freq: "daily" },
    }),
    blok({
      id: "przesuniety",
      title: "Czytanie",
      start_local: "2026-11-02T20:00:00",
      duration_min: 30,
      recurrence: { freq: "daily" },
    }),
  ];
  const exceptions: ExceptionRow[] = [
    {
      block_id: "odwolany",
      user_id: "u1",
      occurrence_date: DZIS,
      kind: "cancelled",
      new_start_local: null,
      new_duration_min: null,
      new_title: null,
    },
    {
      block_id: "przesuniety",
      user_id: "u1",
      occurrence_date: DZIS,
      kind: "modified",
      new_start_local: `${DZIS}T06:00:00`,
      new_duration_min: null,
      new_title: null,
    },
  ];
  const occurrences = expandOccurrences(blocks, exceptions, DZIS, DZIS);
  const tasks = [
    zadanie("t1", {
      block_id: "seria",
      occurrence_date: DZIS,
      due_date: DZIS,
      done: true,
    }),
    zadanie("t2", { block_id: "seria", occurrence_date: DZIS, due_date: DZIS }),
    // zadanie z innego wystąpienia tej serii
    zadanie("t3", {
      block_id: "seria",
      occurrence_date: "2026-11-17",
      due_date: "2026-11-17",
    }),
  ];
  const sportItems = [
    trening("s:plan", { startMin: 18 * 60, planned: true, title: "Spokojny" }),
    trening("s:wczoraj", { date: "2026-11-17" }),
  ];

  it("bloki z wyjątkami i treningi dnia po godzinie", () => {
    const plan = dayPlan(occurrences, categories, tasks, sportItems, DZIS);
    expect(plan.map((p) => [p.key, p.startMin])).toEqual([
      ["przesuniety:2026-11-18", 360],
      ["seria:2026-11-18", 630],
      ["s:plan", 1080],
    ]);
    expect(plan[1]).toMatchObject({
      kind: "block",
      title: "Głęboka praca",
      endMin: 750,
      color: "#2563eb",
      categoryName: "Praca",
      planned: false,
      tasksDone: 1,
      tasksTotal: 2,
      sportKey: null,
    });
    expect(plan[1].occurrence?.blockId).toBe("seria");
    expect(plan[0]).toMatchObject({ color: "#a3a3a3", categoryName: null });
    expect(plan[2]).toMatchObject({
      kind: "run",
      title: "Spokojny",
      planned: true,
      color: "#c2410c",
      categoryName: "Sport",
      occurrence: null,
      sportKey: "s:plan",
      tasksTotal: 0,
    });
  });

  it("wystąpienie przeniesione z wczoraj na dziś jest w planie, zadania z oryginalnej daty", () => {
    const przeniesione = expandOccurrences(
      [
        blok({
          id: "spotkanie",
          title: "Spotkanie",
          start_local: "2026-11-03T09:00:00",
          recurrence: { freq: "weekly" }, // wtorki
        }),
      ],
      [
        {
          block_id: "spotkanie",
          user_id: "u1",
          occurrence_date: "2026-11-17",
          kind: "modified",
          new_start_local: `${DZIS}T15:00:00`,
          new_duration_min: 45,
          new_title: null,
        },
      ],
      DZIS,
      DZIS,
    );
    const zadania = [
      zadanie("p1", {
        block_id: "spotkanie",
        occurrence_date: "2026-11-17",
        due_date: DZIS,
        done: true,
      }),
    ];
    const plan = dayPlan(przeniesione, [], zadania, [], DZIS);
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({
      key: "spotkanie:2026-11-17",
      startMin: 900,
      endMin: 945,
      tasksDone: 1,
      tasksTotal: 1,
    });
  });

  it("trening przez północ kończy się o 24:00", () => {
    const plan = dayPlan(
      [],
      [],
      [],
      [trening("s:noc", { startMin: 23 * 60, durationMin: 120 })],
      DZIS,
    );
    expect(plan[0].endMin).toBe(1440);
  });
});

describe("nowItem", () => {
  const plan: PlanItem[] = [
    {
      key: "b:1",
      kind: "block",
      title: "Głęboka praca",
      startMin: 630,
      endMin: 750,
      color: "#2563eb",
      categoryName: "Praca",
      planned: false,
      tasksDone: 0,
      tasksTotal: 0,
      occurrence: null,
      sportKey: null,
    },
    {
      key: "s:1",
      kind: "run",
      title: "Bieg",
      startMin: 780,
      endMin: 840,
      color: "#c2410c",
      categoryName: "Sport",
      planned: true,
      tasksDone: 0,
      tasksTotal: 0,
      occurrence: null,
      sportKey: "s:1",
    },
  ];

  it("blok trwający teraz, koniec wyłączny, trening się nie liczy", () => {
    expect(nowItem(plan, 11 * 60 + 36)?.key).toBe("b:1");
    expect(nowItem(plan, 630)?.key).toBe("b:1");
    expect(nowItem(plan, 12 * 60 + 30)).toBeNull();
    expect(nowItem(plan, 13 * 60 + 10)).toBeNull();
  });
});

describe("quickWhenOptions", () => {
  it("blok po 23:00: pierwszy chip to jutro 08:00, bez „Dziś 18:00”", () => {
    const o = quickWhenOptions("block", DZIS, 23 * 60 + 10, "mon");
    expect(o[0]).toEqual({
      label: "Dziś",
      date: "2026-11-19",
      startMin: 8 * 60,
    });
    expect(o.map((x) => x.label)).toEqual(["Dziś", "Jutro", "Pn 23.11"]);
  });

  it("blok w ciągu dnia: najbliższa pełna godzina, Dziś 18:00, Jutro 09:00", () => {
    expect(quickWhenOptions("block", DZIS, 11 * 60 + 36, "mon")).toEqual([
      { label: "Dziś", date: DZIS, startMin: 12 * 60 },
      { label: "Dziś 18:00", date: DZIS, startMin: 18 * 60 },
      { label: "Jutro", date: "2026-11-19", startMin: 9 * 60 },
      { label: "Pn 23.11", date: "2026-11-23", startMin: 9 * 60 },
    ]);
  });

  it("o 17:30 „Dziś” to 18:00, więc bez duplikatu „Dziś 18:00”", () => {
    expect(quickWhenOptions("block", DZIS, 17 * 60 + 30, "mon")).toEqual([
      { label: "Dziś", date: DZIS, startMin: 18 * 60 },
      { label: "Jutro", date: "2026-11-19", startMin: 9 * 60 },
      { label: "Pn 23.11", date: "2026-11-23", startMin: 9 * 60 },
    ]);
    // o 16:59 oba chipy są potrzebne: 17:00 i 18:00
    expect(
      quickWhenOptions("run", DZIS, 16 * 60 + 59, "mon").map((o) => o.startMin),
    ).toEqual([17 * 60, 18 * 60, 18 * 60, 18 * 60]);
  });

  it("„Dziś 18:00” ukryte przy 18:30; bieg jutro o 18:00", () => {
    const o = quickWhenOptions("run", DZIS, 18 * 60 + 30, "mon");
    expect(o).toEqual([
      { label: "Dziś", date: DZIS, startMin: 19 * 60 },
      { label: "Jutro", date: "2026-11-19", startMin: 18 * 60 },
      { label: "Pn 23.11", date: "2026-11-23", startMin: 18 * 60 },
    ]);
  });

  it("nawyk nie ma chipów", () => {
    expect(quickWhenOptions("habit", DZIS, 600, "mon")).toEqual([]);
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
    // X/tydz. spełnione w bieżącym tygodniu (pn, wt) → 1 tydzień
    const tyg = todayHabits({
      today: DZIS,
      weekStart: "mon",
      habits: [tpt],
      checks: new Map([["x", new Set(["2026-11-16", "2026-11-17"])]]),
    })[0];
    expect(tyg.streak).toEqual({ value: 1, unit: "weeks" });
    expect(tyg.streakLabel).toBe("1 tyg. z rzędu");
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
