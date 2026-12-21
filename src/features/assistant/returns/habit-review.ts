// The monthly review of one weak habit. Every number is counted here; no model takes part.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { scheduleOn, successCounts, type Checks, type Habit } from "@/features/habits/model";

export type HabitReview = { habitId: string; reviewedOn: IsoDate; skip: boolean };
// expected: of an X per week plan it need not be a whole number
export type HabitResult = { habit: Habit; done: number; expected: number };

const MIN_AGE_DAYS = 28;
const WINDOW_DAYS = 30;
const WEAK_RATE = 0.6;

const rateOf = ({ done, expected }: HabitResult) => done / expected;
export const isReviewedThisMonth = (reviews: Pick<HabitReview, "reviewedOn">[], today: IsoDate) => reviews.some((r) => r.reviewedOn.slice(0, 7) === today.slice(0, 7));

// Planned in the same way all this time. After a break or another kind of plan a few days would pass for a bad month.
function isSettled(habit: Habit, today: IsoDate): boolean {
  const isWeekly = scheduleOn(habit, today)?.type === "times_per_week";
  return Array.from({ length: MIN_AGE_DAYS + 1 }, (_, i) => scheduleOn(habit, addDays(today, -i))).every((v) => v !== null && v.type !== "paused" && (v.type === "times_per_week") === isWeekly);
}

function weeklyPlan(habit: Habit, today: IsoDate): number {
  const { type, weekdays, timesPerWeek } = scheduleOn(habit, today)!;
  return type === "times_per_week" ? (timesPerWeek ?? 0) : type === "weekdays" ? weekdays.length : 7;
}

// best: null when none goes well. perWeek: what really comes out in a week, null when it is no easier plan.
// The whole = null: no weak habit, or there was a review this month.
export function pickHabits(habits: Habit[], checks: Checks, reviews: HabitReview[], today: IsoDate): { best: HabitResult | null; weakest: HabitResult; perWeek: number | null } | null {
  if (isReviewedThisMonth(reviews, today)) return null;
  const skipped = new Set(reviews.filter((r) => r.skip).map((r) => r.habitId));
  const results = habits.flatMap((habit): HabitResult[] => {
    const counts = !skipped.has(habit.id) && isSettled(habit, today) ? successCounts(habit, checks, today, WINDOW_DAYS) : null;
    return counts ? [{ habit, ...counts }] : [];
  }).sort((a, b) => rateOf(a) - rateOf(b));
  const [weakest, best] = [results[0], results.at(-1)];
  if (!weakest || !best || rateOf(weakest) >= WEAK_RATE) return null;
  const perWeek = Math.round((weakest.done / WINDOW_DAYS) * 7);
  return { best: rateOf(best) >= WEAK_RATE ? best : null, weakest, perWeek: perWeek >= 1 && perWeek <= 6 && perWeek < weeklyPlan(weakest.habit, today) ? perWeek : null };
}
