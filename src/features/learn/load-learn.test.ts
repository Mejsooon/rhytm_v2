import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { ensureLearn, loadCalendar } = vi.hoisted(() => ({ ensureLearn: vi.fn(), loadCalendar: vi.fn() }));
vi.mock("./ensure-learn", () => ({ ensureLearn }));
vi.mock("@/features/calendar/load-calendar", async (oryginal) => ({ ...(await oryginal<object>()), loadCalendar }));

import { loadCoursePlans, loadLearn, loadLearnCount } from "./load-learn";

// Wtorek, 13:00 w Warszawie
const DZIS = "2026-11-17";
const blok = (id: string, o = {}) => ({
  id,
  title: "Kurs",
  category_id: "kat",
  start_local: "2026-11-03T19:00:00",
  duration_min: 45,
  recurrence: { freq: "custom", byWeekday: [2, 4] },
  note: null,
  remind: true,
  ...o,
});
const kurs = (o = {}) => ({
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
const ksiazka = (id: string, o = {}) => ({
  id, title: id, author: "", status: "now", pages: 100, page: 10, progress_pct: null, rating: 0, finished_on: null, genre_id: null, note: "",
  created_at: "2026-11-01T10:00:00+00:00", ...o,
});
const nawyk = (o = {}) => ({
  id: "h", name: "Czytanie", goal_qty: 20, goal_unit: "min", created_at: "2026-10-01T10:00:00+00:00", icon: "book", color: "szalwia",
  habit_schedules: [{ habit_id: "h", valid_from: "2026-10-01", schedule_type: "daily", weekdays: [], times_per_week: null }],
  habit_checks: [], habit_progress: [], ...o,
});

let tabele: Record<string, ReturnType<typeof fakeTable>>;
const supabase = { from: (t: string) => tabele[t] } as never;
const wczytaj = () => loadLearn(supabase, "u1");
// learn_course_blocks czytają dwa miejsca, atrapa daje obu te same wiersze
const powiaz = (...bloki: ReturnType<typeof blok>[]) => {
  tabele.learn_course_blocks = fakeTable({ data: bloki.map((b) => ({ block_id: b.id, course_id: "k", blocks: b })) });
};
const wKalendarzu = (o: object) => loadCalendar.mockResolvedValue({ blocks: [], exceptions: [], tasks: [], statuses: [], categories: [], statusSince: "2026-11-01", ...o });
const decyzja = (blockId: string, date: string, status: string) => ({ blockId, date, status, reason: null, moves: 0, movedAt: null, decidedAt: null });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-11-17T12:00:00Z"), toFake: ["Date"] });
  vi.clearAllMocks();
  ensureLearn.mockResolvedValue(true);
  wKalendarzu({});
  tabele = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw", week_start: "sun", clock: "12", currency: "PLN", learn_goal_hours: 7 } }),
    learn_settings: fakeTable({ single: { book_goal: 24, category_id: "kat" } }),
    learn_genres: fakeTable({ data: [{ id: "g", name: "Rozwój", color: "#6b9a78" }] }),
    learn_books: fakeTable({ data: [] }),
    learn_courses: fakeTable({ data: [kurs()] }),
    learn_lesson_log: fakeTable({ data: [] }),
    learn_course_blocks: fakeTable({ data: [] }),
    block_exceptions: fakeTable({ data: [] }),
    block_statuses: fakeTable({ data: [] }),
    habits: fakeTable({ data: [] }),
  };
});
afterEach(() => vi.useRealTimers());

describe("loadLearn", () => {
  it("składa profil, książki, kurs z terminem i updatedAt co do mikrosekundy", async () => {
    tabele.learn_books = fakeTable({ data: [ksiazka("a", { genre_id: "g" }), ksiazka("b", { genre_id: "usuniety", pages: null, progress_pct: 40 })] });
    tabele.learn_courses = fakeTable({
      data: [kurs({ learn_terms: [{ id: "t", name: "Egzamin", date: "2026-11-20", start_min: 600, done_at: null }] })],
    });
    const d = await wczytaj();
    expect(d).toMatchObject({ today: DZIS, nowMin: 780, clock: "12", weekStart: "sun", goalHours: 7, bookGoal: 24 });
    expect(d.books.map((b) => [b.genreId, b.pct])).toEqual([["g", null], [null, 40]]);
    expect(d.courses[0]).toMatchObject({
      updatedAt: "2026-11-16T10:00:00.123456+00:00",
      terms: [{ id: "t", courseId: "k", name: "Egzamin", date: "2026-11-20", startMin: 600, done: false }],
    });
  });

  it("1500 książek i 1500 wpisów dziennika wchodzi w całości", async () => {
    const wpis = { course_id: null, date: DZIS, minutes: 1 };
    tabele.learn_books = fakeTable({ pages: [Array.from({ length: 1000 }, (_, i) => ksiazka(`b${i}`)), Array.from({ length: 500 }, (_, i) => ksiazka(`c${i}`))] });
    tabele.learn_lesson_log = fakeTable({ pages: [Array(1000).fill(wpis), Array(500).fill(wpis)] });
    const d = await wczytaj();
    expect([d.books.length, d.week[6].courses]).toEqual([1500, 1500]);
    expect(d.weekLessons).toEqual([{ date: DZIS, n: 1500 }]);
  });

  it("zrobiony blok przeniesiony na inny dzień liczy się pod nową datą, z lekcją tego dnia większa z liczb", async () => {
    const b = blok("b1");
    powiaz(b);
    wKalendarzu({
      blocks: [b],
      exceptions: [{ block_id: "b1", occurrence_date: "2026-11-12", kind: "modified", new_start_local: "2026-11-14T10:00:00", new_duration_min: null, new_title: null }],
      statuses: [decyzja("b1", "2026-11-12", "partial")],
    });
    tabele.learn_lesson_log = fakeTable({ data: [{ course_id: "k", date: "2026-11-14", minutes: 30 }] });
    const { week } = await wczytaj();
    expect(week.filter((x) => x.courses > 0)).toEqual([{ date: "2026-11-14", courses: 45, reading: 0 }]);
  });

  it("bez powiązania liczą się tylko zrobione bloki z kategorii „Kursy”", async () => {
    const raz = (id: string, o = {}) => blok(id, { start_local: "2026-11-16T10:00:00", recurrence: null, ...o });
    wKalendarzu({
      blocks: [raz("reczny"), raz("inny", { category_id: "praca" }), raz("bez", { category_id: null }), raz("pominiety")],
      statuses: [decyzja("reczny", "2026-11-16", "done"), decyzja("inny", "2026-11-16", "done"), decyzja("bez", "2026-11-16", "done"), decyzja("pominiety", "2026-11-16", "missed")],
    });
    expect((await wczytaj()).week[5].courses).toBe(45);
    tabele.learn_settings = fakeTable({ single: { book_goal: 24, category_id: null } });
    expect((await wczytaj()).week[5].courses).toBe(0);
  });

  it("przed pierwszym terminem bloków kategorię „Kursy” znajduje po nazwie, jak start_learn_blocks", async () => {
    tabele.learn_settings = fakeTable({ single: { book_goal: 24, category_id: null } });
    const raz = (id: string, category_id: string, duration_min: number) => blok(id, { category_id, duration_min, start_local: "2026-11-16T10:00:00", recurrence: null });
    const kategoria = (id: string, name: string, hidden: boolean, position: number) => ({ id, name, hidden, position });
    const minuty = async (...categories: object[]) => {
      wKalendarzu({
        blocks: [raz("a", "ukryta", 10), raz("b", "dalsza", 20), raz("c", "blizsza", 40)],
        statuses: ["a", "b", "c"].map((id) => decyzja(id, "2026-11-16", "done")),
        categories,
      });
      return (await wczytaj()).week[5].courses;
    };
    const ukryta = kategoria("ukryta", "Kursy", true, 0);
    expect(await minuty(ukryta, kategoria("dalsza", " kursy ", false, 5), kategoria("blizsza", "KURSY", false, 3))).toBe(40);
    expect(await minuty(ukryta)).toBe(10);
    expect(await minuty(kategoria("blizsza", "Kursy językowe", false, 1))).toBe(0);
  });

  it("czytanie: zapisane minuty, bez nich bieżący cel, dni częściowe; nawyk z archiwum liczy minuty, ale nie ma go na liście", async () => {
    tabele.habits = fakeTable({
      data: [
        nawyk({ habit_checks: [{ date: "2026-11-14", minutes: 35 }, { date: "2026-11-15", minutes: null }], habit_progress: [{ date: "2026-11-16", qty: 5 }] }),
        nawyk({
          id: "stary",
          name: "Stary",
          habit_schedules: [
            { habit_id: "stary", valid_from: "2026-10-01", schedule_type: "daily", weekdays: [], times_per_week: null },
            { habit_id: "stary", valid_from: "2026-11-15", schedule_type: "paused", weekdays: [], times_per_week: null },
          ],
          habit_checks: [{ date: "2026-11-14", minutes: 10 }],
        }),
      ],
    });
    const d = await wczytaj();
    expect(d.week.map((x) => x.reading)).toEqual([0, 0, 0, 45, 20, 5, 0]);
    expect(d.readingHabits).toEqual(["Czytanie"]);
  });

  it("kurs w trakcie bierze termin z Kalendarza, planowany z zapamiętanego", async () => {
    const plan = { days: [1], startMin: 600, durationMin: 60 };
    tabele.learn_courses = fakeTable({ data: [kurs({ block_plan: plan }), kurs({ id: "p", status: "plan", done: 0, block_plan: plan })] });
    // Bloki usunięte ręcznie w Kalendarzu: powiązanie zniknęło razem z blokiem
    expect((await wczytaj()).courses.map((c) => [c.plan, c.nextBlock])).toEqual([[null, null], [plan, null]]);
    powiaz(blok("b1"));
    expect((await wczytaj()).courses[0]).toMatchObject({ plan: { days: [2, 4], startMin: 1140, durationMin: 45 }, nextBlock: { date: DZIS, startMin: 1140 } });
  });

  it("niezałożony moduł i błąd odczytu rzucają", async () => {
    tabele.learn_books = fakeTable({ error: { message: "x" } });
    await expect(wczytaj()).rejects.toThrow("x");
    ensureLearn.mockResolvedValue(false);
    await expect(wczytaj()).rejects.toThrow();
    await expect(loadLearnCount(supabase, "u1")).rejects.toThrow();
  });
});

describe("loadLearnCount", () => {
  it("książki „Czytam” i kursy „W trakcie”", async () => {
    tabele.learn_books = fakeTable({ count: 2 });
    tabele.learn_courses = fakeTable({ count: 3 });
    expect(await loadLearnCount(supabase, "u1")).toBe(5);
  });
});

describe("loadCoursePlans", () => {
  const plan = async (nowMin = 780) => (await loadCoursePlans(supabase, "u1", DZIS, nowMin)).get("k");

  it("najbliższy blok zaczyna się po teraz; powtarzanie z Kalendarza na dni tygodnia", async () => {
    powiaz(blok("b1"));
    expect((await plan(1139))?.nextBlock).toEqual({ date: DZIS, startMin: 1140 });
    expect((await plan(1140))?.nextBlock).toEqual({ date: "2026-11-19", startMin: 1140 });
    for (const [freq, days] of [["daily", [1, 2, 3, 4, 5, 6, 7]], ["weekdays", [1, 2, 3, 4, 5]], ["weekly", [2]]] as const) {
      powiaz(blok("b1", { recurrence: { freq } }));
      expect((await plan())?.plan?.days).toEqual(days);
    }
  });

  it("po „ten i przyszłe” termin jest z nowej serii, a najbliższy blok może być jeszcze ze starej", async () => {
    powiaz(
      blok("nowa", { start_local: "2026-11-24T08:00:00", recurrence: { freq: "weekly" }, duration_min: 60 }),
      blok("stara", { recurrence: { freq: "custom", byWeekday: [2, 4], until: "2026-11-23" } }),
    );
    expect(await plan()).toEqual({ plan: { days: [2], startMin: 480, durationMin: 60 }, nextBlock: { date: DZIS, startMin: 1140 } });
  });

  it("seria skończona: wczoraj, dziś po ostatnim bloku albo na dziś już rozliczonym", async () => {
    const koniec = { plan: null, nextBlock: null };
    powiaz(blok("b1", { recurrence: { freq: "daily", until: "2026-11-16" } }));
    expect(await plan()).toEqual(koniec);
    powiaz(blok("b1", { recurrence: { freq: "daily", until: DZIS } }));
    expect((await plan())?.nextBlock).toEqual({ date: DZIS, startMin: 1140 });
    expect(await plan(1150)).toEqual(koniec);
    tabele.block_statuses = fakeTable({ data: [{ block_id: "b1", occurrence_date: DZIS }] });
    expect(await plan()).toEqual(koniec);
  });

  it("dzień odwołany i przeniesiony w Kalendarzu", async () => {
    powiaz(blok("b1"));
    const wyjatek = { block_id: "b1", occurrence_date: DZIS, kind: "cancelled", new_start_local: null, new_duration_min: null, new_title: null };
    tabele.block_exceptions = fakeTable({ data: [wyjatek] });
    expect((await plan())?.nextBlock?.date).toBe("2026-11-19");
    tabele.block_exceptions = fakeTable({ data: [{ ...wyjatek, kind: "modified", new_start_local: "2026-11-18T09:00:00" }] });
    expect((await plan())?.nextBlock).toEqual({ date: "2026-11-18", startMin: 540 });
  });

  it("blok z minionego dnia przeniesiony na później i już rozliczony nie jest najbliższym", async () => {
    powiaz(blok("b1"));
    tabele.block_exceptions = fakeTable({
      data: [{ block_id: "b1", occurrence_date: "2026-11-12", kind: "modified", new_start_local: "2026-11-18T09:00:00", new_duration_min: null, new_title: null }],
    });
    // Pierwszy odczyt: decyzje od dziś; drugi: pod oryginalną datą przeniesionego wystąpienia
    const przeniesione = fakeTable({ data: [{ block_id: "b1", occurrence_date: "2026-11-12" }] });
    const odczyty = [fakeTable({ data: [{ block_id: "b1", occurrence_date: DZIS }] }), przeniesione];
    Object.defineProperty(tabele, "block_statuses", { get: () => odczyty.shift() });
    expect((await plan())?.nextBlock).toEqual({ date: "2026-11-19", startMin: 1140 });
    expect(przeniesione.in).toHaveBeenCalledWith("occurrence_date", ["2026-11-12"]);
  });
});
