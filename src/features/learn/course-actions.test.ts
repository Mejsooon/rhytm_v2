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
vi.mock("@/features/calendar/load-calendar", async (oryginal) => ({ ...(await oryginal<object>()), loadCalendar }));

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

const BLAD = "Nie udało się zapisać. Spróbuj ponownie.";
const ZMIENIONY = "Kurs zmienił się w innym oknie. Odśwież stronę.";
const uuid = (n: number) => `c1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [KURS, BLOK, TERMIN, INNY_BLOK] = [1, 2, 3, 4].map(uuid);

// Wtorek, 13:00 w Warszawie
const DZIS = "2026-11-17";
const PLAN = { days: [2, 4], startMin: 1140, durationMin: 45 };
const nowy: CourseInput = { title: " Sieci ", platform: "Udemy", lessons: ["Wstęp", ""], lessonMin: 30, due: null, status: "plan", plan: null };
const wersja = (n: number) => `2026-11-16T10:00:00.${String(123456 + n)}+00:00`;
const wBazie = (o = {}) => ({
  id: KURS, user_id: "u1", title: "Sieci", platform: "Udemy", lessons: Array.from({ length: 10 }, () => ""), done: 3, lesson_min: 30, due: null as string | null,
  status: "active", finished_on: null as string | null, block_plan: null as object | null, created_at: wersja(0), updated_at: wersja(0), deleted_at: null as string | null, ...o,
});
const blok = (o = {}) => ({
  id: BLOK, title: "Sieci", category_id: "kat", start_local: "2026-11-03T19:00:00", duration_min: 45,
  recurrence: { freq: "custom", byWeekday: [2, 4] }, note: null, remind: true, ...o,
});
const termin = (o = {}) => ({ id: TERMIN, course_id: KURS, name: "Egzamin", date: "2026-11-20", start_min: 600, done_at: null, ...o });

let tabele: Record<string, ReturnType<typeof fakeTable>>;
// Wiersz kursu w „bazie”: RPC pilnuje updated_at i zapisuje tak jak save_learn_course
let kurs: ReturnType<typeof wBazie>;
let dziennik: { course_id: string; date: string; minutes: number }[];
let zapisy: number;

const powiaz = (...bloki: ReturnType<typeof blok>[]) => {
  tabele.learn_course_blocks = fakeTable({ data: bloki.map((b) => ({ block_id: b.id, course_id: KURS, blocks: b })) });
};
const zapis = (n = 0) => rpc.mock.calls[n][1];

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${DZIS}T12:00:00Z`));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  kurs = wBazie();
  dziennik = [];
  zapisy = 0;
  tabele = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw" } }),
    learn_course_blocks: fakeTable({ data: [] }),
    learn_lesson_log: fakeTable(),
    learn_terms: fakeTable({ single: termin() }),
    block_exceptions: fakeTable({ data: [] }),
    block_statuses: fakeTable({ data: [] }),
  };
  from.mockImplementation((t: string) => tabele[t] ?? (t === "learn_courses" ? fakeTable({ single: { ...kurs } }) : undefined));
  loadCalendar.mockResolvedValue({ blocks: [], exceptions: [], tasks: [], statuses: [], statusSince: "2026-11-01", sport: [] });
  rpc.mockImplementation(async (nazwa: string, a) => {
    if (nazwa !== "save_learn_course") return { data: null, error: null };
    if (a.p_id !== null && a.p_expected !== kurs.updated_at) return { data: null, error: { code: "P0001", message: "course_changed" } };
    const before = a.p_id === null ? null : { ...kurs };
    const log = [...dziennik];
    zapisy++;
    kurs = { ...kurs, ...JSON.parse(JSON.stringify(a.p_course)), updated_at: wersja(zapisy) };
    const ile = a.p_log?.op === "add" ? a.p_log.to - a.p_log.from + 1 : 0;
    return {
      data: {
        id: KURS, created: before === null, saved_at: wersja(zapisy), before, log, log_ids: Array.from({ length: ile }, (_, i) => uuid(100 + i)),
        blocks_before: [], block_created: null, titles_before: {},
      },
      error: null,
    };
  });
});
afterEach(() => vi.useRealTimers());

describe("nowy kurs", () => {
  it("bez sesji przekierowuje na /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(addCourse(nowy)).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("planowany zapamiętuje termin bez bloków i odświeża ekrany", async () => {
    const w = await addCourse({ ...nowy, plan: PLAN });
    expect(w).toMatchObject({ ok: true, id: KURS, updatedAt: wersja(1), undo: { id: KURS, created: true } });
    expect(zapis()).toEqual({
      p_id: null,
      p_expected: null,
      p_course: { title: "Sieci", platform: "Udemy", lessons: ["Wstęp", ""], lesson_min: 30, due: null, status: "plan", block_plan: PLAN },
      p_log: null,
      p_blocks: null,
    });
    for (const adres of ["/nauka", "/nauka/kursy", "/kalendarz", "/dzis", "/projekty"]) expect(revalidatePath).toHaveBeenCalledWith(adres);
  });

  it("w trakcie zakłada bloki od najbliższego dnia, dziś tylko przed godziną", async () => {
    await addCourse({ ...nowy, status: "active", plan: PLAN });
    expect(zapis().p_blocks).toEqual({ op: "start", start_local: `${DZIS}T19:00:00`, duration_min: 45, days: [2, 4], timezone: "Europe/Warsaw", title: "Sieci" });
    await addCourse({ ...nowy, status: "active", plan: { ...PLAN, startMin: 545 } });
    expect(zapis(1).p_blocks.start_local).toBe("2026-11-19T09:05:00");
  });

  it("odrzucone wejścia nic nie zapisują", async () => {
    const zle: Partial<Record<keyof CourseInput, unknown>>[] = [
      { title: " " }, { title: "x".repeat(121) }, { platform: "Skillshare" }, { lessons: [] }, { lessons: Array(501).fill("") }, { lessons: ["x".repeat(201)] },
      { lessonMin: 4 }, { lessonMin: 481 }, { lessonMin: NaN }, { due: "2026-11-16" }, { due: "2026-02-30" }, { status: "fin" },
      { plan: { ...PLAN, days: [] } }, { plan: { ...PLAN, days: [2, 2] } }, { plan: { ...PLAN, days: [8] } }, { plan: { ...PLAN, durationMin: 50 } },
      { plan: { ...PLAN, startMin: 1410 } }, { plan: { ...PLAN, startMin: -5 } },
    ];
    for (const z of zle) expect([z, (await addCourse({ ...nowy, ...z } as CourseInput)).ok]).toEqual([z, false]);
    expect(await addCourse({ ...nowy, lessons: Array(501).fill("") })).toEqual({ ok: false, message: "Lista ma 501 lekcji, limit to 500." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("granice przechodzą: 500 lekcji, termin dziś, blok do północy", async () => {
    const w = await addCourse({ ...nowy, title: "x".repeat(120), lessons: Array(500).fill("x".repeat(200)), due: DZIS, plan: { ...PLAN, startMin: 1410, durationMin: 30 } });
    expect(w.ok).toBe(true);
  });
});

describe("zmiana kursu", () => {
  it("lekcja: wpis z dzisiejszą datą i długością lekcji, updated_at jako surowy tekst", async () => {
    const w = await completeNext(KURS);
    expect(zapis()).toEqual({
      p_id: KURS,
      p_expected: wersja(0),
      p_course: { done: 4 },
      p_log: { op: "add", from: 4, to: 4, date: DZIS, minutes: 30 },
      p_blocks: null,
    });
    expect(w).toMatchObject({ ok: true, updatedAt: wersja(1), logIds: [uuid(100)], undo: { saved_at: wersja(1) } });
    expect(w.grew).toBeUndefined();
  });

  it("dwa równoległe „Ukończ lekcję” dają +2", async () => {
    const wyniki = await Promise.all([completeNext(KURS), completeNext(KURS)]);
    expect(wyniki.map((w) => w.ok)).toEqual([true, true]);
    expect(kurs.done).toBe(5);
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("kurs zmieniony w innym oknie: jedno ponowienie ze świeżego odczytu, potem komunikat", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "course_changed" } });
    expect(await changeCourse(KURS, { kind: "progress", to: 5 })).toEqual({ ok: false, message: ZMIENIONY });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(revalidatePath).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "x" } });
    expect(await completeNext(KURS)).toEqual({ ok: false, message: BLAD });
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("stara karta nie cofa nowszego postępu, własne zmiany po kolei przechodzą", async () => {
    await completeNext(KURS);
    expect(await changeCourse(KURS, { kind: "progress", to: 2 }, wersja(0))).toEqual({ ok: false, message: ZMIENIONY });
    expect([rpc.mock.calls.length, kurs.done]).toEqual([1, 4]);
    const w = await changeCourse(KURS, { kind: "progress", to: 6 }, wersja(1));
    expect(w).toMatchObject({ ok: true, updatedAt: wersja(2) });
    expect((await changeCourse(KURS, { kind: "progress", to: 5 }, w.updatedAt)).ok).toBe(true);
    expect(kurs.done).toBe(5);
  });

  it("zmiana w innym oknie między odczytem a zapisem: ponowny odczyt też sprawdza wersję z ekranu", async () => {
    rpc.mockImplementationOnce(async () => {
      kurs = { ...kurs, done: 7, updated_at: wersja(9) };
      return { data: null, error: { code: "P0001", message: "course_changed" } };
    });
    expect(await changeCourse(KURS, { kind: "progress", to: 4 }, wersja(0))).toEqual({ ok: false, message: ZMIENIONY });
    expect([rpc.mock.calls.length, kurs.done]).toEqual([1, 7]);
  });

  it("z dwóch żywych serii zapamiętuje tę, która zaczęła się później", async () => {
    const pozniejsza = blok({ id: INNY_BLOK, start_local: "2026-11-09T10:00:00", duration_min: 60, recurrence: { freq: "weekly" } });
    for (const serie of [[blok(), pozniejsza], [pozniejsza, blok()]]) {
      kurs = wBazie();
      powiaz(...serie);
      rpc.mockClear();
      expect((await changeCourse(KURS, { kind: "status", to: "fin" })).ok).toBe(true);
      expect(zapis()).toMatchObject({ p_course: { block_plan: { days: [1], startMin: 600, durationMin: 60 } }, p_blocks: { op: "end" } });
    }
  });

  it("ten sam termin nie zakłada serii od nowa", async () => {
    powiaz(blok());
    expect(await changeCourse(KURS, { kind: "plan", plan: { ...PLAN, days: [4, 2] } })).toEqual({ ok: true, updatedAt: wersja(0) });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("ostatnia lekcja kończy kurs, zapamiętuje termin z Kalendarza i kończy bloki; bez bloków też", async () => {
    kurs = wBazie({ done: 9, block_plan: { days: [1], startMin: 600, durationMin: 60 } });
    powiaz(blok());
    expect((await completeNext(KURS)).ok).toBe(true);
    expect(zapis()).toMatchObject({
      p_course: { done: 10, status: "fin", finished_on: DZIS, block_plan: PLAN },
      p_blocks: { op: "end", now: `${DZIS}T13:00:00` },
    });
    kurs = wBazie({ done: 9 });
    powiaz();
    expect((await completeNext(KURS)).ok).toBe(true);
    expect(zapis(1).p_course.block_plan).toBeNull();
    // Ukończony nie ma następnej lekcji
    expect(await completeNext(KURS)).toEqual({ ok: true, updatedAt: kurs.updated_at });
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("powrót z „Ukończone” i start planowanego zakładają bloki z zapamiętanego terminu", async () => {
    kurs = wBazie({ done: 10, status: "fin", finished_on: "2026-11-10", block_plan: PLAN });
    await changeCourse(KURS, { kind: "status", to: "active" });
    expect(zapis()).toMatchObject({
      p_course: { done: 9, status: "active", finished_on: null },
      p_log: { op: "cut", above: 9 },
      p_blocks: { op: "start", start_local: `${DZIS}T19:00:00`, title: "Sieci" },
    });
    kurs = wBazie({ done: 0, status: "plan", block_plan: PLAN });
    await completeNext(KURS);
    expect(zapis(1)).toMatchObject({ p_course: { done: 1, status: "active" }, p_blocks: { op: "start" } });
  });

  it("nowy termin zastępuje serię; nieznana długość tylko taka, jaką ma blok w Kalendarzu", async () => {
    powiaz(blok({ duration_min: 50 }));
    expect(await changeCourse(KURS, { kind: "plan", plan: { days: [5], startMin: 600, durationMin: 50 } })).toMatchObject({ ok: true });
    expect(zapis().p_blocks).toEqual({
      op: "replace", now: `${DZIS}T13:00:00`, start_local: "2026-11-20T10:00:00", duration_min: 50, days: [5], timezone: "Europe/Warsaw", title: "Sieci",
    });
    expect((await changeCourse(KURS, { kind: "plan", plan: { ...PLAN, durationMin: 55 } })).ok).toBe(false);
    expect((await changeCourse(KURS, { kind: "plan", plan: null })).ok).toBe(true);
    expect(zapis(1)).toMatchObject({ p_course: { block_plan: null }, p_blocks: { op: "end" } });
  });

  it("„ukończ do” z przeszłości tylko bez zmiany", async () => {
    kurs = wBazie({ due: "2026-11-01" });
    const dane = { kind: "details", title: "Sieci 2", platform: "Inna", lessonMin: 45 } as const;
    expect((await changeCourse(KURS, { ...dane, due: "2026-11-02" })).ok).toBe(false);
    expect((await changeCourse(KURS, { ...dane, due: "2026-11-01" })).ok).toBe(true);
    expect(zapis().p_course).toEqual({ title: "Sieci 2", platform: "Inna", lesson_min: 45, due: "2026-11-01" });
  });

  it("usunięcie kursu kończy bloki i ustawia datę usunięcia", async () => {
    await changeCourse(KURS, { kind: "delete" });
    expect(zapis()).toMatchObject({ p_course: { deleted_at: "2026-11-17T12:00:00.000Z" }, p_blocks: { op: "end" } });
  });

  it("złe zmiany i brak kursu nic nie zapisują", async () => {
    const zle = [
      { kind: "progress", to: NaN }, { kind: "progress", to: 2.5 }, { kind: "progress", to: -1 }, { kind: "lessons", lessons: [] },
      { kind: "lessons", lessons: Array(501).fill("") }, { kind: "status", to: "x" }, { kind: "removeLesson", index: 0.5 }, { kind: "inne" },
    ] as CourseChange[];
    for (const z of zle) expect([z, (await changeCourse(KURS, z)).ok]).toEqual([z, false]);
    expect((await changeCourse("x", { kind: "delete" })).ok).toBe(false);
    tabele.learn_courses = fakeTable({ single: null });
    expect(await completeNext(KURS)).toEqual({ ok: false, message: "Nie znaleziono kursu." });
    tabele.learn_courses = fakeTable({ error: { message: "x" } });
    expect(await completeNext(KURS)).toEqual({ ok: false, message: BLAD });
    tabele.learn_courses = fakeTable({ single: kurs });
    tabele.profiles = fakeTable({ error: { message: "x" } });
    expect(await completeNext(KURS)).toEqual({ ok: false, message: BLAD });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("o ile urósł tydzień", () => {
  const zrobionyDzis = (minuty: number) => {
    const b = blok({ start_local: `${DZIS}T10:00:00`, duration_min: minuty, recurrence: null });
    powiaz(b);
    loadCalendar.mockResolvedValue({
      blocks: [b], exceptions: [], tasks: [], statusSince: "2026-11-01", sport: [],
      statuses: [{ blockId: BLOK, date: DZIS, status: "done", reason: null, moves: 0, movedAt: null, decidedAt: null }],
    });
  };

  it("dwie lekcje po 30 min przy zrobionym dziś bloku 60 min: 0", async () => {
    zrobionyDzis(60);
    expect((await changeCourse(KURS, { kind: "progress", to: 5 })).grew).toBe(0);
  });

  it("liczy dzisiejsze wpisy kursu sprzed zmiany, bez wczorajszych", async () => {
    zrobionyDzis(60);
    dziennik = [{ course_id: KURS, date: DZIS, minutes: 30 }, { course_id: KURS, date: "2026-11-16", minutes: 400 }];
    expect((await changeCourse(KURS, { kind: "progress", to: 5 })).grew).toBe(30);
  });

  it("bez bloku pełny czas lekcji; błąd Kalendarza nie psuje zapisu", async () => {
    expect((await changeCourse(KURS, { kind: "progress", to: 6 })).grew).toBe(90);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    loadCalendar.mockRejectedValue(new Error("x"));
    const w = await changeCourse(KURS, { kind: "progress", to: 8 });
    expect([w.ok, w.grew]).toEqual([true, undefined]);
    log.mockRestore();
  });
});

describe("cofanie i czas lekcji", () => {
  it("oddaje wynik zapisu bez utraty nieznanych pól", async () => {
    const { undo } = await completeNext(KURS);
    const zDodatkiem = { ...(undo as object), nowe: 1 };
    expect(await undoCourse(zDodatkiem)).toEqual({ ok: true, updatedAt: wersja(0) });
    expect(rpc).toHaveBeenLastCalledWith("undo_learn_course", { p_undo: zDodatkiem });
    expect(zapis(1).p_undo.saved_at).toBe(wersja(1));
    // Cofnięty nowy kurs znika, więc nie ma wersji
    expect((await undoCourse((await addCourse(nowy)).undo!)).updatedAt).toBeUndefined();
  });

  it("zły kształt nie dochodzi do bazy, nowsza zmiana daje komunikat bez ponowienia", async () => {
    const { undo } = (await completeNext(KURS)) as { undo: object };
    for (const zle of [null, {}, { ...undo, saved_at: "wczoraj" }, { ...undo, before: null }, { ...undo, blocks_before: [{}] }]) {
      expect((await undoCourse(zle)).ok).toBe(false);
    }
    expect(rpc).toHaveBeenCalledOnce();
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "course_changed" } });
    expect(await undoCourse(undo as never)).toEqual({ ok: false, message: ZMIENIONY });
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("„Nie licz czasu” kasuje własne wpisy, długą listę porcjami", async () => {
    const ids = Array.from({ length: 250 }, (_, i) => uuid(i));
    expect(await dropLessonTime(ids)).toEqual({ ok: true });
    expect(tabele.learn_lesson_log.in.mock.calls.flatMap((c: unknown[]) => c[1])).toEqual(ids);
    expect(tabele.learn_lesson_log.in).toHaveBeenCalledTimes(3);
    expect(tabele.learn_lesson_log.eq).toHaveBeenCalledWith("user_id", "u1");
    expect((await dropLessonTime(["x"])).ok).toBe(false);
  });
});

describe("kosz i cel", () => {
  it("przywrócenie zdejmuje datę usunięcia bez bloków; na zawsze tylko z Kosza", async () => {
    const t = (tabele.learn_courses = fakeTable({ single: { id: KURS } }));
    expect(await restoreCourse(KURS)).toEqual({ ok: true });
    expect(t.update).toHaveBeenCalledWith({ deleted_at: null });
    expect(rpc).not.toHaveBeenCalled();
    expect(await deleteCourseForever(KURS)).toEqual({ ok: true });
    expect(t.not).toHaveBeenCalledWith("deleted_at", "is", null);
    tabele.learn_courses = fakeTable({ single: null });
    expect((await deleteCourseForever(KURS)).ok).toBe(false);
  });

  it("cel nauki 1–20 h", async () => {
    for (const n of [0, 21, 1.5, NaN]) expect((await setLearnGoal(n)).ok).toBe(false);
    expect(tabele.profiles.update).not.toHaveBeenCalled();
    expect(await setLearnGoal(20)).toEqual({ ok: true });
    expect(tabele.profiles.update).toHaveBeenCalledWith({ learn_goal_hours: 20 });
    tabele.profiles = fakeTable({ single: null });
    expect(await setLearnGoal(20)).toEqual({ ok: false, message: BLAD });
  });
});

describe("terminy", () => {
  const dane = { id: null, courseId: KURS, name: " Egzamin ", date: DZIS, startMin: null };

  it("nowy termin od dziś", async () => {
    expect(await saveTerm(dane)).toEqual({ ok: true, id: TERMIN });
    expect(tabele.learn_terms.insert).toHaveBeenCalledWith({ user_id: "u1", course_id: KURS, name: "Egzamin", date: DZIS, start_min: null });
    for (const z of [{ date: "2026-11-16" }, { name: " " }, { name: "x".repeat(81) }, { startMin: 1440 }, { courseId: "x" }]) {
      expect([z, (await saveTerm({ ...dane, ...z })).ok]).toEqual([z, false]);
    }
    tabele.learn_courses = fakeTable({ single: null });
    expect(await saveTerm(dane)).toEqual({ ok: false, message: "Nie znaleziono kursu." });
    expect(tabele.learn_terms.insert).toHaveBeenCalledOnce();
  });

  it("edycja zostawia minioną datę i oddaje poprzedni stan; „Cofnij” przyjmuje minioną datę", async () => {
    tabele.learn_terms = fakeTable({ single: termin({ date: "2026-11-10" }) });
    const before = { id: TERMIN, courseId: KURS, name: "Egzamin", date: "2026-11-10", startMin: 600, done: false };
    expect(await saveTerm({ ...dane, id: TERMIN, date: "2026-11-10" })).toEqual({ ok: true, id: TERMIN, before });
    expect((await saveTerm({ ...dane, id: TERMIN, date: "2026-11-11" })).ok).toBe(false);
    expect(tabele.learn_terms.update).toHaveBeenCalledExactlyOnceWith({ name: "Egzamin", date: "2026-11-10", start_min: null });
    expect(await undoTerm(before)).toEqual({ ok: true });
    expect(tabele.learn_terms.update).toHaveBeenLastCalledWith({ name: "Egzamin", date: "2026-11-10", start_min: 600 });
  });

  it("odhaczenie, usunięcie i przywrócenie; brak terminu to błąd", async () => {
    await setTermDone(TERMIN, true);
    await setTermDone(TERMIN, false);
    await deleteTerm(TERMIN);
    expect(tabele.learn_terms.is.mock.calls).toEqual([["deleted_at", null], ["deleted_at", null], ["deleted_at", null]]);
    await restoreTerm(TERMIN);
    expect(tabele.learn_terms.is).toHaveBeenCalledTimes(3);
    expect(tabele.learn_terms.not).toHaveBeenCalledExactlyOnceWith("deleted_at", "is", null);
    const teraz = "2026-11-17T12:00:00.000Z";
    expect(tabele.learn_terms.update.mock.calls.map((c: unknown[]) => c[0])).toEqual([{ done_at: teraz }, { done_at: null }, { deleted_at: teraz }, { deleted_at: null }]);
    tabele.learn_terms = fakeTable({ single: null });
    expect((await deleteTerm(TERMIN)).ok).toBe(false);
  });
});

describe("loadStudyBusy", () => {
  it("14 dni bloków i treningów, bez bloków edytowanego kursu i niezrobionych treningów", async () => {
    powiaz(blok());
    const trening = { key: "s:1", title: "Push", date: "2026-11-18", startMin: 480, durationMin: 60, planned: true, skippedAt: null };
    loadCalendar.mockResolvedValue({
      blocks: [blok(), blok({ id: INNY_BLOK, title: "Praca", recurrence: null, start_local: "2026-11-30T09:00:00" })],
      exceptions: [], tasks: [], statuses: [], statusSince: DZIS, sport: [trening, { ...trening, key: "s:2", title: "Pull", date: "2026-11-16" }],
    });
    const praca = { title: "Praca", day: "2026-11-30", startMin: 540, endMin: 585 };
    expect(await loadStudyBusy(KURS)).toEqual({ ok: true, busy: [praca, { title: "Push", day: "2026-11-18", startMin: 480, endMin: 540 }] });
    const wszystkie = await loadStudyBusy();
    expect(wszystkie.ok && wszystkie.busy.filter((b) => b.title === "Sieci").map((b) => b.day)).toEqual([DZIS, "2026-11-19", "2026-11-24", "2026-11-26"]);
    expect(loadCalendar.mock.calls[0][2]).toEqual({ from: "2026-11-16", to: "2026-11-30" });
  });

  it("błąd odczytu i zły kurs", async () => {
    expect(await loadStudyBusy("x")).toEqual({ ok: false });
    tabele.learn_course_blocks = fakeTable({ error: { message: "x" } });
    expect(await loadStudyBusy(KURS)).toEqual({ ok: false });
    tabele.profiles = fakeTable({ error: { message: "x" } });
    expect(await loadStudyBusy()).toEqual({ ok: false });
  });
});
