// How much is missing to a conclusion about sleep or the plan, counted as the app does it for its own conclusions.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { IsoDate } from "@/components/controls/calendar-math";
import { loadCalendarProfile } from "@/features/calendar/load-calendar";
import { loadInsightBlocks } from "@/features/calendar/load-insight-blocks";
import { addDays } from "@/features/calendar/view-range";
import { MIN_NIGHTS } from "@/features/habits/insight";
import { loadHabitsPage } from "@/features/habits/load-habits";
import { sleepStats } from "@/features/habits/sleep";
import { daysBetween } from "@/features/projects/model";
import { isDone, MIN_DONE_BLOCKS } from "@/features/today/insight-model";
import type { Database } from "@/types/database";
import type { AnswerDetails } from "../load-conversations";
import type { SourceKey } from "../sources";

type Db = SupabaseClient<Database>;
export type Need = NonNullable<AnswerDetails["need"]>;
export type NeedKey = Need["rows"][number]["key"];

export const NEED_SOURCES: Record<NeedKey, SourceKey> = { nights: "sleep", blocks: "calendar" };
const PACE_DAYS = 14;
const LIMITS = { nights: { need: MIN_NIGHTS, window: 30 }, blocks: { need: MIN_DONE_BLOCKS, window: 28 } } as const;

// The days of what counts, one for each night or block
async function loadDays(supabase: Db, userId: string, key: NeedKey, today: IsoDate): Promise<IsoDate[]> {
  if (key === "nights") {
    const { sleepLogs, sleepGoalMin } = await loadHabitsPage(supabase, userId);
    return sleepStats(sleepLogs, today, LIMITS.nights.window, sleepGoalMin).bars.flatMap((b) => (b.minutes === null ? [] : [b.date]));
  }
  const from = addDays(today, 1 - LIMITS.blocks.window);
  return (await loadInsightBlocks(supabase, userId, today, await loadCalendarProfile(supabase, userId))).filter((b) => isDone(b) && b.day >= from && b.day <= today).map((b) => b.day);
}

// Whether there is enough after this many days: old entries leave the window while new ones come at the recent pace
function fillsAfter(days: IsoDate[], { need, window }: { need: number; window: number }, today: IsoDate, after: number): boolean {
  const recent = days.filter((d) => d > addDays(today, -PACE_DAYS));
  // A person who has only just begun is not slowed down by the days before the first entry
  const first = [...days].sort()[0];
  const pastDays = first ? Math.min(PACE_DAYS, daysBetween(first, today) + 1) : PACE_DAYS;
  const kept = days.filter((d) => d > addDays(today, after - window)).length;
  // New ones leave the window too
  return kept * pastDays + recent.length * Math.min(after, window) >= need * pastDays;
}

export const isEnough = ({ rows }: Pick<Need, "rows">) => rows.every((r) => r.have >= r.need);

// expectedOn: null when nothing is missing or when the pace never fills the window. Throws on a read error.
export async function measureNeeds(supabase: Db, userId: string, needs: NeedKey[], today: IsoDate): Promise<Need> {
  const counted = await Promise.all([...new Set(needs)].map(async (key) => ({ key, days: await loadDays(supabase, userId, key, today) })));
  const rows = counted.map(({ key, days }) => ({ key, have: days.length, need: LIMITS[key].need }));
  if (isEnough({ rows })) return { rows, expectedOn: null };
  // Later than the longest window only the pace counts, and it is the same every day
  for (let after = 1; after <= LIMITS.nights.window; after++) {
    if (counted.every(({ key, days }) => fillsAfter(days, LIMITS[key], today, after))) return { rows, expectedOn: addDays(today, after) };
  }
  return { rows, expectedOn: null };
}
