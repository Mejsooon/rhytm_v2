import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, revalidatePath, loadCalendar } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  loadCalendar: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from, rpc }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/features/calendar/load-calendar", async (original) => ({ ...(await original<object>()), loadCalendar }));

import {
  addCourse,
  changeCourse,
  completeNext,
  deleteCourseForever,
  deleteTerm,
  dropLessonTime,
  loadStudyBusy,
  restoreCourse,
  restoreTerm,
  saveTerm,
  setLearnGoal,
  setTermDone,
  undoCourse,
  undoTerm,
  type CourseInput,
} from "./course-actions";
import type { CourseChange } from "./course-model";

const ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const CHANGED = "Kurs zmienił się w innym oknie. Odśwież stronę.";
const uuid = (n: number) => `c1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [COURSE, BLOCK, TERM, OTHER_BLOCK] = [1, 2, 3, 4].map(uuid);

// Tuesday, 13:00 in Warsaw
const TODAY = "2026-11-17";
const PLAN = { days: [2, 4], startMin: 1140, durationMin: 45 };
const newCourse: CourseInput = { title: " Sieci ", platform: "Udemy", lessons: ["Wstęp", ""], lessonMin: 30, due: null, status: "plan", plan: null };
const version = (n: number) => `2026-11-16T10:00:00.${String(123456 + n)}+00:00`;
const stored = (o = {}) => ({
  id: COURSE, user_id: "u1", title: "Sieci", platform: "Udemy", lessons: Array.from({ length: 10 }, () => ""), done: 3, lesson_min: 30, due: null as string | null,
  status: "active", finished_on: null as string | null, block_plan: null as object | null, created_at: version(0), updated_at: version(0), deleted_at: null as string | null, ...o,
});
const block = (o = {}) => ({
  id: BLOCK, title: "Sieci", category_id: "cat", start_local: "2026-11-03T19:00:00", duration_min: 45,
  recurrence: { freq: "custom", byWeekday: [2, 4] }, note: null, remind: true, ...o,
});
const term = (o = {}) => ({ id: TERM, course_id: COURSE, name: "Egzamin", date: "2026-11-20", start_min: 600, done_at: null, ...o });

let tables: Record<string, ReturnType<typeof fakeTable>>;
// A course row in the "database": the RPC checks updated_at and saves the way save_learn_course does
let course: ReturnType<typeof stored>;
let logRows: { course_id: string; date: string; minutes: number }[];
let saves: number;

const link = (...blocks: ReturnType<typeof block>[]) => {
  tables.learn_course_blocks = fakeTable({ data: blocks.map((b) => ({ block_id: b.id, course_id: COURSE, blocks: b })) });
};
const sentSave = (n = 0) => rpc.mock.calls[n][1];

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  course = stored();
  logRows = [];
  saves = 0;
  tables = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw" } }),
    learn_course_blocks: fakeTable({ data: [] }),
    learn_lesson_log: fakeTable(),
    learn_terms: fakeTable({ single: term() }),
    block_exceptions: fakeTable({ data: [] }),
    block_statuses: fakeTable({ data: [] }),
  };
  from.mockImplementation((t: string) => tables[t] ?? (t === "learn_courses" ? fakeTable({ single: { ...course } }) : undefined));
  loadCalendar.mockResolvedValue({ blocks: [], exceptions: [], tasks: [], statuses: [], statusSince: "2026-11-01", sport: [] });
  rpc.mockImplementation(async (name: string, a) => {
    if (name !== "save_learn_course") return { data: null, error: null };
    if (a.p_id !== null && a.p_expected !== course.updated_at) return { data: null, error: { code: "P0001", message: "course_changed" } };
    const before = a.p_id === null ? null : { ...course };
    const log = [...logRows];
    saves++;
    course = { ...course, ...JSON.parse(JSON.stringify(a.p_course)), updated_at: version(saves) };
    const count = a.p_log?.op === "add" ? a.p_log.to - a.p_log.from + 1 : 0;
    return {
      data: {
        id: COURSE, created: before === null, saved_at: version(saves), before, log, log_ids: Array.from({ length: count }, (_, i) => uuid(100 + i)),
        blocks_before: [], block_created: null, titles_before: {},
      },
      error: null,
    };
  });
});
afterEach(() => vi.useRealTimers());

describe("new course", () => {
  it("without a session redirects to /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(addCourse(newCourse)).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("a planned one remembers its block times without blocks and refreshes the screens", async () => {
    const result = await addCourse({ ...newCourse, plan: PLAN });
    expect(result).toMatchObject({ ok: true, id: COURSE, updatedAt: version(1), undo: { id: COURSE, created: true } });
    expect(sentSave()).toEqual({
      p_id: null,
      p_expected: null,
      p_course: { title: "Sieci", platform: "Udemy", lessons: ["Wstęp", ""], lesson_min: 30, due: null, status: "plan", block_plan: PLAN },
      p_log: null,
      p_blocks: null,
    });
    for (const path of ["/nauka", "/nauka/kursy", "/kalendarz", "/dzis", "/projekty"]) expect(revalidatePath).toHaveBeenCalledWith(path);
  });

  it("an active one creates blocks from the nearest day, today only before the time", async () => {
    await addCourse({ ...newCourse, status: "active", plan: PLAN });
    expect(sentSave().p_blocks).toEqual({ op: "start", start_local: `${TODAY}T19:00:00`, duration_min: 45, days: [2, 4], timezone: "Europe/Warsaw", title: "Sieci" });
    await addCourse({ ...newCourse, status: "active", plan: { ...PLAN, startMin: 545 } });
    expect(sentSave(1).p_blocks.start_local).toBe("2026-11-19T09:05:00");
  });

  it("rejected inputs save nothing", async () => {
    const invalid: Partial<Record<keyof CourseInput, unknown>>[] = [
      { title: " " }, { title: "x".repeat(121) }, { platform: "Skillshare" }, { lessons: [] }, { lessons: Array(501).fill("") }, { lessons: ["x".repeat(201)] },
      { lessonMin: 4 }, { lessonMin: 481 }, { lessonMin: NaN }, { due: "2026-11-16" }, { due: "2026-02-30" }, { status: "fin" },
      { plan: { ...PLAN, days: [] } }, { plan: { ...PLAN, days: [2, 2] } }, { plan: { ...PLAN, days: [8] } }, { plan: { ...PLAN, durationMin: 50 } },
      { plan: { ...PLAN, startMin: 1410 } }, { plan: { ...PLAN, startMin: -5 } },
    ];
    for (const bad of invalid) expect([bad, (await addCourse({ ...newCourse, ...bad } as CourseInput)).ok]).toEqual([bad, false]);
    expect(await addCourse({ ...newCourse, lessons: Array(501).fill("") })).toEqual({ ok: false, message: "Lista ma 501 lekcji, limit to 500." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("the limits pass: 500 lessons, a due date of today, a block until midnight", async () => {
    const result = await addCourse({ ...newCourse, title: "x".repeat(120), lessons: Array(500).fill("x".repeat(200)), due: TODAY, plan: { ...PLAN, startMin: 1410, durationMin: 30 } });
    expect(result.ok).toBe(true);
  });
});

describe("changing a course", () => {
  it("a lesson: an entry with today's date and the lesson length, updated_at as raw text", async () => {
    const result = await completeNext(COURSE);
    expect(sentSave()).toEqual({
      p_id: COURSE,
      p_expected: version(0),
      p_course: { done: 4 },
      p_log: { op: "add", from: 4, to: 4, date: TODAY, minutes: 30 },
      p_blocks: null,
    });
    expect(result).toMatchObject({ ok: true, updatedAt: version(1), logIds: [uuid(100)], undo: { saved_at: version(1) } });
    expect(result.grew).toBeUndefined();
  });

  it("two parallel \"Ukończ lekcję\" give +2", async () => {
    const results = await Promise.all([completeNext(COURSE), completeNext(COURSE)]);
    expect(results.map((result) => result.ok)).toEqual([true, true]);
    expect(course.done).toBe(5);
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("a course changed in another window: one retry from a fresh read, then a message", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "course_changed" } });
    expect(await changeCourse(COURSE, { kind: "progress", to: 5 })).toEqual({ ok: false, message: CHANGED });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(revalidatePath).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "x" } });
    expect(await completeNext(COURSE)).toEqual({ ok: false, message: ERROR });
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("a stale tab does not revert newer progress, its own changes pass one after another", async () => {
    await completeNext(COURSE);
    expect(await changeCourse(COURSE, { kind: "progress", to: 2 }, version(0))).toEqual({ ok: false, message: CHANGED });
    expect([rpc.mock.calls.length, course.done]).toEqual([1, 4]);
    const result = await changeCourse(COURSE, { kind: "progress", to: 6 }, version(1));
    expect(result).toMatchObject({ ok: true, updatedAt: version(2) });
    expect((await changeCourse(COURSE, { kind: "progress", to: 5 }, result.updatedAt)).ok).toBe(true);
    expect(course.done).toBe(5);
  });

  it("a change in another window between the read and the save: the second read also checks the version from the screen", async () => {
    rpc.mockImplementationOnce(async () => {
      course = { ...course, done: 7, updated_at: version(9) };
      return { data: null, error: { code: "P0001", message: "course_changed" } };
    });
    expect(await changeCourse(COURSE, { kind: "progress", to: 4 }, version(0))).toEqual({ ok: false, message: CHANGED });
    expect([rpc.mock.calls.length, course.done]).toEqual([1, 7]);
  });

  it("of two live series it remembers the one that started later", async () => {
    const later = block({ id: OTHER_BLOCK, start_local: "2026-11-09T10:00:00", duration_min: 60, recurrence: { freq: "weekly" } });
    for (const series of [[block(), later], [later, block()]]) {
      course = stored();
      link(...series);
      rpc.mockClear();
      expect((await changeCourse(COURSE, { kind: "status", to: "fin" })).ok).toBe(true);
      expect(sentSave()).toMatchObject({ p_course: { block_plan: { days: [1], startMin: 600, durationMin: 60 } }, p_blocks: { op: "end" } });
    }
  });

  it("the same block times do not create a new series", async () => {
    link(block());
    expect(await changeCourse(COURSE, { kind: "plan", plan: { ...PLAN, days: [4, 2] } })).toEqual({ ok: true, updatedAt: version(0) });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("the last lesson ends the course, remembers the block times from the Calendar and ends the blocks; also without blocks", async () => {
    course = stored({ done: 9, block_plan: { days: [1], startMin: 600, durationMin: 60 } });
    link(block());
    expect((await completeNext(COURSE)).ok).toBe(true);
    expect(sentSave()).toMatchObject({
      p_course: { done: 10, status: "fin", finished_on: TODAY, block_plan: PLAN },
      p_blocks: { op: "end", now: `${TODAY}T13:00:00` },
    });
    course = stored({ done: 9 });
    link();
    expect((await completeNext(COURSE)).ok).toBe(true);
    expect(sentSave(1).p_course.block_plan).toBeNull();
    // A finished course has no next lesson
    expect(await completeNext(COURSE)).toEqual({ ok: true, updatedAt: course.updated_at });
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("leaving \"Ukończone\" and starting a planned course create blocks from the remembered times", async () => {
    course = stored({ done: 10, status: "fin", finished_on: "2026-11-10", block_plan: PLAN });
    await changeCourse(COURSE, { kind: "status", to: "active" });
    expect(sentSave()).toMatchObject({
      p_course: { done: 9, status: "active", finished_on: null },
      p_log: { op: "cut", above: 9 },
      p_blocks: { op: "start", start_local: `${TODAY}T19:00:00`, title: "Sieci" },
    });
    course = stored({ done: 0, status: "plan", block_plan: PLAN });
    await completeNext(COURSE);
    expect(sentSave(1)).toMatchObject({ p_course: { done: 1, status: "active" }, p_blocks: { op: "start" } });
  });

  it("new block times replace the series; an unknown length only if the block in the Calendar has it", async () => {
    link(block({ duration_min: 50 }));
    expect(await changeCourse(COURSE, { kind: "plan", plan: { days: [5], startMin: 600, durationMin: 50 } })).toMatchObject({ ok: true });
    expect(sentSave().p_blocks).toEqual({
      op: "replace", now: `${TODAY}T13:00:00`, start_local: "2026-11-20T10:00:00", duration_min: 50, days: [5], timezone: "Europe/Warsaw", title: "Sieci",
    });
    expect((await changeCourse(COURSE, { kind: "plan", plan: { ...PLAN, durationMin: 55 } })).ok).toBe(false);
    expect((await changeCourse(COURSE, { kind: "plan", plan: null })).ok).toBe(true);
    expect(sentSave(1)).toMatchObject({ p_course: { block_plan: null }, p_blocks: { op: "end" } });
  });

  it("a due date in the past only when unchanged", async () => {
    course = stored({ due: "2026-11-01" });
    const data = { kind: "details", title: "Sieci 2", platform: "Inna", lessonMin: 45 } as const;
    expect((await changeCourse(COURSE, { ...data, due: "2026-11-02" })).ok).toBe(false);
    expect((await changeCourse(COURSE, { ...data, due: "2026-11-01" })).ok).toBe(true);
    expect(sentSave().p_course).toEqual({ title: "Sieci 2", platform: "Inna", lesson_min: 45, due: "2026-11-01" });
  });

  it("deleting a course ends the blocks and sets the deletion date", async () => {
    await changeCourse(COURSE, { kind: "delete" });
    expect(sentSave()).toMatchObject({ p_course: { deleted_at: "2026-11-17T12:00:00.000Z" }, p_blocks: { op: "end" } });
  });

  it("bad changes and a missing course save nothing", async () => {
    const invalid = [
      { kind: "progress", to: NaN }, { kind: "progress", to: 2.5 }, { kind: "progress", to: -1 }, { kind: "lessons", lessons: [] },
      { kind: "lessons", lessons: Array(501).fill("") }, { kind: "status", to: "x" }, { kind: "removeLesson", index: 0.5 }, { kind: "other" },
    ] as CourseChange[];
    for (const bad of invalid) expect([bad, (await changeCourse(COURSE, bad)).ok]).toEqual([bad, false]);
    expect((await changeCourse("x", { kind: "delete" })).ok).toBe(false);
    tables.learn_courses = fakeTable({ single: null });
    expect(await completeNext(COURSE)).toEqual({ ok: false, message: "Nie znaleziono kursu." });
    tables.learn_courses = fakeTable({ error: { message: "x" } });
    expect(await completeNext(COURSE)).toEqual({ ok: false, message: ERROR });
    tables.learn_courses = fakeTable({ single: course });
    tables.profiles = fakeTable({ error: { message: "x" } });
    expect(await completeNext(COURSE)).toEqual({ ok: false, message: ERROR });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("how much the week grew", () => {
  const doneToday = (minutes: number) => {
    const b = block({ start_local: `${TODAY}T10:00:00`, duration_min: minutes, recurrence: null });
    link(b);
    loadCalendar.mockResolvedValue({
      blocks: [b], exceptions: [], tasks: [], statusSince: "2026-11-01", sport: [],
      statuses: [{ blockId: BLOCK, date: TODAY, status: "done", reason: null, moves: 0, movedAt: null, decidedAt: null }],
    });
  };

  it("two 30-minute lessons with a 60-minute block done today: 0", async () => {
    doneToday(60);
    expect((await changeCourse(COURSE, { kind: "progress", to: 5 })).grew).toBe(0);
  });

  it("counts today's entries of the course from before the change, without yesterday's", async () => {
    doneToday(60);
    logRows = [{ course_id: COURSE, date: TODAY, minutes: 30 }, { course_id: COURSE, date: "2026-11-16", minutes: 400 }];
    expect((await changeCourse(COURSE, { kind: "progress", to: 5 })).grew).toBe(30);
  });

  it("without a block the full lesson time; a Calendar error does not break the save", async () => {
    expect((await changeCourse(COURSE, { kind: "progress", to: 6 })).grew).toBe(90);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    loadCalendar.mockRejectedValue(new Error("x"));
    const result = await changeCourse(COURSE, { kind: "progress", to: 8 });
    expect([result.ok, result.grew]).toEqual([true, undefined]);
    log.mockRestore();
  });
});

describe("undoing and lesson time", () => {
  it("returns the save result without losing unknown fields", async () => {
    const { undo } = await completeNext(COURSE);
    const withExtra = { ...(undo as object), extra: 1 };
    expect(await undoCourse(withExtra)).toEqual({ ok: true, updatedAt: version(0) });
    expect(rpc).toHaveBeenLastCalledWith("undo_learn_course", { p_undo: withExtra });
    expect(sentSave(1).p_undo.saved_at).toBe(version(1));
    // An undone new course disappears, so it has no version
    expect((await undoCourse((await addCourse(newCourse)).undo!)).updatedAt).toBeUndefined();
  });

  it("a bad shape does not reach the database, a newer change gives a message without a retry", async () => {
    const { undo } = (await completeNext(COURSE)) as { undo: object };
    for (const invalid of [null, {}, { ...undo, saved_at: "yesterday" }, { ...undo, before: null }, { ...undo, blocks_before: [{}] }]) {
      expect((await undoCourse(invalid)).ok).toBe(false);
    }
    expect(rpc).toHaveBeenCalledOnce();
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "course_changed" } });
    expect(await undoCourse(undo as never)).toEqual({ ok: false, message: CHANGED });
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("\"Nie licz czasu\" deletes its own entries, a long list in batches", async () => {
    const ids = Array.from({ length: 250 }, (_, i) => uuid(i));
    expect(await dropLessonTime(ids)).toEqual({ ok: true });
    expect(tables.learn_lesson_log.in.mock.calls.flatMap((c: unknown[]) => c[1])).toEqual(ids);
    expect(tables.learn_lesson_log.in).toHaveBeenCalledTimes(3);
    expect(tables.learn_lesson_log.eq).toHaveBeenCalledWith("user_id", "u1");
    expect((await dropLessonTime(["x"])).ok).toBe(false);
  });
});

describe("trash and goal", () => {
  it("restoring clears the deletion date without blocks; forever only from the trash", async () => {
    const t = (tables.learn_courses = fakeTable({ single: { id: COURSE } }));
    expect(await restoreCourse(COURSE)).toEqual({ ok: true });
    expect(t.update).toHaveBeenCalledWith({ deleted_at: null });
    expect(rpc).not.toHaveBeenCalled();
    expect(await deleteCourseForever(COURSE)).toEqual({ ok: true });
    expect(t.not).toHaveBeenCalledWith("deleted_at", "is", null);
    tables.learn_courses = fakeTable({ single: null });
    expect((await deleteCourseForever(COURSE)).ok).toBe(false);
  });

  it("a study goal of 1–40 h", async () => {
    for (const n of [0, 41, 1.5, NaN]) expect((await setLearnGoal(n)).ok).toBe(false);
    expect(tables.profiles.update).not.toHaveBeenCalled();
    expect(await setLearnGoal(40)).toEqual({ ok: true });
    expect(tables.profiles.update).toHaveBeenCalledWith({ learn_goal_hours: 40 });
    tables.profiles = fakeTable({ single: null });
    expect(await setLearnGoal(20)).toEqual({ ok: false, message: ERROR });
  });
});

describe("terms", () => {
  const data = { id: null, courseId: COURSE, name: " Egzamin ", date: TODAY, startMin: null };

  it("a new term from today on", async () => {
    expect(await saveTerm(data)).toEqual({ ok: true, id: TERM });
    expect(tables.learn_terms.insert).toHaveBeenCalledWith({ user_id: "u1", course_id: COURSE, name: "Egzamin", date: TODAY, start_min: null });
    for (const bad of [{ date: "2026-11-16" }, { name: " " }, { name: "x".repeat(81) }, { startMin: 1440 }, { courseId: "x" }]) {
      expect([bad, (await saveTerm({ ...data, ...bad })).ok]).toEqual([bad, false]);
    }
    tables.learn_courses = fakeTable({ single: null });
    expect(await saveTerm(data)).toEqual({ ok: false, message: "Nie znaleziono kursu." });
    expect(tables.learn_terms.insert).toHaveBeenCalledOnce();
  });

  it("editing keeps a past date and returns the previous state; \"Cofnij\" accepts a past date", async () => {
    tables.learn_terms = fakeTable({ single: term({ date: "2026-11-10" }) });
    const before = { id: TERM, courseId: COURSE, name: "Egzamin", date: "2026-11-10", startMin: 600, done: false };
    expect(await saveTerm({ ...data, id: TERM, date: "2026-11-10" })).toEqual({ ok: true, id: TERM, before });
    expect((await saveTerm({ ...data, id: TERM, date: "2026-11-11" })).ok).toBe(false);
    expect(tables.learn_terms.update).toHaveBeenCalledExactlyOnceWith({ name: "Egzamin", date: "2026-11-10", start_min: null });
    expect(await undoTerm(before)).toEqual({ ok: true });
    expect(tables.learn_terms.update).toHaveBeenLastCalledWith({ name: "Egzamin", date: "2026-11-10", start_min: 600 });
  });

  it("checking off, deleting and restoring; a missing term is an error", async () => {
    await setTermDone(TERM, true);
    await setTermDone(TERM, false);
    await deleteTerm(TERM);
    expect(tables.learn_terms.is.mock.calls).toEqual([["deleted_at", null], ["deleted_at", null], ["deleted_at", null]]);
    await restoreTerm(TERM);
    expect(tables.learn_terms.is).toHaveBeenCalledTimes(3);
    expect(tables.learn_terms.not).toHaveBeenCalledExactlyOnceWith("deleted_at", "is", null);
    const now = "2026-11-17T12:00:00.000Z";
    expect(tables.learn_terms.update.mock.calls.map((c: unknown[]) => c[0])).toEqual([{ done_at: now }, { done_at: null }, { deleted_at: now }, { deleted_at: null }]);
    tables.learn_terms = fakeTable({ single: null });
    expect((await deleteTerm(TERM)).ok).toBe(false);
  });
});

describe("loadStudyBusy", () => {
  it("14 days of blocks and workouts, without the blocks of the edited course and workouts not done", async () => {
    link(block());
    const workout = { key: "s:1", title: "Push", date: "2026-11-18", startMin: 480, durationMin: 60, planned: true, skippedAt: null };
    loadCalendar.mockResolvedValue({
      blocks: [block(), block({ id: OTHER_BLOCK, title: "Praca", recurrence: null, start_local: "2026-11-30T09:00:00" })],
      exceptions: [], tasks: [], statuses: [], statusSince: TODAY, sport: [workout, { ...workout, key: "s:2", title: "Pull", date: "2026-11-16" }],
    });
    const work = { title: "Praca", day: "2026-11-30", startMin: 540, endMin: 585 };
    expect(await loadStudyBusy(COURSE)).toEqual({ ok: true, busy: [work, { title: "Push", day: "2026-11-18", startMin: 480, endMin: 540 }] });
    const all = await loadStudyBusy();
    expect(all.ok && all.busy.filter((b) => b.title === "Sieci").map((b) => b.day)).toEqual([TODAY, "2026-11-19", "2026-11-24", "2026-11-26"]);
    expect(loadCalendar.mock.calls[0][2]).toEqual({ from: "2026-11-16", to: "2026-11-30" });
  });

  it("a read error and a bad course", async () => {
    expect(await loadStudyBusy("x")).toEqual({ ok: false });
    tables.learn_course_blocks = fakeTable({ error: { message: "x" } });
    expect(await loadStudyBusy(COURSE)).toEqual({ ok: false });
    tables.profiles = fakeTable({ error: { message: "x" } });
    expect(await loadStudyBusy()).toEqual({ ok: false });
  });
});
