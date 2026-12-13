import { describe, expect, it } from "vitest";
import type { Habit } from "@/features/habits/model";
import { dayChoices, freeStarts, moveProposals, slotShort, todaySuggestions } from "./slots-model";
import type { OccStatus, TodayBlock } from "./status-model";

const dzis = "2026-11-17"; // wtorek
const teraz = 16 * 60 + 20;

describe("moveProposals", () => {
  it("blok 60 min z 16:00: ta sama pora, pierwsze wolne, najdłuższy wolny czas", () => {
    const p = moveProposals({
      durationMin: 60,
      sameStartMin: 960,
      busy: [{ day: dzis, startMin: 1110, endMin: 1200 }],
      today: dzis,
      nowMin: teraz,
      clock: "24",
    });
    expect(p[0]).toEqual({
      date: "2026-11-18",
      startMin: 960,
      label: "Jutro, śr 18.11 · 16:00–17:00",
      short: "śr 18.11, 16:00",
      why: "ta sama pora",
    });
    expect(p[1]).toMatchObject({ date: dzis, startMin: 1020, label: "Dziś · 17:00–18:00", why: "pierwsze wolne 1 h" });
    expect(p[2].why).toBe("najdłuższy wolny czas w tym tygodniu");
    expect(p).toHaveLength(3);
    expect(new Set(p.map((x) => `${x.date}${x.startMin}`)).size).toBe(3);
  });

  it("blok 120 min: żaden start po 21:00", () => {
    const p = moveProposals({
      durationMin: 120,
      sameStartMin: 1260,
      busy: [],
      today: dzis,
      nowMin: 20 * 60,
      clock: "24",
    });
    expect(p.length).toBeGreaterThan(0);
    for (const x of p) expect(x.startMin + 120).toBeLessThanOrEqual(1380);
  });

  it("zegar 12h i duplikaty: przy pustym kalendarzu bez powtórzeń", () => {
    const p = moveProposals({ durationMin: 60, sameStartMin: 1020, busy: [], today: dzis, nowMin: 600, clock: "12" });
    expect(p[0].label).toBe("Dziś · 5:00 PM–6:00 PM");
    expect(new Set(p.map((x) => `${x.date}${x.startMin}`)).size).toBe(p.length);
  });
});

describe("freeStarts", () => {
  it("jutro: przerwa 15:00–15:30 za krótka na 90 min", () => {
    const r = freeStarts({
      day: "2026-11-18",
      durationMin: 90,
      busy: [
        { day: "2026-11-18", startMin: 480, endMin: 900 },
        { day: "2026-11-18", startMin: 930, endMin: 1050 },
      ],
      today: dzis,
      nowMin: teraz,
    });
    expect(r).toEqual([360, 1050]);
  });

  it("dziś tylko od teraz + 15 min", () => {
    const r = freeStarts({ day: dzis, durationMin: 60, busy: [], today: dzis, nowMin: teraz });
    expect(r).toEqual([1005]);
  });
});

describe("dayChoices i slotShort", () => {
  it("6 dni z etykietami", () => {
    const d = dayChoices(dzis);
    expect(d).toHaveLength(6);
    expect(d.slice(0, 3).map((x) => x.label)).toEqual(["dziś, wt 17.11", "jutro, śr 18.11", "czw 19.11"]);
    expect(d[0].date).toBe(dzis);
  });
  it("slotShort", () => {
    expect(slotShort(dzis, 1200, dzis, "12")).toBe("dziś, 8:00 PM");
    expect(slotShort("2026-11-18", 960, dzis, "24")).toBe("śr 18.11, 16:00");
  });
});

describe("todaySuggestions", () => {
  let n = 0;
  const blok = (day: string, status: OccStatus, o: Partial<TodayBlock> = {}): TodayBlock => {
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
  const nawyk = (id: string, name: string, remindAt: string | null): Habit => ({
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

  it("dzień wolny: blok z planu na jutro, zaległy z wczoraj, nawyk z godziną (jak w makiecie)", () => {
    const bieg = blok("2026-11-18", "planned", { title: "Bieg 10 km", startMin: 1080, categoryId: "sport" });
    const mat = blok("2026-11-16", "missed", { title: "Matematyka", startMin: 480, durationMin: 120 });
    const s = todaySuggestions({
      blocks: [blok("2026-11-25", "planned"), bieg, mat, blok("2026-11-16", "done")],
      habits: [nawyk("h1", "Woda 2 l", "08:00"), nawyk("h2", "Czytanie", "21:30"), nawyk("h3", "Suplementy", "22:00")],
      checks: new Map([["h3", new Set([dzis])]]),
      weekStart: "mon",
      today: dzis,
      nowMin: teraz,
    });
    expect(s.map((x) => [x.kind, x.title, x.meta, x.startMin])).toEqual([
      ["plan", "Bieg 10 km", "z planu na środę · 1 h", 1080],
      // 08:00 już minęła → pierwszy wolny start od teraz + 15 min
      ["overdue", "Matematyka", "zaległe z wczoraj · 2 h", 1005],
      ["habit", "Czytanie", "nawyk na dziś · 30 min", 1290],
    ]);
    expect(s[0].block).toEqual({ blockId: bieg.blockId, date: "2026-11-18" });
    expect(s[2]).toMatchObject({ block: null, habitId: "h2", durationMin: 30 });
  });

  it("nawyk X/tydz. ze spełnionym celem tygodnia nie jest podpowiadany", () => {
    const raz: Habit = {
      ...nawyk("x", "Siłownia", "21:30"),
      schedules: [{ validFrom: "2026-01-01", type: "times_per_week", weekdays: [], timesPerWeek: 1 }],
    };
    const ile = (dzien: string) =>
      todaySuggestions({ blocks: [], habits: [raz], checks: new Map([["x", new Set([dzien])]]), weekStart: "mon", today: dzis, nowMin: teraz }).length;
    expect([ile("2026-11-16"), ile("2026-11-15")]).toEqual([0, 1]);
  });

  it("godzina bloku zajęta dziś → pierwszy wolny start; nic nie pasuje → brak podpowiedzi", () => {
    const s = todaySuggestions({
      blocks: [blok(dzis, "planned", { startMin: 1080, durationMin: 120 }), blok("2026-11-19", "planned", { startMin: 1080 })],
      habits: [],
      checks: new Map(),
      weekStart: "mon",
      today: dzis,
      nowMin: teraz,
    });
    expect(s.map((x) => x.startMin)).toEqual([1005]);
    expect(
      todaySuggestions({ blocks: [blok("2026-11-19", "planned", { durationMin: 600 })], habits: [], checks: new Map(), weekStart: "mon", today: dzis, nowMin: teraz }),
    ).toEqual([]);
  });
});
