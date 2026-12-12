import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, revalidatePath, startWorkout, planGymSession } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  revalidatePath: vi.fn(),
  startWorkout: vi.fn(),
  planGymSession: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, from }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("./actions", () => ({ startWorkout, planGymSession }));

import {
  deleteItems,
  extendRun,
  markMissed,
  moveSession,
  rescheduleSession,
  restoreToPlan,
  setSessionDifficulty,
  skipSession,
  startSession,
  undoSession,
} from "./session-actions";

const SESJA = "b1000000-0000-4000-8000-000000000001";
const SZABLON = "c1000000-0000-4000-8000-000000000001";
type Fake = ReturnType<typeof fakeTable>;
// Tabela może mieć kolejkę atrap: kolejne from(nazwa) dostają kolejne atrapy (ostatnia zostaje)
let tables: Record<string, Fake | Fake[]>;
const tabela = (nazwa: string) => tables[nazwa] as Fake;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  startWorkout.mockResolvedValue({ ok: true });
  tables = {
    sport_sessions: fakeTable({ data: [{ id: SESJA }], single: { type: "run", started_at: null, completed: false } }),
    workout_templates: fakeTable({ single: { name: "Push", start_time: "17:00:00" } }),
    workout_template_items: fakeTable({ data: [] }),
    gym_sets: fakeTable({ data: [] }),
    exercises: fakeTable(),
    runs: fakeTable({ data: [{ session_id: SESJA }], single: { distance_km: 14 } }),
    template_skips: fakeTable(),
  };
  planGymSession.mockResolvedValue({ ok: true, id: SESJA, before: null });
  from.mockImplementation((nazwa: string) => {
    const t = tables[nazwa];
    if (!Array.isArray(t)) return t;
    return t.length > 1 ? t.shift() : t[0];
  });
});

describe("bez sesji", () => {
  it.each([
    ["startSession", () => startSession(SESJA)],
    ["skipSession", () => skipSession(SESJA)],
    ["rescheduleSession", () => rescheduleSession({ id: SESJA, date: "2026-12-05", start: "07:00", end: "08:00", showInCalendar: true })],
    ["markMissed", () => markMissed({ sessionId: SESJA }, null)],
    ["moveSession", () => moveSession({ sessionId: SESJA }, "2026-12-05")],
    ["restoreToPlan", () => restoreToPlan(SESJA)],
    ["extendRun", () => extendRun(SESJA, 15)],
    ["undoSession", () => undoSession(SESJA, null)],
    ["deleteItems", () => deleteItems({ sessionIds: [SESJA], occurrences: [] })],
  ])("%s przekierowuje na /logowanie", async (_n, akcja) => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(akcja()).rejects.toThrow("REDIRECT:/logowanie");
  });
});

describe("startSession", () => {
  it("ustawia started_at planowi biegu tylko gdy go nie ma", async () => {
    expect(await startSession(SESJA)).toEqual({ ok: true });
    const t = tabela("sport_sessions");
    expect(t.update).toHaveBeenCalledWith({ started_at: "2026-12-02T10:00:00.000Z" });
    expect(t.is).toHaveBeenCalledWith("started_at", null);
    expect(t.eq).toHaveBeenCalledWith("user_id", "u1");
  });
  it("trening siłowy przekazuje do startWorkout", async () => {
    tables.sport_sessions = fakeTable({ single: { type: "gym", started_at: null, completed: false } });
    expect(await startSession(SESJA)).toEqual({ ok: true });
    expect(startWorkout).toHaveBeenCalledWith(SESJA);
    expect(tabela("sport_sessions").update).not.toHaveBeenCalled();
  });
  it("już rozpoczęty nie jest nadpisywany", async () => {
    tables.sport_sessions = fakeTable({ single: { type: "run", started_at: "2026-12-02T08:00:00Z", completed: false } });
    expect(await startSession(SESJA)).toEqual({ ok: true });
    expect(tabela("sport_sessions").update).not.toHaveBeenCalled();
  });
  it("cudzy albo nieistniejący wiersz zwraca błąd", async () => {
    tables.sport_sessions = fakeTable({ single: null });
    expect(await startSession(SESJA)).toMatchObject({ ok: false });
  });
  it("zły identyfikator zwraca błąd bez zapytania", async () => {
    expect(await startSession("zly")).toMatchObject({ ok: false });
    expect(from).not.toHaveBeenCalled();
  });
});

describe("skipSession", () => {
  it("ustawia skipped_at tylko niezakończonemu, także dawno rozpoczętemu", async () => {
    expect(await skipSession(SESJA)).toEqual({ ok: true });
    const t = tabela("sport_sessions");
    expect(t.update).toHaveBeenCalledWith({ skipped_at: "2026-12-02T10:00:00.000Z" });
    expect(t.eq).toHaveBeenCalledWith("completed", false);
    expect(t.is).not.toHaveBeenCalled();
  });
  it("brak pasującego wiersza zwraca błąd", async () => {
    tables.sport_sessions = fakeTable({ data: [] });
    expect(await skipSession(SESJA)).toMatchObject({ ok: false });
  });
});

describe("rescheduleSession", () => {
  it("przenosi termin i zdejmuje pominięcie", async () => {
    expect(await rescheduleSession({ id: SESJA, date: "2026-12-05", start: "07:00", end: "08:00", showInCalendar: false })).toEqual({ ok: true });
    expect(tabela("sport_sessions").update).toHaveBeenCalledWith({
      start_local: "2026-12-05T07:00:00",
      end_local: "2026-12-05T08:00:00",
      show_in_calendar: false,
      skipped_at: null,
      skip_reason: null,
    });
  });
  it("koniec przed początkiem jest odrzucony", async () => {
    expect(await rescheduleSession({ id: SESJA, date: "2026-12-05", start: "08:00", end: "07:00", showInCalendar: true })).toMatchObject({ ok: false });
    expect(from).not.toHaveBeenCalled();
  });
  it("brak pasującego wiersza zwraca błąd", async () => {
    tables.sport_sessions = fakeTable({ data: [] });
    expect(await rescheduleSession({ id: SESJA, date: "2026-12-05", start: "07:00", end: "08:00", showInCalendar: true })).toMatchObject({ ok: false });
  });
});

// Wiersz sesji tak, jak czytają go akcje „Cofnij”
const wiersz = (zmiany: object = {}) => ({
  id: SESJA,
  type: "gym",
  start_local: "2026-12-01T17:00:00",
  end_local: "2026-12-01T18:15:00",
  show_in_calendar: true,
  skipped_at: null as string | null,
  skip_reason: null as string | null,
  completed: false,
  draft: false,
  template_id: null as string | null,
  template_date: null as string | null,
  ...zmiany,
});
const wystapienie = { templateId: SZABLON, date: "2026-12-01" };
const seria = (zmiany: object = {}) => ({ session_id: SESJA, done: false, weight_kg: null, reps: null, duration_s: null, distance_km: null, ...zmiany });

describe("markMissed", () => {
  it("niezrobione wystąpienie tworzy sesję z powodem, bez serii i bez template_skips", async () => {
    const wstawienie = fakeTable({ single: { id: SESJA } });
    tables.sport_sessions = [fakeTable({ single: null }), wstawienie];
    expect(await markMissed(wystapienie, "tired")).toEqual({ ok: true, id: SESJA, before: null });
    expect(wstawienie.insert).toHaveBeenCalledWith({
      user_id: "u1",
      type: "gym",
      title: "Push",
      start_local: "2026-12-01T17:00:00",
      end_local: "2026-12-01T18:30:00",
      template_id: SZABLON,
      template_date: "2026-12-01",
      skipped_at: "2026-12-02T10:00:00.000Z",
      skip_reason: "tired",
    });
    expect(tabela("gym_sets").insert).not.toHaveBeenCalled();
    expect(tabela("template_skips").upsert).not.toHaveBeenCalled();
    expect(tabela("workout_templates").update).not.toHaveBeenCalled();
  });

  it("sesja dostaje powód i oddaje stan do cofnięcia", async () => {
    const zapis = fakeTable({ data: [{ id: SESJA }] });
    tables.sport_sessions = [fakeTable({ single: wiersz() }), zapis];
    expect(await markMissed({ sessionId: SESJA }, null)).toEqual({
      ok: true,
      id: SESJA,
      before: { startLocal: "2026-12-01T17:00:00", endLocal: "2026-12-01T18:15:00", showInCalendar: true, skippedAt: null, skipReason: null },
    });
    expect(zapis.update).toHaveBeenCalledWith({ skipped_at: "2026-12-02T10:00:00.000Z", skip_reason: null });
    expect(zapis.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(zapis.eq).toHaveBeenCalledWith("completed", false);
  });

  it.each([[wystapienie], [{ sessionId: SESJA }]])("szkic z wpisanymi seriami zostaje, akcja zwraca błąd", async (cel) => {
    const odczyt = fakeTable({ single: wiersz({ draft: true, template_id: SZABLON, template_date: "2026-12-01" }) });
    tables.sport_sessions = odczyt;
    tables.gym_sets = fakeTable({ data: [seria(), seria({ duration_s: 60 })] });
    expect(await markMissed(cel, "tired")).toEqual({ ok: false, message: "Masz niedokończony wpis tego treningu." });
    expect(odczyt.delete).not.toHaveBeenCalled();
    expect(odczyt.insert).not.toHaveBeenCalled();
  });

  it.each([[wystapienie], [{ sessionId: SESJA }]])("pusty szkic znika, a na jego miejsce wchodzi niezrobiona sesja", async (cel) => {
    const kasowanie = fakeTable({ data: [{ id: SESJA }] });
    const wstawienie = fakeTable({ single: { id: "nowa" } });
    tables.sport_sessions = [
      fakeTable({ single: wiersz({ draft: true, template_id: SZABLON, template_date: "2026-12-01" }) }),
      kasowanie,
      wstawienie,
    ];
    tables.gym_sets = fakeTable({ data: [seria()] });
    expect(await markMissed(cel, null)).toEqual({ ok: true, id: "nowa", before: null });
    expect(kasowanie.delete).toHaveBeenCalled();
    expect(kasowanie.eq).toHaveBeenCalledWith("draft", true);
    expect(wstawienie.insert).toHaveBeenCalledWith(expect.objectContaining({ template_id: SZABLON, template_date: "2026-12-01" }));
  });

  it("gdy sesja tego dnia powstała w międzyczasie (23505), oznacza ją i oddaje jej stan", async () => {
    const zapis = fakeTable({ data: [{ id: SESJA }] });
    tables.sport_sessions = [
      fakeTable({ single: null }),
      fakeTable({ error: { code: "23505" }, single: null }),
      fakeTable({ single: wiersz() }),
      zapis,
    ];
    expect(await markMissed(wystapienie, "tired")).toMatchObject({ ok: true, id: SESJA, before: { startLocal: "2026-12-01T17:00:00" } });
    expect(zapis.update).toHaveBeenCalledWith(expect.objectContaining({ skip_reason: "tired" }));
  });

  it("zrobionego treningu i złego powodu nie przyjmuje", async () => {
    expect(await markMissed({ sessionId: SESJA }, "lenistwo" as never)).toMatchObject({ ok: false });
    expect(from).not.toHaveBeenCalled();
    tables.sport_sessions = fakeTable({ single: wiersz({ completed: true }) });
    expect(await markMissed({ sessionId: SESJA }, null)).toMatchObject({ ok: false });
    expect(tabela("sport_sessions").update).not.toHaveBeenCalled();
  });
});

describe("moveSession", () => {
  it("przeniesienie czyści powód", async () => {
    const zapis = fakeTable({ data: [{ id: SESJA }] });
    tables.sport_sessions = [fakeTable({ single: wiersz({ skipped_at: "2026-12-01T20:00:00+00:00", skip_reason: "weather" }) }), zapis];
    expect(await moveSession({ sessionId: SESJA }, "2026-12-05")).toEqual({
      ok: true,
      id: SESJA,
      before: expect.objectContaining({ skippedAt: "2026-12-01T20:00:00+00:00", skipReason: "weather" }),
    });
    expect(zapis.update).toHaveBeenCalledWith({
      start_local: "2026-12-05T17:00:00",
      end_local: "2026-12-05T18:15:00",
      skipped_at: null,
      skip_reason: null,
      draft: false,
    });
  });

  it("bez godzin zachowuje długość także przez północ; sesja bez końca zostaje bez końca", async () => {
    const zapis = fakeTable({ data: [{ id: SESJA }] });
    tables.sport_sessions = [fakeTable({ single: wiersz({ start_local: "2026-12-01T23:30:00", end_local: "2026-12-02T00:45:00" }) }), zapis];
    await moveSession({ sessionId: SESJA }, "2026-12-31");
    expect(zapis.update).toHaveBeenCalledWith(expect.objectContaining({ start_local: "2026-12-31T23:30:00", end_local: "2027-01-01T00:45:00" }));
    const bezKonca = fakeTable({ data: [{ id: SESJA }] });
    tables.sport_sessions = [fakeTable({ single: wiersz({ type: "run", end_local: null }) }), bezKonca];
    await moveSession({ sessionId: SESJA }, "2026-12-05", "08:00");
    expect(bezKonca.update).toHaveBeenCalledWith(expect.objectContaining({ start_local: "2026-12-05T08:00:00", end_local: null }));
  });

  it("wystąpienie planuje sesję z dniem szablonu, także gdy kończy się po północy", async () => {
    tables.sport_sessions = fakeTable({ single: null });
    tables.workout_templates = fakeTable({ single: { name: "Push", start_time: "23:00:00" } });
    expect(await moveSession(wystapienie, "2026-12-05")).toEqual({ ok: true, id: SESJA, before: null });
    expect(planGymSession).toHaveBeenCalledWith({
      templateId: SZABLON,
      originalDate: "2026-12-01",
      date: "2026-12-05",
      start: "23:00",
      endDate: "2026-12-06",
      end: "00:30",
      showInCalendar: true,
    });
  });

  it("przejęty szkic trafia do planu, a cofnięcie oddaje go jako szkic, nie kasuje", async () => {
    const szkic = wiersz({ draft: true, start_local: "2026-12-02T09:00:00", end_local: null, template_id: SZABLON, template_date: "2026-12-01" });
    const zapis = fakeTable({ data: [{ id: SESJA }] });
    tables.sport_sessions = [fakeTable({ single: szkic }), zapis];
    const wynik = await moveSession(wystapienie, "2026-12-05");
    expect(wynik).toMatchObject({ ok: true, before: { draft: true, startLocal: "2026-12-02T09:00:00" } });
    expect(zapis.update).toHaveBeenCalledWith(expect.objectContaining({ draft: false, start_local: "2026-12-05T17:00:00", end_local: "2026-12-05T18:30:00" }));
    expect(planGymSession).not.toHaveBeenCalled();
    if (!wynik.ok) return;
    await undoSession(SESJA, wynik.before);
    expect(zapis.update).toHaveBeenLastCalledWith(expect.objectContaining({ draft: true, start_local: "2026-12-02T09:00:00" }));
    expect(zapis.delete).not.toHaveBeenCalled();
  });

  it("niezrobiona sesja bez serii wraca do planu z pustymi seriami szablonu", async () => {
    const zapis = fakeTable({ data: [{ id: SESJA }] });
    tables.sport_sessions = [fakeTable({ single: wiersz({ skipped_at: "2026-12-01T20:00:00+00:00", template_id: SZABLON }) }), zapis];
    tables.workout_template_items = fakeTable({ data: [{ exercise_id: "e1", position: 1, sets_count: 2, rest_s: 90 }] });
    expect(await moveSession({ sessionId: SESJA }, "2026-12-05")).toMatchObject({ ok: true });
    expect(tabela("gym_sets").insert).toHaveBeenCalledWith([
      expect.objectContaining({ session_id: SESJA, exercise_id: "e1", set_no: 1, done: false }),
      expect.objectContaining({ set_no: 2 }),
    ]);
  });

  it("zrobionego nie przenosi, końca przed początkiem nie przyjmuje", async () => {
    tables.sport_sessions = fakeTable({ single: wiersz({ completed: true }) });
    expect(await moveSession({ sessionId: SESJA }, "2026-12-05")).toMatchObject({ ok: false });
    tables.sport_sessions = fakeTable({ single: wiersz() });
    expect(await moveSession({ sessionId: SESJA }, "2026-12-05", "18:00", "17:00")).toEqual({ ok: false, message: "Koniec musi być po początku." });
    expect(tabela("sport_sessions").update).not.toHaveBeenCalled();
  });
});

describe("restoreToPlan", () => {
  it("zdejmuje niezrobiony i powód, termin zostaje", async () => {
    const zapis = fakeTable({ data: [{ id: SESJA }] });
    tables.sport_sessions = [fakeTable({ single: wiersz({ skipped_at: "2026-12-01T20:00:00+00:00", skip_reason: "injury" }) }), zapis];
    expect(await restoreToPlan(SESJA)).toMatchObject({ ok: true, before: { skipReason: "injury" } });
    expect(zapis.update).toHaveBeenCalledWith({ skipped_at: null, skip_reason: null });
  });
});

describe("extendRun", () => {
  it("wydłużenie 14 → 15 km wydłuża blok proporcjonalnie", async () => {
    const zapis = fakeTable({ data: [{ id: SESJA }] });
    tables.sport_sessions = [fakeTable({ single: wiersz({ type: "run", end_local: "2026-12-01T18:24:00" }) }), zapis];
    expect(await extendRun(SESJA, 15)).toMatchObject({ ok: true, before: { endLocal: "2026-12-01T18:24:00", distanceKm: 14 } });
    expect(tabela("runs").update).toHaveBeenCalledWith({ distance_km: 15 });
    expect(zapis.update).toHaveBeenCalledWith({ end_local: "2026-12-01T18:30:00" });
  });

  it("gdy blok się nie zapisze, dystans wraca do poprzedniego", async () => {
    tables.sport_sessions = [fakeTable({ single: wiersz({ type: "run" }) }), fakeTable({ error: { message: "x" } })];
    expect(await extendRun(SESJA, 15)).toMatchObject({ ok: false });
    expect(tabela("runs").update).toHaveBeenLastCalledWith({ distance_km: 14 });
  });

  it("treningu siłowego i złego dystansu nie przyjmuje", async () => {
    expect(await extendRun(SESJA, 301)).toMatchObject({ ok: false });
    tables.sport_sessions = fakeTable({ single: wiersz() });
    expect(await extendRun(SESJA, 15)).toMatchObject({ ok: false });
    expect(tabela("runs").update).not.toHaveBeenCalled();
  });
});

describe("undoSession", () => {
  const przed = {
    startLocal: "2026-12-01T17:00:00",
    endLocal: "2026-12-01T18:15:00",
    showInCalendar: true,
    skippedAt: "2026-12-01T20:00:00.123456+00:00",
    skipReason: "weather" as const,
  };

  it("cofnięcie przeniesienia przywraca termin, skipped_at i powód", async () => {
    tables.sport_sessions = fakeTable({ data: [{ id: SESJA }] });
    expect(await undoSession(SESJA, przed)).toEqual({ ok: true });
    const t = tabela("sport_sessions");
    expect(t.update).toHaveBeenCalledWith({
      start_local: "2026-12-01T17:00:00",
      end_local: "2026-12-01T18:15:00",
      show_in_calendar: true,
      skipped_at: "2026-12-01T20:00:00.123456+00:00",
      skip_reason: "weather",
    });
    expect(t.eq).toHaveBeenCalledWith("completed", false);
    expect(t.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(tabela("runs").update).not.toHaveBeenCalled();
  });

  it("cofnięcie wydłużenia przywraca też dystans", async () => {
    tables.sport_sessions = fakeTable({ data: [{ id: SESJA }] });
    await undoSession(SESJA, { ...przed, distanceKm: 14 });
    expect(tabela("runs").update).toHaveBeenCalledWith({ distance_km: 14 });
  });

  it("cofnięcie nowej sesji usuwa ją bez template_skips", async () => {
    tables.sport_sessions = fakeTable({ data: [{ id: SESJA }] });
    expect(await undoSession(SESJA, null)).toEqual({ ok: true });
    const t = tabela("sport_sessions");
    expect(t.delete).toHaveBeenCalled();
    expect(t.eq).toHaveBeenCalledWith("completed", false);
    expect(t.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(tabela("template_skips").upsert).not.toHaveBeenCalled();
  });

  it("nowej sesji z wpisaną serią nie kasuje", async () => {
    tables.gym_sets = fakeTable({ data: [seria({ reps: 8 })] });
    expect(await undoSession(SESJA, null)).toMatchObject({ ok: false });
    expect(tabela("sport_sessions").delete).not.toHaveBeenCalled();
  });

  it("zrobionej sesji nie kasuje i mówi dlaczego", async () => {
    tables.sport_sessions = fakeTable({ single: wiersz({ completed: true }) });
    expect(await undoSession(SESJA, null)).toEqual({ ok: false, message: "Ten trening jest już zapisany jako zrobiony." });
    expect(tabela("sport_sessions").delete).not.toHaveBeenCalled();
  });

  it("zrobiona albo cudza sesja (brak wiersza) zwraca błąd", async () => {
    tables.sport_sessions = fakeTable({ data: [] });
    expect(await undoSession(SESJA, przed)).toMatchObject({ ok: false });
    expect(await undoSession(SESJA, null)).toMatchObject({ ok: false });
  });

  it.each([
    [{ ...przed, startLocal: "jutro" }],
    [{ ...przed, endLocal: "2026-12-01T16:00:00" }],
    [{ ...przed, skippedAt: null }],
    [{ ...przed, distanceKm: -1 }],
  ])("zły stan z klienta jest odrzucony bez zapytania", async (stan) => {
    expect(await undoSession(SESJA, stan)).toMatchObject({ ok: false });
    expect(from).not.toHaveBeenCalled();
  });
});

describe("setSessionDifficulty", () => {
  it("zapisuje trudność zakończonego treningu", async () => {
    expect(await setSessionDifficulty(SESJA, 8)).toEqual({ ok: true });
    const t = tabela("sport_sessions");
    expect(t.update).toHaveBeenCalledWith({ difficulty: 8 });
    expect(t.eq).toHaveBeenCalledWith("completed", true);
    expect(t.eq).toHaveBeenCalledWith("user_id", "u1");
  });
  it("trudność spoza 1–10 jest odrzucona bez zapytania", async () => {
    expect(await setSessionDifficulty(SESJA, 11)).toMatchObject({ ok: false });
    expect(from).not.toHaveBeenCalled();
  });
  it("brak pasującego wiersza zwraca błąd", async () => {
    tables.sport_sessions = fakeTable({ data: [] });
    expect(await setSessionDifficulty(SESJA, 5)).toMatchObject({ ok: false });
  });
});

describe("deleteItems", () => {
  const INNA = "b1000000-0000-4000-8000-000000000002";
  const wystapienie = { templateId: SZABLON, date: "2026-11-20" };

  it("najpierw pomija dni szablonów (podane i te z sesji), potem usuwa własne sesje", async () => {
    tables.sport_sessions = fakeTable({
      data: [
        { template_id: SZABLON, template_date: "2026-11-19" },
        { template_id: null, template_date: null },
      ],
    });
    expect(await deleteItems({ sessionIds: [SESJA, INNA], occurrences: [wystapienie] })).toEqual({ ok: true });
    const t = tabela("sport_sessions");
    expect(t.delete).toHaveBeenCalledTimes(1);
    // Odczyt i usunięcie: oba po id i tylko własne wiersze
    expect(t.in.mock.calls).toEqual([["id", [SESJA, INNA]], ["id", [SESJA, INNA]]]);
    expect(t.eq.mock.calls).toEqual([["user_id", "u1"], ["user_id", "u1"]]);
    expect(tabela("template_skips").upsert.mock.invocationCallOrder[0]).toBeLessThan(t.delete.mock.invocationCallOrder[0]);
    expect(tabela("template_skips").upsert).toHaveBeenCalledWith(
      [
        { template_id: SZABLON, user_id: "u1", date: "2026-11-20" },
        { template_id: SZABLON, user_id: "u1", date: "2026-11-19" },
      ],
      { onConflict: "template_id,date", ignoreDuplicates: true },
    );
    expect(revalidatePath).toHaveBeenCalledWith("/dzis");
  });

  it("sesja, której już nie ma, liczy się jako usunięta", async () => {
    tables.sport_sessions = fakeTable({ data: [] });
    expect(await deleteItems({ sessionIds: [SESJA], occurrences: [] })).toEqual({ ok: true });
    expect(tabela("template_skips").upsert).not.toHaveBeenCalled();
  });

  it("błąd zapisu pominięć niczego nie usuwa", async () => {
    tables.sport_sessions = fakeTable({ data: [{ template_id: SZABLON, template_date: "2026-11-19" }] });
    tables.template_skips = fakeTable({ error: { code: "500" } });
    expect(await deleteItems({ sessionIds: [SESJA], occurrences: [] })).toMatchObject({ ok: false });
    expect(tabela("sport_sessions").delete).not.toHaveBeenCalled();
  });

  it("błąd odczytu sesji niczego nie zapisuje ani nie usuwa", async () => {
    tables.sport_sessions = fakeTable({ error: { code: "500" } });
    expect(await deleteItems({ sessionIds: [SESJA], occurrences: [wystapienie] })).toMatchObject({ ok: false });
    expect(tabela("template_skips").upsert).not.toHaveBeenCalled();
    expect(tabela("sport_sessions").delete).not.toHaveBeenCalled();
  });

  it("błąd drugiej paczki usuwania: wszystkie pominięcia są już zapisane, ekrany odświeżone, wynik z błędem", async () => {
    const odczyt = (dzien: string) => fakeTable({ data: [{ template_id: SZABLON, template_date: dzien }] });
    const usuwanie = fakeTable({ data: [] });
    tables.sport_sessions = [odczyt("2026-11-12"), odczyt("2026-11-19"), usuwanie, fakeTable({ error: { code: "500" } })];
    const ids = Array.from({ length: 150 }, (_, n) => `b1000000-0000-4000-8000-${String(n).padStart(12, "0")}`);
    expect(await deleteItems({ sessionIds: ids, occurrences: [] })).toMatchObject({ ok: false });
    expect(tabela("template_skips").upsert).toHaveBeenCalledWith(
      ["2026-11-12", "2026-11-19"].map((date) => ({ template_id: SZABLON, user_id: "u1", date })),
      expect.anything(),
    );
    expect(usuwanie.delete).toHaveBeenCalled();
    expect(usuwanie.in).toHaveBeenCalledWith("id", ids.slice(0, 100));
    expect(revalidatePath).toHaveBeenCalledWith("/sport");
  });

  it("złe dane i ponad 500 pozycji są odrzucone bez zapytania", async () => {
    expect(await deleteItems({ sessionIds: ["zly"], occurrences: [] })).toMatchObject({ ok: false });
    expect(await deleteItems({ sessionIds: Array(300).fill(SESJA), occurrences: Array(201).fill(wystapienie) })).toMatchObject({ ok: false });
    expect(from).not.toHaveBeenCalled();
  });
});
