import { describe, expect, it } from "vitest";
import { addDays } from "@/features/calendar/view-range";
import { insightBars, sleepInsight } from "./insight";
import type { Checks, Habit } from "./model";
import type { SleepLog } from "./sleep";

const DZIS = "2026-11-17";

const nawyk = (id: string): Habit => ({
  id,
  name: id,
  remindAt: null,
  showOnToday: true,
  createdAt: "2026-01-01T00:00:00Z",
  countsReading: false,
  icon: "act",
  color: "szalwia",
  links: [],
  schedules: [{ validFrom: "2026-01-01", type: "daily", weekdays: [], timesPerWeek: null }],
});

// wpis snu z datą pobudki; długość w minutach od 23:00
const sen = (date: string, min: number): SleepLog => {
  const koniec = (23 * 60 + min) % 1440;
  const hh = String(Math.floor(koniec / 60)).padStart(2, "0");
  const mm = String(koniec % 60).padStart(2, "0");
  return { date, sleptAt: "23:00", wokeAt: `${hh}:${mm}`, feeling: null, tags: [], note: null, wakeups: null };
};

// n nocy: odhaczone[i] mówi, czy nawyk odhaczono w dniu poprzedzającym noc i
function dane(odhaczone: boolean[], zNawykiem: number, bez: number) {
  const habit = nawyk("a");
  const checks: Checks = new Map([["a", new Set<string>()]]);
  const logs: SleepLog[] = [];
  odhaczone.forEach((z, i) => {
    const dataPobudki = addDays(DZIS, -i);
    if (z) checks.get("a")!.add(addDays(dataPobudki, -1));
    logs.push(sen(dataPobudki, z ? zNawykiem : bez));
  });
  return { habit, checks, logs };
}

describe("sleepInsight", () => {
  it("poniżej 10 nocy zbiera dane", () => {
    const { habit, checks, logs } = dane(Array(9).fill(true), 480, 400);
    expect(sleepInsight([habit], checks, logs, DZIS)).toEqual({ state: "collecting", nights: 9 });
  });

  it("10 nocy, 3 i 7 w grupach, 60 min różnicy: gotowy wniosek", () => {
    const { habit, checks, logs } = dane([true, true, true, false, false, false, false, false, false, false], 480, 420);
    const w = sleepInsight([habit], checks, logs, DZIS);
    expect(w).toMatchObject({ state: "ready", withMin: 480, withoutMin: 420, withN: 3, withoutN: 7, diffMin: 60, nights: 10 });
  });

  it("2 noce w grupie to za mało", () => {
    const { habit, checks, logs } = dane([true, true, ...Array(8).fill(false)], 480, 420);
    expect(sleepInsight([habit], checks, logs, DZIS)).toEqual({ state: "none" });
  });

  it("różnica 9 min to za mało, 10 min wystarcza", () => {
    const o = [true, true, true, ...Array(7).fill(false)];
    expect(sleepInsight([dane(o, 429, 420).habit], dane(o, 429, 420).checks, dane(o, 429, 420).logs, DZIS)).toEqual({ state: "none" });
    const d = dane(o, 430, 420);
    expect(sleepInsight([d.habit], d.checks, d.logs, DZIS)).toMatchObject({ state: "ready", diffMin: 10 });
  });

  it("remis wygrywa pierwszy nawyk, a większa różnica wygrywa z kolejnością", () => {
    const o = [true, true, true, ...Array(7).fill(false)];
    const d = dane(o, 480, 420);
    const b = nawyk("b");
    d.checks.set("b", new Set(d.checks.get("a")));
    const remis = sleepInsight([d.habit, b], d.checks, d.logs, DZIS);
    expect(remis).toMatchObject({ state: "ready", habit: { id: "a" } });
    expect(sleepInsight([b, d.habit], d.checks, d.logs, DZIS)).toMatchObject({ state: "ready", habit: { id: "b" } });
    // nawyk c odhaczony w dniach długiego snu i w dwóch krótkich: różnica większa niż u a
    const c = nawyk("c");
    d.checks.set("c", new Set([addDays(DZIS, -1), addDays(DZIS, -2), addDays(DZIS, -3), addDays(DZIS, -4)]));
    d.logs[3] = sen(addDays(DZIS, -3), 480); // noc po dniu −4 też długa
    const w = sleepInsight([d.habit, b, c], d.checks, d.logs, DZIS);
    expect(w).toMatchObject({ state: "ready", habit: { id: "c" }, withN: 4, diffMin: 60 });
  });

  it("nawyk z archiwum nie daje wniosku", () => {
    const { checks, logs } = dane([true, true, true, ...Array(7).fill(false)], 480, 420);
    // Archiwizacja dziś, po wszystkich nocach: bez filtra wniosek byłby gotowy
    const stary = { ...nawyk("a"), schedules: [...nawyk("a").schedules, { validFrom: DZIS, type: "paused" as const, weekdays: [], timesPerWeek: null }] };
    expect(sleepInsight([stary], checks, logs, DZIS)).toEqual({ state: "none" });
  });

  it("dni spoza planu nie liczą się do grupy bez nawyku", () => {
    const { checks, logs } = dane([true, true, true, ...Array(7).fill(false)], 480, 420);
    // nawyk powstał dopiero 3 dni temu: wcześniejsze noce nie mają planu
    const nowy = { ...nawyk("a"), schedules: [{ validFrom: addDays(DZIS, -3), type: "daily" as const, weekdays: [], timesPerWeek: null }] };
    expect(sleepInsight([nowy], checks, logs, DZIS)).toEqual({ state: "none" });
  });
});

it("paski wniosku: liczby z makiety i widoczna różnica przy krótkim śnie", () => {
  expect(insightBars(480, 472, 438)).toEqual({ with: 93, without: 65 });
  expect(insightBars(480, 340, 310)).toEqual({ with: 30, without: 15 });
  expect(insightBars(480, 540, 500)).toEqual({ with: 100, without: 67 });
});
