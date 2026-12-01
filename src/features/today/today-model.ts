// Wspólne liczenie ekranu Dziś dla webu i telefonu: wystąpienia bloków z (optymistycznym) postępem zadań
// oraz podsumowania „Tydzień” i „Miesiąc”.
import type { TodayData } from "./load-today";
import {
  dayBlocksFrom,
  rangeSummary,
  type DayBlock,
  type RangeSummary,
} from "./model";

export function todaySummaries(
  data: TodayData,
  nowMin: number,
): { blocks: DayBlock[]; week: RangeSummary; month: RangeSummary } {
  const { profile } = data;
  const blocks = dayBlocksFrom(data.occurrences, data.tasks);
  const wspolne = {
    today: data.today,
    nowMin,
    weekStartDate: data.weekStartDate,
    items: blocks,
    sportItems: data.sportItems,
    habits: data.habits,
    checks: data.checks,
    sleepLogs: data.sleepLogs,
    sleepGoalMin: profile.sleepGoalMin,
    tracked: data.tracked,
    kmGoalOn: profile.kmGoalOn,
    weeklyKmGoal: profile.weeklyKmGoal,
    workoutsGoalOn: profile.workoutsGoalOn,
    weeklyWorkoutsGoal: profile.weeklyWorkoutsGoal,
  };
  return {
    blocks,
    week: rangeSummary({ ...wspolne, range: "week" }),
    month: rangeSummary({ ...wspolne, range: "month" }),
  };
}
