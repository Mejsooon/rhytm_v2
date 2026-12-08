import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, revalidatePath, changeOccurrence, loadOccurrence } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  revalidatePath: vi.fn(),
  changeOccurrence: vi.fn(),
  loadOccurrence: vi.fn(),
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
vi.mock("@/features/calendar/actions", () => ({ changeOccurrence }));
vi.mock("@/features/calendar/load-occurrence", () => ({ loadOccurrence }));

import { moveOccurrence, saveDaySummary, setBlockStatus } from "./status-actions";

const B1 = "b1000000-0000-4000-8000-000000000001";
const B2 = "b2000000-0000-4000-8000-000000000002";
const NOWY = "b9000000-0000-4000-8000-000000000009";

const seria = {
  id: B1,
  user_id: "u1",
  title: "Nauka",
  category_id: "c1000000-0000-4000-8000-000000000001",
  note: "notatka",
  start_local: "2026-11-01T08:00:00",
  duration_min: 60,
  timezone: "Europe/Warsaw",
  recurrence: { freq: "daily" },
  remind: true,
  created_at: null,
  updated_at: null,
};

// Wystąpienie w dniu `date` o `startMin` (dzień i start mogą być po przesunięciu)
function wystapienie(date: string, startMin: number, recurring = true) {
  return {
    block: recurring ? seria : { ...seria, recurrence: null, start_local: `${date}T08:00:00` },
    occurrence: {
      key: `${B1}:${date}`,
      blockId: B1,
      date,
      startMin,
      durationMin: 60,
      title: "Nauka",
      categoryId: seria.category_id,
      note: "notatka",
      remind: true,
      recurring,
      recurrence: recurring ? seria.recurrence : null,
      modified: false,
    },
  };
}

let tables: Record<string, ReturnType<typeof fakeTable>>;

beforeEach(() => {
  vi.clearAllMocks();
  // 8.12.2026, 13:00 w Warszawie
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  tables = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw" } }),
    block_statuses: fakeTable({ single: { moves: 2 } }),
    blocks: fakeTable({ single: { id: NOWY } }),
    tasks: fakeTable({ data: [] }),
  };
  from.mockImplementation((nazwa: string) => tables[nazwa]);
  loadOccurrence.mockResolvedValue(wystapienie("2026-12-08", 480));
  changeOccurrence.mockResolvedValue({ ok: true });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("setBlockStatus", () => {
  it("bez sesji przekierowuje na /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(setBlockStatus({ blockId: B1, date: "2026-12-08", status: "done" })).rejects.toThrow(
      "REDIRECT:/logowanie",
    );
  });

  it("blok zacznie się za godzinę → ok: false, bez zapisu", async () => {
    loadOccurrence.mockResolvedValue(wystapienie("2026-12-08", 840));
    const w = await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "done" });
    expect(w).toEqual({ ok: false, message: "Ten blok jeszcze się nie zaczął." });
    expect(tables.block_statuses.upsert).not.toHaveBeenCalled();
  });

  it("done z powodem → odrzucone", async () => {
    const w = await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "done", reason: "tired" });
    expect(w.ok).toBe(false);
    expect(tables.block_statuses.upsert).not.toHaveBeenCalled();
  });

  it("missed z tired → upsert ze statusem i datą decyzji, bez moves", async () => {
    const w = await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "missed", reason: "tired" });
    expect(w).toEqual({ ok: true });
    const [wiersz, opcje] = tables.block_statuses.upsert.mock.calls[0];
    expect(wiersz).toEqual({
      block_id: B1,
      user_id: "u1",
      occurrence_date: "2026-12-08",
      status: "missed",
      reason: "tired",
      decided_at: expect.any(String),
    });
    expect(wiersz).not.toHaveProperty("moves");
    expect(opcje).toEqual({ onConflict: "block_id,occurrence_date" });
    expect(revalidatePath).toHaveBeenCalledWith("/dzis");
    expect(revalidatePath).toHaveBeenCalledWith("/kalendarz");
  });

  it("null → czyści status, powód i datę decyzji", async () => {
    await setBlockStatus({ blockId: B1, date: "2026-12-08", status: null });
    expect(tables.block_statuses.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ status: null, reason: null, decided_at: null }),
      expect.anything(),
    );
  });

  it("brak wystąpienia → ok: false", async () => {
    loadOccurrence.mockResolvedValue(null);
    const w = await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "done" });
    expect(w.ok).toBe(false);
  });
});

describe("moveOccurrence", () => {
  it("seria, cały blok → changeOccurrence „tylko to”, potem moves + 1 pod oryginalną datą", async () => {
    const w = await moveOccurrence({
      blockId: B1,
      date: "2026-12-08",
      to: { date: "2026-12-09", startMin: 600 },
      scope: "all",
    });
    expect(w).toEqual({ ok: true });
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: B1,
      date: "2026-12-08",
      scope: "this",
      patch: { date: "2026-12-09", startMin: 600 },
    });
    expect(tables.block_statuses.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        block_id: B1,
        occurrence_date: "2026-12-08",
        moves: 3,
        moved_at: expect.any(String),
        status: null,
      }),
      { onConflict: "block_id,occurrence_date" },
    );
  });

  it("blok jednorazowy, cały blok → moves pod NOWĄ datą", async () => {
    loadOccurrence.mockResolvedValue(wystapienie("2026-12-08", 480, false));
    await moveOccurrence({
      blockId: B1,
      date: "2026-12-08",
      to: { date: "2026-12-09", startMin: 600 },
      scope: "all",
    });
    expect(tables.block_statuses.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ occurrence_date: "2026-12-09", moves: 3 }),
      expect.anything(),
    );
  });

  it("błąd changeOccurrence → ten sam komunikat, bez moves", async () => {
    changeOccurrence.mockResolvedValue({ ok: false, message: "Blok nie może przechodzić przez północ." });
    const w = await moveOccurrence({
      blockId: B1,
      date: "2026-12-08",
      to: { date: "2026-12-09", startMin: 1420 },
      scope: "all",
    });
    expect(w).toEqual({ ok: false, message: "Blok nie może przechodzić przez północ." });
    expect(tables.block_statuses.upsert).not.toHaveBeenCalled();
  });

  it("tylko niezrobione (1 z 3) → nowy blok, 2 zadania przechodzą, oryginał zrobiony", async () => {
    tables.tasks = fakeTable({
      data: [
        { id: "t1", done: true },
        { id: "t2", done: false },
        { id: "t3", done: false },
      ],
    });
    const w = await moveOccurrence({
      blockId: B1,
      date: "2026-12-08",
      to: { date: "2026-12-09", startMin: 600 },
      scope: "rest",
    });
    expect(w).toEqual({ ok: true, id: NOWY });
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(tables.blocks.insert).toHaveBeenCalledWith({
      user_id: "u1",
      title: "Nauka",
      category_id: seria.category_id,
      note: "notatka",
      remind: true,
      duration_min: 60,
      timezone: "Europe/Warsaw",
      start_local: "2026-12-09T10:00:00",
      recurrence: null,
    });
    expect(tables.tasks.update).toHaveBeenCalledWith({
      block_id: NOWY,
      occurrence_date: "2026-12-09",
      due_date: "2026-12-09",
    });
    expect(tables.tasks.in).toHaveBeenCalledWith("id", ["t2", "t3"]);
    expect(tables.block_statuses.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        block_id: B1,
        occurrence_date: "2026-12-08",
        status: "done",
        moves: 3,
      }),
      expect.anything(),
    );
  });

  it("tylko niezrobione: błąd przeniesienia zadań → nowy blok usunięty, ok: false", async () => {
    tables.tasks = fakeTable({
      data: [
        { id: "t1", done: true },
        { id: "t2", done: false },
      ],
    });
    tables.tasks.update = vi.fn(() => fakeTable({ error: { message: "x" } }));
    const w = await moveOccurrence({
      blockId: B1,
      date: "2026-12-08",
      to: { date: "2026-12-09", startMin: 600 },
      scope: "rest",
    });
    expect(w.ok).toBe(false);
    expect(tables.blocks.delete).toHaveBeenCalled();
    expect(tables.blocks.eq).toHaveBeenCalledWith("id", NOWY);
    expect(tables.block_statuses.upsert).not.toHaveBeenCalled();
  });

  it("tylko niezrobione bez zrobionych zadań → odrzucone", async () => {
    tables.tasks = fakeTable({ data: [{ id: "t1", done: false }] });
    const w = await moveOccurrence({
      blockId: B1,
      date: "2026-12-08",
      to: { date: "2026-12-09", startMin: 600 },
      scope: "rest",
    });
    expect(w.ok).toBe(false);
    expect(tables.blocks.insert).not.toHaveBeenCalled();
  });

  it("termin wczoraj → „Wybierz termin w przyszłości.”", async () => {
    const w = await moveOccurrence({
      blockId: B1,
      date: "2026-12-08",
      to: { date: "2026-12-07", startMin: 600 },
      scope: "all",
    });
    expect(w).toEqual({ ok: false, message: "Wybierz termin w przyszłości." });
    expect(changeOccurrence).not.toHaveBeenCalled();
  });

  it("wystąpienie już stoi w docelowym terminie (drugi klik) → ok bez zmian", async () => {
    loadOccurrence.mockResolvedValue(wystapienie("2026-12-09", 600));
    const w = await moveOccurrence({
      blockId: B1,
      date: "2026-12-08",
      to: { date: "2026-12-09", startMin: 600 },
      scope: "all",
    });
    expect(w).toEqual({ ok: true });
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(tables.block_statuses.upsert).not.toHaveBeenCalled();
  });
  it("blok jednorazowy już przeniesiony (drugi klik, stara data) → ok bez zmian", async () => {
    loadOccurrence.mockImplementation(async (_s: unknown, _id: string, date: string) =>
      date === "2026-12-09" ? wystapienie("2026-12-09", 600, false) : null,
    );
    const w = await moveOccurrence({
      blockId: B1,
      date: "2026-12-08",
      to: { date: "2026-12-09", startMin: 600 },
      scope: "all",
    });
    expect(w).toEqual({ ok: true });
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(tables.block_statuses.upsert).not.toHaveBeenCalled();
  });
});

describe("saveDaySummary", () => {
  it("2 statusy i 1 przeniesienie → jeden upsert z 2 wierszami, jedno przeniesienie", async () => {
    const w = await saveDaySummary({
      items: [
        { blockId: B1, date: "2026-12-07", status: "done" },
        { blockId: B2, date: "2026-12-08", status: "missed", reason: "no_time" },
        { blockId: B1, date: "2026-12-08", status: "move", to: { date: "2026-12-09", startMin: 600 } },
      ],
    });
    expect(w).toEqual({ ok: true });
    const wiersze = tables.block_statuses.upsert.mock.calls[0][0];
    expect(wiersze).toEqual([
      expect.objectContaining({ block_id: B1, occurrence_date: "2026-12-07", status: "done", reason: null }),
      expect.objectContaining({ block_id: B2, occurrence_date: "2026-12-08", status: "missed", reason: "no_time" }),
    ]);
    expect(changeOccurrence).toHaveBeenCalledTimes(1);
    expect(changeOccurrence).toHaveBeenCalledWith(expect.objectContaining({ blockId: B1, scope: "this" }));
  });

  it("błąd przeniesienia → „Zapisano 2 z 3. Spróbuj ponownie.”", async () => {
    changeOccurrence.mockResolvedValue({ ok: false, message: "x" });
    const w = await saveDaySummary({
      items: [
        { blockId: B1, date: "2026-12-07", status: "done" },
        { blockId: B2, date: "2026-12-08", status: "missed" },
        { blockId: B1, date: "2026-12-08", status: "move", to: { date: "2026-12-09", startMin: 600 } },
      ],
    });
    expect(w).toEqual({ ok: false, message: "Zapisano 2 z 3. Spróbuj ponownie." });
  });

  it("przeniesienie bez terminu → odrzucone, bez zapisu", async () => {
    const w = await saveDaySummary({
      items: [{ blockId: B1, date: "2026-12-08", status: "move" }],
    });
    expect(w.ok).toBe(false);
    expect(tables.block_statuses.upsert).not.toHaveBeenCalled();
  });
});
