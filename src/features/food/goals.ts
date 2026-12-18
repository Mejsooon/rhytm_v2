// Goals: kcal and macro. Separate from model.ts, which pulls in the product library that the Goals card in Settings
// does not need.
export type GoalKind = "cut" | "keep" | "bulk";

export const GOALS: Record<GoalKind, { label: string; factor: number; protein: number; fat: number }> = {
  cut: { label: "Redukcja", factor: 0.85, protein: 2.2, fat: 0.8 },
  keep: { label: "Utrzymanie", factor: 1, protein: 1.8, fat: 1 },
  bulk: { label: "Masa", factor: 1.1, protein: 1.8, fat: 1 },
};
export const DEFAULT_KCAL = 2400;

const do5 = (n: number) => Math.round(n / 5) * 5;

export function autoMacro(goal: GoalKind, kg: number | null): { proteinG: number; fatG: number } | null {
  return kg === null ? null : { proteinG: do5(kg * GOALS[goal].protein), fatG: do5(kg * GOALS[goal].fat) };
}

export const goalKcal = (g: { baseKcal: number; goal: GoalKind }) => Math.round((g.baseKcal * GOALS[g.goal].factor) / 10) * 10;
// Carbs are the rest of the kcal, rounded down to 5 g; negative = protein and fat have more kcal than the goal
export const restCarbs = (kcal: number, proteinG: number, fatG: number) => Math.floor((kcal - 4 * proteinG - 9 * fatG) / 20) * 5;
