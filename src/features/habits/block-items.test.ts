import { describe, expect, it } from "vitest";
import { kategoria, wystapienie } from "@/features/calendar/fixtures";
import type { BlockRow } from "@/features/calendar/occurrences";
import { activeSeries, habitItemsByOccurrence } from "./block-items";
import type { Checks, Habit, ScheduleVersion } from "./model";

// 2026-11-18 to środa, tydzień pn 16.11 – nd 22.11
const DZIS = "2026-11-18";

const CODZIENNIE: ScheduleVersion = { validFrom: "2026-10-01", type: "daily", weekdays: [], timesPerWeek: null };

function nawyk(o: Partial<Habit> = {}): Habit {
  return {
    id: "h1",
    name: "Czytanie",
    remindAt: null,
    showOnToday: true,
    createdAt: "",
    countsReading: false,
    schedules: [CODZIENNIE],
    icon: "book",
    color: "szalwia",
    links: [{ blockId: "b1", from: "2026-10-01", to: null }],
    ...o,
  };
}

// Wystąpienie bloku b1: oryginalna data z klucza i dzień, na którym leży
const wb = (oryginalna: string, date = oryginalna, startMin = 480) =>
  wystapienie(`b1:${oryginalna}`, date, startMin, 60, "Rutyna", null);

function pozycje(
  occurrences: ReturnType<typeof wb>[],
  habit: Habit,
  dni: string[] = [],
) {
  const checks: Checks = new Map([[habit.id, new Set(dni)]]);
  return habitItemsByOccurrence({ occurrences, habits: [habit], checks, today: DZIS, weekStart: "mon" });
}

describe("habitItemsByOccurrence", () => {
  it("pozycja niesie nawyk, dzień wystąpienia i stan z odhaczeń", () => {
    const h = nawyk();
    const m = pozycje([wb("2026-11-17"), wb(DZIS)], h, ["2026-11-17"]);
    expect(m.get("b1:2026-11-17")).toEqual([{ habit: h, date: "2026-11-17", done: true, canToggle: true }]);
    expect(m.get(`b1:${DZIS}`)).toEqual([{ habit: h, date: DZIS, done: false, canToggle: true }]);
  });

  it("nawyk z innego bloku i bez powiązania nie trafia do wystąpienia", () => {
    expect(pozycje([wb(DZIS)], nawyk({ links: [] })).size).toBe(0);
    expect(pozycje([wb(DZIS)], nawyk({ links: [{ blockId: "b2", from: "2026-10-01", to: null }] })).size).toBe(0);
  });

  it("przeniesione na dzień spoza planu nie ma nawyku", () => {
    // Nawyk tylko w środy; wystąpienie ze środy leży w czwartek, a z wtorku w środę
    const h = nawyk({ schedules: [{ ...CODZIENNIE, type: "weekdays", weekdays: [3] }] });
    expect(pozycje([wb(DZIS, "2026-11-19")], h).size).toBe(0);
    expect(pozycje([wb("2026-11-17", DZIS)], h).get("b1:2026-11-17")?.[0].date).toBe(DZIS);
  });

  it("dwa wystąpienia jednego dnia: nawyk tylko w rodzimym", () => {
    // Przeniesione z wtorku jest wcześniej, ale środa ma własne
    const m = pozycje([wb("2026-11-17", DZIS, 400), wb(DZIS)], nawyk());
    expect([...m.keys()]).toEqual([`b1:${DZIS}`]);
  });

  it("dwa przeniesione na jeden dzień bez rodzimego: nawyk w wcześniejszym", () => {
    const m = pozycje([wb("2026-11-17", DZIS, 900), wb("2026-11-16", DZIS, 400)], nawyk());
    expect([...m.keys()]).toEqual(["b1:2026-11-16"]);
  });

  it("X/tydz. znika dziś po spełnieniu celu, a w poniedziałek zostaje", () => {
    const h = nawyk({ schedules: [{ ...CODZIENNIE, type: "times_per_week", timesPerWeek: 2 }] });
    const tydzien = ["2026-11-16", "2026-11-17", DZIS, "2026-11-19", "2026-11-23"].map((d) => wb(d));
    // Cel niespełniony: jest wszędzie
    expect(pozycje(tydzien, h, ["2026-11-17"]).size).toBe(5);
    // Spełniony pn+wt: znika dziś i jutro, zostaje w minionych i w następnym tygodniu
    expect([...pozycje(tydzien, h, ["2026-11-16", "2026-11-17"]).keys()]).toEqual([
      "b1:2026-11-16",
      "b1:2026-11-17",
      "b1:2026-11-23",
    ]);
    // Spełniony dzisiejszym odhaczeniem: dziś zostaje, żeby dało się je cofnąć
    expect(pozycje(tydzien, h, ["2026-11-17", DZIS]).get(`b1:${DZIS}`)?.[0].done).toBe(true);
  });

  it("X/tydz.: niedziela należy do tygodnia wg początku z profilu", () => {
    const h = nawyk({ schedules: [{ ...CODZIENNIE, type: "times_per_week", timesPerWeek: 1 }] });
    const checks: Checks = new Map([["h1", new Set(["2026-11-15"])]]);
    const wejscie = { occurrences: [wb(DZIS)], habits: [h], checks, today: DZIS };
    expect(habitItemsByOccurrence({ ...wejscie, weekStart: "mon" }).size).toBe(1);
    expect(habitItemsByOccurrence({ ...wejscie, weekStart: "sun" }).size).toBe(0);
  });

  it("powiązanie zamknięte wczoraj nie działa dziś", () => {
    const h = nawyk({
      links: [
        { blockId: "b1", from: "2026-10-01", to: "2026-11-17" },
        { blockId: "b2", from: DZIS, to: null },
      ],
    });
    expect([...pozycje([wb("2026-11-17"), wb(DZIS)], h).keys()]).toEqual(["b1:2026-11-17"]);
  });

  it("archiwum chowa nawyk", () => {
    const h = nawyk({ schedules: [CODZIENNIE, { ...CODZIENNIE, validFrom: DZIS, type: "paused" }] });
    expect([...pozycje([wb("2026-11-17"), wb(DZIS)], h).keys()]).toEqual(["b1:2026-11-17"]);
  });

  it("przyszły dzień zablokowany", () => {
    const m = pozycje([wb("2026-11-19")], nawyk(), ["2026-11-19"]);
    expect(m.get("b1:2026-11-19")?.[0].canToggle).toBe(false);
  });
});

describe("activeSeries", () => {
  const blok = (id: string, start: string, recurrence: BlockRow["recurrence"], category_id: string | null = null): BlockRow => ({
    id,
    user_id: "u1",
    title: id,
    start_local: start,
    duration_min: 45,
    category_id,
    note: null,
    recurrence,
    remind: false,
    timezone: "Europe/Warsaw",
    created_at: null,
    updated_at: null,
  });

  it("pomija jednorazowe i zakończone, sortuje po godzinie", () => {
    const w = activeSeries(
      [
        blok("wieczor", "2026-11-01T21:30:00", { freq: "daily" }, "c1"),
        blok("raz", "2026-11-20T06:00:00", null),
        blok("koniec", "2026-11-01T06:00:00", { freq: "daily", until: "2026-11-17" }),
        blok("do-dzis", "2026-11-04T07:00:00", { freq: "weekly", until: DZIS }),
        blok("robocze", "2026-11-02T08:00:00", { freq: "weekdays" }),
        blok("wybrane", "2026-12-01T12:00:00", { freq: "custom", byWeekday: [2, 4] }),
      ],
      [kategoria("c1", "Dom", "#123456")],
      DZIS,
    );
    expect(w).toEqual([
      { id: "do-dzis", title: "do-dzis", startMin: 420, durationMin: 45, color: null, weekdays: [3], until: "2026-11-18" },
      { id: "robocze", title: "robocze", startMin: 480, durationMin: 45, color: null, weekdays: [1, 2, 3, 4, 5], until: null },
      { id: "wybrane", title: "wybrane", startMin: 720, durationMin: 45, color: null, weekdays: [2, 4], until: null },
      { id: "wieczor", title: "wieczor", startMin: 1290, durationMin: 45, color: "#123456", weekdays: [1, 2, 3, 4, 5, 6, 7], until: null },
    ]);
  });
});
