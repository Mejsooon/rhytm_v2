import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { ensureLearn, loadCalendar } = vi.hoisted(() => ({ ensureLearn: vi.fn(), loadCalendar: vi.fn() }));
vi.mock("./ensure-learn", () => ({ ensureLearn }));
vi.mock("@/features/calendar/load-calendar", async (original) => ({ ...(await original<object>()), loadCalendar }));

import { loadCoursePlans, loadLearn, loadLearnCount } from "./load-learn";

// Tuesday, 13:00 in Warsaw
const TODAY = "2026-11-17";
const block = (id: string, o = {}) => ({
  id,
  title: "Kurs",
  category_id: "cat",
  start_local: "2026-11-03T19:00:00",
  duration_min: 45,
  recurrence: { freq: "custom", byWeekday: [2, 4] },
  note: null,
  remind: true,
  ...o,
});
const course = (o = {}) => ({
  id: "k",
  title: "Kurs",
  platform: "Udemy",
  lessons: ["", ""],
  done: 1,
  lesson_min: 30,
  due: null,
  status: "active",
  finished_on: null,
  block_plan: null,
  updated_at: "2026-11-16T10:00:00.123456+00:00",
  learn_terms: [],
  ...o,
});
const book = (id: string, o = {}) => ({
  id, title: id, author: "", status: "now", pages: 100, page: 10, progress_pct: null, rating: 0, finished_on: null, genre_id: null, note: "",
  created_at: "2026-11-01T10:00:00+00:00", ...o,
});
const habit = (o = {}) => ({
  id: "h", name: "Czytanie", goal_qty: 20, goal_unit: "min", created_at: "2026-10-01T10:00:00+00:00", icon: "book", color: "szalwia",
  habit_schedules: [{ habit_id: "h", valid_from: "2026-10-01", schedule_type: "daily", weekdays: [], times_per_week: null }],
  habit_checks: [], habit_progress: [], ...o,
});

let tables: Record<string, ReturnType<typeof fakeTable>>;
const supabase = { from: (t: string) => tables[t] } as never;
const load = () => loadLearn(supabase, "u1");
// Two places read learn_course_blocks, the mock gives both the same rows
const link = (...blocks: ReturnType<typeof block>[]) => {
  tables.learn_course_blocks = fakeTable({ data: blocks.map((b) => ({ block_id: b.id, course_id: "k", blocks: b })) });
};
const inCalendar = (o: object) => loadCalendar.mockResolvedValue({ blocks: [], exceptions: [], tasks: [], statuses: [], categories: [], statusSince: "2026-11-01", ...o });
const decision = (blockId: string, date: string, status: string) => ({ blockId, date, status, reason: null, moves: 0, movedAt: null, decidedAt: null });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-11-17T12:00:00Z"), toFake: ["Date"] });
  vi.clearAllMocks();
  ensureLearn.mockResolvedValue(true);
  inCalendar({});
  tables = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw", week_start: "sun", clock: "12", currency: "PLN", learn_goal_hours: 7 } }),
    learn_settings: fakeTable({ single: { book_goal: 24, category_id: "cat" } }),
    learn_genres: fakeTable({ data: [{ id: "g", name: "Rozwój", color: "#6b9a78" }] }),
    learn_books: fakeTable({ data: [] }),
    learn_courses: fakeTable({ data: [course()] }),
    learn_lesson_log: fakeTable({ data: [] }),
    learn_course_blocks: fakeTable({ data: [] }),
    block_exceptions: fakeTable({ data: [] }),
    block_statuses: fakeTable({ data: [] }),
    habits: fakeTable({ data: [] }),
  };
});
afterEach(() => vi.useRealTimers());

describe("loadLearn", () => {
  it("builds the profile, books, a course with its block times and updatedAt to the microsecond", async () => {
    tables.learn_books = fakeTable({ data: [book("a", { genre_id: "g" }), book("b", { genre_id: "deleted", pages: null, progress_pct: 40 })] });
    tables.learn_courses = fakeTable({
      data: [course({ learn_terms: [{ id: "t", name: "Egzamin", date: "2026-11-20", start_min: 600, done_at: null }] })],
    });
    const d = await load();
    expect(d).toMatchObject({ today: TODAY, nowMin: 780, clock: "12", weekStart: "sun", goalHours: 7, bookGoal: 24 });
    expect(d.books.map((b) => [b.genreId, b.pct])).toEqual([["g", null], [null, 40]]);
    expect(d.courses[0]).toMatchObject({
      updatedAt: "2026-11-16T10:00:00.123456+00:00",
      terms: [{ id: "t", courseId: "k", name: "Egzamin", date: "2026-11-20", startMin: 600, done: false }],
    });
  });

  it("1500 books and 1500 log entries come in full", async () => {
    const entry = { course_id: null, date: TODAY, minutes: 1 };
    tables.learn_books = fakeTable({ pages: [Array.from({ length: 1000 }, (_, i) => book(`b${i}`)), Array.from({ length: 500 }, (_, i) => book(`c${i}`))] });
    tables.learn_lesson_log = fakeTable({ pages: [Array(1000).fill(entry), Array(500).fill(entry)] });
    const d = await load();
    expect([d.books.length, d.week[6].courses]).toEqual([1500, 1500]);
    expect(d.weekLessons).toEqual([{ date: TODAY, n: 1500 }]);
  });

  it("a done block moved to another day counts under the new date, and with a lesson that day the larger number wins", async () => {
    const b = block("b1");
    link(b);
    inCalendar({
      blocks: [b],
      exceptions: [{ block_id: "b1", occurrence_date: "2026-11-12", kind: "modified", new_start_local: "2026-11-14T10:00:00", new_duration_min: null, new_title: null }],
      statuses: [decision("b1", "2026-11-12", "partial")],
    });
    tables.learn_lesson_log = fakeTable({ data: [{ course_id: "k", date: "2026-11-14", minutes: 30 }] });
    const { week } = await load();
    expect(week.filter((x) => x.courses > 0)).toEqual([{ date: "2026-11-14", courses: 45, reading: 0 }]);
  });

  it("without a link only done blocks of the \"Kursy\" category count", async () => {
    const single = (id: string, o = {}) => block(id, { start_local: "2026-11-16T10:00:00", recurrence: null, ...o });
    inCalendar({
      blocks: [single("manual"), single("other", { category_id: "work" }), single("none", { category_id: null }), single("skipped")],
      statuses: [decision("manual", "2026-11-16", "done"), decision("other", "2026-11-16", "done"), decision("none", "2026-11-16", "done"), decision("skipped", "2026-11-16", "missed")],
    });
    expect((await load()).week[5].courses).toBe(45);
    tables.learn_settings = fakeTable({ single: { book_goal: 24, category_id: null } });
    expect((await load()).week[5].courses).toBe(0);
  });

  it("before the first block times it finds the \"Kursy\" category by name, like start_learn_blocks", async () => {
    tables.learn_settings = fakeTable({ single: { book_goal: 24, category_id: null } });
    const single = (id: string, category_id: string, duration_min: number) => block(id, { category_id, duration_min, start_local: "2026-11-16T10:00:00", recurrence: null });
    const category = (id: string, name: string, hidden: boolean, position: number) => ({ id, name, hidden, position });
    const minutes = async (...categories: object[]) => {
      inCalendar({
        blocks: [single("a", "hidden", 10), single("b", "further", 20), single("c", "nearer", 40)],
        statuses: ["a", "b", "c"].map((id) => decision(id, "2026-11-16", "done")),
        categories,
      });
      return (await load()).week[5].courses;
    };
    const hiddenCategory = category("hidden", "Kursy", true, 0);
    expect(await minutes(hiddenCategory, category("further", " kursy ", false, 5), category("nearer", "KURSY", false, 3))).toBe(40);
    expect(await minutes(hiddenCategory)).toBe(10);
    expect(await minutes(category("nearer", "Kursy językowe", false, 1))).toBe(0);
  });

  it("reading: saved minutes, without them the current goal, partial days; an archived habit counts minutes but is not listed", async () => {
    tables.habits = fakeTable({
      data: [
        habit({ habit_checks: [{ date: "2026-11-14", minutes: 35 }, { date: "2026-11-15", minutes: null }], habit_progress: [{ date: "2026-11-16", qty: 5 }] }),
        habit({
          id: "old",
          name: "Stary",
          habit_schedules: [
            { habit_id: "old", valid_from: "2026-10-01", schedule_type: "daily", weekdays: [], times_per_week: null },
            { habit_id: "old", valid_from: "2026-11-15", schedule_type: "paused", weekdays: [], times_per_week: null },
          ],
          habit_checks: [{ date: "2026-11-14", minutes: 10 }],
        }),
      ],
    });
    const d = await load();
    expect(d.week.map((x) => x.reading)).toEqual([0, 0, 0, 45, 20, 5, 0]);
    expect(d.readingHabits).toEqual(["Czytanie"]);
  });

  it("an active course takes the block times from the Calendar, a planned one from the remembered ones", async () => {
    const plan = { days: [1], startMin: 600, durationMin: 60 };
    tables.learn_courses = fakeTable({ data: [course({ block_plan: plan }), course({ id: "p", status: "plan", done: 0, block_plan: plan })] });
    // Blocks deleted by hand in the Calendar: the link disappeared together with the block
    expect((await load()).courses.map((c) => [c.plan, c.nextBlock])).toEqual([[null, null], [plan, null]]);
    link(block("b1"));
    expect((await load()).courses[0]).toMatchObject({ plan: { days: [2, 4], startMin: 1140, durationMin: 45 }, nextBlock: { date: TODAY, startMin: 1140 } });
  });

  it("a module that is not set up and a read error throw", async () => {
    tables.learn_books = fakeTable({ error: { message: "x" } });
    await expect(load()).rejects.toThrow("x");
    ensureLearn.mockResolvedValue(false);
    await expect(load()).rejects.toThrow();
    await expect(loadLearnCount(supabase, "u1")).rejects.toThrow();
  });
});

describe("loadLearnCount", () => {
  it("books \"Czytam\" and courses \"W trakcie\"", async () => {
    tables.learn_books = fakeTable({ count: 2 });
    tables.learn_courses = fakeTable({ count: 3 });
    expect(await loadLearnCount(supabase, "u1")).toBe(5);
  });
});

describe("loadCoursePlans", () => {
  const plan = async (nowMin = 780) => (await loadCoursePlans(supabase, "u1", TODAY, nowMin)).get("k");

  it("the nearest block starts after now; the Calendar recurrence becomes weekdays", async () => {
    link(block("b1"));
    expect((await plan(1139))?.nextBlock).toEqual({ date: TODAY, startMin: 1140 });
    expect((await plan(1140))?.nextBlock).toEqual({ date: "2026-11-19", startMin: 1140 });
    for (const [freq, days] of [["daily", [1, 2, 3, 4, 5, 6, 7]], ["weekdays", [1, 2, 3, 4, 5]], ["weekly", [2]]] as const) {
      link(block("b1", { recurrence: { freq } }));
      expect((await plan())?.plan?.days).toEqual(days);
    }
  });

  it("after \"this and following\" the times come from the new series, and the nearest block may still be from the old one", async () => {
    link(
      block("new", { start_local: "2026-11-24T08:00:00", recurrence: { freq: "weekly" }, duration_min: 60 }),
      block("old", { recurrence: { freq: "custom", byWeekday: [2, 4], until: "2026-11-23" } }),
    );
    expect(await plan()).toEqual({ plan: { days: [2], startMin: 480, durationMin: 60 }, nextBlock: { date: TODAY, startMin: 1140 } });
  });

  it("a finished series: yesterday, today after the last block or with today already settled", async () => {
    const end = { plan: null, nextBlock: null };
    link(block("b1", { recurrence: { freq: "daily", until: "2026-11-16" } }));
    expect(await plan()).toEqual(end);
    link(block("b1", { recurrence: { freq: "daily", until: TODAY } }));
    expect((await plan())?.nextBlock).toEqual({ date: TODAY, startMin: 1140 });
    expect(await plan(1150)).toEqual(end);
    tables.block_statuses = fakeTable({ data: [{ block_id: "b1", occurrence_date: TODAY }] });
    expect(await plan()).toEqual(end);
  });

  it("a day cancelled and moved in the Calendar", async () => {
    link(block("b1"));
    const exception = { block_id: "b1", occurrence_date: TODAY, kind: "cancelled", new_start_local: null, new_duration_min: null, new_title: null };
    tables.block_exceptions = fakeTable({ data: [exception] });
    expect((await plan())?.nextBlock?.date).toBe("2026-11-19");
    tables.block_exceptions = fakeTable({ data: [{ ...exception, kind: "modified", new_start_local: "2026-11-18T09:00:00" }] });
    expect((await plan())?.nextBlock).toEqual({ date: "2026-11-18", startMin: 540 });
  });

  it("a block from a past day moved to later and already settled is not the nearest one", async () => {
    link(block("b1"));
    tables.block_exceptions = fakeTable({
      data: [{ block_id: "b1", occurrence_date: "2026-11-12", kind: "modified", new_start_local: "2026-11-18T09:00:00", new_duration_min: null, new_title: null }],
    });
    // The first read: decisions from today on; the second: under the original date of a moved occurrence
    const moved = fakeTable({ data: [{ block_id: "b1", occurrence_date: "2026-11-12" }] });
    const reads = [fakeTable({ data: [{ block_id: "b1", occurrence_date: TODAY }] }), moved];
    Object.defineProperty(tables, "block_statuses", { get: () => reads.shift() });
    expect((await plan())?.nextBlock).toEqual({ date: "2026-11-19", startMin: 1140 });
    expect(moved.in).toHaveBeenCalledWith("occurrence_date", ["2026-11-12"]);
  });
});
