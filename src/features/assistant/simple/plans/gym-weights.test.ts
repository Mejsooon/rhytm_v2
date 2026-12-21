import { describe, expect, it } from "vitest";

import { workoutSet } from "@/features/sport/gym-test-data";
import { BENCH_PRESS, DIPS, sportData } from "@/features/sport/sport-test-data";
import { lastWeights, weeklyWeights } from "./gym-weights";

describe("weeklyWeights", () => {
  it.each([
    [80, [80, 82.5, 85, 70]],
    [25, [25, 27.5, 30, 22.5]],
    [12, [12, 13, 14, 10]],
    [8, [8, 8, 8, 8]],
  ])("%d kg", (kg, weeks) => expect(weeklyWeights(kg)).toEqual(weeks));

  it("never grows by more than 10 % and ends lighter", () => {
    for (let kg = 1; kg <= 300; kg += 0.5) {
      const weeks = weeklyWeights(kg);
      expect(weeks[0]).toBe(kg);
      weeks.slice(1).forEach((w, i) => expect(w).toBeLessThanOrEqual(weeks[i] * 1.1 + 1e-9));
      if (kg >= 10) expect(weeks[3]).toBeLessThanOrEqual(kg * 0.9);
    }
  });
});

describe("lastWeights", () => {
  const session = (sessionId: string, date: string, completed: boolean, sets: ReturnType<typeof workoutSet>[]) => ({ sessionId, startLocal: `${date}T16:00:00`, title: "Push", completed, sets });

  it("is the heaviest done set of the newest completed workout", () => {
    const setsHistory = [
      session("a", "2026-11-05", true, [workoutSet("1", "a", BENCH_PRESS, 1, 1, 90, 5, true)]),
      session("b", "2026-11-12", true, [workoutSet("2", "b", BENCH_PRESS, 1, 1, 70, 5, true), workoutSet("3", "b", BENCH_PRESS, 1, 2, 75, 5, true), workoutSet("4", "b", BENCH_PRESS, 1, 3, 80, null, false)]),
      session("c", "2026-11-16", false, [workoutSet("5", "c", BENCH_PRESS, 1, 1, 100, 5, true)]),
    ];
    expect([...lastWeights(sportData({ setsHistory }))]).toEqual([[BENCH_PRESS, 75]]);
  });

  it("leaves out sets without a weight and exercises that are not lifted", () => {
    const data = sportData();
    expect(lastWeights(data).has(DIPS)).toBe(false);
    expect(lastWeights({ ...data, exercises: data.exercises.map((e) => ({ ...e, kind: "bw" })) }).size).toBe(0);
  });
});
