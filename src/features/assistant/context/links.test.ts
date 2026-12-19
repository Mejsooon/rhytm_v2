import { describe, expect, it } from "vitest";

import { workout } from "@/features/calendar/fixtures";
import { linkFacts, type LinkInput } from "./links";
import { habit, night, todayBlock, TODAY } from "./test-data";

const d = (day: number) => `2026-11-${String(day).padStart(2, "0")}`;
const links = (o: Partial<LinkInput>) => linkFacts({ today: TODAY, days: 14, blocks: null, sport: null, sleep: null, habits: null, ...o });
const done = (day: number, startMin = 600) => todayBlock(d(day), startMin, 60, "done");
const missed = (day: number, startMin = 700) => todayBlock(d(day), startMin, 60, "missed");
const run = (day: number, startMin: number, planned = false) => workout({ date: d(day), startMin, planned });

describe("sleep and morning runs", () => {
  const sport = [run(10, 420), run(12, 599), run(14, 480), run(13, 600), run(11, 420, true), workout({ date: d(15), startMin: 420, kind: "gym" })];
  // The night after a day has the date of the next day: the run of 10.11 belongs to the night of 11.11
  const sleep = [
    night(d(11), "23:00", "07:00"), night(d(13), "23:00", "06:00"), night(d(15), "23:00", "06:30"),
    night(d(10), "22:00", "07:00"), night(d(12), "23:00", "05:00"), night(d(14), "23:00", "05:30"), night(d(16), "23:00", "06:00"),
  ];

  it("compares the nights after the runs, not before them", () => {
    expect(links({ sport, sleep })).toEqual([
      { id: "X1", text: "Po dniach z porannym biegiem (start przed 10:00) sen trwał średnio 7:30 h (3 noce), po pozostałych dniach 7:08 h (4 noce)." },
    ]);
  });

  it("needs both sources and three days in each group", () => {
    expect(links({ sport })).toEqual([]);
    expect(links({ sleep })).toEqual([]);
    expect(links({ sport: sport.slice(1), sleep })).toEqual([]);
    expect(links({ sport, sleep: sleep.slice(0, 5) })).toEqual([]);
  });

  it("ignores nights outside the period", () => {
    expect(links({ sport, sleep, days: 5 })).toEqual([]);
  });
});

describe("sleep and blocks", () => {
  it("counts the blocks of the day the night ended on", () => {
    const sleep = [10, 11, 12].map((day) => night(d(day), "00:00", "06:29")).concat([13, 14, 15].map((day) => night(d(day), "00:00", "06:30")), night(d(9), "00:00", "05:00"));
    const blocks = [done(10), missed(10), missed(11), done(12), done(13), done(13, 800), done(14), todayBlock(d(15), 600, 60, "partial"), missed(15), todayBlock(d(9), 600, 60, "pending"), missed(16)];
    expect(links({ sleep, blocks })[0]).toEqual({
      id: "X1",
      text: "W dni po nocy krótszej niż 6:30 h zrobione bloki (razem z częściowymi) to 2 z 4 (50%, dni: 3), w dni po nocy 6:30 h lub dłuższej 4 z 5 (80%, dni: 3).",
    });
  });

  it("compares bedtime after late evenings, also past midnight", () => {
    const sleep = [night(d(11), "00:00", "07:00"), night(d(12), "00:30", "07:00"), night(d(13), "23:30", "07:00"), night(d(14), "22:30", "07:00"), night(d(15), "22:00", "07:00"), night(d(16), "23:00", "07:00")];
    const late = [done(10, 1140), done(11, 1200), done(12, 1260)];
    const late3 = "Po dniach, w których ostatni zrobiony (także częściowo) blok skończył się o 20:00 lub później, średnia pora zaśnięcia to 0:00 (3 noce), po pozostałych dniach 22:30 (3 noce).";
    // A missed evening block did not happen
    expect(links({ sleep, blocks: [...late, done(13, 1139), missed(14, 1260)] }).map((f) => f.text)).toContain(late3);
    // Nobody knows whether an unconfirmed one did: the day drops out and the group is too small
    expect(links({ sleep, blocks: [...late, todayBlock(d(14), 1260, 60, "pending")] })).toEqual([]);
  });

  it("the night before the first loaded day does not count as a calm evening", () => {
    // The window starts on 12.11: nobody loaded the blocks of 11.11, the day before the night of 12.11
    const sleep = [12, 13, 14, 15, 16, 17].map((day) => night(d(day), "23:00", "07:00"));
    const blocks = [14, 15, 16].map((day) => done(day, 1200));
    expect(links({ days: 6, sleep, blocks }).filter((f) => f.text.includes("zaśnięcia"))).toEqual([]);
  });
});

describe("habits and blocks", () => {
  it("compares days with all planned habits done, without today", () => {
    const habits = [habit("a", "A"), habit("b", "B", { type: "weekdays", weekdays: [2] }), habit("w", "W", { type: "times_per_week", timesPerWeek: 3 })];
    // 10.11 is a Tuesday, so habit b is planned too
    const checks = new Map([["a", new Set([10, 11, 12, 13, 17].map(d))], ["b", new Set<string>()], ["w", new Set([d(14)])]]);
    const blocks = [done(11), done(12), missed(12), done(13), missed(10), done(14), missed(15), missed(16), done(17)];
    expect(links({ habits: { habits, checks }, blocks })).toEqual([
      { id: "X1", text: "W dni ze wszystkimi zaplanowanymi nawykami odhaczonymi zrobione bloki (razem z częściowymi) to 3 z 4 (75%, dni: 3), w pozostałe dni 1 z 4 (25%, dni: 4)." },
    ]);
  });
});
