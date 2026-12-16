import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, revalidatePath } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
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

import { changeOccurrence, createBlock, loadMoveBusy } from "./actions";
import { expandOccurrences } from "./occurrences";

const BLAD = "Nie udało się zapisać. Spróbuj ponownie.";
const ID_BLOKU = "b1000000-0000-4000-8000-000000000001";
const PROJEKT = "a1000000-0000-4000-8000-000000000001";

const wejscie = {
  title: "Nauka",
  categoryId: null,
  date: "2026-11-17", // wtorek
  startMin: 480,
  durationMin: 60,
  recurrence: null,
  note: "",
  remind: true,
};

// Cykliczny blok dzienny od 1 listopada
const blok = {
  id: "b1000000-0000-4000-8000-000000000001",
  user_id: "u1",
  title: "Nauka",
  category_id: null,
  note: null,
  start_local: "2026-11-01T08:00:00",
  duration_min: 60,
  timezone: "Europe/Warsaw",
  recurrence: { freq: "daily" },
  remind: true,
  created_at: null,
  updated_at: null,
};

let tables: Record<string, ReturnType<typeof fakeTable>>;

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  tables = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw" } }),
    categories: fakeTable({
      data: [],
      single: { id: "c1000000-0000-4000-8000-000000000001", is_system: false },
    }),
    blocks: fakeTable({
      data: [{ id: "b1000000-0000-4000-8000-000000000001" }],
      single: { id: "b1000000-0000-4000-8000-000000000001" },
    }),
    tasks: fakeTable(),
    block_exceptions: fakeTable({ data: [] }),
    block_statuses: fakeTable(),
    projects: fakeTable({ single: { id: PROJEKT } }),
  };
  from.mockImplementation((nazwa: string) => tables[nazwa]);
  rpc.mockResolvedValue({ data: "nowy", error: null });
});

describe("createBlock", () => {
  it("bez sesji przekierowuje na /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(createBlock(wejscie)).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("until przed datą startu → ok: false, bez insert", async () => {
    const w = await createBlock({
      ...wejscie,
      recurrence: { freq: "daily", until: "2026-11-16" },
    });
    expect(w).toEqual({
      ok: false,
      message: "Koniec powtarzania nie może być przed początkiem.",
    });
    expect(tables.blocks.insert).not.toHaveBeenCalled();
  });

  it("pusty tytuł i za krótki czas → ok: false, bez insert", async () => {
    expect((await createBlock({ ...wejscie, title: "  " })).ok).toBe(false);
    expect((await createBlock({ ...wejscie, durationMin: 10 })).ok).toBe(false);
    expect(tables.blocks.insert).not.toHaveBeenCalled();
  });

  it("kategoria systemowa → ok: false, bez insert", async () => {
    tables.categories = fakeTable({
      single: { id: "c1000000-0000-4000-8000-000000000001", is_system: true },
    });
    const w = await createBlock({
      ...wejscie,
      categoryId: "c1000000-0000-4000-8000-000000000001",
    });
    expect(w.ok).toBe(false);
    expect(tables.blocks.insert).not.toHaveBeenCalled();
  });

  it("poprawny blok → insert ze strefą z profilu, revalidate", async () => {
    tables.profiles = fakeTable({ single: { timezone: "Europe/Berlin" } });
    const w = await createBlock(wejscie);
    expect(w).toEqual({ ok: true, id: "b1000000-0000-4000-8000-000000000001" });
    expect(tables.blocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: "u1",
        title: "Nauka",
        start_local: "2026-11-17T08:00:00",
        duration_min: 60,
        timezone: "Europe/Berlin",
        recurrence: null,
        note: null,
        remind: true,
      }),
    );
    for (const trasa of ["/kalendarz", "/dzis", "/nawyki", "/nauka", "/nauka/kursy", "/projekty"])
      expect(revalidatePath).toHaveBeenCalledWith(trasa);
    expect(revalidatePath).toHaveBeenCalledWith("/projekty/[id]", "page");
  });

  it("błąd zapisu → komunikat", async () => {
    tables.blocks = fakeTable({ error: { message: "boom" } });
    expect(await createBlock(wejscie)).toEqual({ ok: false, message: BLAD });
  });

  it("weekdays zaczęte w sobotę startuje w najbliższy poniedziałek", async () => {
    await createBlock({
      ...wejscie,
      date: "2026-11-21", // sobota
      recurrence: { freq: "weekdays" },
      tasks: ["A"],
    });
    expect(tables.blocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({ start_local: "2026-11-23T08:00:00" }),
    );
    // zadanie ląduje w pierwszym prawdziwym wystąpieniu
    expect(tables.tasks.insert).toHaveBeenCalledWith([
      expect.objectContaining({
        occurrence_date: "2026-11-23",
        due_date: "2026-11-23",
      }),
    ]);
  });

  it("tasks: ['A','B'] wstawia 2 zadania z occurrence_date = date", async () => {
    await createBlock({ ...wejscie, tasks: ["A", "B"] });
    expect(tables.tasks.insert).toHaveBeenCalledWith([
      expect.objectContaining({
        user_id: "u1",
        title: "A",
        block_id: "b1000000-0000-4000-8000-000000000001",
        occurrence_date: "2026-11-17",
      }),
      expect.objectContaining({
        user_id: "u1",
        title: "B",
        block_id: "b1000000-0000-4000-8000-000000000001",
        occurrence_date: "2026-11-17",
      }),
    ]);
  });

  it("projekt → blok przypięty z podanym pochodzeniem; tylko projekty w toku i planowane spoza Kosza", async () => {
    const w = await createBlock({ ...wejscie, project: { id: PROJEKT, origin: "project" } });
    expect(w.ok).toBe(true);
    expect(tables.projects.is).toHaveBeenCalledWith("deleted_at", null);
    expect(tables.projects.in).toHaveBeenCalledWith("status", ["wip", "plan"]);
    expect(rpc).toHaveBeenCalledWith("set_block_project", { p_block: ID_BLOKU, p_project: PROJEKT, p_origin: "project" });
  });

  it("bez projektu nie rusza powiązań", async () => {
    await createBlock(wejscie);
    await createBlock({ ...wejscie, project: null });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("cudzy, usunięty albo zakończony projekt → błąd, bez insert", async () => {
    tables.projects = fakeTable({ single: null });
    const w = await createBlock({ ...wejscie, project: { id: PROJEKT, origin: "calendar" } });
    expect(w).toEqual({ ok: false, message: "Wybierz inny projekt." });
    expect(tables.blocks.insert).not.toHaveBeenCalled();
  });

  it("pochodzenie „series” przy tworzeniu → odrzucone", async () => {
    const w = await createBlock({ ...wejscie, project: { id: PROJEKT, origin: "series" as never } });
    expect(w.ok).toBe(false);
    expect(tables.blocks.insert).not.toHaveBeenCalled();
  });

  it("błąd powiązania z projektem → blok skasowany, komunikat", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "x" } });
    const w = await createBlock({ ...wejscie, project: { id: PROJEKT, origin: "calendar" } });
    expect(w).toEqual({ ok: false, message: BLAD });
    expect(tables.blocks.delete).toHaveBeenCalled();
    expect(tables.blocks.eq).toHaveBeenCalledWith("id", ID_BLOKU);
  });
});

describe("changeOccurrence: projekt", () => {
  const zmien = (scope: "this" | "following" | "all", project: { id: string; origin: "series" | "project" | "calendar" } | null | undefined) =>
    changeOccurrence({ blockId: ID_BLOKU, date: "2026-11-10", scope, patch: { title: "Inny", ...(project === undefined ? {} : { project }) } });

  beforeEach(() => {
    tables.blocks = fakeTable({ data: [{ id: blok.id }], single: blok });
  });

  it("wszystkie → przypięcie z pochodzeniem, potem zmiana bloku", async () => {
    expect((await zmien("all", { id: PROJEKT, origin: "series" })).ok).toBe(true);
    expect(rpc).toHaveBeenCalledWith("set_block_project", { p_block: ID_BLOKU, p_project: PROJEKT, p_origin: "series" });
    expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(tables.blocks.update.mock.invocationCallOrder[0]);
    expect(tables.blocks.update.mock.calls[0][0]).not.toHaveProperty("project");
  });

  it("project: null odpina", async () => {
    expect((await zmien("all", null)).ok).toBe(true);
    expect(rpc).toHaveBeenCalledWith("set_block_project", { p_block: ID_BLOKU, p_project: null, p_origin: null });
  });

  it("zmiana innych pól nie rusza projektu", async () => {
    expect((await zmien("all", undefined)).ok).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("błąd przypięcia → blok i zadania nietknięte, więc ponowienie nie przesunie serii drugi raz", async () => {
    tables.blocks = fakeTable({ data: [{ id: blok.id }], single: { ...blok, recurrence: { freq: "weekly" }, start_local: "2026-12-07T08:00:00" } });
    rpc.mockResolvedValue({ data: null, error: { message: "x" } });
    const w = await changeOccurrence({
      blockId: ID_BLOKU,
      date: "2026-12-14",
      scope: "all",
      patch: { date: "2026-12-21", project: { id: PROJEKT, origin: "calendar" } },
    });
    expect(w).toEqual({ ok: false, message: BLAD });
    expect(rpc).toHaveBeenCalledOnce();
    expect(tables.blocks.update).not.toHaveBeenCalled();
    expect(tables.tasks.delete).not.toHaveBeenCalled();
  });

  it("koniec powtarzania przed początkiem → projekt nietknięty", async () => {
    const w = await changeOccurrence({
      blockId: ID_BLOKU,
      date: "2026-11-10",
      scope: "all",
      patch: { recurrence: { freq: "daily", until: "2026-10-01" }, project: { id: PROJEKT, origin: "calendar" } },
    });
    expect(w.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("błąd odczytu projektu → zwykły błąd zapisu, bez zmian (także przy tworzeniu)", async () => {
    tables.projects = fakeTable({ error: { message: "x" } });
    expect(await zmien("all", { id: PROJEKT, origin: "calendar" })).toEqual({ ok: false, message: BLAD });
    expect(await createBlock({ ...wejscie, project: { id: PROJEKT, origin: "calendar" } })).toEqual({ ok: false, message: BLAD });
    expect(tables.blocks.update).not.toHaveBeenCalled();
    expect(tables.blocks.insert).not.toHaveBeenCalled();
  });

  it("to i następne → projekt idzie do podziału serii, bez osobnego zapisu", async () => {
    const project = { id: PROJEKT, origin: "calendar" as const };
    await zmien("following", project);
    await zmien("following", null);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenNthCalledWith(1, "split_block_series", expect.objectContaining({ p_patch: { title: "Inny", project } }));
    expect(rpc).toHaveBeenNthCalledWith(2, "split_block_series", expect.objectContaining({ p_patch: { title: "Inny", project: null } }));
  });

  it("tylko to wystąpienie serii → projekt pominięty", async () => {
    expect((await zmien("this", { id: PROJEKT, origin: "calendar" })).ok).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("cudzy albo usunięty projekt → błąd, bez zapisu", async () => {
    tables.projects = fakeTable({ single: null });
    expect(await zmien("all", { id: PROJEKT, origin: "calendar" })).toEqual({ ok: false, message: "Wybierz inny projekt." });
    expect(tables.projects.is).toHaveBeenCalledWith("deleted_at", null);
    expect(tables.blocks.update).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("changeOccurrence", () => {
  beforeEach(() => {
    tables.blocks = fakeTable({ data: [{ id: blok.id }], single: blok });
  });

  it("bez sesji przekierowuje na /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(
      changeOccurrence({
        blockId: "b1000000-0000-4000-8000-000000000001",
        date: "2026-11-10",
        scope: "this",
        delete: true,
      }),
    ).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("this + zmiana tytułu → upsert wyjątku", async () => {
    const w = await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-10",
      scope: "this",
      patch: { title: "Inny" },
    });
    expect(w.ok).toBe(true);
    expect(tables.block_exceptions.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        block_id: "b1000000-0000-4000-8000-000000000001",
        occurrence_date: "2026-11-10",
        kind: "modified",
        new_title: "Inny",
      }),
      expect.anything(),
    );
  });

  it("this + wartości równe serii (cofnięcie zmiany) → wyjątek usunięty, zadania na oryginalnym dniu", async () => {
    const w = await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-10",
      scope: "this",
      patch: { title: "Nauka", startMin: 480, durationMin: 60 },
    });
    expect(w.ok).toBe(true);
    expect(tables.block_exceptions.upsert).not.toHaveBeenCalled();
    expect(tables.block_exceptions.delete).toHaveBeenCalled();
    expect(tables.block_exceptions.eq).toHaveBeenCalledWith("occurrence_date", "2026-11-10");
    expect(tables.tasks.update).toHaveBeenCalledWith({ due_date: "2026-11-10" });
  });

  it("following w środku serii → rpc split_block_series", async () => {
    const w = await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-10",
      scope: "following",
      patch: { title: "Inny" },
    });
    expect(w.ok).toBe(true);
    expect(rpc).toHaveBeenCalledWith("split_block_series", {
      p_block_id: "b1000000-0000-4000-8000-000000000001",
      p_from: "2026-11-10",
      p_patch: { title: "Inny" },
      p_delete: false,
    });
  });

  it("this + delete: gdy odwołanie padnie, zadania zostają", async () => {
    tables.block_exceptions = fakeTable({ error: { message: "x" } });
    const w = await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-10",
      scope: "this",
      delete: true,
    });
    expect(w.ok).toBe(false);
    expect(tables.tasks.delete).not.toHaveBeenCalled();
  });

  it("this + delete → zadania usunięte, potem wyjątek cancelled", async () => {
    const w = await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-10",
      scope: "this",
      delete: true,
    });
    expect(w.ok).toBe(true);
    expect(tables.tasks.delete).toHaveBeenCalled();
    expect(tables.tasks.eq).toHaveBeenCalledWith(
      "occurrence_date",
      "2026-11-10",
    );
    expect(tables.tasks.update).not.toHaveBeenCalled();
    expect(tables.block_exceptions.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        block_id: "b1000000-0000-4000-8000-000000000001",
        occurrence_date: "2026-11-10",
        kind: "cancelled",
      }),
      expect.anything(),
    );
  });

  it("all + delete → blok do Kosza; discard → usunięty od razu", async () => {
    const usun = { blockId: "b1000000-0000-4000-8000-000000000001", date: "2026-11-10", scope: "all" as const, delete: true };
    rpc.mockResolvedValueOnce({ data: null, error: null });
    expect((await changeOccurrence(usun)).ok).toBe(true);
    expect(rpc).toHaveBeenCalledWith("trash_block", { p_id: usun.blockId });
    expect(tables.blocks.delete).not.toHaveBeenCalled();
    await changeOccurrence({ ...usun, discard: true });
    expect(tables.blocks.delete).toHaveBeenCalled();
  });

  it("wynik mówi, gdzie jest teraz edytowane wystąpienie", async () => {
    const blokId = "b1000000-0000-4000-8000-000000000001";
    const zmien = (date: string, patch: object, o = {}) => {
      tables.blocks = fakeTable({ data: [{ id: blokId }], single: { ...blok, recurrence: { freq: "weekly" }, start_local: "2026-11-03T08:00:00", ...o } });
      return changeOccurrence({ blockId: blokId, date, scope: "all", patch });
    };
    // Seria z wtorków przesunięta na środy
    expect(await zmien("2026-11-10", { date: "2026-11-11" })).toEqual({ ok: true, date: "2026-11-11" });
    // Seria bez powtarzania staje się blokiem z dnia swojego początku
    expect(await zmien("2026-11-10", { recurrence: null })).toEqual({ ok: true, date: "2026-11-03" });
    // Wzór bez tego dnia: najbliższy dzień nowej serii
    expect(await zmien("2026-11-10", { recurrence: { freq: "custom", byWeekday: [5] } })).toEqual({ ok: true, date: "2026-11-13" });
    // Sobotni blok jednorazowy w dni robocze
    expect(await zmien("2026-11-21", { recurrence: { freq: "weekdays" } }, { recurrence: null, start_local: "2026-11-21T08:00:00" })).toEqual({ ok: true, date: "2026-11-23" });
    expect(await zmien("2026-11-10", { title: "Inny" })).toEqual({ ok: true });
  });

  it("all z nową powtarzalnością weekdays normalizuje datę startu", async () => {
    // blok zaczyna się w sobotę 2026-11-21
    tables.blocks = fakeTable({
      data: [{ id: blok.id }],
      single: { ...blok, start_local: "2026-11-21T08:00:00" },
    });
    await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-21",
      scope: "all",
      patch: { recurrence: { freq: "weekdays" } },
    });
    expect(tables.blocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        recurrence: { freq: "weekdays" },
        start_local: "2026-11-23T08:00:00",
      }),
    );
  });

  it("wynik przechodzący przez północ → ok: false, bez zapisu", async () => {
    const w = await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-10",
      scope: "this",
      patch: { startMin: 1400, durationMin: 60 },
    });
    expect(w.ok).toBe(false);
    expect(tables.block_exceptions.upsert).not.toHaveBeenCalled();
  });

  it("following z nowym weekdays od soboty → odrzucone, bez rpc", async () => {
    // 2026-11-14 to sobota
    const w = await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-14",
      scope: "following",
      patch: { recurrence: { freq: "weekdays" } },
    });
    expect(w).toEqual({
      ok: false,
      message: "Nowe powtarzanie musi obejmować ten dzień.",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("all ze zmianą powtarzalności usuwa zadania spoza nowej serii", async () => {
    tables.tasks = fakeTable({
      data: [
        {
          id: "f1000000-0000-4000-8000-000000000001",
          occurrence_date: "2026-11-10",
        }, // wtorek
        {
          id: "f2000000-0000-4000-8000-000000000002",
          occurrence_date: "2026-11-14",
        }, // sobota
      ],
    });
    await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-10",
      scope: "all",
      patch: { recurrence: { freq: "weekdays" } },
    });
    expect(tables.tasks.delete).toHaveBeenCalled();
    expect(tables.tasks.update).not.toHaveBeenCalled();
    expect(tables.tasks.in).toHaveBeenCalledWith("id", [
      "f2000000-0000-4000-8000-000000000002",
    ]);
  });

  it("blok jednorazowy przesunięty na inny dzień → zadania idą z nim, delete niewołane", async () => {
    tables.blocks = fakeTable({
      data: [{ id: blok.id }],
      single: { ...blok, recurrence: null, start_local: "2026-11-10T08:00:00" },
    });
    tables.tasks = fakeTable({
      data: [
        {
          id: "f1000000-0000-4000-8000-000000000001",
          occurrence_date: "2026-11-10",
        },
      ],
    });
    const w = await changeOccurrence({
      blockId: blok.id,
      date: "2026-11-10",
      scope: "all",
      patch: { date: "2026-11-12" },
    });
    expect(w.ok).toBe(true);
    expect(tables.tasks.update).toHaveBeenCalledWith({
      occurrence_date: "2026-11-12",
      due_date: "2026-11-12",
    });
    expect(tables.tasks.eq).toHaveBeenCalledWith("block_id", blok.id);
    expect(tables.tasks.delete).not.toHaveBeenCalled();
  });

  it("zmiana bloku, której nikt nie widzi (0 wierszy) → ok: false", async () => {
    tables.blocks = fakeTable({ data: [], single: blok });
    const w = await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-10",
      scope: "all",
      patch: { title: "X" },
    });
    expect(w.ok).toBe(false);
  });

  it("niemożliwa data i zły id → ok: false", async () => {
    expect(
      (
        await changeOccurrence({
          blockId: "b1000000-0000-4000-8000-000000000001",
          date: "2026-13-45",
          scope: "this",
          delete: true,
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await changeOccurrence({
          blockId: "b1",
          date: "2026-11-10",
          scope: "this",
          delete: true,
        })
      ).ok,
    ).toBe(false);
  });

  it("nieistniejący blok → ok: false", async () => {
    tables.blocks = fakeTable({ data: null, single: null });
    const w = await changeOccurrence({
      blockId: "e0000000-0000-4000-8000-000000000000",
      date: "2026-11-10",
      scope: "this",
      delete: true,
    });
    expect(w.ok).toBe(false);
  });

  it("błąd rpc → komunikat", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    const w = await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-10",
      scope: "following",
      delete: true,
    });
    expect(w).toEqual({ ok: false, message: BLAD });
  });
  it("all ze zmianą dnia w serii codziennej → błąd, bez zapisu", async () => {
    const w = await changeOccurrence({
      blockId: blok.id,
      date: "2026-11-10",
      scope: "all",
      patch: { date: "2026-11-11" },
    });
    expect(w).toEqual({
      ok: false,
      message:
        "Zmiana dnia działa dla tego wystąpienia albo dla całej serii tygodniowej.",
    });
    expect(tables.blocks.update).not.toHaveBeenCalled();
  });

  it("all ze zmianą dnia w serii własnej obraca dni tygodnia", async () => {
    // pn + śr od pn 2026-11-02; śr 11.11 → czw 12.11 (+1)
    tables.blocks = fakeTable({
      data: [{ id: blok.id }],
      single: {
        ...blok,
        start_local: "2026-11-02T08:00:00",
        recurrence: { freq: "custom", byWeekday: [1, 3] },
      },
    });
    const w = await changeOccurrence({
      blockId: blok.id,
      date: "2026-11-11",
      scope: "all",
      patch: { date: "2026-11-12" },
    });
    expect(w.ok).toBe(true);
    expect(tables.blocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        start_local: "2026-11-03T08:00:00",
        recurrence: { freq: "custom", byWeekday: [2, 4] },
      }),
    );
  });

  it("all ze zmianą dnia w serii tygodniowej przesuwa start, powtarzanie bez zmian", async () => {
    tables.blocks = fakeTable({
      data: [{ id: blok.id }],
      single: {
        ...blok,
        start_local: "2026-11-03T08:00:00",
        recurrence: { freq: "weekly" },
      },
    });
    await changeOccurrence({
      blockId: blok.id,
      date: "2026-11-10",
      scope: "all",
      patch: { date: "2026-11-12" },
    });
    const zmiany = tables.blocks.update.mock.calls[0][0];
    expect(zmiany.start_local).toBe("2026-11-05T08:00:00");
    expect(zmiany.recurrence).toBeUndefined();
  });

  it("przesunięcie serii kasuje wyjątki z dni spoza nowego wzorca", async () => {
    tables.blocks = fakeTable({
      data: [{ id: blok.id }],
      single: {
        ...blok,
        start_local: "2026-11-03T08:00:00",
        recurrence: { freq: "weekly" },
      },
    });
    // Wyjątki wtorkowe (stary dzień); po przesunięciu na czwartki żaden nie pasuje
    tables.block_exceptions = fakeTable({
      data: [
        { block_id: blok.id, occurrence_date: "2026-11-17", kind: "cancelled" },
        { block_id: blok.id, occurrence_date: "2026-11-24", kind: "modified" },
      ],
    });
    await changeOccurrence({
      blockId: blok.id,
      date: "2026-11-10",
      scope: "all",
      patch: { date: "2026-11-12" },
    });
    expect(tables.block_exceptions.delete).toHaveBeenCalled();
    expect(tables.block_exceptions.in).toHaveBeenCalledWith("occurrence_date", [
      "2026-11-17",
      "2026-11-24",
    ]);
  });

  it("this z innym dniem przenosi termin zadań wystąpienia na nowy dzień", async () => {
    const w = await changeOccurrence({
      blockId: blok.id,
      date: "2026-11-10",
      scope: "this",
      patch: { date: "2026-11-16" },
    });
    expect(w.ok).toBe(true);
    expect(tables.tasks.update).toHaveBeenCalledWith({
      due_date: "2026-11-16",
    });
    expect(tables.tasks.eq).toHaveBeenCalledWith("block_id", blok.id);
    expect(tables.tasks.eq).toHaveBeenCalledWith(
      "occurrence_date",
      "2026-11-10",
    );
  });

  it("following z until przed dniem podziału → błąd, bez rpc", async () => {
    const w = await changeOccurrence({
      blockId: blok.id,
      date: "2026-11-10",
      scope: "following",
      patch: { recurrence: { freq: "daily", until: "2026-11-09" } },
    });
    expect(w).toEqual({
      ok: false,
      message: "Koniec powtarzania nie może być przed początkiem.",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("all z until przed startem serii → błąd, bez zapisu", async () => {
    const w = await changeOccurrence({
      blockId: blok.id,
      date: "2026-11-10",
      scope: "all",
      patch: { recurrence: { freq: "daily", until: "2026-10-31" } },
    });
    expect(w).toEqual({
      ok: false,
      message: "Koniec powtarzania nie może być przed początkiem.",
    });
    expect(tables.blocks.update).not.toHaveBeenCalled();
  });

  it("following ze zmianą dnia na środkowym wystąpieniu → błąd, bez rpc", async () => {
    const w = await changeOccurrence({
      blockId: blok.id,
      date: "2026-11-10",
      scope: "following",
      patch: { date: "2026-11-11" },
    });
    expect(w.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("all zamieniające serię w blok jednorazowy kasuje wszystkie wyjątki (blok zostaje widoczny)", async () => {
    // Seria wtorkowa od 3.11; odwołane 24.11. Z 17.11: „Nie”, dzień 24.11, „Wszystkie”.
    const seria = {
      ...blok,
      start_local: "2026-11-03T08:00:00",
      recurrence: { freq: "weekly" },
    };
    tables.blocks = fakeTable({ data: [{ id: blok.id }], single: seria });
    const odwolanie = {
      block_id: blok.id,
      user_id: "u1",
      occurrence_date: "2026-11-24",
      kind: "cancelled",
      new_start_local: null,
      new_duration_min: null,
      new_title: null,
      trip_id: null,
    };
    tables.block_exceptions = fakeTable({ data: [odwolanie] });
    const w = await changeOccurrence({
      blockId: blok.id,
      date: "2026-11-17",
      scope: "all",
      patch: { date: "2026-11-24", recurrence: null },
    });
    expect(w.ok).toBe(true);
    const zmiany = tables.blocks.update.mock.calls[0][0];
    expect(zmiany).toEqual(
      expect.objectContaining({
        recurrence: null,
        start_local: "2026-11-24T08:00:00",
      }),
    );
    // Wszystkie wyjątki bloku: delete po block_id, bez zawężania do dat
    expect(tables.block_exceptions.delete).toHaveBeenCalled();
    expect(tables.block_exceptions.eq).toHaveBeenCalledWith(
      "block_id",
      blok.id,
    );
    expect(tables.block_exceptions.in).not.toHaveBeenCalled();
    // Bez wyjątków blok jednorazowy jest widoczny 24.11 (ze starym odwołaniem byłby ukryty)
    const poZapisie = { ...seria, ...zmiany };
    expect(
      expandOccurrences([poZapisie], [], "2026-11-24", "2026-11-24"),
    ).toHaveLength(1);
    expect(
      expandOccurrences([poZapisie], [odwolanie], "2026-11-24", "2026-11-24"),
    ).toHaveLength(0);
  });
});

describe("changeOccurrence — statusy idą za blokiem", () => {
  beforeEach(() => {
    tables.blocks = fakeTable({ data: [{ id: blok.id }], single: blok });
  });

  it("split serii od 10.12 → statusy od 10.12 przechodzą do nowej serii", async () => {
    const w = await changeOccurrence({
      blockId: blok.id,
      date: "2026-12-10",
      scope: "following",
      patch: { title: "Inny" },
    });
    expect(w.ok).toBe(true);
    expect(tables.block_statuses.update).toHaveBeenCalledWith({ block_id: "nowy" });
    expect(tables.block_statuses.eq).toHaveBeenCalledWith("block_id", blok.id);
    expect(tables.block_statuses.gte).toHaveBeenCalledWith("occurrence_date", "2026-12-10");
  });

  it("blok jednorazowy z 08.12 na 09.12 → status pod nową datą", async () => {
    tables.blocks = fakeTable({
      data: [{ id: blok.id }],
      single: { ...blok, recurrence: null, start_local: "2026-12-08T08:00:00" },
    });
    const w = await changeOccurrence({
      blockId: blok.id,
      date: "2026-12-08",
      scope: "this",
      patch: { date: "2026-12-09", startMin: 600 },
    });
    expect(w.ok).toBe(true);
    expect(tables.block_statuses.update).toHaveBeenCalledWith({ occurrence_date: "2026-12-09" });
    expect(tables.block_statuses.eq).toHaveBeenCalledWith("block_id", blok.id);
    expect(tables.block_statuses.eq).toHaveBeenCalledWith("occurrence_date", "2026-12-08");
  });

  it("błąd przepięcia statusu nie psuje zmiany w kalendarzu", async () => {
    tables.blocks = fakeTable({
      data: [{ id: blok.id }],
      single: { ...blok, recurrence: null, start_local: "2026-12-08T08:00:00" },
    });
    tables.block_statuses = fakeTable({ error: { message: "x" } });
    const w = await changeOccurrence({
      blockId: blok.id,
      date: "2026-12-08",
      scope: "this",
      patch: { date: "2026-12-09" },
    });
    expect(w).toMatchObject({ ok: true });
  });
});

describe("loadMoveBusy", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("termin pominiętego treningu jest wolny w propozycjach", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-17T12:00:00Z"));
    const sesja = (id: string, start: string, pominieta: boolean) => ({
      id,
      user_id: "u1",
      type: "gym",
      title: "Push",
      start_local: start,
      end_local: null,
      completed: false,
      show_in_calendar: true,
      template_id: null,
      template_date: null,
      note: null,
      difficulty: null,
      draft: false,
      skipped_at: pominieta ? "2026-11-17T09:00:00Z" : null,
      skip_reason: null,
      started_at: null,
    });
    tables.sport_sessions = fakeTable({
      data: [sesja("s1", "2026-11-17T08:00:00", true), sesja("s2", "2026-11-18T08:00:00", false)],
    });
    tables.blocks = fakeTable({ data: [] });
    tables.runs = fakeTable({ data: [] });
    tables.activities = fakeTable({ data: [] });
    tables.workout_templates = fakeTable({ data: [] });
    tables.workout_template_items = fakeTable({ data: [] });
    tables.template_skips = fakeTable({ data: [] });
    expect(await loadMoveBusy("x")).toEqual({
      ok: true,
      busy: [{ title: "Push", day: "2026-11-18", startMin: 480, endMin: 570 }],
    });
    // Okno planu: wybrany dzień z sąsiednimi, bez przenoszonego treningu
    expect(await loadMoveBusy(null, "2026-11-19")).toEqual({ ok: true, busy: [expect.objectContaining({ title: "Push", day: "2026-11-18" })] });
    expect(await loadMoveBusy(null, "2026-12-30")).toEqual({ ok: true, busy: [] });
    expect(await loadMoveBusy("s:s2", "2026-11-18")).toEqual({ ok: true, busy: [] });
    expect(await loadMoveBusy(null, "jutro")).toEqual({ ok: false });
  });
});
