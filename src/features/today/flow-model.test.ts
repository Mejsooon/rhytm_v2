import { describe, expect, it } from "vitest";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import type { Occurrence } from "@/features/calendar/occurrences";
import type { HabitBlockItem } from "@/features/habits/block-items";
import type { Checks, Habit } from "@/features/habits/model";
import type { TripData } from "@/features/travel/model";
import { nowyJork } from "@/features/travel/test-data";
import type { OccStatus, TodayBlock } from "./status-model";
import { todayTripData } from "./test-trip";
import { dayCounts, finishTargets, flowBar, flowMode, flowRows, lgSum, templateBlocks } from "./flow-model";

// Wtorek 17.11.2026, 16:20 w Warszawie (UTC+1)
const DZIS = "2026-11-17";
const WCZORAJ = "2026-11-16";
const TERAZ = 980;

let n = 0;
function blok(day: string, status: OccStatus, o: Partial<TodayBlock> = {}): TodayBlock {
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
const studia = { id: "studia", name: "Studia", color: "#1d4ed8" } as CategoryRow;

function wiersze(blocks: TodayBlock[], o: { nowMin?: number; mode?: "day" | "ended"; endedKey?: string | null; habitItems?: Map<string, HabitBlockItem[]>; habits?: Habit[]; checks?: Checks } = {}) {
  return flowRows({
    blocks,
    categories: [studia],
    habits: o.habits ?? [nawyk("h1", "Suplementy", "08:00"), nawyk("h2", "Czytanie 20 min", "21:30"), nawyk("h3", "Bez słodyczy", null)],
    checks: o.checks ?? new Map([["h1", new Set([DZIS])]]),
    weekStart: "mon",
    sleepLogs: [{ date: DZIS, sleptAt: "23:40", wokeAt: "07:20", wakeups: null, feeling: null, tags: [], note: null }],
    sleepGoalMin: 480,
    sleepBedtime: "23:30",
    today: DZIS,
    nowMin: o.nowMin ?? TERAZ,
    timezone: "Europe/Warsaw",
    clock: "24",
    mode: o.mode ?? "day",
    endedKey: o.endedKey ?? null,
    habitItems: o.habitItems,
  });
}

describe("flowRows", () => {
  it("nawyk z dzisiejszego bloku nie ma osobnego wiersza; z wczorajszego bloku dalej go ma", () => {
    const dzis = blok(DZIS, "planned");
    const wczoraj = blok(WCZORAJ, "pending");
    const pozycja = (id: string, date: string) => [{ habit: nawyk(id, id, "08:00"), date, done: false, canToggle: true }];
    const r = wiersze([dzis, wczoraj], {
      habitItems: new Map([[dzis.key, pozycja("h1", DZIS)], [wczoraj.key, pozycja("h2", WCZORAJ)]]),
    });
    expect(r.filter((w) => w.kind === "habit").map((w) => w.habitId)).toEqual(["h2"]);
  });

  it("X/tydz. z celem spełnionym w tym tygodniu nie ma wiersza „po czasie”; odhaczony dziś zostaje", () => {
    const raz: Habit = {
      ...nawyk("x", "Siłownia", "08:00"),
      schedules: [{ validFrom: "2026-01-01", type: "times_per_week", weekdays: [], timesPerWeek: 1 }],
    };
    const co = (dzien: string) =>
      wiersze([], { habits: [raz], checks: new Map([["x", new Set([dzien])]]) })
        .filter((w) => w.kind === "habit")
        .map((w) => w.next);
    expect(co(WCZORAJ)).toEqual([]);
    expect(co(DZIS)).toEqual(["zrobiony"]);
    // niedziela 15.11 to poprzedni tydzień
    expect(co("2026-11-15")).toEqual(["po czasie"]);
  });

  it("kolejność: wczoraj, sen, bloki i nawyki po godzinie, planowany sen; teksty „co dalej”", () => {
    const rano = blok(DZIS, "done", {
      title: "rhytm — kod",
      startMin: 600,
      durationMin: 150,
      categoryId: "studia",
      decidedAt: "2026-11-17T11:18:00Z", // 12:18 lokalnie
    });
    const bieg = blok(DZIS, "running", { title: "Bieg", startMin: 960, durationMin: 60 });
    const nauka = blok(DZIS, "planned", { title: "Nauka", startMin: 1110, durationMin: 90 });
    const zly = blok(DZIS, "missed", { startMin: 780, reason: "no_time" });
    const mat = blok(WCZORAJ, "pending", { title: "Matematyka", durationMin: 90 });
    const r = wiersze([nauka, bieg, zly, rano, mat]);
    expect(r.map((w) => w.time)).toEqual([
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
    expect(r.map((w) => w.next)).toEqual([
      "potwierdź",
      "",
      "zrobiony",
      "zrobione · 12 min przed czasem",
      "niezrobione · brak czasu",
      "",
      "za 2:10",
      "za 5:10",
      "za 7:10",
    ]);
    expect(r[1].sub).toBe("20 min poniżej celu 8:00");
    expect(r[1].dur).toBe("7:40 h");
    expect(r[3]).toMatchObject({ sub: "Studia", dur: "2,5 h", state: "done" });
    expect(r[8]).toMatchObject({ sub: "cel 8:00 · pobudka 07:30", dur: "8:00 h", state: "sleepPlan" });
    // Nawyk bez godziny nie wchodzi do przebiegu; trwa → bez „następny”, wiersze po nim szarzejsze
    expect(r.some((w) => w.title === "Bez słodyczy")).toBe(false);
    expect(r.some((w) => w.isNext)).toBe(false);
    expect(r.filter((w) => w.future).map((w) => w.time)).toEqual(["18:30–20:00", "21:30", "od 23:30"]);
  });

  it("nic nie trwa → pierwszy blok w planie to „następny”", () => {
    const r = wiersze([blok(DZIS, "planned", { startMin: 1110 }), blok(DZIS, "planned", { startMin: 1200 })]);
    const plan = r.filter((w) => w.state === "planned");
    expect(plan[0]).toMatchObject({ isNext: true, next: "następny · za 2:10" });
    expect(plan[1].isNext).toBe(false);
  });

  it("tryb „ended”: blok, który się skończył, ma stan ask i „skończył się o 17:00”", () => {
    const bieg = blok(DZIS, "pending", { startMin: 960, durationMin: 60 });
    const r = wiersze([bieg], { nowMin: 1025, mode: "ended", endedKey: bieg.key });
    expect(r.find((w) => w.key === bieg.key)).toMatchObject({ state: "ask", next: "skończył się o 17:00" });
  });
});

describe("flowMode", () => {
  const tryb = (blocks: TodayBlock[], nowMin: number, isNew = false) => flowMode({ blocks, today: DZIS, nowMin, isNew });

  it("nowe konto, dzień wolny", () => {
    expect(tryb([], TERAZ, true).mode).toBe("new");
    expect(tryb([blok(WCZORAJ, "done")], TERAZ).mode).toBe("free");
  });

  it("blok skończył się 5 min temu i czeka → ended; po 2 h → day", () => {
    const b = blok(DZIS, "pending", { startMin: 960, durationMin: 60 });
    expect(tryb([b], 1025)).toEqual({ mode: "ended", endedKey: b.key, summarized: false });
    expect(tryb([b], 1140).mode).toBe("day");
  });

  it("skończony blok czeka, ale inny trwa → day, a skończony jest „pending” z „potwierdź”", () => {
    const wyklad = blok(DZIS, "pending", { startMin: 780, durationMin: 90 });
    const bieg = blok(DZIS, "running", { startMin: 960, durationMin: 60 });
    const t = tryb([wyklad, bieg], TERAZ);
    expect(t).toEqual({ mode: "day", endedKey: null, summarized: false });
    const w = wiersze([wyklad, bieg], { mode: "day", endedKey: t.endedKey }).find((r) => r.key === wyklad.key)!;
    expect(w).toMatchObject({ state: "pending", next: "potwierdź" });
  });

  it("po 21:00 z blokami do decyzji → evening; wszystko rozstrzygnięte → podsumowany", () => {
    expect(tryb([blok(DZIS, "pending", { startMin: 1110 })], 1325)).toEqual({
      mode: "evening",
      endedKey: null,
      summarized: false,
    });
    expect(tryb([blok(DZIS, "done"), blok(DZIS, "missed")], 1325)).toMatchObject({ mode: "evening", summarized: true });
    // Blok w planie po 21:00 i nic do decyzji → zwykły dzień
    expect(tryb([blok(DZIS, "planned", { startMin: 1350 })], 1325).mode).toBe("day");
  });

  it("posiłki do potwierdzenia po 21:00 → evening, także bez bloków do decyzji i w dniu bez bloków", () => {
    const zPosilkami = (blocks: TodayBlock[], nowMin: number, eveningSummary = true) => flowMode({ blocks, today: DZIS, nowMin, isNew: false, eveningSummary, meals: 2 });
    expect(zPosilkami([blok(DZIS, "done")], 1325)).toEqual({ mode: "evening", endedKey: null, summarized: false });
    expect(zPosilkami([blok(DZIS, "planned", { startMin: 1350 })], 1325).mode).toBe("evening");
    expect(zPosilkami([], 1325).mode).toBe("evening");
    expect(zPosilkami([], 1200).mode).toBe("free");
    expect(zPosilkami([blok(DZIS, "done")], 1325, false).mode).toBe("day");
  });

  describe("ustawienia potwierdzania", () => {
    const zUstawieniami = (blocks: TodayBlock[], nowMin: number, u: { confirmAsk?: boolean; eveningSummary?: boolean; eveningSummaryMin?: number }) =>
      flowMode({ ...u, blocks, today: DZIS, nowMin, isNew: false });

    it("confirmAsk: false → brak trybu „ended”, blok czeka jako „potwierdź”", () => {
      const b = blok(DZIS, "pending", { startMin: 960, durationMin: 60 });
      expect(zUstawieniami([b], 1025, { confirmAsk: false })).toEqual({ mode: "day", endedKey: null, summarized: false });
    });

    it("eveningSummaryMin: 1200 → tryb wieczorny od 20:00", () => {
      const b = blok(DZIS, "pending", { startMin: 1080 });
      expect(zUstawieniami([b], 1199, { eveningSummaryMin: 1200 }).mode).not.toBe("evening");
      expect(zUstawieniami([b], 1200, { eveningSummaryMin: 1200 }).mode).toBe("evening");
    });

    it("eveningSummary: false → brak trybu wieczornego", () => {
      expect(zUstawieniami([blok(DZIS, "done"), blok(DZIS, "missed")], 1325, { eveningSummary: false }).mode).toBe("day");
    });
  });
});

describe("dayCounts i lgSum", () => {
  it("częściowo liczy się jako zrobione, niepotwierdzone z wczoraj do potwierdzenia", () => {
    const c = dayCounts(
      [
        blok(DZIS, "done", { durationMin: 90 }),
        blok(DZIS, "partial", { durationMin: 90 }),
        blok(DZIS, "running"),
        blok(DZIS, "planned"),
        blok(DZIS, "planned"),
        blok(WCZORAJ, "pending"),
      ],
      DZIS,
    );
    expect(c).toMatchObject({ total: 5, done: 2, running: 1, planned: 2, pending: 1, doneMin: 180, planMin: 360 });
    expect(lgSum(c)).toBe("2 zrobione · 1 trwa · 2 przed Tobą · 1 do potwierdzenia");
    expect(lgSum(dayCounts([], DZIS))).toBe("dzień bez bloków");
  });
});

describe("flowBar", () => {
  it("bloki i sen w % paska 06–24, nawyki jako znaczniki, znacznik teraz", () => {
    const pasek = flowBar(wiersze([blok(DZIS, "planned", { startMin: 960, durationMin: 108 })]), TERAZ);
    const blokSeg = pasek.segments.find((s) => s.kind === "block")!;
    expect(blokSeg.left).toBeCloseTo((600 / 1080) * 100);
    expect(blokSeg.width).toBeCloseTo(10);
    // Ostatnia noc widoczna od 06:00 do 07:20, planowany sen 23:30–24:00
    expect(pasek.segments.filter((s) => s.kind === "sleep").map((s) => Math.round(s.width * 1080) / 100)).toEqual([80, 30]);
    expect(pasek.habits.map((h) => [h.title, h.done])).toEqual([
      ["Suplementy", true],
      ["Czytanie 20 min", false],
    ]);
    expect(pasek.now).toBeCloseTo((620 / 1080) * 100);
  });
});

function wyst(blockId: string, date: string, o: Partial<Occurrence> = {}): Occurrence {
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
  const current = { key: "bieg:2026-11-17", blockId: "bieg", categoryId: "sport" };

  it("jutro to samo wystąpienie bloku; następny = najbliższy blok tej kategorii", () => {
    const t = finishTargets({
      occurrences: [
        wyst("bieg", DZIS),
        wyst("silownia", "2026-11-18", { startMin: 420 }),
        wyst("bieg", "2026-11-18"),
        wyst("nauka", DZIS, { startMin: 1110, categoryId: "studia" }),
      ],
      current,
      today: DZIS,
      nowMin: TERAZ,
    });
    expect(t.tomorrow).toMatchObject({ blockId: "bieg", date: "2026-11-18" });
    expect(t.next).toMatchObject({ blockId: "silownia", day: "2026-11-18", startMin: 420 });
  });

  it("jutro bez tego bloku → pierwszy jutrzejszy tej kategorii; brak → null", () => {
    const t = finishTargets({
      occurrences: [wyst("bieg", DZIS), wyst("dlugi", "2026-11-21", { title: "Długi bieg 14 km" })],
      current,
      today: DZIS,
      nowMin: TERAZ,
    });
    expect(t.tomorrow).toBeNull();
    expect(t.next).toMatchObject({ title: "Długi bieg 14 km", day: "2026-11-21" });
    // Przeniesione wystąpienie: klucz trzyma oryginalną datę
    const p = finishTargets({
      occurrences: [wyst("silownia", "2026-11-15", { date: "2026-11-18" })],
      current,
      today: DZIS,
      nowMin: TERAZ,
    });
    expect(p.tomorrow).toMatchObject({ date: "2026-11-15", day: "2026-11-18" });
  });
});

describe("templateBlocks", () => {
  it("wystąpienia z tego samego dnia sprzed tygodnia, po godzinie", () => {
    const t = templateBlocks(
      [wyst("b", "2026-11-10", { startMin: 900 }), wyst("a", "2026-11-10", { startMin: 480 }), wyst("c", "2026-11-11")],
      DZIS,
    );
    expect(t.map((x) => x.blockId)).toEqual(["a", "b"]);
    expect(t[0]).toMatchObject({ date: "2026-11-10", startMin: 480, durationMin: 60 });
  });
});

describe("bloki wyjazdu", () => {
  const dzien = (now: string, blocks: TodayBlock[] = [], data?: TripData) => {
    const trip = todayTripData(now, data)!;
    const { today, nowMin, timezone } = trip.trip;
    return flowRows({ blocks, categories: [], habits: [], checks: new Map(), weekStart: "mon", sleepLogs: [], sleepGoalMin: 480, sleepBedtime: "23:30", today, nowMin, timezone, clock: "24", mode: "day", endedKey: null, trip });
  };
  const opis = (now: string, blocks?: TodayBlock[]) => dzien(now, blocks).filter((r) => r.kind === "trip").map((r) => [r.time, r.title, r.dur, r.next]);

  it("stoją w kolejności godzin bez potwierdzania, a „następny” liczy się razem z nimi", () => {
    const czytanie = blok("2027-02-14", "planned", { startMin: 1200 });
    const r = dzien("2027-02-14T11:20:00Z", [czytanie]);
    expect(r.map((x) => [x.title, x.state, x.next])).toEqual([
      ["Pociąg do Sintry", "tripPast", "za Tobą"],
      ["Pałac Pena", "trip", "następny · za 0:40"],
      [czytanie.title, "planned", "za 8:40"],
      ["Sen", "sleepPlan", "za 12:10"],
    ]);
    // Wcześniejszy zwykły blok wyprzedza blok wyjazdu
    expect(dzien("2027-02-14T11:20:00Z", [blok("2027-02-14", "planned", { startMin: 690 })]).find((x) => x.isNext)?.kind).toBe("block");
    expect(flowBar(r, 680).segments.filter((s) => s.kind === "trip")).toHaveLength(2);
  });

  it("przed lądowaniem punkty celu odliczają się w czasie celu", () => {
    // 15:00 w Warszawie to 09:00 w Nowym Jorku
    expect(dzien("2027-02-12T14:00:00Z", [], nowyJork()).filter((r) => r.kind === "trip").map((r) => [r.title, r.state, r.next])).toEqual([
      ["Taksówka na lotnisko", "tripPast", "za Tobą"],
      ["Lot WAW → JFK", "trip", "teraz"],
      ["Meldunek", "trip", "następny · za 5:30"],
      ["Broadway", "trip", "za 7:00"],
    ]);
  });

  it("lot ma prawdziwy czas trwania i trwa do lądowania, choć u celu jest wcześniej", () => {
    expect(opis("2027-02-12T04:10:00Z")[0]).toEqual(["06:35–10:20", "Lot WAW → LIS", "4:45 h", "następny · za 1:25"]);
    // 10:40 w Warszawie: do lądowania (11:20 czasu warszawskiego) zostało 40 minut
    expect(opis("2027-02-12T09:40:00Z")[0][3]).toBe("teraz");
    expect(opis("2027-02-12T10:30:00Z")[0][3]).toBe("za Tobą");
  });

  it("dzień z samym wyjazdem nie jest wolny ani pusty i nie ma bloków do policzenia", () => {
    const pusty = { blocks: [], today: "2027-02-12", nowMin: 600 };
    expect(flowMode({ ...pusty, isNew: false, onTrip: true }).mode).toBe("day");
    expect(flowMode({ ...pusty, isNew: true, onTrip: true }).mode).toBe("day");
    expect(flowMode({ ...pusty, isNew: false }).mode).toBe("free");
    expect(lgSum(dayCounts([], "2027-02-12"), true)).toBe("dziś tylko wyjazd");
  });
});
