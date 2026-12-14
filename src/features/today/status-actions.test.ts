import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, revalidatePath, changeOccurrence, loadOccurrence, awayClock } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  changeOccurrence: vi.fn(),
  loadOccurrence: vi.fn(),
  awayClock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, from, rpc }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));
// Zegar Dziś w strefie celu wyjazdu; domyślnie bez wyjazdu
vi.mock("./away-clock", () => ({ awayClock }));
vi.mock("@/features/calendar/actions", () => ({ changeOccurrence }));
vi.mock("@/features/calendar/load-occurrence", () => ({ loadOccurrence }));

import {
  extendOccurrence,
  finishBlock,
  insertFromTemplate,
  moveOccurrence,
  restoreOccurrence,
  saveDaySummary,
  setBlockStatus,
  undoFinishBlock,
} from "./status-actions";

const B1 = "b1000000-0000-4000-8000-000000000001";
const B2 = "b2000000-0000-4000-8000-000000000002";
const NOWY = "b9000000-0000-4000-8000-000000000009";
const PROJEKT = "a1000000-0000-4000-8000-000000000001";
const ZP = "a7000000-0000-4000-8000-000000000001";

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
    // single null = blok bez projektu
    project_blocks: fakeTable({ data: [], single: null }),
  };
  rpc.mockResolvedValue({ data: null, error: null });
  from.mockImplementation((nazwa: string) => tables[nazwa]);
  loadOccurrence.mockResolvedValue(wystapienie("2026-12-08", 480));
  changeOccurrence.mockResolvedValue({ ok: true });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("w trakcie wyjazdu w innej strefie", () => {
  it("blok, który u celu już się zaczął, można potwierdzić, a późniejszego nie", async () => {
    // U celu jest 21:00, w Warszawie 13:00
    awayClock.mockResolvedValue({ today: "2026-12-08", nowMin: 1260 });
    loadOccurrence.mockResolvedValue(wystapienie("2026-12-08", 1200));
    expect(await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "done" })).toEqual({ ok: true });
    loadOccurrence.mockResolvedValue(wystapienie("2026-12-08", 1320));
    expect((await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "done" })).ok).toBe(false);
    awayClock.mockResolvedValue(null);
  });

  it("blok można przenieść na godzinę, która u celu jeszcze nie minęła", async () => {
    // U celu jest dopiero 07:00
    awayClock.mockResolvedValue({ today: "2026-12-08", nowMin: 420 });
    const na = (startMin: number) => moveOccurrence({ blockId: B1, date: "2026-12-08", to: { date: "2026-12-08", startMin }, scope: "all" });
    expect((await na(600)).ok).toBe(true);
    expect((await na(400)).ok).toBe(false);
    awayClock.mockResolvedValue(null);
  });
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
    for (const trasa of ["/dzis", "/kalendarz", "/nauka", "/nauka/kursy", "/projekty"]) expect(revalidatePath).toHaveBeenCalledWith(trasa);
    expect(revalidatePath).toHaveBeenCalledWith("/projekty/[id]", "page");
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

  it("partial → zapis „częściowo”", async () => {
    const w = await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "partial" });
    expect(w).toEqual({ ok: true });
    expect(tables.block_statuses.upsert).toHaveBeenCalledWith(expect.objectContaining({ status: "partial" }), expect.anything());
  });

  it("partial na starej bazie (23514) → zapis „zrobione” i fallback", async () => {
    tables.block_statuses.upsert = vi
      .fn()
      .mockReturnValueOnce(fakeTable({ error: { code: "23514", message: "check" } }))
      .mockReturnValue(fakeTable());
    const w = await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "partial" });
    expect(w).toEqual({ ok: true, fallback: true });
    expect(tables.block_statuses.upsert).toHaveBeenLastCalledWith(expect.objectContaining({ status: "done" }), expect.anything());
  });

  it("inny błąd przy done → bez ponowienia, ok: false", async () => {
    tables.block_statuses.upsert = vi.fn(() => fakeTable({ error: { code: "23514", message: "check" } }));
    const w = await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "done" });
    expect(w.ok).toBe(false);
    expect(tables.block_statuses.upsert).toHaveBeenCalledTimes(1);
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

  describe("tylko niezrobione a projekt", () => {
    const reszta = () =>
      moveOccurrence({ blockId: B1, date: "2026-12-08", to: { date: "2026-12-09", startMin: 600 }, scope: "rest" });
    beforeEach(() => {
      tables.tasks = fakeTable({ data: [{ id: "t1", done: true }, { id: "t2", done: false }] });
    });

    it.each([
      ["series", "project"],
      ["project", "project"],
      ["calendar", "calendar"],
    ])("blok „%s” → nowy blok w tym samym projekcie jako „%s”", async (zrodlo, nowe) => {
      tables.project_blocks = fakeTable({ single: { project_id: PROJEKT, origin: zrodlo } });
      expect(await reszta()).toEqual({ ok: true, id: NOWY });
      expect(rpc).toHaveBeenCalledWith("set_block_project", { p_block: NOWY, p_project: PROJEKT, p_origin: nowe });
      // Przed zadaniami: zadanie projektu samo przypięłoby nowy blok jako „calendar”
      expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(tables.tasks.update.mock.invocationCallOrder[0]);
    });

    it("bez projektu nic nie przypina", async () => {
      expect((await reszta()).ok).toBe(true);
      expect(rpc).not.toHaveBeenCalled();
    });

    it("błąd przypięcia → nowy blok usunięty, zadania zostają, ok: false", async () => {
      tables.project_blocks = fakeTable({ single: { project_id: PROJEKT, origin: "series" } });
      rpc.mockResolvedValue({ data: null, error: { message: "x" } });
      expect((await reszta()).ok).toBe(false);
      expect(tables.blocks.delete).toHaveBeenCalled();
      expect(tables.tasks.update).not.toHaveBeenCalled();
    });

    it("błąd odczytu projektu → nic nie powstaje", async () => {
      tables.project_blocks = fakeTable({ error: { message: "x" } });
      expect((await reszta()).ok).toBe(false);
      expect(tables.blocks.insert).not.toHaveBeenCalled();
    });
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

const B3 = "b3000000-0000-4000-8000-000000000003";
const T1 = "71000000-0000-4000-8000-000000000001";
const T2 = "72000000-0000-4000-8000-000000000002";
const T3 = "73000000-0000-4000-8000-000000000003";
const zadanie = (id: string, done: boolean) => ({
  id,
  title: `Zadanie ${id.slice(0, 2)}`,
  done,
  done_at: done ? "2026-12-08T09:00:00Z" : null,
  position: 0,
  due_date: "2026-12-08",
});
const BEZ_STATUSU = { status: null, reason: null, decided_at: null, moves: 0, moved_at: null };

describe("finishBlock", () => {
  beforeEach(() => {
    tables.block_statuses = fakeTable({ single: BEZ_STATUSU });
    tables.tasks = fakeTable({ data: [zadanie(T1, true), zadanie(T2, false), zadanie(T3, false)] });
    // B3 = blok docelowy jutro (przeniesione wystąpienie: klucz 12-09, dzień 12-10)
    loadOccurrence.mockImplementation(async (_s: unknown, id: string, date: string) =>
      id === B3 ? { ...wystapienie("2026-12-10", 600), occurrence: { ...wystapienie("2026-12-10", 600).occurrence, key: `${B3}:${date}`, blockId: B3 } } : wystapienie("2026-12-08", 480),
    );
  });

  it("częściowo + przenieś niezrobione → status, zadania do celu, dane do cofnięcia", async () => {
    const w = await finishBlock({
      blockId: B1,
      date: "2026-12-08",
      status: "partial",
      rest: { kind: "move", to: { blockId: B3, date: "2026-12-09" } },
    });
    expect(w).toEqual({
      ok: true,
      moved: 2,
      undo: {
        status: { status: null, reason: null, decidedAt: null, moves: 0, movedAt: null },
        movedIds: [T2, T3],
        dueDate: "2026-12-08",
        deleted: [],
        pinned: null,
      },
    });
    expect(tables.block_statuses.upsert).toHaveBeenCalledWith(expect.objectContaining({ status: "partial" }), expect.anything());
    expect(tables.tasks.update).toHaveBeenCalledWith({ block_id: B3, occurrence_date: "2026-12-09", due_date: "2026-12-10" });
    expect(tables.tasks.in).toHaveBeenCalledWith("id", [T2, T3]);
  });

  it("usuń z planu → zadania usunięte, w undo pełne wiersze", async () => {
    const w = await finishBlock({ blockId: B1, date: "2026-12-08", status: "done", rest: { kind: "delete" } });
    expect(w.ok && w.undo.deleted).toEqual([zadanie(T2, false), zadanie(T3, false)]);
    expect(tables.tasks.delete).toHaveBeenCalled();
    expect(tables.tasks.in).toHaveBeenCalledWith("id", [T2, T3]);
  });

  it("usunięte zadanie projektu → undo pamięta powiązanie", async () => {
    tables.tasks = fakeTable({ data: [{ ...zadanie(T2, false), project_task_id: ZP }] });
    const w = await finishBlock({ blockId: B1, date: "2026-12-08", status: "done", rest: { kind: "delete" } });
    expect(tables.tasks.select).toHaveBeenCalledWith(expect.stringContaining("project_task_id"));
    expect(w.ok && w.undo.deleted[0].project_task_id).toBe(ZP);
  });

  it("zadanie projektu przeniesione do bloku bez projektu → undo pamięta blok do odpięcia", async () => {
    const przenies = () =>
      finishBlock({ blockId: B1, date: "2026-12-08", status: "partial", rest: { kind: "move", to: { blockId: B3, date: "2026-12-09" } } });
    tables.tasks = fakeTable({ data: [{ ...zadanie(T2, false), project_task_id: ZP }] });
    const bez = await przenies();
    expect(bez.ok && bez.undo.pinned).toBe(B3);
    // Cel ma już projekt: zostaje przy swoim
    tables.project_blocks = fakeTable({ single: { block_id: B3 } });
    const z = await przenies();
    expect(z.ok && z.undo.pinned).toBeNull();
  });

  it("nieznany projekt celu (błąd odczytu) → nic nie zapisane", async () => {
    tables.tasks = fakeTable({ data: [{ ...zadanie(T2, false), project_task_id: ZP }] });
    tables.project_blocks = fakeTable({ error: { message: "x" } });
    const w = await finishBlock({ blockId: B1, date: "2026-12-08", status: "partial", rest: { kind: "move", to: { blockId: B3, date: "2026-12-09" } } });
    expect(w.ok).toBe(false);
    expect(tables.block_statuses.upsert).not.toHaveBeenCalled();
    expect(tables.tasks.update).not.toHaveBeenCalled();
  });

  it("blok jeszcze się nie zaczął → błąd, zadania nietknięte", async () => {
    loadOccurrence.mockResolvedValue(wystapienie("2026-12-08", 840));
    const w = await finishBlock({ blockId: B1, date: "2026-12-08", status: "done", rest: { kind: "delete" } });
    expect(w).toEqual({ ok: false, message: "Ten blok jeszcze się nie zaczął." });
    expect(tables.tasks.delete).not.toHaveBeenCalled();
  });

  it("cel to to samo wystąpienie albo cudzy blok → odrzucone", async () => {
    const sam = await finishBlock({
      blockId: B1,
      date: "2026-12-08",
      status: "done",
      rest: { kind: "move", to: { blockId: B1, date: "2026-12-08" } },
    });
    expect(sam.ok).toBe(false);
    loadOccurrence.mockImplementation(async (_s: unknown, id: string) => (id === B3 ? null : wystapienie("2026-12-08", 480)));
    const cudzy = await finishBlock({
      blockId: B1,
      date: "2026-12-08",
      status: "done",
      rest: { kind: "move", to: { blockId: B3, date: "2026-12-09" } },
    });
    expect(cudzy.ok).toBe(false);
    expect(tables.block_statuses.upsert).not.toHaveBeenCalled();
  });

  it("błąd przeniesienia zadań → status wraca do poprzedniego", async () => {
    tables.tasks.update = vi.fn(() => fakeTable({ error: { message: "x" } }));
    const w = await finishBlock({
      blockId: B1,
      date: "2026-12-08",
      status: "partial",
      rest: { kind: "move", to: { blockId: B3, date: "2026-12-09" } },
    });
    expect(w.ok).toBe(false);
    expect(tables.block_statuses.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: null, decided_at: null }),
      expect.anything(),
    );
  });
});

describe("undoFinishBlock", () => {
  it("przywraca status, przenosi zadania z powrotem i wstawia usunięte z tym samym id", async () => {
    const w = await undoFinishBlock({
      blockId: B1,
      date: "2026-12-08",
      undo: {
        status: { status: "missed", reason: "tired", decidedAt: "2026-12-08T09:00:00Z", moves: 1, movedAt: null },
        movedIds: [T2],
        dueDate: "2026-12-08",
        deleted: [zadanie(T3, false)],
      },
    });
    expect(w).toEqual({ ok: true });
    expect(tables.block_statuses.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ status: "missed", reason: "tired", decided_at: "2026-12-08T09:00:00Z" }),
      expect.anything(),
    );
    expect(tables.tasks.update).toHaveBeenCalledWith({ block_id: B1, occurrence_date: "2026-12-08", due_date: "2026-12-08" });
    expect(tables.tasks.insert).toHaveBeenCalledWith([
      { ...zadanie(T3, false), user_id: "u1", block_id: B1, occurrence_date: "2026-12-08" },
    ]);
  });

  it("zadanie z klienta wraca jako niezrobione, a zły tytuł odrzuca całość", async () => {
    const undo = { status: null, movedIds: [], dueDate: "2026-12-08", deleted: [zadanie(T3, true)] };
    expect(await undoFinishBlock({ blockId: B1, date: "2026-12-08", undo })).toEqual({ ok: true });
    expect(tables.tasks.insert).toHaveBeenCalledWith([
      expect.objectContaining({ id: T3, done: false, done_at: null }),
    ]);
    tables.tasks.insert.mockClear();
    const zly = { ...undo, deleted: [{ ...zadanie(T3, false), title: "x".repeat(201) }] };
    expect((await undoFinishBlock({ blockId: B1, date: "2026-12-08", undo: zly })).ok).toBe(false);
    expect(tables.tasks.insert).not.toHaveBeenCalled();
  });
});

describe("undoFinishBlock: projekt", () => {
  const cofnij = (undo: Partial<Parameters<typeof undoFinishBlock>[0]["undo"]>) =>
    undoFinishBlock({ blockId: B1, date: "2026-12-08", undo: { status: null, movedIds: [], dueDate: "2026-12-08", deleted: [], ...undo } });

  it("usunięte zadanie wraca z powiązaniem, blok przypięty zostaje przypięty", async () => {
    tables.project_blocks = fakeTable({ single: { block_id: B1 } });
    expect(await cofnij({ deleted: [{ ...zadanie(T3, false), project_task_id: ZP }] })).toEqual({ ok: true });
    expect(tables.tasks.insert).toHaveBeenCalledWith([expect.objectContaining({ id: T3, project_task_id: ZP })]);
    expect(tables.project_blocks.delete).not.toHaveBeenCalled();
  });

  it("odpina cel przypięty przez przeniesione zadanie, ale nie blok z wybranym potem projektem", async () => {
    tables.project_blocks = fakeTable({ single: { block_id: B1 } });
    expect(await cofnij({ movedIds: [T2], pinned: B3 })).toEqual({ ok: true });
    expect(tables.project_blocks.delete).toHaveBeenCalled();
    expect(tables.project_blocks.in).toHaveBeenCalledWith("block_id", [B3]);
    expect(tables.project_blocks.eq).toHaveBeenCalledWith("origin", "calendar");
  });

  it("blok odpięty wcześniej ręcznie zostaje bez projektu mimo powrotu zadania projektu", async () => {
    expect(await cofnij({ deleted: [{ ...zadanie(T3, false), project_task_id: ZP }] })).toEqual({ ok: true });
    expect(tables.project_blocks.in).toHaveBeenCalledWith("block_id", [B1]);
  });

  it("błąd odpięcia jest widoczny", async () => {
    tables.project_blocks = fakeTable({ single: { block_id: B1 } });
    tables.project_blocks.delete = vi.fn(() => fakeTable({ error: { message: "x" } }));
    expect((await cofnij({ movedIds: [T2], pinned: B3 })).ok).toBe(false);
  });
});

describe("extendOccurrence", () => {
  it("+15 min tylko dla tego wystąpienia, undo = poprzedni termin", async () => {
    const w = await extendOccurrence({ blockId: B1, date: "2026-12-08" });
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: B1,
      date: "2026-12-08",
      scope: "this",
      patch: { durationMin: 75 },
    });
    expect(w).toEqual({ ok: true, undo: { date: "2026-12-08", startMin: 480, durationMin: 60 } });
  });

  it("błąd zmiany (np. północ) → ten sam komunikat", async () => {
    changeOccurrence.mockResolvedValue({ ok: false, message: "Blok nie może przechodzić przez północ." });
    expect(await extendOccurrence({ blockId: B1, date: "2026-12-08" })).toEqual({
      ok: false,
      message: "Blok nie może przechodzić przez północ.",
    });
  });
});

describe("restoreOccurrence", () => {
  it("blok jednorazowy przeniesiony na jutro → wraca (także w przeszłość), status pod starym kluczem", async () => {
    loadOccurrence.mockResolvedValue(wystapienie("2026-12-09", 600, false));
    const w = await restoreOccurrence({
      blockId: B1,
      date: "2026-12-09",
      to: { date: "2026-12-07", startMin: 480, durationMin: 60 },
      status: { status: "missed", reason: null, decidedAt: "2026-12-07T10:00:00Z", moves: 0, movedAt: null },
    });
    expect(w).toEqual({ ok: true });
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: B1,
      date: "2026-12-09",
      scope: "this",
      patch: { date: "2026-12-07", startMin: 480, durationMin: 60 },
    });
    expect(tables.block_statuses.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ occurrence_date: "2026-12-07", status: "missed", moves: 0 }),
      expect.anything(),
    );
    expect(tables.block_statuses.delete).toHaveBeenCalled();
    expect(tables.block_statuses.eq).toHaveBeenCalledWith("occurrence_date", "2026-12-09");
    // Projekt zostaje, jaki jest
    expect(from).not.toHaveBeenCalledWith("project_blocks");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("ten sam termin, bez statusu → nic nie zmienia", async () => {
    const w = await restoreOccurrence({ blockId: B1, date: "2026-12-08", to: { date: "2026-12-08", startMin: 480, durationMin: 60 } });
    expect(w).toEqual({ ok: true });
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(tables.block_statuses.upsert).not.toHaveBeenCalled();
  });
});

describe("insertFromTemplate", () => {
  it("bloki jednorazowe dziś w tych samych godzinach, bez zadań; zwraca id", async () => {
    tables.blocks = fakeTable({ data: [{ id: NOWY }, { id: B3 }] });
    loadOccurrence.mockImplementation(async (_s: unknown, id: string, date: string) =>
      id === B2 ? { ...wystapienie(date, 900), occurrence: { ...wystapienie(date, 900).occurrence, title: "Bieg", categoryId: null } } : wystapienie(date, 480),
    );
    const w = await insertFromTemplate({
      items: [
        { blockId: B1, date: "2026-12-01" },
        { blockId: B2, date: "2026-12-01" },
      ],
    });
    expect(w).toEqual({ ok: true, ids: [NOWY, B3] });
    expect(tables.blocks.insert).toHaveBeenCalledWith([
      expect.objectContaining({ title: "Nauka", start_local: "2026-12-08T08:00:00", recurrence: null, duration_min: 60 }),
      expect.objectContaining({ title: "Bieg", category_id: null, start_local: "2026-12-08T15:00:00" }),
    ]);
    expect(tables.tasks.insert).not.toHaveBeenCalled();
  });

  it("brak wystąpienia → ok: false, nic nie wstawione", async () => {
    loadOccurrence.mockResolvedValue(null);
    const w = await insertFromTemplate({ items: [{ blockId: B1, date: "2026-12-01" }] });
    expect(w.ok).toBe(false);
    expect(tables.blocks.insert).not.toHaveBeenCalled();
  });

  it("kopiuje żywy projekt w toku albo planowany jako „calendar” do właściwego bloku", async () => {
    tables.project_blocks = fakeTable({ data: [{ block_id: B2, project_id: PROJEKT }] });
    tables.blocks = fakeTable({ data: [{ id: NOWY }, { id: B3 }] });
    const w = await insertFromTemplate({ items: [{ blockId: B1, date: "2026-12-01" }, { blockId: B2, date: "2026-12-01" }] });
    expect(w.ok).toBe(true);
    expect(tables.project_blocks.in).toHaveBeenCalledWith("block_id", [B1, B2]);
    expect(tables.project_blocks.is).toHaveBeenCalledWith("projects.deleted_at", null);
    expect(tables.project_blocks.in).toHaveBeenCalledWith("projects.status", ["wip", "plan"]);
    const wstawione = tables.blocks.insert.mock.calls[0][0];
    expect(tables.project_blocks.insert).toHaveBeenCalledWith([
      { block_id: wstawione[1].id, user_id: "u1", project_id: PROJEKT, origin: "calendar" },
    ]);
  });

  it("błąd przypięcia → wstawione bloki usunięte, ok: false", async () => {
    tables.project_blocks = fakeTable({ data: [{ block_id: B1, project_id: PROJEKT }] });
    tables.project_blocks.insert = vi.fn(() => fakeTable({ error: { message: "x" } }));
    tables.blocks = fakeTable({ data: [{ id: NOWY }] });
    const w = await insertFromTemplate({ items: [{ blockId: B1, date: "2026-12-01" }] });
    expect(w.ok).toBe(false);
    expect(tables.blocks.delete).toHaveBeenCalled();
    expect(tables.blocks.in).toHaveBeenCalledWith("id", [tables.blocks.insert.mock.calls[0][0][0].id]);
  });
});
