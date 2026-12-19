import type { SupabaseClient } from "@supabase/supabase-js";

import { loadCalendar } from "@/features/calendar/load-calendar";
import { MONTHS_GENITIVE, WEEKDAYS } from "@/features/calendar/pl";
import { weekdayOf } from "@/features/calendar/view-range";
import { loadFood } from "@/features/food/load-food";
import { loadHabitsPage } from "@/features/habits/load-habits";
import { loadLearn, readAllPages } from "@/features/learn/load-learn";
import { loadMoney } from "@/features/money/load-money";
import { loadProjects } from "@/features/projects/load-projects";
import { loadSport } from "@/features/sport/load-sport";
import { loadTravel, loadTripProfile } from "@/features/travel/load-travel";
import type { Database } from "@/types/database";
import type { SourceKey } from "../sources";
import { calendarBlocks, calendarContext, calendarRange, MOVED_DAYS, type MovedBlock } from "./calendar";
import { periodDays, time, type Fact, type SourceContext } from "./facts";
import { foodContext } from "./food";
import { checksOf, habitsContext } from "./habits";
import { learnContext } from "./learn";
import { linkFacts } from "./links";
import { moneyContext } from "./money";
import { projectsContext } from "./projects";
import { sleepContext } from "./sleep";
import { sportContext } from "./sport";
import { travelContext } from "./travel";

type Db = SupabaseClient<Database>;

// Characters of all facts and links together; every source gets an equal part
const TOTAL_CHARS = { normal: 24_000, deep: 30_000 };

// The answer must not be given without the data of this source
export class SourceError extends Error {
  constructor(
    readonly source: SourceKey,
    cause: unknown,
  ) {
    super(`Assistant source failed: ${source}`, { cause });
    this.name = "SourceError";
  }
}

// loadCalendarProjects hides read errors, and here that would mean 0 hours
async function loadProjectLinks(supabase: Db, userId: string): Promise<Map<string, string>> {
  const rows = await readAllPages((first, last) =>
    supabase.from("project_blocks").select("block_id, project_id").eq("user_id", userId).order("block_id", { ascending: true }).range(first, last),
  );
  return new Map(rows.map((r) => [r.block_id, r.project_id]));
}

// By the day of the last move, because a block moved far ahead is outside the range of loadCalendar
async function loadMoved(supabase: Db, userId: string, now: Date): Promise<MovedBlock[]> {
  const { data, error } = await supabase
    .from("block_statuses")
    .select("moves, blocks(title)")
    .eq("user_id", userId)
    .gt("moves", 0)
    .gte("moved_at", new Date(now.getTime() - MOVED_DAYS * 24 * 60 * 60_000).toISOString())
    .order("moves", { ascending: false });
  if (error) throw new Error(error.message);
  return data.map((row) => ({ title: row.blocks.title, moves: row.moves }));
}

// The caller passes only sources from allowedSources. A failed read throws SourceError.
export async function loadContext(
  supabase: Db,
  userId: string,
  sources: SourceKey[],
  { deep, now }: { deep: boolean; now: Date },
): Promise<{ header: string; contexts: SourceContext[]; links: Fact[] }> {
  const profile = await loadTripProfile(supabase, userId, now);
  const { today, nowMin } = profile;
  const has = (source: SourceKey) => sources.includes(source);
  // One read for all the sources that use it; a failure names the first of them
  const read = async <T>(users: SourceKey[], load: () => Promise<T>): Promise<T | null> => {
    const source = sources.find((s) => users.includes(s));
    if (!source) return null;
    try {
      return await load();
    } catch (cause) {
      throw new SourceError(source, cause);
    }
  };

  const [calendar, moved, projectOf, projects, sport, habits, money, learn, food, travel] = await Promise.all([
    // allWorkouts: a workout hidden in the calendar still takes up free time
    read(["calendar", "projects"], () => loadCalendar(supabase, userId, calendarRange(today, deep), profile, today, { allWorkouts: true, withStatuses: true })),
    read(["calendar"], () => loadMoved(supabase, userId, now)),
    read(["projects"], () => loadProjectLinks(supabase, userId)),
    read(["projects"], () => loadProjects(supabase, userId)),
    read(["sport"], () => loadSport(supabase, userId, today.slice(0, 7))),
    read(["sleep", "habits"], () => loadHabitsPage(supabase, userId)),
    read(["money"], () => loadMoney(supabase, userId)),
    read(["learn"], () => loadLearn(supabase, userId)),
    read(["food"], () => loadFood(supabase, userId, { now })),
    read(["travel"], () => loadTravel(supabase, userId, now)),
  ]);
  const blocks = calendar && calendarBlocks(calendar, { today, nowMin }, deep);

  // One read can serve two sources, so the data goes in only when its own source is included
  const links = linkFacts({
    today,
    days: periodDays(deep),
    blocks: has("calendar") ? blocks : null,
    sport: sport && sport.items,
    sleep: has("sleep") && habits ? habits.sleepLogs : null,
    habits: has("habits") && habits ? { habits: habits.habits, checks: checksOf(habits) } : null,
  });
  const size = links.reduce((a, f) => a + f.text.length, 0);
  const budget = { deep, maxChars: Math.floor((TOTAL_CHARS[deep ? "deep" : "normal"] - size) / sources.length) };

  // read() gave data for every included source, or threw
  const build: Record<SourceKey, () => SourceContext> = {
    calendar: () => calendarContext({ ...calendar!, moved: moved! }, { today, nowMin, ...budget }),
    projects: () => projectsContext(projects!, { blocks: blocks!, projectOf: projectOf!, ...budget }),
    sport: () => sportContext(sport!, budget),
    sleep: () => sleepContext(habits!, budget),
    habits: () => habitsContext(habits!, budget),
    money: () => moneyContext(money!, budget),
    learn: () => learnContext(learn!, budget),
    travel: () => travelContext(travel!, budget),
    food: () => foodContext(food!, budget),
  };

  const [year, month, dayOfMonth] = today.split("-").map(Number);
  return {
    header: `Dziś jest ${WEEKDAYS[weekdayOf(today)].toLowerCase()}, ${dayOfMonth} ${MONTHS_GENITIVE[month - 1]} ${year}, godzina ${time(nowMin)}.`,
    contexts: sources.map((source) => build[source]()),
    links,
  };
}
