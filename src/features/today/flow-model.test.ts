import { describe, expect, it } from "vitest";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import type { Occurrence } from "@/features/calendar/occurrences";
import type { HabitBlockItem } from "@/features/habits/block-items";
import type { Checks, Habit } from "@/features/habits/model";
import type { TripData } from "@/features/travel/model";
import { nowyJork } from "@/features/travel/test-data";
import type { OccStatus, TodayBlock } from "./status-model";
import { todayTripData } from "./test-trip";
import { dayCounts, finishTargets, flowBar, flowMode, flowRows, summaryLine, templateBlocks } from "./flow-model";

// Tuesday 17.11.2026, 16:20 in Warsaw (UTC+1)
const TODAY = "2026-11-17";
const YESTERDAY = "2026-11-16";
const NOW = 980;

let n = 0;
function block(day: string, status: OccStatus, o: Partial<TodayBlock> = {}): TodayBlock {
  n += 1;
  return {
    key: `b${n}:${day}`,
    blockId: `b${n}`,
    origDate: day,
    day,
    startMin: 600,
    durationMin: 60,
    title: `Blok ${n}`,
    categoryId: null,
    tasksDone: 0,
    tasksTotal: 0,
    habitsDone: 0,
    habitsTotal: 0,
    status,
    reason: null,
    moves: 0,
    movedAt: null,
    decidedAt: null,
    ...o,
  };
}
const habit = (id: string, name: string, remindAt: string | null): Habit => ({
  id,
  name,
  remindAt,
  showOnToday: true,
  createdAt: "2026-01-01",
  countsReading: false,
  icon: "act",
  color: "szalwia",
  links: [],
  schedules: [{ validFrom: "2026-01-01", type: "daily", weekdays: [], timesPerWeek: null }],
});
const studies = { id: "studies", name: "Studia", color: "#1d4ed8" } as CategoryRow;

function rowsFor(blocks: TodayBlock[], o: { nowMin?: number; mode?: "day" | "ended"; endedKey?: string | null; habitItems?: Map<string, HabitBlockItem[]>; habits?: Habit[]; checks?: Checks } = {}) {
  return flowRows({
    blocks,
    categories: [studies],
    habits: o.habits ?? [habit("h1", "Suplementy", "08:00"), habit("h2", "Czytanie 20 min", "21:30"), habit("h3", "Bez słodyczy", null)],
    checks: o.checks ?? new Map([["h1", new Set([TODAY])]]),
    weekStart: "mon",
    sleepLogs: [{ date: TODAY, sleptAt: "23:40", wokeAt: "07:20", wakeups: null, feeling: null, tags: [], note: null }],
    sleepGoalMin: 480,
    sleepBedtime: "23:30",
    today: TODAY,
    nowMin: o.nowMin ?? NOW,
    timezone: "Europe/Warsaw",
    clock: "24",
    mode: o.mode ?? "day",
    endedKey: o.endedKey ?? null,
    habitItems: o.habitItems,
  });
}

describe("flowRows", () => {
  it("a habit from today's block has no row of its own; one from yesterday's block still has it", () => {
    const todayBlock = block(TODAY, "planned");
    const yesterday = block(YESTERDAY, "pending");
    const habitItem = (id: string, date: string) => [{ habit: habit(id, id, "08:00"), date, done: false, canToggle: true }];
    const r = rowsFor([todayBlock, yesterday], {
      habitItems: new Map([[todayBlock.key, habitItem("h1", TODAY)], [yesterday.key, habitItem("h2", YESTERDAY)]]),
    });
    expect(r.filter((row) => row.kind === "habit").map((row) => row.habitId)).toEqual(["h2"]);
  });

  it("X times a week with the goal met this week has no overdue row; one checked today stays", () => {
    const weekly: Habit = {
      ...habit("x", "Siłownia", "08:00"),
      schedules: [{ validFrom: "2026-01-01", type: "times_per_week", weekdays: [], timesPerWeek: 1 }],
    };
    const nextOf = (day: string) =>
      rowsFor([], { habits: [weekly], checks: new Map([["x", new Set([day])]]) })
        .filter((row) => row.kind === "habit")
        .map((row) => row.next);
    expect(nextOf(YESTERDAY)).toEqual([]);
    expect(nextOf(TODAY)).toEqual(["zrobiony"]);
    // Sunday 15.11 belongs to the previous week
    expect(nextOf("2026-11-15")).toEqual(["po czasie"]);
  });

  it("order: yesterday, sleep, blocks and habits by time, planned sleep; the \"what next\" texts", () => {
    const morning = block(TODAY, "done", {
      title: "rhytm — kod",
      startMin: 600,
      durationMin: 150,
      categoryId: "studies",
      decidedAt: "2026-11-17T11:18:00Z", // 12:18 local time
    });
    const run = block(TODAY, "running", { title: "Bieg", startMin: 960, durationMin: 60 });
    const study = block(TODAY, "planned", { title: "Nauka", startMin: 1110, durationMin: 90 });
    const missed = block(TODAY, "missed", { startMin: 780, reason: "no_time" });
    const maths = block(YESTERDAY, "pending", { title: "Matematyka", durationMin: 90 });
    const r = rowsFor([study, run, missed, morning, maths]);
    expect(r.map((row) => row.time)).toEqual([
      "wczoraj",
      "23:40–07:20",
      "08:00",
      "10:00–12:30",
      "13:00–14:00",
      "16:00–17:00",
      "18:30–20:00",
      "21:30",
      "od 23:30",
    ]);
    expect(r.map((row) => row.next)).toEqual([
      "potwierdź",
      "",
      "zrobiony",
      "zrobione · 12 min przed czasem",
      "niezrobione",
      "",
      "za 2:10",
      "za 5:10",
      "za 7:10",
    ]);
    expect(r[1].sub).toBe("20 min poniżej celu 8:00");
    expect(r[1].dur).toBe("7:40 h");
    expect(r[3]).toMatchObject({ sub: "Studia", dur: "2,5 h", state: "done" });
    expect(r[8]).toMatchObject({ sub: "cel 8:00 · pobudka 07:30", dur: "8:00 h", state: "sleepPlan" });
    // A habit without a time is not in the flow; something is running → no "next", the rows after it are greyed
    expect(r.some((row) => row.title === "Bez słodyczy")).toBe(false);
    expect(r.some((row) => row.isNext)).toBe(false);
    expect(r.filter((row) => row.future).map((row) => row.time)).toEqual(["18:30–20:00", "21:30", "od 23:30"]);
  });

  it("nothing is running → the first planned block is next", () => {
    const r = rowsFor([block(TODAY, "planned", { startMin: 1110 }), block(TODAY, "planned", { startMin: 1200 })]);
    const plan = r.filter((row) => row.state === "planned");
    expect(plan[0]).toMatchObject({ isNext: true, next: "następny · za 2:10" });
    expect(plan[1].isNext).toBe(false);
  });

  it("\"ended\" mode: the block that has ended is in the ask state with \"skończył się o 17:00\"", () => {
    const run = block(TODAY, "pending", { startMin: 960, durationMin: 60 });
    const r = rowsFor([run], { nowMin: 1025, mode: "ended", endedKey: run.key });
    expect(r.find((row) => row.key === run.key)).toMatchObject({ state: "ask", next: "skończył się o 17:00" });
  });
});

describe("flowMode", () => {
  const modeFor = (blocks: TodayBlock[], nowMin: number, isNew = false) => flowMode({ blocks, today: TODAY, nowMin, isNew });

  it("new account, free day", () => {
    expect(modeFor([], NOW, true).mode).toBe("new");
    expect(modeFor([block(YESTERDAY, "done")], NOW).mode).toBe("free");
  });

  it("a block ended 5 min ago and waits → ended; after 2 h → day", () => {
    const b = block(TODAY, "pending", { startMin: 960, durationMin: 60 });
    expect(modeFor([b], 1025)).toEqual({ mode: "ended", endedKey: b.key, summarized: false });
    expect(modeFor([b], 1140).mode).toBe("day");
  });

  it("an ended block waits but another one is running → day, and the ended one is pending with \"potwierdź\"", () => {
    const lecture = block(TODAY, "pending", { startMin: 780, durationMin: 90 });
    const run = block(TODAY, "running", { startMin: 960, durationMin: 60 });
    const t = modeFor([lecture, run], NOW);
    expect(t).toEqual({ mode: "day", endedKey: null, summarized: false });
    const row = rowsFor([lecture, run], { mode: "day", endedKey: t.endedKey }).find((r) => r.key === lecture.key)!;
    expect(row).toMatchObject({ state: "pending", next: "potwierdź" });
  });

  it("after 21:00 with blocks to decide → evening; everything decided → summarized", () => {
    expect(modeFor([block(TODAY, "pending", { startMin: 1110 })], 1325)).toEqual({
      mode: "evening",
      endedKey: null,
      summarized: false,
    });
    expect(modeFor([block(TODAY, "done"), block(TODAY, "missed")], 1325)).toMatchObject({ mode: "evening", summarized: true });
    // A planned block after 21:00 and nothing to decide → a regular day
    expect(modeFor([block(TODAY, "planned", { startMin: 1350 })], 1325).mode).toBe("day");
  });

  it("meals to confirm after 21:00 → evening, also without blocks to decide and on a day without blocks", () => {
    const withMeals = (blocks: TodayBlock[], nowMin: number, eveningSummary = true) => flowMode({ blocks, today: TODAY, nowMin, isNew: false, eveningSummary, meals: 2 });
    expect(withMeals([block(TODAY, "done")], 1325)).toEqual({ mode: "evening", endedKey: null, summarized: false });
    expect(withMeals([block(TODAY, "planned", { startMin: 1350 })], 1325).mode).toBe("evening");
    expect(withMeals([], 1325).mode).toBe("evening");
    expect(withMeals([], 1200).mode).toBe("free");
    expect(withMeals([block(TODAY, "done")], 1325, false).mode).toBe("day");
  });

  describe("confirmation settings", () => {
    const withSettings = (blocks: TodayBlock[], nowMin: number, settings: { confirmAsk?: boolean; eveningSummary?: boolean; eveningSummaryMin?: number }) =>
      flowMode({ ...settings, blocks, today: TODAY, nowMin, isNew: false });

    it("confirmAsk: false → no \"ended\" mode, the block waits with \"potwierdź\"", () => {
      const b = block(TODAY, "pending", { startMin: 960, durationMin: 60 });
      expect(withSettings([b], 1025, { confirmAsk: false })).toEqual({ mode: "day", endedKey: null, summarized: false });
    });

    it("eveningSummaryMin: 1200 → evening mode from 20:00", () => {
      const b = block(TODAY, "pending", { startMin: 1080 });
      expect(withSettings([b], 1199, { eveningSummaryMin: 1200 }).mode).not.toBe("evening");
      expect(withSettings([b], 1200, { eveningSummaryMin: 1200 }).mode).toBe("evening");
    });

    it("eveningSummary: false → no evening mode", () => {
      expect(withSettings([block(TODAY, "done"), block(TODAY, "missed")], 1325, { eveningSummary: false }).mode).toBe("day");
    });
  });
});

describe("dayCounts and summaryLine", () => {
  it("partial counts as done, unconfirmed from yesterday counts as to be confirmed", () => {
    const c = dayCounts(
      [
        block(TODAY, "done", { durationMin: 90 }),
        block(TODAY, "partial", { durationMin: 90 }),
        block(TODAY, "running"),
        block(TODAY, "planned"),
        block(TODAY, "planned"),
        block(YESTERDAY, "pending"),
      ],
      TODAY,
    );
    expect(c).toMatchObject({ total: 5, done: 2, running: 1, planned: 2, pending: 1, doneMin: 180, planMin: 360 });
    expect(summaryLine(c)).toBe("2 zrobione · 1 trwa · 2 przed Tobą · 1 do potwierdzenia");
    expect(summaryLine(dayCounts([], TODAY))).toBe("dzień bez bloków");
  });
});

describe("flowBar", () => {
  it("blocks and sleep in % of the 06–24 bar, habits as markers, the now marker", () => {
    const bar = flowBar(rowsFor([block(TODAY, "planned", { startMin: 960, durationMin: 108 })]), NOW);
    const blockSegment = bar.segments.find((s) => s.kind === "block")!;
    expect(blockSegment.left).toBeCloseTo((600 / 1080) * 100);
    expect(blockSegment.width).toBeCloseTo(10);
    // Last night is visible from 06:00 to 07:20, planned sleep 23:30–24:00
    expect(bar.segments.filter((s) => s.kind === "sleep").map((s) => Math.round(s.width * 1080) / 100)).toEqual([80, 30]);
    expect(bar.habits.map((h) => [h.title, h.done])).toEqual([
      ["Suplementy", true],
      ["Czytanie 20 min", false],
    ]);
    expect(bar.now).toBeCloseTo((620 / 1080) * 100);
  });
});

function occurrence(blockId: string, date: string, o: Partial<Occurrence> = {}): Occurrence {
  return {
    key: `${blockId}:${date}`,
    blockId,
    date,
    startMin: 600,
    durationMin: 60,
    title: blockId,
    categoryId: "sport",
    note: null,
    remind: false,
    recurring: true,
    recurrence: null,
    modified: false,
    ...o,
  };
}

describe("finishTargets", () => {
  const current = { key: "run:2026-11-17", blockId: "run", categoryId: "sport" };

  it("tomorrow is the same occurrence of the block; next = the nearest block of this category", () => {
    const t = finishTargets({
      occurrences: [
        occurrence("run", TODAY),
        occurrence("gym", "2026-11-18", { startMin: 420 }),
        occurrence("run", "2026-11-18"),
        occurrence("study", TODAY, { startMin: 1110, categoryId: "studies" }),
      ],
      current,
      today: TODAY,
      nowMin: NOW,
    });
    expect(t.tomorrow).toMatchObject({ blockId: "run", date: "2026-11-18" });
    expect(t.next).toMatchObject({ blockId: "gym", day: "2026-11-18", startMin: 420 });
  });

  it("tomorrow without this block → tomorrow's first one of this category; none → null", () => {
    const t = finishTargets({
      occurrences: [occurrence("run", TODAY), occurrence("long", "2026-11-21", { title: "Długi bieg 14 km" })],
      current,
      today: TODAY,
      nowMin: NOW,
    });
    expect(t.tomorrow).toBeNull();
    expect(t.next).toMatchObject({ title: "Długi bieg 14 km", day: "2026-11-21" });
    // A moved occurrence: the key keeps the original date
    const p = finishTargets({
      occurrences: [occurrence("gym", "2026-11-15", { date: "2026-11-18" })],
      current,
      today: TODAY,
      nowMin: NOW,
    });
    expect(p.tomorrow).toMatchObject({ date: "2026-11-15", day: "2026-11-18" });
  });
});

describe("templateBlocks", () => {
  it("occurrences from the same day a week earlier, by time", () => {
    const t = templateBlocks(
      [occurrence("b", "2026-11-10", { startMin: 900 }), occurrence("a", "2026-11-10", { startMin: 480 }), occurrence("c", "2026-11-11")],
      TODAY,
    );
    expect(t.map((x) => x.blockId)).toEqual(["a", "b"]);
    expect(t[0]).toMatchObject({ date: "2026-11-10", startMin: 480, durationMin: 60 });
  });
});

describe("trip blocks", () => {
  const rowsAt = (now: string, blocks: TodayBlock[] = [], data?: TripData) => {
    const trip = todayTripData(now, data)!;
    const { today, nowMin, timezone } = trip.trip;
    return flowRows({ blocks, categories: [], habits: [], checks: new Map(), weekStart: "mon", sleepLogs: [], sleepGoalMin: 480, sleepBedtime: "23:30", today, nowMin, timezone, clock: "24", mode: "day", endedKey: null, trip });
  };
  const tripRowsAt = (now: string, blocks?: TodayBlock[]) => rowsAt(now, blocks).filter((r) => r.kind === "trip").map((r) => [r.time, r.title, r.dur, r.next]);

  it("stand in time order without confirmation, and \"next\" is counted together with them", () => {
    const reading = block("2027-02-14", "planned", { startMin: 1200 });
    const r = rowsAt("2027-02-14T11:20:00Z", [reading]);
    expect(r.map((x) => [x.title, x.state, x.next])).toEqual([
      ["Pociąg do Sintry", "tripPast", "za Tobą"],
      ["Pałac Pena", "trip", "następny · za 0:40"],
      [reading.title, "planned", "za 8:40"],
      ["Sen", "sleepPlan", "za 12:10"],
    ]);
    // An earlier regular block goes before the trip block
    expect(rowsAt("2027-02-14T11:20:00Z", [block("2027-02-14", "planned", { startMin: 690 })]).find((x) => x.isNext)?.kind).toBe("block");
    expect(flowBar(r, 680).segments.filter((s) => s.kind === "trip")).toHaveLength(2);
  });

  it("before landing the points at the destination count down in destination time", () => {
    // 15:00 in Warsaw is 09:00 in New York
    expect(rowsAt("2027-02-12T14:00:00Z", [], nowyJork()).filter((r) => r.kind === "trip").map((r) => [r.title, r.state, r.next])).toEqual([
      ["Taksówka na lotnisko", "tripPast", "za Tobą"],
      ["Lot WAW → JFK", "trip", "teraz"],
      ["Meldunek", "trip", "następny · za 5:30"],
      ["Broadway", "trip", "za 7:00"],
    ]);
  });

  it("a flight has its real duration and lasts until landing, although it is earlier at the destination", () => {
    expect(tripRowsAt("2027-02-12T04:10:00Z")[0]).toEqual(["06:35–10:20", "Lot WAW → LIS", "4:45 h", "następny · za 1:25"]);
    // 10:40 in Warsaw: 40 minutes left until landing (11:20 Warsaw time)
    expect(tripRowsAt("2027-02-12T09:40:00Z")[0][3]).toBe("teraz");
    expect(tripRowsAt("2027-02-12T10:30:00Z")[0][3]).toBe("za Tobą");
  });

  it("a day with only a trip is neither free nor empty and has no blocks to count", () => {
    const emptyDay = { blocks: [], today: "2027-02-12", nowMin: 600 };
    expect(flowMode({ ...emptyDay, isNew: false, onTrip: true }).mode).toBe("day");
    expect(flowMode({ ...emptyDay, isNew: true, onTrip: true }).mode).toBe("day");
    expect(flowMode({ ...emptyDay, isNew: false }).mode).toBe("free");
    expect(summaryLine(dayCounts([], "2027-02-12"), true)).toBe("dziś tylko wyjazd");
  });
});
