import { describe, expect, it } from "vitest";

import { cleanLessons, courseChange, firstPlanDay, lessonName, planHits, planLabel, suggestPlan, type BusySlot } from "./course-model";
import type { BlockPlan } from "./model";
import { TODAY, makeCourse } from "./test-data";

const PLAN: BlockPlan = { days: [2, 4], startMin: 1140, durationMin: 45 };
const unnamed = (n: number) => Array.from({ length: n }, () => "");
const k = (o: Parameters<typeof makeCourse>[0]) => makeCourse({ lessons: unnamed(32), done: 14, plan: PLAN, ...o });
const fin = (o: Parameters<typeof makeCourse>[0] = {}) => k({ lessons: unnamed(10), done: 10, status: "fin", finishedOn: "2026-11-03", ...o });

describe("progress", () => {
  it("forwards it adds lessons, backwards it cuts those above", () => {
    expect(courseChange(k({}), { kind: "progress", to: 15 }, TODAY)).toEqual({ course: { done: 15 }, log: { op: "add", from: 15, to: 15 }, blocks: null });
    expect(courseChange(k({}), { kind: "progress", to: 17 }, TODAY).log).toEqual({ op: "add", from: 15, to: 17 });
    expect(courseChange(k({}), { kind: "progress", to: 10 }, TODAY)).toEqual({ course: { done: 10 }, log: { op: "cut", above: 10 }, blocks: null });
  });

  it("the last lesson ends the course, removes future blocks and remembers the block times", () => {
    expect(courseChange(k({}), { kind: "progress", to: 99 }, TODAY)).toEqual({
      course: { done: 32, status: "fin", finishedOn: TODAY, plan: PLAN },
      log: { op: "add", from: 15, to: 32 },
      blocks: "end",
    });
    // Blocks deleted earlier in the Calendar: the old saved times are cleared
    expect(courseChange(k({ plan: null }), { kind: "progress", to: 32 }, TODAY)).toMatchObject({ course: { plan: null }, blocks: "end" });
  });

  it("the first lesson of a planned course starts it", () => {
    expect(courseChange(k({ done: 0, status: "plan" }), { kind: "progress", to: 1 }, TODAY)).toEqual({
      course: { done: 1, status: "active", finishedOn: null },
      log: { op: "add", from: 1, to: 1 },
      blocks: "start",
    });
    expect(courseChange(k({ done: 0, status: "plan", plan: null }), { kind: "progress", to: 1 }, TODAY).blocks).toBeNull();
  });

  it("unchecking in a finished course returns it to \"W trakcie\" with blocks", () => {
    expect(courseChange(fin(), { kind: "progress", to: 7 }, TODAY)).toEqual({
      course: { done: 7, status: "active", finishedOn: null },
      log: { op: "cut", above: 7 },
      blocks: "start",
    });
  });

  it("saves nothing without a change; below zero is zero", () => {
    expect(courseChange(k({}), { kind: "progress", to: 14 }, TODAY)).toEqual({ course: {}, log: null, blocks: null });
    expect(courseChange(k({}), { kind: "progress", to: -3 }, TODAY).course).toEqual({ done: 0 });
  });
});

describe("status", () => {
  it("\"Ukończone\" without adding time", () => {
    expect(courseChange(k({}), { kind: "status", to: "fin" }, TODAY)).toEqual({
      course: { done: 32, status: "fin", finishedOn: TODAY, plan: PLAN },
      log: null,
      blocks: "end",
    });
  });

  it("from \"Ukończone\" to \"W trakcie\" it returns with the last but one lesson and cuts the entry of the last one", () => {
    expect(courseChange(fin(), { kind: "status", to: "active" }, TODAY)).toEqual({
      course: { done: 9, status: "active", finishedOn: null },
      log: { op: "cut", above: 9 },
      blocks: "start",
    });
    expect(courseChange(fin({ plan: null }), { kind: "status", to: "active" }, TODAY).blocks).toBeNull();
  });

  it("from \"Ukończone\" to \"Planowane\": from zero, the time stays without lesson numbers", () => {
    const r = courseChange(fin({ lessons: unnamed(3), done: 3 }), { kind: "status", to: "plan" }, TODAY);
    expect(r).toEqual({ course: { done: 0, status: "plan", finishedOn: null }, log: { op: "map", map: { "1": null, "2": null, "3": null } }, blocks: null });
  });

  it("\"W trakcie\" ↔ \"Planowane\" does not change the progress", () => {
    expect(courseChange(k({}), { kind: "status", to: "plan" }, TODAY)).toEqual({ course: { done: 14, status: "plan", finishedOn: null, plan: PLAN }, log: null, blocks: "end" });
    expect(courseChange(k({ status: "plan" }), { kind: "status", to: "active" }, TODAY)).toEqual({ course: { done: 14, status: "active", finishedOn: null }, log: null, blocks: "start" });
  });

  it("the same status changes nothing", () => {
    expect(courseChange(fin(), { kind: "status", to: "fin" }, TODAY)).toEqual({ course: {}, log: null, blocks: null });
  });
});

describe("lesson list", () => {
  it("deleting the finished lesson 3 shifts the numbers, the time stays", () => {
    const r = courseChange(k({ lessons: ["a", "b", "c", ...unnamed(9)], done: 10 }), { kind: "removeLesson", index: 2 }, TODAY);
    expect(r.course).toEqual({ lessons: ["a", "b", ...unnamed(9)], done: 9 });
    expect(r.log).toEqual({ op: "map", map: { "3": null, "4": 3, "5": 4, "6": 5, "7": 6, "8": 7, "9": 8, "10": 9 } });
    expect(r.blocks).toBeNull();
  });

  it("deleting a lesson ahead does not touch the progress; deleting the only missing one ends the course", () => {
    expect(courseChange(k({}), { kind: "removeLesson", index: 20 }, TODAY)).toEqual({ course: { lessons: unnamed(31), done: 14 }, log: null, blocks: null });
    expect(courseChange(k({ lessons: unnamed(10), done: 9 }), { kind: "removeLesson", index: 9 }, TODAY)).toMatchObject({
      course: { done: 9, status: "fin", finishedOn: TODAY },
      log: null,
      blocks: "end",
    });
  });

  it("does not delete the only lesson or one outside the list", () => {
    const unchanged = { course: {}, log: null, blocks: null };
    expect(courseChange(k({ lessons: ["a"], done: 0 }), { kind: "removeLesson", index: 0 }, TODAY)).toEqual(unchanged);
    expect(courseChange(k({}), { kind: "removeLesson", index: 32 }, TODAY)).toEqual(unchanged);
  });

  it("a list shorter than the progress ends the course, and entries beyond the list lose their number", () => {
    expect(courseChange(k({}), { kind: "lessons", lessons: unnamed(12) }, TODAY)).toEqual({
      course: { lessons: unnamed(12), done: 12, status: "fin", finishedOn: TODAY, plan: PLAN },
      log: { op: "map", map: { "13": null, "14": null } },
      blocks: "end",
    });
  });

  it("a finished course: a longer list reopens it, a shorter one keeps the finish date", () => {
    expect(courseChange(fin(), { kind: "lessons", lessons: unnamed(11) }, TODAY)).toEqual({
      course: { lessons: unnamed(11), done: 10, status: "active", finishedOn: null },
      log: null,
      blocks: "start",
    });
    expect(courseChange(fin(), { kind: "lessons", lessons: unnamed(9) }, TODAY)).toEqual({
      course: { lessons: unnamed(9), done: 9 },
      log: { op: "map", map: { "10": null } },
      blocks: null,
    });
  });

  it("changing only names and a longer list of an active course do not touch the status", () => {
    expect(courseChange(k({ status: "plan" }), { kind: "lessons", lessons: unnamed(40) }, TODAY)).toEqual({ course: { lessons: unnamed(40), done: 14 }, log: null, blocks: null });
  });
});

describe("details, block times, deleting", () => {
  it("details saves only its own fields", () => {
    const fields = { title: "Nowy", platform: "Inna", lessonMin: 60, due: null } as const;
    expect(courseChange(k({}), { kind: "details", ...fields }, TODAY)).toEqual({ course: fields, log: null, blocks: null });
  });

  it("block times: an active course replaces or ends the blocks, before the start they are only saved", () => {
    const newPlan = { ...PLAN, startMin: 600 };
    expect(courseChange(k({}), { kind: "plan", plan: newPlan }, TODAY)).toEqual({ course: { plan: newPlan }, log: null, blocks: "replace" });
    expect(courseChange(k({}), { kind: "plan", plan: null }, TODAY)).toEqual({ course: { plan: null }, log: null, blocks: "end" });
    expect(courseChange(k({ status: "plan" }), { kind: "plan", plan: newPlan }, TODAY)).toEqual({ course: { plan: newPlan }, log: null, blocks: null });
  });

  it("the same block times, also with days in another order, do not create a new series; no times still end the blocks", () => {
    const unchanged = { course: {}, log: null, blocks: null };
    const ten = { ...PLAN, days: [...PLAN.days].reverse() };
    expect(courseChange(k({}), { kind: "plan", plan: ten }, TODAY)).toEqual(unchanged);
    expect(courseChange(k({ status: "plan" }), { kind: "plan", plan: ten }, TODAY)).toEqual(unchanged);
    for (const z of [{ days: PLAN.days.slice(1) }, { startMin: PLAN.startMin + 5 }, { durationMin: PLAN.durationMin + 15 }]) {
      expect(courseChange(k({}), { kind: "plan", plan: { ...PLAN, ...z } }, TODAY).blocks).toBe("replace");
    }
    // A single future block may be left without a series
    expect(courseChange(k({ plan: null }), { kind: "plan", plan: null }, TODAY).blocks).toBe("end");
  });

  it("deleting and finishing end the blocks also outside \"W trakcie\" (the series could come back by hand in the Calendar)", () => {
    expect(courseChange(k({}), { kind: "delete" }, TODAY)).toEqual({ course: { deleted: true }, log: null, blocks: "end" });
    expect(courseChange(k({ status: "plan" }), { kind: "status", to: "fin" }, TODAY)).toMatchObject({ course: { plan: PLAN }, blocks: "end" });
  });
});

describe("cleaning a pasted list", () => {
  it("the example from the mockup: without numbers and times", () => {
    const text =
      "1. Wprowadzenie i historia szyfrów 08:24\n2. Szyfry klasyczne 12:10\n3. Szyfry blokowe — AES 15:42\n4. Tryby pracy szyfrów 11:05\r\n5. Funkcje skrótu 09:37\n6. Podpis cyfrowy 13:18\n7. Wymiana kluczy — Diffie-Hellman 14:51\n8. Certyfikaty i TLS 16:20";
    expect(cleanLessons(text)).toEqual([
      "Wprowadzenie i historia szyfrów",
      "Szyfry klasyczne",
      "Szyfry blokowe — AES",
      "Tryby pracy szyfrów",
      "Funkcje skrótu",
      "Podpis cyfrowy",
      "Wymiana kluczy — Diffie-Hellman",
      "Certyfikaty i TLS",
    ]);
  });

  it("a number without a name, times alone, empty lines, bullets and numbers inside a name", () => {
    expect(cleanLessons("Lekcja 3")).toEqual([""]);
    expect(cleanLessons("Lekcja 4: Tablice")).toEqual(["Tablice"]);
    expect(cleanLessons("12:30\n\n   \n1:02:03\n8 min")).toEqual([]);
    expect(cleanLessons("• Wstęp (4 min)")).toEqual(["Wstęp"]);
    expect(cleanLessons("2026 w przeglądzie")).toEqual(["2026 w przeglądzie"]);
    expect(cleanLessons("x".repeat(300))[0]).toHaveLength(200);
  });

  it("lessonName: an empty name is \"Lekcja N\"", () => {
    const c = { lessons: ["Wstęp", ""] };
    expect([lessonName(c, 0), lessonName(c, 1)]).toEqual(["Wstęp", "Lekcja 2"]);
  });
});

describe("block times", () => {
  const busyAt = (day: string, startMin: number, endMin: number, title = "Coś"): BusySlot => ({ day, startMin, endMin, title });
  const WT = "2026-11-24";

  it("a free calendar: Tue and Thu 19:00, 45 min", () => {
    expect(suggestPlan([], TODAY)).toEqual(PLAN);
  });

  it("Tuesday 19:00–20:30 busy: the next pair of days at 19:00, then the next hour", () => {
    const tuesday = busyAt(WT, 1140, 1230);
    expect(suggestPlan([tuesday], TODAY)).toEqual({ ...PLAN, days: [1, 3] });
    // Every day at 19:00 busy until 20:00 → Tue and Thu 20:00
    const allWeek = Array.from({ length: 7 }, (_, i) => busyAt(`2026-11-${18 + i}`, 1140, 1200));
    expect(suggestPlan(allWeek, TODAY)).toEqual({ ...PLAN, startMin: 1200 });
    // Nothing is free → the default times
    expect(suggestPlan(allWeek.map((b) => ({ ...b, startMin: 0, endMin: 1440 })), TODAY)).toEqual(PLAN);
  });

  it("planHits gives the day and the title; the same block in two weeks once", () => {
    expect(planHits(PLAN, [busyAt(WT, 1110, 1200, "Kolokwium"), busyAt(TODAY, 1110, 1200, "Kolokwium"), busyAt("2026-11-19", 1150, 1160, "Sprzątanie")], TODAY)).toEqual([
      { day: 2, title: "Kolokwium" },
      { day: 4, title: "Sprzątanie" },
    ]);
  });

  it("touching times, another day and a date 14 days ahead do not collide; a block across midnight does", () => {
    expect(planHits(PLAN, [busyAt(WT, 1080, 1140), busyAt(WT, 1185, 1200), busyAt("2026-11-25", 1140, 1200), busyAt("2026-12-01", 1140, 1200)], TODAY)).toEqual([]);
    expect(planHits({ ...PLAN, startMin: 30 }, [busyAt("2026-11-23", 1380, 1500, "Noc")], TODAY)).toEqual([{ day: 2, title: "Noc" }]);
  });

  it("firstPlanDay: today only when the time is still ahead", () => {
    expect(firstPlanDay(PLAN, TODAY, 1139)).toBe(TODAY);
    expect(firstPlanDay(PLAN, TODAY, 1140)).toBe("2026-11-19");
    expect(firstPlanDay({ ...PLAN, days: [2] }, TODAY, 1200)).toBe(WT);
  });
});

it("planLabel: days in order and the time in the chosen clock", () => {
  expect(planLabel({ days: [5, 2, 4], startMin: 1140, durationMin: 45 }, "24")).toBe("wt, cz i pt, 19:00");
  expect(planLabel({ days: [3], startMin: 1200, durationMin: 45 }, "12")).toBe("śr, 8:00 PM");
});
