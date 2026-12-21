// The weights of a four-week gym plan, counted by code from the last workout
import type { SportData } from "@/features/sport/load-sport";
import { kindOf } from "@/features/sport/model";

// As last time, a step more, two steps more, then a lighter week: 90 % of the first, down to the step
export function weeklyWeights(kg: number): [number, number, number, number] {
  const step = kg >= 25 ? 2.5 : kg >= 10 ? 1 : 0;
  return step === 0 ? [kg, kg, kg, kg] : [kg, kg + step, kg + 2 * step, Math.floor((kg * 9) / (10 * step)) * step];
}

// exerciseId → the heaviest done set of the newest completed workout with this exercise; none = no weight was used
export function lastWeights({ exercises, setsHistory }: Pick<SportData, "exercises" | "setsHistory">): Map<string, number> {
  const lifted = new Set(exercises.filter((e) => ["wr", "wbw"].includes(kindOf(e))).map((e) => e.id));
  const result = new Map<string, number>();
  // The history ascends, so a later workout replaces an earlier one
  for (const session of setsHistory.filter((s) => s.completed)) {
    const heaviest = new Map<string, number>();
    for (const s of session.sets) if (s.done && lifted.has(s.exercise_id)) heaviest.set(s.exercise_id, Math.max(heaviest.get(s.exercise_id) ?? 0, s.weight_kg ?? 0));
    heaviest.forEach((kg, id) => result.set(id, kg));
  }
  return new Map([...result].filter(([, kg]) => kg > 0));
}
