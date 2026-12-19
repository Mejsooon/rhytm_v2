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
import type { GapInput } from "../changes/gaps";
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

// Whether the app asks after a block how it went
async function loadAsksToConfirm(supabase: Db, userId: string): Promise<boolean> {
  const { data, error } = await supabase.from("profiles").select("confirm_ask").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.confirm_ask ?? true;
}

type Options = { deep: boolean; now: Date };

// Every read runs once, so it can start before all the sources are known
function readers(supabase: Db, userId: string, { deep, now }: Options) {
  const once = <T>(load: () => Promise<T>) => {
    let started: Promise<T> | null = null;
    return () => (started ??= load());
  };
  const profile = once(() => loadTripProfile(supabase, userId, now));
  return {
    profile,
    // allWorkouts: a workout hidden in the calendar still takes up free time
    calendar: once(async () => {
      const p = await profile();
      return loadCalendar(supabase, userId, calendarRange(p.today, deep), p, p.today, { allWorkouts: true, withStatuses: true });
    }),
    moved: once(() => loadMoved(supabase, userId, now)),
    asksToConfirm: once(() => loadAsksToConfirm(supabase, userId)),
    projectLinks: once(() => loadProjectLinks(supabase, userId)),
    projects: once(() => loadProjects(supabase, userId)),
    sport: once(async () => loadSport(supabase, userId, (await profile()).today.slice(0, 7))),
    habits: once(() => loadHabitsPage(supabase, userId)),
    money: once(() => loadMoney(supabase, userId)),
    learn: once(() => loadLearn(supabase, userId)),
    food: once(() => loadFood(supabase, userId, { now })),
    travel: once(() => loadTravel(supabase, userId, now)),
  };
}
type Readers = ReturnType<typeof readers>;
const READS: Record<SourceKey, (keyof Readers)[]> = {
  calendar: ["calendar", "moved", "asksToConfirm"],
  projects: ["calendar", "projectLinks", "projects"],
  sport: ["sport"],
  sleep: ["habits"],
  habits: ["habits"],
  money: ["money"],
  learn: ["learn"],
  travel: ["travel"],
  food: ["food"],
};

// Starts reading what is certain. The result reads the rest; what turns out not to be needed is dropped, also its error.
export function startContext(supabase: Db, userId: string, certain: SourceKey[], options: Options) {
  const reads = readers(supabase, userId, options);
  for (const key of certain.flatMap((source) => READS[source])) void reads[key]().catch(() => {});
  return (sources: SourceKey[]) => buildFrom(reads, sources, options);
}

// The caller passes only sources from allowedSources. A failed read throws SourceError.
export const loadContext = (supabase: Db, userId: string, sources: SourceKey[], options: Options) => buildFrom(readers(supabase, userId, options), sources, options);

async function buildFrom(reads: Readers, sources: SourceKey[], { deep }: Options): Promise<{ header: string; contexts: SourceContext[]; links: Fact[]; gapInput: Omit<GapInput, "question"> }> {
  const profile = await reads.profile();
  const { today, nowMin } = profile;
  const has = (source: SourceKey) => sources.includes(source);
  // One read for all the sources that use it; a failure names the first of them
  const read = async <K extends keyof Readers>(key: K): Promise<Awaited<ReturnType<Readers[K]>> | null> => {
    const source = sources.find((s) => READS[s].includes(key));
    if (!source) return null;
    try {
      return (await reads[key]()) as Awaited<ReturnType<Readers[K]>>;
    } catch (cause) {
      throw new SourceError(source, cause);
    }
  };

  const [calendar, moved, asksToConfirm, projectOf, projects, sport, habits, money, learn, food, travel] = await Promise.all([
    read("calendar"),
    read("moved"),
    read("asksToConfirm"),
    read("projectLinks"),
    read("projects"),
    read("sport"),
    read("habits"),
    read("money"),
    read("learn"),
    read("food"),
    read("travel"),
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
    // As above, only the data of the included sources
    gapInput: { clock: { today, nowMin }, calendar: has("calendar") && calendar ? { ...calendar, asksToConfirm: asksToConfirm! } : null, projects: has("projects") ? projects : null, habits: has("habits") ? habits : null, sleepLogs: (has("sleep") && habits?.sleepLogs) || null },
  };
}
