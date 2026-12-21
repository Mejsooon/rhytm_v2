import { describe, expect, it } from "vitest";

import { calcKind, exerciseKpis, exerciseRecords, exerciseSessions, inRange, metrics, nextGoal } from "./exercise-stats";
import { workoutSet } from "./gym-test-data";
import type { GymSetRow } from "./model";

const set = (id: string, setNo: number, kg: number | null, reps: number | null, changes: Partial<GymSetRow> = {}) => ({
  ...workoutSet(id, "s", "e", 1, setNo, kg, reps, true),
  ...changes,
});
const session = (id: string, day: string, sets: GymSetRow[]) => ({
  sessionId: id,
  startLocal: `${day}T16:00:00`,
  title: "Push",
  completed: true,
  sets,
});

const history = [
  session("a", "2026-11-05", [set("a1", 1, 60, 8)]),
  session("b", "2026-11-12", [
    set("b0", 1, 100, 5, { set_type: "W" }),
    set("b1", 2, 70, 6),
    set("b2", 3, 90, 3, { set_type: "D" }),
  ]),
];

describe("exercise numbers", () => {
  const sessions = exerciseSessions(history, "e", "wr", null);

  it("a warm-up does not count anywhere, a drop set only for volume", () => {
    expect(sessions[1].volume).toBe(70 * 6 + 90 * 3);
    expect(sessions[1].heaviest?.kg).toBe(70);
    expect(sessions[1].rm).toBe(84);
    expect(sessions[1].working.map((s) => s.id)).toEqual(["b1"]);
  });

  it("records with a date and the \"nowy\" badge from the last workout", () => {
    const r = exerciseRecords(sessions, "wr");
    expect(r.map((x) => [x.label, x.value, x.day, x.fresh])).toEqual([
      ["Szacowany 1RM", "84 kg", "2026-11-12", true],
      ["Najcięższa seria", "70 × 6", "2026-11-12", true],
      ["Najwięcej powtórzeń", "60 × 8", "2026-11-05", false],
      ["Objętość treningu", "690 kg", "2026-11-12", true],
    ]);
  });

  it("time: the longest set and the total time", () => {
    const plank = exerciseSessions(
      [session("a", "2026-11-05", [set("p1", 1, null, null, { duration_s: 60 }), set("p2", 2, null, null, { duration_s: 45 })])],
      "e",
      "dur",
      null,
    );
    expect(exerciseRecords(plank, "dur").map((x) => x.value)).toEqual(["01:00", "01:45"]);
    expect(nextGoal(plank[0], "8–10", "dur")).toBeNull();
  });

  const goalAfter = (kg: number | null, reps: number, range: string | null, kind: "wr" | "bw" | "wbw" = "wr") =>
    nextGoal(exerciseSessions([session("a", "2026-11-05", [set("x", 1, kg, reps)])], "e", kind, 72)[0], range, kind);

  it("target: +1 rep within the range, +2.5 kg at its top", () => {
    expect(goalAfter(72.5, 5, "5–8")).toEqual({ goal: "72,5 × 6", last: "72,5 × 5", change: "+1 powtórzenie" });
    expect(goalAfter(72.5, 8, "5–8")).toEqual({ goal: "75 × 5", last: "72,5 × 8", change: "+2,5 kg" });
    expect(goalAfter(40, 5, "5")?.goal).toBe("42,5 × 5");
    expect(goalAfter(40, 5, null)?.goal).toBe("40 × 6");
    expect(goalAfter(40, 12, "AMRAP")?.goal).toBe("40 × 13");
    expect(goalAfter(null, 12, "8–10", "bw")?.goal).toBe("13 powt.");
    expect(goalAfter(10, 10, "8–10", "wbw")?.goal).toBe("mc + 12,5 × 8");
  });

  it("unfinished workouts and workouts without a result are left out", () => {
    expect(exerciseSessions([{ ...history[0], completed: false }], "e", "wr", null)).toEqual([]);
    expect(exerciseSessions([session("c", "2026-11-05", [set("c1", 1, 60, null)])], "e", "wr", null)).toEqual([]);
  });
});

describe("range, kinds and readout", () => {
  const daySession = (id: string, day: string, sets: [number | null, number][]) =>
    session(id, day, sets.map(([kg, r], i) => set(`${id}${i}`, i + 1, kg, r)));
  const data = [
    daySession("a", "2026-08-10", [[60, 6]]),
    daySession("b", "2026-10-15", [[65, 6], [67.5, 5]]),
    daySession("c", "2026-11-12", [[70, 6], [72.5, 5]]),
  ];
  const sessions = exerciseSessions(data, "e", "wr", null);

  it("range by dates: 3 months, 6 months, everything", () => {
    expect(inRange(sessions, "2026-11-17", "3m").map((s) => s.id)).toEqual(["b", "c"]);
    expect(inRange(sessions, "2026-11-17", "6m").map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(inRange(sessions, "2027-06-01", "all")).toHaveLength(3);
    expect(inRange(sessions, "2027-06-01", "6m")).toEqual([]);
  });

  it("bodyweight without a weight counts by reps, without 1RM and kilograms", () => {
    expect(calcKind("wbw", null)).toBe("bw");
    expect(calcKind("wbw", 72)).toBe("wbw");
    expect(calcKind("dur", null)).toBe("dur");
    expect(metrics("bw").map((m) => m.key)).toEqual(["reps", "totalReps"]);
    expect(metrics("wr").map((m) => m.key)).toEqual(["rm", "heaviest", "volume"]);
    const pushUps = exerciseSessions([daySession("a", "2026-11-05", [[null, 10]]), daySession("b", "2026-11-12", [[null, 12], [null, 8]])], "e", "bw", 72);
    expect(pushUps.map((s) => [s.reps, s.totalReps, s.record])).toEqual([[10, 10, false], [12, 20, true]]);
    expect(exerciseRecords(pushUps, "bw").map((r) => [r.label, r.value, r.fresh])).toEqual([
      ["Najwięcej powtórzeń", "12 powt.", true],
      ["Powtórzenia w treningu", "20 powt.", true],
    ]);
    const tie = exerciseSessions([daySession("a", "2026-11-05", [[null, 12]]), daySession("b", "2026-11-12", [[null, 12]])], "e", "bw", 72);
    expect(exerciseRecords(tie, "bw")[0]).toMatchObject({ value: "12 powt.", day: "2026-11-12" });
  });

  it("readout with badges against the previous workout and progress since the first one", () => {
    const r = exerciseKpis(sessions, "wr", "wr");
    expect(r.map((x) => x.name)).toEqual(["Szacowany rekord", "Najlepsza seria", "Łączny ciężar ostatnio", "Postęp od sierpnia"]);
    expect(r[0]).toMatchObject({ value: "84,5 kg", text: "na jedno powtórzenie" });
    expect(r[0].tri).toMatchObject({ dir: "up", h: "+5,5 kg więcej niż 15.10" });
    expect(r[1]).toMatchObject({ value: "72,5 kg × 5", text: "12 listopada" });
    expect(r[3]).toMatchObject({ value: "+12,5 kg", text: "z 60 na 72,5 kg w serii" });
  });

  it("the best results come from all workouts, not only the last one; progress skips workouts without the value", () => {
    const list = exerciseSessions([daySession("a", "2026-10-01", [[null, 10]]), daySession("b", "2026-11-05", [[80, 5]]), daySession("c", "2026-11-12", [[70, 5]])], "e", "wr", null);
    const r = exerciseKpis(list, "wr", "wr");
    expect(r[0]).toMatchObject({ value: "93,5 kg", tri: undefined });
    expect(r[1]).toMatchObject({ value: "80 kg × 5", text: "5 listopada" });
    expect(r[3]).toMatchObject({ name: "Postęp od listopada", value: "−10 kg" });
    expect(exerciseKpis(list.slice(0, 2), "wr", "wr")[3]).toMatchObject({ value: "—", text: "za mało danych do porównania" });
  });

  it("a difference that rounds to zero is \"=\"", () => {
    // 10 000 → 10 040 kg is 0.4%, 10 000 → 10 060 kg is 1%
    const volumeOf = (kg: number) => exerciseKpis(exerciseSessions([daySession("a", "2026-11-05", [[100, 100]]), daySession("b", "2026-11-12", [[kg, 100]])], "e", "wr", null), "wr", "wr")[2].tri;
    expect(volumeOf(100.4)).toMatchObject({ dir: "eq", h: "Tyle samo co 05.11" });
    expect(volumeOf(100.6)).toMatchObject({ dir: "up", h: "+1% więcej niż 05.11" });
  });

  it("one workout: no badges, and progress waits for the second one", () => {
    const r = exerciseKpis(sessions.slice(0, 1), "wr", "wr");
    expect(r.map((x) => x.name)).toEqual(["Szacowany rekord", "Najlepsza seria", "Łączny ciężar ostatnio", "Postęp"]);
    expect(r.some((x) => x.tri)).toBe(false);
  });

  it("bodyweight: readout from reps only", () => {
    const pushUps = exerciseSessions([daySession("a", "2026-11-05", [[null, 10]]), daySession("b", "2026-11-12", [[null, 12]])], "e", "bw", 72);
    const r = exerciseKpis(pushUps, "bw", "bw");
    expect(r.map((x) => x.name)).toEqual(["Najwięcej powtórzeń", "Powtórzenia ostatnio", "Postęp od listopada", "Treningi z tym ćwiczeniem"]);
    expect(r[0]).toMatchObject({ value: "12 powt." });
    expect(r.some((x) => `${x.value}${x.text}`.includes("kg"))).toBe(false);
  });
});

