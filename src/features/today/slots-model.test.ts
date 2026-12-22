import { describe, expect, it } from "vitest";
import type { Habit } from "@/features/habits/model";
import { bestSlot, dayChoices, freeStarts, moveProposals, slotShort, todaySuggestions } from "./slots-model";
import type { OccStatus, TodayBlock } from "./status-model";

const today = "2026-11-17"; // Tuesday
const now = 16 * 60 + 20;

describe("moveProposals", () => {
  it("a 60 min block from 16:00: same time, first free, longest free time", () => {
    const p = moveProposals({
      durationMin: 60,
      sameStartMin: 960,
      busy: [{ day: today, startMin: 1110, endMin: 1200 }],
      today,
      nowMin: now,
      clock: "24",
    });
    expect(p[0]).toEqual({
      date: "2026-11-18",
      startMin: 960,
      label: "Jutro, śr 18.11 · 16:00–17:00",
      short: "śr 18.11, 16:00",
      why: "ta sama pora",
    });
    expect(p[1]).toMatchObject({ date: today, startMin: 1020, label: "Dziś · 17:00–18:00", why: "pierwsze wolne 1 h" });
    expect(p[2].why).toBe("najdłuższy wolny czas w tym tygodniu");
    expect(p).toHaveLength(3);
    expect(new Set(p.map((x) => `${x.date}${x.startMin}`)).size).toBe(3);
  });

  it("a 120 min block: no start after 21:00", () => {
    const p = moveProposals({
      durationMin: 120,
      sameStartMin: 1260,
      busy: [],
      today,
      nowMin: 20 * 60,
      clock: "24",
    });
    expect(p.length).toBeGreaterThan(0);
    for (const x of p) expect(x.startMin + 120).toBeLessThanOrEqual(1380);
  });

  it("12h clock and duplicates: no repeats in an empty calendar", () => {
    const p = moveProposals({ durationMin: 60, sameStartMin: 1020, busy: [], today, nowMin: 600, clock: "12" });
    expect(p[0].label).toBe("Dziś · 5:00 PM–6:00 PM");
    expect(new Set(p.map((x) => `${x.date}${x.startMin}`)).size).toBe(p.length);
  });
});

describe("bestSlot", () => {
  const best = { from: 10, to: 13, rate: 92 };

  it("skips the taken best hours and today's past ones, and comes first in the proposals", () => {
    const busy = [{ day: "2026-11-18", startMin: 600, endMin: 780 }, { day: "2026-11-19", startMin: 600, endMin: 710 }];
    const input = { best, durationMin: 90, busy, today, nowMin: now };
    expect(bestSlot(input)).toEqual({ date: "2026-11-19", startMin: 720 });
    expect(moveProposals({ ...input, sameStartMin: 1110, clock: "24" })[0]).toMatchObject({ date: "2026-11-19", startMin: 720 });
  });

  it("null when the best hours are taken all week", () => {
    const busy = Array.from({ length: 7 }, (_, i) => ({ day: `2026-11-${17 + i}`, startMin: 540, endMin: 900 }));
    expect(bestSlot({ best, durationMin: 60, busy, today, nowMin: now })).toBeNull();
  });
});

describe("freeStarts", () => {
  it("tomorrow: the 15:00–15:30 gap is too short for 90 min", () => {
    const r = freeStarts({
      day: "2026-11-18",
      durationMin: 90,
      busy: [
        { day: "2026-11-18", startMin: 480, endMin: 900 },
        { day: "2026-11-18", startMin: 930, endMin: 1050 },
      ],
      today,
      nowMin: now,
    });
    expect(r).toEqual([360, 1050]);
  });

  it("today only from now + 15 min", () => {
    const r = freeStarts({ day: today, durationMin: 60, busy: [], today, nowMin: now });
    expect(r).toEqual([1005]);
  });
});

describe("dayChoices and slotShort", () => {
  it("6 days with labels", () => {
    const d = dayChoices(today);
    expect(d).toHaveLength(6);
    expect(d.slice(0, 3).map((x) => x.label)).toEqual(["dziś, wt 17.11", "jutro, śr 18.11", "czw 19.11"]);
    expect(d[0].date).toBe(today);
  });
  it("slotShort", () => {
    expect(slotShort(today, 1200, today, "12")).toBe("dziś, 8:00 PM");
    expect(slotShort("2026-11-18", 960, today, "24")).toBe("śr 18.11, 16:00");
  });
});

describe("todaySuggestions", () => {
  let n = 0;
  const block = (day: string, status: OccStatus, o: Partial<TodayBlock> = {}): TodayBlock => {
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
  };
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

  it("free day: a block planned for tomorrow, an overdue one from yesterday, a habit with a time (as in the mockup)", () => {
    const run = block("2026-11-18", "planned", { title: "Bieg 10 km", startMin: 1080, categoryId: "sport" });
    const mat = block("2026-11-16", "missed", { title: "Matematyka", startMin: 480, durationMin: 120 });
    const s = todaySuggestions({
      blocks: [block("2026-11-25", "planned"), run, mat, block("2026-11-16", "done")],
      habits: [habit("h1", "Woda 2 l", "08:00"), habit("h2", "Czytanie", "21:30"), habit("h3", "Suplementy", "22:00")],
      checks: new Map([["h3", new Set([today])]]),
      weekStart: "mon",
      today,
      nowMin: now,
    });
    expect(s.map((x) => [x.kind, x.title, x.meta, x.startMin])).toEqual([
      ["plan", "Bieg 10 km", "z planu na środę · 1 h", 1080],
      // 08:00 has passed → the first free start from now + 15 min
      ["overdue", "Matematyka", "zaległe z wczoraj · 2 h", 1005],
      ["habit", "Czytanie", "nawyk na dziś · 30 min", 1290],
    ]);
    expect(s[0].block).toEqual({ blockId: run.blockId, date: "2026-11-18" });
    expect(s[2]).toMatchObject({ block: null, habitId: "h2", durationMin: 30 });
  });

  it("an X times a week habit with the week's goal met is not suggested", () => {
    const weekly: Habit = {
      ...habit("x", "Siłownia", "21:30"),
      schedules: [{ validFrom: "2026-01-01", type: "times_per_week", weekdays: [], timesPerWeek: 1 }],
    };
    const habitCount = (day: string) =>
      todaySuggestions({ blocks: [], habits: [weekly], checks: new Map([["x", new Set([day])]]), weekStart: "mon", today, nowMin: now }).length;
    expect([habitCount("2026-11-16"), habitCount("2026-11-15")]).toEqual([0, 1]);
  });

  it("the block's time is taken today → the first free start; nothing fits → no suggestion", () => {
    const s = todaySuggestions({
      blocks: [block(today, "planned", { startMin: 1080, durationMin: 120 }), block("2026-11-19", "planned", { startMin: 1080 })],
      habits: [],
      checks: new Map(),
      weekStart: "mon",
      today,
      nowMin: now,
    });
    expect(s.map((x) => x.startMin)).toEqual([1005]);
    expect(
      todaySuggestions({ blocks: [block("2026-11-19", "planned", { durationMin: 600 })], habits: [], checks: new Map(), weekStart: "mon", today, nowMin: now }),
    ).toEqual([]);
  });
});
