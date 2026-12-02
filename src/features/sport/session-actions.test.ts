import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, revalidatePath, startWorkout } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  revalidatePath: vi.fn(),
  startWorkout: vi.fn(),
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
vi.mock("./actions", () => ({ startWorkout }));

import { rescheduleSession, setSessionDifficulty, skipSession, startSession } from "./session-actions";
import { deleteSportView, saveSportView } from "./view-actions";

const SESJA = "b1000000-0000-4000-8000-000000000001";
const WIDOK = "f1000000-0000-4000-8000-000000000001";
type Fake = ReturnType<typeof fakeTable>;
let tables: Record<string, Fake>;

const filtr = {
  kind: "run" as const,
  statuses: [] as never[],
  minEffort: 0,
  range: "all" as const,
  onlyRecords: false,
  onlyNotes: false,
  query: "",
  sort: { by: "date" as const, dir: "desc" as const },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  startWorkout.mockResolvedValue({ ok: true });
  tables = {
    sport_sessions: fakeTable({ data: [{ id: SESJA }], single: { type: "run", started_at: null, completed: false } }),
    sport_views: fakeTable({ data: [{ id: WIDOK }], single: { id: WIDOK } }),
  };
  from.mockImplementation((nazwa: string) => tables[nazwa]);
});

describe("bez sesji", () => {
  it.each([
    ["startSession", () => startSession(SESJA)],
    ["skipSession", () => skipSession(SESJA)],
    ["rescheduleSession", () => rescheduleSession({ id: SESJA, date: "2026-12-05", start: "07:00", end: "08:00", showInCalendar: true })],
    ["saveSportView", () => saveSportView({ name: "Moje", filter: filtr })],
    ["deleteSportView", () => deleteSportView(WIDOK)],
  ])("%s przekierowuje na /logowanie", async (_n, akcja) => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(akcja()).rejects.toThrow("REDIRECT:/logowanie");
  });
});

describe("startSession", () => {
  it("ustawia started_at planowi biegu tylko gdy go nie ma", async () => {
    expect(await startSession(SESJA)).toEqual({ ok: true });
    const t = tables.sport_sessions;
    expect(t.update).toHaveBeenCalledWith({ started_at: "2026-12-02T10:00:00.000Z" });
    expect(t.is).toHaveBeenCalledWith("started_at", null);
    expect(t.eq).toHaveBeenCalledWith("user_id", "u1");
  });
  it("trening siłowy przekazuje do startWorkout", async () => {
    tables.sport_sessions = fakeTable({ single: { type: "gym", started_at: null, completed: false } });
    expect(await startSession(SESJA)).toEqual({ ok: true });
    expect(startWorkout).toHaveBeenCalledWith(SESJA);
    expect(tables.sport_sessions.update).not.toHaveBeenCalled();
  });
  it("już rozpoczęty nie jest nadpisywany", async () => {
    tables.sport_sessions = fakeTable({ single: { type: "run", started_at: "2026-12-02T08:00:00Z", completed: false } });
    expect(await startSession(SESJA)).toEqual({ ok: true });
    expect(tables.sport_sessions.update).not.toHaveBeenCalled();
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
  it("ustawia skipped_at tylko niezakończonemu i nierozpoczętemu", async () => {
    expect(await skipSession(SESJA)).toEqual({ ok: true });
    const t = tables.sport_sessions;
    expect(t.update).toHaveBeenCalledWith({ skipped_at: "2026-12-02T10:00:00.000Z" });
    expect(t.eq).toHaveBeenCalledWith("completed", false);
    expect(t.is).toHaveBeenCalledWith("started_at", null);
  });
  it("brak pasującego wiersza zwraca błąd", async () => {
    tables.sport_sessions = fakeTable({ data: [] });
    expect(await skipSession(SESJA)).toMatchObject({ ok: false });
  });
});

describe("rescheduleSession", () => {
  it("przenosi termin i zdejmuje pominięcie", async () => {
    expect(await rescheduleSession({ id: SESJA, date: "2026-12-05", start: "07:00", end: "08:00", showInCalendar: false })).toEqual({ ok: true });
    expect(tables.sport_sessions.update).toHaveBeenCalledWith({
      start_local: "2026-12-05T07:00:00",
      end_local: "2026-12-05T08:00:00",
      show_in_calendar: false,
      skipped_at: null,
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

describe("setSessionDifficulty", () => {
  it("zapisuje trudność zakończonego treningu", async () => {
    expect(await setSessionDifficulty(SESJA, 8)).toEqual({ ok: true });
    const t = tables.sport_sessions;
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

describe("saveSportView", () => {
  it("zapisuje widok z nazwą i filtrem", async () => {
    tables.sport_views = fakeTable({ data: [{ id: WIDOK }], single: { id: WIDOK } });
    const r = await saveSportView({ name: "  Moje biegi ", filter: filtr });
    expect(r).toMatchObject({ ok: true });
    expect(tables.sport_views.insert).toHaveBeenCalledWith(expect.objectContaining({ user_id: "u1", name: "Moje biegi", filter: filtr }));
  });
  it("pusta i za długa nazwa są odrzucone", async () => {
    expect(await saveSportView({ name: "   ", filter: filtr })).toMatchObject({ ok: false });
    expect(await saveSportView({ name: "x".repeat(41), filter: filtr })).toMatchObject({ ok: false });
    expect(from).not.toHaveBeenCalled();
  });
  it("limit 20 z bazy (23514) daje komunikat o limicie", async () => {
    tables.sport_views = fakeTable({ error: { code: "23514" }, single: null });
    const r = await saveSportView({ name: "Dwudziesty pierwszy", filter: filtr });
    expect(r).toEqual({ ok: false, message: "Możesz mieć maksymalnie 20 widoków." });
  });
});

describe("deleteSportView", () => {
  it("usuwa tylko własny widok", async () => {
    expect(await deleteSportView(WIDOK)).toEqual({ ok: true });
    expect(tables.sport_views.delete).toHaveBeenCalled();
    expect(tables.sport_views.eq).toHaveBeenCalledWith("user_id", "u1");
  });
  it("zły identyfikator zwraca błąd", async () => {
    expect(await deleteSportView("zly")).toMatchObject({ ok: false });
  });
});
