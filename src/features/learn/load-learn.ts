import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { loadCalendar, minutesNow, type CalendarData, type CalendarProfile } from "@/features/calendar/load-calendar";
import { expandOccurrences, isUpcoming, minutyZStartu, recurrenceDays, type BlockRow, type Recurrence } from "@/features/calendar/occurrences";
import { addDays } from "@/features/calendar/view-range";
import { mapHabits } from "@/features/habits/load-habits";
import { archivedSince } from "@/features/habits/model";
import { CURRENCY_SYMBOLS } from "@/features/money/model";
import { sportStatus } from "@/features/sport/model";
import { buildTodayBlocks } from "@/features/today/status-model";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import type { BusySlot } from "./course-model";
import { ensureLearn } from "./ensure-learn";
import { studyWeek, type BlockPlan, type Book, type Course, type LearnData } from "./model";

// PostgREST cuts a response to 1000 rows, so it is read in pages, always in a fixed order
export async function readAllPages<T>(page: (first: number, last: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data ?? []).length < 1000) return rows;
  }
}

// From yesterday, because a workout may cross midnight
export async function loadBusy(
  supabase: SupabaseClient<Database>,
  userId: string,
  { today, nowMin }: { today: IsoDate; nowMin: number },
  days: number,
  skipped: string[],
): Promise<BusySlot[]> {
  const from = addDays(today, -1);
  const end = addDays(today, days - 1);
  const data = await loadCalendar(supabase, userId, { from, to: end }, undefined, today, { allWorkouts: true });
  return [
    ...expandOccurrences(data.blocks, data.exceptions, from, end)
      .filter((o) => !skipped.includes(o.blockId))
      .map((o) => ({ title: o.title, day: o.date, startMin: o.startMin, endMin: o.startMin + o.durationMin })),
    // A workout not done does not take up its slot
    ...data.sport
      .filter((i) => sportStatus(i, { today, nowMin }) !== "missed")
      .map((i) => ({ title: i.title, day: i.date, startMin: i.startMin, endMin: i.startMin + i.durationMin })),
  ];
}

// The live block times and the nearest block of the courses, straight from the Calendar (with the changes made there).
// A course without any linked block is not in the result; without courseIds all courses.
export async function loadCoursePlans(
  supabase: SupabaseClient<Database>,
  userId: string,
  today: IsoDate,
  nowMin: number,
  courseIds?: string[],
): Promise<Map<string, Pick<Course, "plan" | "nextBlock">>> {
  const end = addDays(today, 28);
  const [links, exceptions, decisions] = await Promise.all([
    readAllPages((first, last) => {
      const request = supabase.from("learn_course_blocks").select("course_id, blocks(*)").eq("user_id", userId);
      return (courseIds ? request.in("course_id", courseIds) : request).order("block_id", { ascending: true }).range(first, last);
    }),
    // Also occurrences from past days moved to later
    readAllPages((first, last) =>
      supabase
        .from("block_exceptions")
        .select("*")
        .eq("user_id", userId)
        .or(`occurrence_date.gte.${today},new_start_local.gte.${today}T00:00:00`)
        .order("block_id", { ascending: true })
        .order("occurrence_date", { ascending: true })
        .range(first, last),
    ),
    readAllPages((first, last) =>
      supabase
        .from("block_statuses")
        .select("block_id, occurrence_date")
        .eq("user_id", userId)
        .gte("occurrence_date", today)
        .not("status", "is", null)
        .order("occurrence_date", { ascending: true })
        .order("block_id", { ascending: true })
        .range(first, last),
    ),
  ]);
  // The decision of a moved occurrence lies under its original, past date
  const moved = exceptions.filter((exception) => exception.occurrence_date < today && links.some((p) => p.blocks.id === exception.block_id));
  if (moved.length > 0) {
    decisions.push(
      ...(await readAllPages((first, last) =>
        supabase
          .from("block_statuses")
          .select("block_id, occurrence_date")
          .eq("user_id", userId)
          .in("block_id", [...new Set(moved.map((exception) => exception.block_id))])
          .in("occurrence_date", [...new Set(moved.map((exception) => exception.occurrence_date))])
          .not("status", "is", null)
          .order("occurrence_date", { ascending: true })
          .order("block_id", { ascending: true })
          .range(first, last),
      )),
    );
  }
  const decided = new Set(decisions.map((s) => `${s.block_id}:${s.occurrence_date}`));

  const blocks = new Map<string, BlockRow[]>();
  for (const p of links) blocks.set(p.course_id, [...(blocks.get(p.course_id) ?? []), p.blocks]);

  return new Map(
    [...blocks].map(([courseId, ofCourse]) => {
      const upcoming = expandOccurrences(ofCourse, exceptions, today, end).filter((o) => isUpcoming(o, today, nowMin, decided));
      // The until date alone is not enough: a series ended today has until = today although its last block is already
      // over
      const series = ofCourse
        .filter((b) => {
          const rec = b.recurrence as Recurrence | null;
          return rec !== null && (rec.until === undefined || rec.until > end || upcoming.some((o) => o.blockId === b.id));
        })
        .sort((a, b) => b.start_local.localeCompare(a.start_local))
        .at(0);
      const rec = series?.recurrence as Recurrence | undefined;
      const next = upcoming.at(0);
      return [
        courseId,
        {
          plan:
            series && rec
              ? {
                  days: recurrenceDays(rec, series.start_local),
                  startMin: minutyZStartu(series.start_local),
                  durationMin: series.duration_min,
                }
              : null,
          nextBlock: next ? { date: next.date, startMin: next.startMin } : null,
        },
      ];
    }),
  );
}

// Throws on a read error
export async function loadLearnCount(supabase: SupabaseClient<Database>, userId: string): Promise<number> {
  // The sidebar counts in parallel with the first setup of the module: without waiting it would miss the imported books
  if (!(await ensureLearn())) throw new Error("Nauka nie jest założona");
  const results = await Promise.all([
    supabase.from("learn_books").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("status", "now").is("deleted_at", null),
    supabase.from("learn_courses").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("status", "active").is("deleted_at", null),
  ]);
  return results.reduce((sum, { count, error }) => {
    if (error) throw new Error(error.message);
    return sum + (count ?? 0);
  }, 0);
}

// Without a link only the blocks of the "Kursy" category; at full length, like "Czas w blokach" on "Dziś"
export function doneStudyBlocks(
  calendar: Pick<CalendarData, "blocks" | "exceptions" | "tasks" | "statuses" | "statusSince">,
  links: { block_id: string; course_id: string }[],
  category: string | null,
  from: IsoDate,
  today: IsoDate,
  nowMin: number,
): { courseId: string | null; date: IsoDate; minutes: number }[] {
  const courseOfBlock = new Map(links.map((x) => [x.block_id, x.course_id]));
  return buildTodayBlocks({
    occurrences: expandOccurrences(calendar.blocks, calendar.exceptions, from, today),
    tasks: calendar.tasks,
    statuses: calendar.statuses,
    today,
    nowMin,
    since: calendar.statusSince,
  })
    .filter((b) => b.status === "done" || b.status === "partial")
    .filter((b) => courseOfBlock.has(b.blockId) || (category !== null && b.categoryId === category))
    .map((b) => ({ courseId: courseOfBlock.get(b.blockId) ?? null, date: b.day, minutes: b.durationMin }));
}

type Tables = Database["public"]["Tables"];
// fromCalendar comes from loadCoursePlans; only an active course uses it, the others have times waiting for the start
export function courseFromRow(
  row: Omit<Tables["learn_courses"]["Row"], "user_id" | "created_at" | "deleted_at"> & {
    learn_terms: Pick<Tables["learn_terms"]["Row"], "id" | "name" | "date" | "start_min" | "done_at">[];
  },
  fromCalendar: Pick<Course, "plan" | "nextBlock"> | undefined,
): Course {
  return {
    id: row.id,
    title: row.title,
    platform: row.platform as Course["platform"],
    lessons: row.lessons,
    done: row.done,
    lessonMin: row.lesson_min,
    due: row.due,
    status: row.status as Course["status"],
    finishedOn: row.finished_on,
    plan: row.status === "active" ? (fromCalendar?.plan ?? null) : (row.block_plan as BlockPlan | null),
    nextBlock: fromCalendar?.nextBlock ?? null,
    terms: row.learn_terms.map((t) => ({ id: t.id, courseId: row.id, name: t.name, date: t.date, startMin: t.start_min, done: t.done_at !== null })),
    // Raw text from the database: save_learn_course compares microseconds and Date would cut them
    updatedAt: row.updated_at,
  };
}

// A read error throws instead of showing empty shelves
export async function loadLearn(supabase: SupabaseClient<Database>, userId: string): Promise<LearnData> {
  if (!(await ensureLearn())) throw new Error("Nauka nie jest założona");

  const { data: p, error: profileError } = await supabase
    .from("profiles")
    .select("timezone, week_start, clock, currency, learn_goal_hours")
    .eq("user_id", userId)
    .maybeSingle();
  if (profileError) throw new Error(profileError.message);
  const profile: CalendarProfile = {
    timezone: safeTimezone(p?.timezone),
    weekStart: p?.week_start === "sun" ? "sun" : "mon",
    clock: p?.clock === "12" ? "12" : "24",
    currency: CURRENCY_SYMBOLS[p?.currency ?? "PLN"] ?? "zł",
  };
  const today = todayIso(profile.timezone);
  const nowMin = minutesNow(profile.timezone);
  const from = addDays(today, -6);

  const [settings, genreRows, bookRows, courseRows, log, links, plans, calendar, habits] = await Promise.all([
    supabase.from("learn_settings").select("book_goal, category_id").eq("user_id", userId).maybeSingle(),
    supabase
      .from("learn_genres")
      .select("id, name, color")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("position", { ascending: true })
      .order("id", { ascending: true }),
    readAllPages((first, last) =>
      supabase
        .from("learn_books")
        .select("id, title, author, status, pages, page, progress_pct, rating, finished_on, genre_id, note, created_at")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(first, last),
    ),
    supabase
      .from("learn_courses")
      .select("id, title, platform, lessons, done, lesson_min, due, status, finished_on, block_plan, updated_at, learn_terms(id, name, date, start_min, done_at)")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .is("learn_terms.deleted_at", null)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .order("date", { referencedTable: "learn_terms", ascending: true })
      .order("start_min", { referencedTable: "learn_terms", ascending: true }),
    // Including courses from the trash: that study time did happen
    readAllPages((first, last) =>
      supabase
        .from("learn_lesson_log")
        .select("course_id, date, minutes")
        .eq("user_id", userId)
        .gte("date", from)
        .lte("date", today)
        .order("date", { ascending: true })
        .order("id", { ascending: true })
        .range(first, last),
    ),
    readAllPages((first, last) =>
      supabase.from("learn_course_blocks").select("block_id, course_id").eq("user_id", userId).order("block_id", { ascending: true }).range(first, last),
    ),
    loadCoursePlans(supabase, userId, today, nowMin),
    loadCalendar(supabase, userId, { from, to: today }, profile, today, { zeStatusami: true }),
    // Also archived ones: their minutes of this week did happen
    supabase
      .from("habits")
      .select("*, habit_schedules(*), habit_checks(date, minutes), habit_progress(date, qty)")
      .eq("user_id", userId)
      .eq("counts_reading", true)
      .gte("habit_checks.date", from)
      .lte("habit_checks.date", today)
      .gte("habit_progress.date", from)
      .lte("habit_progress.date", today)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
  ]);
  for (const result of [settings, genreRows, courseRows, habits]) {
    if (result.error) throw new Error(result.error.message);
  }

  const readingHabits = habits.data ?? [];
  const lessons = new Map<IsoDate, number>();
  for (const l of log) lessons.set(l.date, (lessons.get(l.date) ?? 0) + 1);
  const genres = genreRows.data ?? [];
  // Before the first block times, the category start_learn_blocks would pick: by name, visible ones first
  const category =
    settings.data?.category_id ??
    calendar.categories
      .filter((row) => row.name.trim().toLowerCase() === "kursy")
      .sort((a, b) => Number(a.hidden) - Number(b.hidden) || a.position - b.position)
      .at(0)?.id ??
    null;

  return {
    today,
    nowMin,
    timezone: profile.timezone,
    clock: profile.clock,
    weekStart: profile.weekStart,
    goalHours: p?.learn_goal_hours ?? 5,
    bookGoal: settings.data?.book_goal ?? 12,
    books: bookRows.map((row) => ({
      id: row.id,
      title: row.title,
      author: row.author,
      status: row.status as Book["status"],
      pages: row.pages,
      page: row.page,
      pct: row.progress_pct,
      rating: row.rating,
      finishedOn: row.finished_on,
      // The book remembers a deleted genre, so that "Cofnij" restores it together with the genre
      genreId: genres.some((g) => g.id === row.genre_id) ? row.genre_id : null,
      note: row.note,
      createdAt: row.created_at,
    })),
    genres,
    courses: (courseRows.data ?? []).map((row) => courseFromRow(row, plans.get(row.id))),
    week: studyWeek({
      today,
      log: log.map((l) => ({ courseId: l.course_id, date: l.date, minutes: l.minutes })),
      blocks: doneStudyBlocks(calendar, links, category, from, today, nowMin),
      reading: readingHabits.flatMap((h) => [
        // A check from before minutes were saved counts as the current goal
        ...h.habit_checks.map((c) => ({ date: c.date, minutes: Number(c.minutes ?? h.goal_qty ?? 0) })),
        ...h.habit_progress.map((x) => ({ date: x.date, minutes: Number(x.qty) })),
      ]),
    }),
    weekLessons: [...lessons].map(([date, n]) => ({ date, n })),
    readingHabits: mapHabits(readingHabits, readingHabits.flatMap((h) => h.habit_schedules))
      .filter((h) => archivedSince(h, today) === null)
      .map((h) => h.name),
  };
}
