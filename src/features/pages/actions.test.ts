import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, revalidatePath, syncRenewals } = vi.hoisted(() => ({
  syncRenewals: vi.fn(),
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
vi.mock("@/features/money/renewals-sync", () => ({ syncRenewals }));

import {
  addRow,
  addModule,
  restorePage,
  deleteField,
  deletePage,
  deleteRow,
  deleteRows,
  duplicateRows,
  importCsvRows,
  movePage,
  renamePage,
  restoreRow,
  restoreRows,
  saveTableSettings,
  setRowsValue,
  updateRow,
  addField,
  changeFieldType,
  countPageRows,
  loadTrash,
  setFavorite,
  setPageIcon,
  updateBlockContent,
} from "./actions";

const STRONA = "a1000000-0000-4000-8000-000000000001";
const BLOK = "a2000000-0000-4000-8000-000000000001";
const POLE_TYTUL = "a3000000-0000-4000-8000-000000000001";
const POLE_LICZBA = "a3000000-0000-4000-8000-000000000002";
const POLE_DATA = "a3000000-0000-4000-8000-000000000003";
const WIERSZ = "a4000000-0000-4000-8000-000000000001";

type Fake = ReturnType<typeof fakeTable>;
let tables: Record<string, Fake>;

const pola = [
  {
    id: POLE_TYTUL,
    name: "Nazwa",
    type: "text",
    config: { empty_label: "Bez nazwy" },
    position: 0,
    is_title: true,
  },
  { id: POLE_LICZBA, name: "Cena", type: "number", config: {}, position: 1, is_title: false },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-19T10:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: STRONA, error: null });
  tables = {
    pages: fakeTable({ single: { id: STRONA } }),
    page_blocks: fakeTable({ single: { type: "table", content: {}, position: 0 } }),
    page_fields: fakeTable({ data: pola, single: { block_id: BLOK, is_title: false } }),
    page_rows: fakeTable({
      data: [],
      single: { block_id: BLOK, values: { [POLE_TYTUL]: "Dune" } },
    }),
  };
  from.mockImplementation((nazwa: string) => tables[nazwa]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("bez sesji", () => {
  it.each([
    ["addModule", () => addModule("websites")],
    ["deleteRow", () => deleteRow(WIERSZ)],
    ["updateRow", () => updateRow(WIERSZ, {})],
    ["deleteRows", () => deleteRows([WIERSZ])],
    ["restoreRows", () => restoreRows([WIERSZ])],
    ["duplicateRows", () => duplicateRows([WIERSZ])],
    ["setRowsValue", () => setRowsValue([WIERSZ], POLE_LICZBA, 1)],
    ["importCsvRows", () => importCsvRows(BLOK, [], [])],
    ["deleteField", () => deleteField(POLE_LICZBA)],
  ])("%s przekierowuje na /logowanie", async (_nazwa, akcja) => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(akcja()).rejects.toThrow("REDIRECT:/logowanie");
  });
});

describe("strony", () => {
  it("zod odrzuca tytuł strony dłuższy niż 200 znaków", async () => {
    const w = await renamePage(STRONA, "x".repeat(201));
    expect(w.ok).toBe(false);
    expect(tables.pages.update).not.toHaveBeenCalled();
  });

  it("deletePage ustawia deleted_at i odświeża sidebar", async () => {
    expect(await deletePage(STRONA)).toEqual({ ok: true });
    expect(tables.pages.update).toHaveBeenCalledWith({ deleted_at: "2026-11-19T10:00:00.000Z" });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });
});

describe("moduły z katalogu", () => {
  it("addModule: ukryty moduł tylko odkrywa (update hidden=false), bez create_page", async () => {
    tables.pages = fakeTable({ single: { id: STRONA } });
    expect(await addModule("websites")).toEqual({ ok: true, id: STRONA });
    expect(tables.pages.eq).toHaveBeenCalledWith("template_key", "websites");
    expect(tables.pages.is).toHaveBeenCalledWith("deleted_at", null);
    expect(tables.pages.update).toHaveBeenCalledWith({ hidden: false });
    expect(rpc).not.toHaveBeenCalled();
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("addModule: bez modułu woła create_page z nazwą, ikoną i blokami szablonu", async () => {
    tables.pages = fakeTable({ single: null });
    expect(await addModule("websites")).toEqual({ ok: true, id: STRONA });
    expect(rpc).toHaveBeenCalledWith("create_page", {
      p_title: "Strony WWW",
      p_icon: "lucide:globe",
      p_template_key: "websites",
      p_blocks: [expect.objectContaining({ type: "table" })],
    });
    expect(tables.pages.update).not.toHaveBeenCalled();
  });

  it("addModule: limit planu Free wraca jako limit pages", async () => {
    tables.pages = fakeTable({ single: null });
    rpc.mockResolvedValue({ data: null, error: { message: "limit_free:pages" } });
    expect(await addModule("websites")).toMatchObject({ ok: false, limit: "pages" });
  });

  it("addModule: klucz spoza katalogu → ok: false bez zapytań", async () => {
    for (const klucz of ["subscriptions", "books", "projects"]) expect((await addModule(klucz as never)).ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("addModule: błąd odczytu nie tworzy modułu", async () => {
    tables.pages = fakeTable({ error: { message: "x" } });
    expect((await addModule("websites")).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("restorePage: moduł tego rodzaju już jest (23505) → czytelny komunikat", async () => {
    tables.pages = fakeTable({ error: { code: "23505", message: "duplicate key" } });
    expect(await restorePage(STRONA)).toEqual({
      ok: false,
      message: "Masz już ten moduł (może być ukryty na ekranie Moduły). Usuń obecny, żeby przywrócić ten z kosza.",
    });
  });
});

describe("countPageRows", () => {
  it("liczy żywe wiersze w żywych blokach strony (head + count, filtry na bloku)", async () => {
    tables.page_rows = fakeTable({ data: null });
    (tables.page_rows as { then: unknown }).then = (ok: (v: unknown) => unknown) =>
      Promise.resolve({ data: null, error: null, count: 7 }).then(ok);
    const w = await countPageRows(STRONA);
    expect(w).toEqual({ ok: true, count: 7 });
    const q = tables.page_rows;
    expect(q.select).toHaveBeenCalledWith("id, page_blocks!inner(page_id, deleted_at)", {
      count: "exact",
      head: true,
    });
    expect(q.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(q.is).toHaveBeenCalledWith("deleted_at", null);
    expect(q.eq).toHaveBeenCalledWith("page_blocks.page_id", STRONA);
    expect(q.is).toHaveBeenCalledWith("page_blocks.deleted_at", null);
  });

  it("odrzuca id, które nie jest UUID, bez zapytania", async () => {
    const w = await countPageRows("x");
    expect(w.ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("błąd zapytania zwraca ok:false", async () => {
    tables.page_rows = fakeTable({ error: { message: "x" } });
    expect((await countPageRows(STRONA)).ok).toBe(false);
  });
});

describe("pola", () => {
  it("odrzuca pustą nazwę pola i dłuższą niż 60 znaków", async () => {
    for (const nazwa of ["", "   ", "x".repeat(61)]) {
      const w = await addField(BLOK, { name: nazwa, type: "text", config: {} });
      expect(w.ok).toBe(false);
    }
    expect(tables.page_fields.insert).not.toHaveBeenCalled();
  });

  it("addField dopisuje pole na końcu", async () => {
    tables.page_fields = fakeTable({
      single: { id: POLE_DATA, name: "Termin", type: "date", config: {}, position: 2, is_title: false },
    });
    const w = await addField(BLOK, { name: " Termin ", type: "date", config: {} });
    expect(w).toEqual({
      ok: true,
      field: { id: POLE_DATA, name: "Termin", type: "date", config: {}, position: 2, isTitle: false },
    });
    expect(tables.page_fields.insert).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Termin", type: "date", is_title: false, user_id: "u1" }),
    );
  });

  it("deleteField tylko waliduje i woła RPC delete_field", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await deleteField(POLE_LICZBA)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("delete_field", { p_field_id: POLE_LICZBA });
    expect(tables.page_fields.delete).not.toHaveBeenCalled();
  });

  it("deleteField zwraca ok:false, gdy RPC odrzuci pole tytułowe", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "Pola tytułowego nie można usunąć" } });
    expect((await deleteField(POLE_TYTUL)).ok).toBe(false);
    expect((await deleteField("nie-uuid")).ok).toBe(false);
  });

  it("changeFieldType na polu tytułowym zwraca ok:false bez RPC", async () => {
    tables.page_fields = fakeTable({ single: { is_title: true } });
    const w = await changeFieldType(POLE_TYTUL, "number", {}, {});
    expect(w.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("changeFieldType woła RPC z wartościami", async () => {
    tables.page_fields = fakeTable({ single: { is_title: false } });
    rpc.mockResolvedValue({ data: null, error: null });
    const w = await changeFieldType(POLE_LICZBA, "text", {}, { [WIERSZ]: "5", [STRONA]: null });
    expect(w).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("change_field_type", {
      p_field_id: POLE_LICZBA,
      p_type: "text",
      p_config: {},
      p_values: { [WIERSZ]: "5", [STRONA]: null },
    });
  });
});

describe("wiersze", () => {
  it("updateRow z pustym tytułem zapisuje empty_label, a „abc” w Liczbie zapisuje null", async () => {
    tables.page_fields = fakeTable({ data: pola });
    const w = await updateRow(WIERSZ, { [POLE_TYTUL]: "  ", [POLE_LICZBA]: "abc", nieznane: 1 });
    expect(w).toEqual({ ok: true });
    expect(tables.page_rows.update).toHaveBeenCalledWith({
      values: { [POLE_TYTUL]: "Bez nazwy", [POLE_LICZBA]: null },
    });
  });

  it("updateRow zachowuje pozostałe komórki i liczy liczbę z tekstu", async () => {
    tables.page_fields = fakeTable({ data: pola });
    await updateRow(WIERSZ, { [POLE_LICZBA]: "12,5" });
    expect(tables.page_rows.update).toHaveBeenCalledWith({
      values: { [POLE_TYTUL]: "Dune", [POLE_LICZBA]: 12.5 },
    });
  });

  it("deleteRow ustawia deleted_at, a restoreRow czyści je", async () => {
    expect(await deleteRow(WIERSZ)).toEqual({ ok: true });
    expect(tables.page_rows.update).toHaveBeenCalledWith({ deleted_at: "2026-11-19T10:00:00.000Z" });
    expect(await restoreRow(WIERSZ)).toEqual({ ok: true });
    expect(tables.page_rows.update).toHaveBeenLastCalledWith({ deleted_at: null });
    // zwykła tabela: bez zapisu odnowień
    expect(syncRenewals).not.toHaveBeenCalled();
  });

  it.each([
    ["restoreRow", () => restoreRow(WIERSZ)],
    ["restoreRows", () => restoreRows([WIERSZ])],
  ])("%s subskrypcji: najpierw zaległe odnowienia, a nieudany zapis przerywa przywracanie", async (_nazwa, przywroc) => {
    tables.page_rows = fakeTable({ data: [{ id: WIERSZ }] });
    tables.profiles = fakeTable({ single: { timezone: "Pacific/Kiritimati" } });
    syncRenewals.mockResolvedValue({ ok: false });
    expect((await przywroc()).ok).toBe(false);
    expect(tables.page_rows.eq).toHaveBeenCalledWith("page_blocks.pages.is_system", true);
    // dziś w strefie profilu (UTC+14)
    expect(syncRenewals).toHaveBeenCalledWith(expect.anything(), "u1", "2026-11-20");
    expect(revalidatePath).toHaveBeenCalledWith("/pieniadze/subskrypcje");
    expect(tables.page_rows.update).not.toHaveBeenCalled();

    syncRenewals.mockResolvedValue({ ok: true });
    expect(await przywroc()).toEqual({ ok: true });
    expect(tables.page_rows.update).toHaveBeenCalledWith({ deleted_at: null });
  });

  it("addRow normalizuje wartości, wstawia na koniec i uzupełnia pusty tytuł", async () => {
    tables.page_fields = fakeTable({ data: pola });
    tables.page_rows = fakeTable({
      single: { id: WIERSZ, values: {}, position: 4, deleted_at: null, },
    });
    // maybeSingle (ostatnia pozycja) i single (wstawiony wiersz) dzielą wynik atrapy
    const w = await addRow(BLOK, { [POLE_LICZBA]: "7" });
    expect(w.ok).toBe(true);
    expect(tables.page_rows.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        block_id: BLOK,
        user_id: "u1",
        values: { [POLE_TYTUL]: "Bez nazwy", [POLE_LICZBA]: 7 },
      }),
    );
  });
});

describe("wiersze: wersja i strict", () => {
  const WERSJA = "2026-12-13T10:00:00.123456+00:00";
  const KONFLIKT = { ok: false, code: "conflict", message: "Ten wpis zmienił się w innej karcie. Sprawdź go i spróbuj ponownie." };
  const POLE_OPCJA = "a3000000-0000-4000-8000-000000000008";
  const POLE_SEKRET = "a3000000-0000-4000-8000-000000000009";
  const polaStrict = [
    ...pola,
    { id: POLE_OPCJA, name: "Typ", type: "select", config: { options: [{ id: "o1", label: "A" }] }, position: 2, is_title: false },
    { id: POLE_SEKRET, name: "Hasło", type: "secret", config: {}, position: 3, is_title: false },
  ];
  const SEKRET = { v: 1 as const, g: 2, iv: "A".repeat(16), ct: "A".repeat(24) };

  // Pierwszy maybeSingle to odczyt wiersza (updateRow), ostatni to wynik UPDATE; tylko on ma `zapis`
  function tabelaWierszy(odczyt: unknown, zapis: unknown) {
    const t = fakeTable();
    const kolejka = [odczyt, zapis];
    t.maybeSingle = vi.fn(() => Promise.resolve({ data: kolejka.shift() ?? zapis, error: null }));
    return t;
  }

  it("updateRow z expected dokłada eq(updated_at) i oddaje wersję z bazy bez zmian", async () => {
    tables.page_fields = fakeTable({ data: pola });
    tables.page_rows = tabelaWierszy({ block_id: BLOK, values: {} }, { updated_at: WERSJA });
    const w = await updateRow(WIERSZ, { [POLE_LICZBA]: "1" }, { expected: "2026-12-13T09:00:00.000001+00:00" });
    expect(w).toEqual({ ok: true, updatedAt: WERSJA });
    expect(tables.page_rows.eq).toHaveBeenCalledWith("updated_at", "2026-12-13T09:00:00.000001+00:00");
    expect(tables.page_rows.select).toHaveBeenCalledWith("updated_at");
  });

  it("zero zmienionych wierszy: z expected to konflikt, bez expected brak wiersza (też delete i restore)", async () => {
    tables.page_fields = fakeTable({ data: pola });
    tables.page_rows = tabelaWierszy({ block_id: BLOK, values: {} }, null);
    expect(await updateRow(WIERSZ, { [POLE_LICZBA]: "1" }, { expected: WERSJA })).toEqual(KONFLIKT);
    tables.page_rows = tabelaWierszy({ block_id: BLOK, values: {} }, null);
    expect(await updateRow(WIERSZ, { [POLE_LICZBA]: "1" })).toEqual({ ok: false, message: "Nie znaleziono wiersza." });
    for (const [akcja, wynik] of [
      [deleteRow, KONFLIKT],
      [restoreRow, KONFLIKT],
    ] as const) {
      tables.page_rows = tabelaWierszy(null, null);
      expect(await akcja(WIERSZ, WERSJA)).toEqual(wynik);
      expect(tables.page_rows.eq).toHaveBeenCalledWith("updated_at", WERSJA);
      tables.page_rows = tabelaWierszy(null, null);
      expect(await akcja(WIERSZ)).toEqual({ ok: false, message: "Nie znaleziono wiersza." });
      expect(tables.page_rows.eq).not.toHaveBeenCalledWith("updated_at", expect.anything());
    }
  });

  it("deleteRow i restoreRow zwracają wersję z bazy", async () => {
    tables.page_rows = tabelaWierszy(null, { updated_at: WERSJA });
    expect(await deleteRow(WIERSZ, WERSJA)).toEqual({ ok: true, updatedAt: WERSJA });
    tables.page_rows = tabelaWierszy(null, { updated_at: WERSJA });
    expect(await restoreRow(WIERSZ, WERSJA)).toEqual({ ok: true, updatedAt: WERSJA });
  });

  it("addRow zwraca updatedAt wstawionego wiersza", async () => {
    tables.page_fields = fakeTable({ data: pola });
    tables.page_rows = fakeTable({ single: { id: WIERSZ, values: {}, position: 0, deleted_at: null, updated_at: WERSJA } });
    const w = await addRow(BLOK, { [POLE_LICZBA]: "7" });
    expect(w.ok && w.row.updatedAt).toBe(WERSJA);
  });

  it("strict: nieznane pole i nieznana opcja odrzucone bez zapisu; bez strict jak dotąd", async () => {
    tables.page_fields = fakeTable({ data: polaStrict });
    const blad = { ok: false, message: "Ten wpis zmienił się w innej karcie. Sprawdź go i spróbuj ponownie." };
    expect(await updateRow(WIERSZ, { nieznane: "x" }, { strict: true })).toEqual(blad);
    expect(await updateRow(WIERSZ, { [POLE_OPCJA]: "skasowana" }, { strict: true })).toEqual(blad);
    expect(await addRow(BLOK, { nieznane: "x" }, { strict: true })).toEqual(blad);
    expect(await addRow(BLOK, { [POLE_OPCJA]: "skasowana" }, { strict: true })).toEqual(blad);
    expect(tables.page_rows.update).not.toHaveBeenCalled();
    expect(tables.page_rows.insert).not.toHaveBeenCalled();

    expect((await updateRow(WIERSZ, { nieznane: "x", [POLE_OPCJA]: "skasowana" })).ok).toBe(true);
    expect(tables.page_rows.update).toHaveBeenLastCalledWith({ values: { [POLE_TYTUL]: "Dune", [POLE_OPCJA]: null } });
  });

  it("strict przepuszcza znaną opcję i null w opcji", async () => {
    tables.page_fields = fakeTable({ data: polaStrict });
    expect((await updateRow(WIERSZ, { [POLE_OPCJA]: "o1" }, { strict: true })).ok).toBe(true);
    expect((await updateRow(WIERSZ, { [POLE_OPCJA]: null }, { strict: true })).ok).toBe(true);
  });

  it("string w polu Sekret nadal odrzucony z expected i strict", async () => {
    tables.page_fields = fakeTable({ data: polaStrict });
    tables.vaults = fakeTable({ single: { status: "active", generation: 2 } });
    const odmowa = { ok: false, message: "Nie zapisano. Sejf musi być odblokowany." };
    expect(await updateRow(WIERSZ, { [POLE_SEKRET]: "jawne" }, { expected: WERSJA, strict: true })).toEqual(odmowa);
    expect(await addRow(BLOK, { [POLE_SEKRET]: "jawne" }, { strict: true })).toEqual(odmowa);
    expect(tables.page_rows.update).not.toHaveBeenCalled();
    expect(tables.page_rows.insert).not.toHaveBeenCalled();
    // SecretValue z aktualną generacją przechodzi, ze starą dostaje kod stale_generation
    tables.page_rows = tabelaWierszy({ block_id: BLOK, values: {} }, { updated_at: WERSJA });
    expect(await updateRow(WIERSZ, { [POLE_SEKRET]: SEKRET }, { expected: WERSJA, strict: true })).toEqual({ ok: true, updatedAt: WERSJA });
    expect(await updateRow(WIERSZ, { [POLE_SEKRET]: { ...SEKRET, g: 1 } }, { expected: WERSJA, strict: true })).toMatchObject({ code: "stale_generation" });
  });
});

describe("bloki i ustawienia", () => {
  it("updateBlockContent w tabeli zachowuje settings z bazy", async () => {
    tables.page_blocks = fakeTable({
      single: { type: "table", content: { name: "Stara", settings: { sort: [{ field_id: "f", dir: "asc" }] } } },
    });
    const w = await updateBlockContent(BLOK, { name: "Nowa", settings: { sort: [] } });
    expect(w).toEqual({ ok: true });
    expect(tables.page_blocks.update).toHaveBeenCalledWith({
      content: { name: "Nowa", settings: { sort: [{ field_id: "f", dir: "asc" }] } },
    });
  });

  it("updateBlockContent w tekście zapisuje podaną treść", async () => {
    tables.page_blocks = fakeTable({ single: { type: "text", content: { text: "a" } } });
    await updateBlockContent(BLOK, { text: "b" });
    expect(tables.page_blocks.update).toHaveBeenCalledWith({ content: { text: "b" } });
  });

  it("setPageIcon zapisuje `lucide:<nazwa>` i pusty tekst; odrzuca emoji, kolor i tekst dłuższy niż 64 znaki", async () => {
    for (const ikona of ["lucide:rocket", "lucide:book-open", ""]) {
      expect(await setPageIcon(STRONA, ikona)).toEqual({ ok: true });
      expect(tables.pages.update).toHaveBeenLastCalledWith({ icon: ikona });
    }
    tables.pages.update.mockClear();
    for (const zla of ["📚", "lucide:rocket:blue", "x".repeat(65)]) {
      expect((await setPageIcon(STRONA, zla)).ok).toBe(false);
    }
    expect(tables.pages.update).not.toHaveBeenCalled();
  });

  it("movePage woła move_page raz (ulubione + kolejność w jednej transakcji) i odświeża sidebar", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await movePage([BLOK, STRONA], STRONA, true)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("move_page", { p_ids: [BLOK, STRONA], p_page_id: STRONA, p_favorite: true });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("movePage odrzuca stronę spoza listy, zły id i nie-boolean; błąd bazy → BLAD_ZAPISU", async () => {
    expect((await movePage([BLOK], STRONA, true)).ok).toBe(false);
    expect((await movePage(["x"], "x", true)).ok).toBe(false);
    expect((await movePage([STRONA], STRONA, "tak" as unknown as boolean)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: null, error: { message: "x" } });
    expect(await movePage([STRONA], STRONA, false)).toEqual({ ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." });
  });

  it("setFavorite odrzuca nie-boolean", async () => {
    expect((await setFavorite(STRONA, "tak" as unknown as boolean)).ok).toBe(false);
    expect(tables.pages.update).not.toHaveBeenCalled();
  });

  it("saveTableSettings scala patch z istniejącymi ustawieniami", async () => {
    tables.page_blocks = fakeTable({
      single: { type: "table", content: { name: "T", settings: { sort: [], hidden_field_ids: ["x"] } } },
    });
    const w = await saveTableSettings(BLOK, {
      sort: [{ field_id: POLE_LICZBA, dir: "desc" }],
    });
    expect(w).toEqual({ ok: true });
    expect(tables.page_blocks.update).toHaveBeenCalledWith({
      content: {
        name: "T",
        settings: { sort: [{ field_id: POLE_LICZBA, dir: "desc" }], hidden_field_ids: ["x"] },
      },
    });
  });

  it("saveTableSettings z onlyIfMissing: gdy klucz views już jest, nic nie zapisuje i zwraca skipped", async () => {
    tables.page_blocks = fakeTable({
      single: { type: "table", content: { name: "T", settings: { views: [] } } },
    });
    const w = await saveTableSettings(BLOK, { views: [] }, { onlyIfMissing: "views" });
    expect(w).toEqual({ ok: true, skipped: true });
    expect(tables.page_blocks.update).not.toHaveBeenCalled();
  });

  it("saveTableSettings z onlyIfMissing: bez klucza views zapisuje normalnie", async () => {
    tables.page_blocks = fakeTable({
      single: { type: "table", content: { name: "T", settings: { sort: [] } } },
    });
    const w = await saveTableSettings(BLOK, { group_by: "g" }, { onlyIfMissing: "views" });
    expect(w).toEqual({ ok: true });
    expect(tables.page_blocks.update).toHaveBeenCalledWith({
      content: { name: "T", settings: { sort: [], group_by: "g" } },
    });
  });

  it("saveTableSettings przepuszcza column_widths i scala je z resztą ustawień", async () => {
    tables.page_blocks = fakeTable({
      single: { type: "table", content: { name: "T", settings: { sort: [] } } },
    });
    const w = await saveTableSettings(BLOK, { column_widths: { a: 80, b: 4000 } });
    expect(w).toEqual({ ok: true });
    expect(tables.page_blocks.update).toHaveBeenCalledWith({
      content: { name: "T", settings: { sort: [], column_widths: { a: 80, b: 4000 } } },
    });
  });

  it("saveTableSettings odrzuca szerokości kolumn poza 72–4000 i niecałkowite", async () => {
    tables.page_blocks = fakeTable({ single: { type: "table", content: { name: "T", settings: {} } } });
    for (const zla of [71, 4001, 100.5]) {
      const w = await saveTableSettings(BLOK, { column_widths: { a: zla } });
      expect(w.ok).toBe(false);
    }
    expect(tables.page_blocks.update).not.toHaveBeenCalled();
  });

  it("saveTableSettings: szerokość karty 179 odrzucona, 180 przechodzi", async () => {
    tables.page_blocks = fakeTable({ single: { type: "table", content: { name: "T", settings: {} } } });
    const karta = { label: "Razem", field_id: POLE_LICZBA, aggregation: "avg" as const };
    expect((await saveTableSettings(BLOK, { pinned_cards: [{ ...karta, width: 179 }] })).ok).toBe(false);
    expect(tables.page_blocks.update).not.toHaveBeenCalled();
    expect((await saveTableSettings(BLOK, { pinned_cards: [{ ...karta, width: 180 }] })).ok).toBe(true);
    expect(tables.page_blocks.update).toHaveBeenCalledTimes(1);
  });

  it("saveTableSettings odrzuca blok, który nie jest tabelą", async () => {
    tables.page_blocks = fakeTable({ single: { type: "text", content: {} } });
    const w = await saveTableSettings(BLOK, { sort: [] });
    expect(w.ok).toBe(false);
    expect(tables.page_blocks.update).not.toHaveBeenCalled();
  });
});

describe("loadTrash", () => {
  it("mapuje strony, wiersze, książki, kursy, projekty i zadania, bez dawnych stron Książek i Projektów", async () => {
    tables.pages = fakeTable({
      data: [
        {
          id: STRONA,
          title: "Stara",
          deleted_at: "2026-11-18T10:00:00Z",
          template_key: null,
        },
        { id: BLOK, title: "Książki", deleted_at: "2026-11-18T10:00:00Z", template_key: "books" },
        { id: WIERSZ, title: "Projekty", deleted_at: "2026-11-18T10:00:00Z", template_key: "projects" },
      ],
    });
    tables.projects = fakeTable({ data: [{ id: "p1", title: "rhytm v3", deleted_at: "2026-11-14T10:00:00Z", project_areas: { name: "Własne" } }] });
    tables.project_tasks = fakeTable({ data: [{ id: "z1", title: "Makiety", deleted_at: "2026-11-13T10:00:00Z", projects: { title: "Portfolio" } }] });
    tables.food_recipes = fakeTable({ data: [{ id: "r1", name: "Makaron z tuńczykiem", time_min: 20, servings: 2, deleted_at: "2026-11-12T10:00:00Z" }] });
    tables.food_products = fakeTable({ data: [{ id: "f1", name: "Ryż", unit: "g", kcal: 350.4, deleted_at: "2026-11-11T10:00:00Z" }] });
    tables.trips = fakeTable({ data: [{ id: "w1", title: "Gdańsk", start_date: "2026-09-04", end_date: "2026-09-06", deleted_at: "2026-11-10T10:00:00Z" }] });
    tables.trip_points = fakeTable({ data: [{ id: "u1", title: "Oceanarium", day: 2, deleted_at: "2026-11-09T10:00:00Z", trips: { title: "Lizbona" } }] });
    tables.trip_bookings = fakeTable({ data: [{ id: "r1", title: "Hostel", code: "", deleted_at: "2026-11-08T10:00:00Z", trips: { title: "Lizbona" } }] });
    tables.learn_books = fakeTable({
      data: [
        { id: "k1", title: "Mindset", author: "Carol Dweck", status: "drop", deleted_at: "2026-11-17T10:00:00Z" },
        { id: "k2", title: "Diuna", author: "", status: "now", deleted_at: "2026-11-16T10:00:00Z" },
      ],
    });
    tables.learn_courses = fakeTable({ data: [{ id: "c1", title: "Sieci", platform: "Udemy", deleted_at: "2026-11-15T10:00:00Z" }] });
    tables.page_rows = fakeTable({
      data: [
        {
          id: WIERSZ,
          values: { [POLE_TYTUL]: "Dune" },
          deleted_at: "2026-11-19T09:00:00Z",
          page_blocks: {
            pages: { title: "Strony WWW" },
            page_fields: [{ id: POLE_TYTUL, is_title: true, config: {} }],
          },
        },
        {
          id: STRONA,
          values: {},
          deleted_at: "2026-11-19T08:00:00Z",
          page_blocks: { pages: { title: "Strony WWW" }, page_fields: [{ id: POLE_TYTUL, is_title: true, config: {} }] },
        },
      ],
    });
    const w = await loadTrash();
    expect(w).toEqual({
      ok: true,
      pages: [{ id: STRONA, title: "Stara", deletedAt: "2026-11-18T10:00:00Z" }],
      rows: [
        { id: WIERSZ, title: "Dune", pageTitle: "Strony WWW", deletedAt: "2026-11-19T09:00:00Z" },
        { id: STRONA, title: "Bez tytułu", pageTitle: "Strony WWW", deletedAt: "2026-11-19T08:00:00Z" },
      ],
      learn: [
        { kind: "book", id: "k1", title: "Mindset", detail: "Książka · Carol Dweck · porzucona", deletedAt: "2026-11-17T10:00:00Z" },
        { kind: "book", id: "k2", title: "Diuna", detail: "Książka", deletedAt: "2026-11-16T10:00:00Z" },
        { kind: "course", id: "c1", title: "Sieci", detail: "Kurs · Udemy", deletedAt: "2026-11-15T10:00:00Z" },
      ],
      projects: [
        { kind: "project", id: "p1", title: "rhytm v3", detail: "Projekt · Własne", deletedAt: "2026-11-14T10:00:00Z" },
        { kind: "task", id: "z1", title: "Makiety", detail: "Zadanie w Portfolio", deletedAt: "2026-11-13T10:00:00Z" },
      ],
      travel: [
        { kind: "trip", id: "w1", title: "Gdańsk", detail: "Wyjazd · 4–06.09.2026", deletedAt: "2026-11-10T10:00:00Z" },
        { kind: "point", id: "u1", title: "Oceanarium", detail: "Punkt planu · Podróż · Lizbona, dzień 2", deletedAt: "2026-11-09T10:00:00Z" },
        { kind: "booking", id: "r1", title: "Hostel", detail: "Rezerwacja · Podróż · Lizbona", deletedAt: "2026-11-08T10:00:00Z" },
      ],
      food: [
        { kind: "recipe", id: "r1", title: "Makaron z tuńczykiem", detail: "Przepis · 20 min · 2 porcje", deletedAt: "2026-11-12T10:00:00Z" },
        { kind: "product", id: "f1", title: "Ryż", detail: "Produkt · 350 kcal na 100 g", deletedAt: "2026-11-11T10:00:00Z" },
      ],
    });
    // Wiersze dawnych stron odcina zapytanie (przed limitem 500); strony bez szablonu zostają
    expect(tables.page_rows.or).toHaveBeenCalledWith("template_key.is.null,template_key.not.in.(books,projects)", { referencedTable: "page_blocks.pages" });
    // Zadanie usunięte osobno czeka, aż jego projekt wyjdzie z Kosza
    expect(tables.project_tasks.is).toHaveBeenCalledWith("projects.deleted_at", null);
  });

  it("błąd odczytu Projektów, Podróży i Odżywiania idzie do logu, a reszta Kosza zostaje", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    tables.pages = fakeTable({ data: [{ id: STRONA, title: "Stara", deleted_at: "2026-11-18T10:00:00Z", template_key: null }] });
    for (const t of ["page_rows", "learn_books", "learn_courses"]) tables[t] = fakeTable({ data: [] });
    for (const t of ["projects", "project_tasks", "food_recipes", "food_products", "trips", "trip_points", "trip_bookings"]) tables[t] = fakeTable({ error: { message: "x" } });
    expect(await loadTrash()).toMatchObject({ ok: true, pages: [{ id: STRONA }], projects: [], travel: [], food: [] });
    expect(log).toHaveBeenCalledTimes(7);
    log.mockRestore();
  });
});

// ---------- Sekret (sejf) ----------

describe("pole Sekret", () => {
  const POLE_SEKRET = "a3000000-0000-4000-8000-000000000009";
  const polaZSekretem = [
    ...pola,
    { id: POLE_SEKRET, name: "Hasło", type: "secret", config: {}, position: 2, is_title: false },
  ];
  const SEKRET = { v: 1 as const, g: 2, iv: "A".repeat(16), ct: "A".repeat(24) };
  const NIEZALOGOWANY = "Nie zapisano. Sejf musi być odblokowany.";
  const INNA_KARTA = "Sejf zmienił się w innej karcie. Odblokuj go ponownie.";

  beforeEach(() => {
    tables.page_fields = fakeTable({ data: polaZSekretem });
    tables.vaults = fakeTable({ single: { status: "active", generation: 2 } });
  });

  it("updateRow odrzuca string w polu secret", async () => {
    const w = await updateRow(WIERSZ, { [POLE_SEKRET]: "tajne-haslo" });
    expect(w).toEqual({ ok: false, message: NIEZALOGOWANY });
    expect(tables.page_rows.update).not.toHaveBeenCalled();
  });

  it("updateRow odrzuca SecretValue z g różnym od vaults.generation", async () => {
    const w = await updateRow(WIERSZ, { [POLE_SEKRET]: { ...SEKRET, g: 1 } });
    expect(w).toEqual({ ok: false, message: INNA_KARTA, code: "stale_generation" });
    expect(tables.page_rows.update).not.toHaveBeenCalled();
  });

  it("updateRow odrzuca SecretValue, gdy sejf nie jest aktywny", async () => {
    tables.vaults = fakeTable({ single: null });
    const w = await updateRow(WIERSZ, { [POLE_SEKRET]: SEKRET });
    expect(w).toEqual({ ok: false, message: NIEZALOGOWANY });
    expect(tables.page_rows.update).not.toHaveBeenCalled();
  });

  it("updateRow: wiersz sejfu ze statusem reset — złe g to „innej karcie”, zgodne g to „odblokowany”", async () => {
    tables.vaults = fakeTable({ single: { status: "reset", generation: 3 } });
    expect(await updateRow(WIERSZ, { [POLE_SEKRET]: { ...SEKRET, g: 2 } })).toEqual({ ok: false, message: INNA_KARTA, code: "stale_generation" });
    expect(await updateRow(WIERSZ, { [POLE_SEKRET]: { ...SEKRET, g: 3 } })).toEqual({ ok: false, message: NIEZALOGOWANY });
    expect(tables.page_rows.update).not.toHaveBeenCalled();
  });

  it("addRow: wiersz sejfu ze statusem reset — złe g to „innej karcie”, zgodne g to „odblokowany”", async () => {
    tables.vaults = fakeTable({ single: { status: "reset", generation: 3 } });
    expect(await addRow(BLOK, { [POLE_SEKRET]: { ...SEKRET, g: 2 } })).toEqual({ ok: false, message: INNA_KARTA, code: "stale_generation" });
    expect(await addRow(BLOK, { [POLE_SEKRET]: { ...SEKRET, g: 3 } })).toEqual({ ok: false, message: NIEZALOGOWANY });
    expect(tables.page_rows.insert).not.toHaveBeenCalled();
  });

  it("updateRow przyjmuje null i SecretValue z aktualnym g", async () => {
    expect(await updateRow(WIERSZ, { [POLE_SEKRET]: SEKRET })).toEqual({ ok: true });
    expect(tables.page_rows.update).toHaveBeenLastCalledWith({
      values: { [POLE_TYTUL]: "Dune", [POLE_SEKRET]: SEKRET },
    });
    // null nie wymaga nawet odczytu sejfu
    tables.vaults = fakeTable({ single: null });
    expect(await updateRow(WIERSZ, { [POLE_SEKRET]: null })).toEqual({ ok: true });
    expect(tables.page_rows.update).toHaveBeenLastCalledWith({
      values: { [POLE_TYTUL]: "Dune", [POLE_SEKRET]: null },
    });
  });

  it("addRow — to samo dla secret", async () => {
    tables.page_rows = fakeTable({ single: { id: WIERSZ, values: {}, position: 0, deleted_at: null } });
    expect(await addRow(BLOK, { [POLE_SEKRET]: "tajne" })).toEqual({ ok: false, message: NIEZALOGOWANY });
    expect(await addRow(BLOK, { [POLE_SEKRET]: { ...SEKRET, g: 9 } })).toEqual({ ok: false, message: INNA_KARTA, code: "stale_generation" });
    expect(tables.page_rows.insert).not.toHaveBeenCalled();

    expect((await addRow(BLOK, { [POLE_SEKRET]: SEKRET })).ok).toBe(true);
    expect(tables.page_rows.insert).toHaveBeenLastCalledWith(
      expect.objectContaining({ values: { [POLE_TYTUL]: "Bez nazwy", [POLE_SEKRET]: SEKRET } }),
    );
    expect((await addRow(BLOK, { [POLE_SEKRET]: null })).ok).toBe(true);
  });

  it("addRow odrzuca SecretValue, gdy nie ma wiersza vaults", async () => {
    tables.vaults = fakeTable({ single: null });
    expect(await addRow(BLOK, { [POLE_SEKRET]: SEKRET })).toEqual({ ok: false, message: NIEZALOGOWANY });
    expect(tables.page_rows.insert).not.toHaveBeenCalled();
  });

  it("bez wiersza vaults za długie ct to dalej „Sejf musi być odblokowany” (updateRow i addRow)", async () => {
    tables.vaults = fakeTable({ single: null });
    const zaDlugi = { ...SEKRET, ct: "A".repeat(8196) };
    expect(await updateRow(WIERSZ, { [POLE_SEKRET]: zaDlugi })).toEqual({ ok: false, message: NIEZALOGOWANY });
    expect(await addRow(BLOK, { [POLE_SEKRET]: zaDlugi })).toEqual({ ok: false, message: NIEZALOGOWANY });
    expect(tables.page_rows.update).not.toHaveBeenCalled();
    expect(tables.page_rows.insert).not.toHaveBeenCalled();
  });

  it("updateRow i addRow odrzucają ct dłuższe niż 8192 znaki osobnym komunikatem; zapisują bez dodatkowych kluczy", async () => {
    const zaDlugi = { ...SEKRET, ct: "A".repeat(8196) };
    const ZA_DLUGI = "Nie zapisano. Tekst jest za długi.";
    expect(await updateRow(WIERSZ, { [POLE_SEKRET]: zaDlugi })).toEqual({ ok: false, message: ZA_DLUGI });
    expect(await addRow(BLOK, { [POLE_SEKRET]: zaDlugi })).toEqual({ ok: false, message: ZA_DLUGI });
    expect(tables.page_rows.update).not.toHaveBeenCalled();
    expect(tables.page_rows.insert).not.toHaveBeenCalled();
    // Dokładnie 8192 znaki przechodzą; dodatkowe klucze nie trafiają do bazy
    const graniczny = { ...SEKRET, ct: "A".repeat(8192) };
    expect(await updateRow(WIERSZ, { [POLE_SEKRET]: { ...graniczny, jawne: "x" } })).toEqual({ ok: true });
    expect(tables.page_rows.update).toHaveBeenLastCalledWith({
      values: { [POLE_TYTUL]: "Dune", [POLE_SEKRET]: graniczny },
    });
  });

  it("changeFieldType number → recurring z wartością obiektową przechodzi walidację", async () => {
    tables.page_fields = fakeTable({ single: { is_title: false, type: "number" } });
    rpc.mockResolvedValue({ data: null, error: null });
    const wartosci = { [WIERSZ]: { amount: 43, cycle: "month" as const }, [STRONA]: null };
    const w = await changeFieldType(POLE_LICZBA, "recurring", { default_cycle: "month" }, wartosci);
    expect(w).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("change_field_type", {
      p_field_id: POLE_LICZBA,
      p_type: "recurring",
      p_config: { default_cycle: "month" },
      p_values: wartosci,
    });
  });

  it("changeFieldType odrzuca obiekt o złym cyklu", async () => {
    tables.page_fields = fakeTable({ single: { is_title: false, type: "number" } });
    const w = await changeFieldType(POLE_LICZBA, "recurring", {}, { [WIERSZ]: { amount: 1, cycle: "week" } as never });
    expect(w.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("changeFieldType z i na secret zwraca błąd", async () => {
    // Na secret
    tables.page_fields = fakeTable({ single: { is_title: false, type: "text" } });
    expect(await changeFieldType(POLE_LICZBA, "secret", {}, {})).toEqual({
      ok: false,
      message: "Nie można zmienić typu pola Sekret.",
    });
    // Z secret
    tables.page_fields = fakeTable({ single: { is_title: false, type: "secret" } });
    expect(await changeFieldType(POLE_SEKRET, "text", {}, {})).toEqual({
      ok: false,
      message: "Nie można zmienić typu pola Sekret.",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("addField secret zawsze zwraca błąd bez zapytań (Sekret istnieje tylko w module Hasła)", async () => {
    const w = await addField(BLOK, { name: "Hasło", type: "secret", config: {} });
    expect(w).toEqual({ ok: false, message: "Pole Sekret jest dostępne tylko na stronie Hasła." });
    expect(tables.page_fields.insert).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalledWith("page_blocks");
  });
;
});

describe("akcje na wielu wierszach", () => {
  const ZA_DUZO = Array.from({ length: 501 }, (_, i) => `a4000000-0000-4000-8000-${String(i).padStart(12, "0")}`);

  it("deleteRows ustawia deleted_at dla id użytkownika, restoreRows je zeruje", async () => {
    expect(await deleteRows([WIERSZ])).toEqual({ ok: true });
    expect(tables.page_rows.update).toHaveBeenCalledWith({ deleted_at: "2026-11-19T10:00:00.000Z" });
    expect(tables.page_rows.in).toHaveBeenCalledWith("id", [WIERSZ]);
    expect(tables.page_rows.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(await restoreRows([WIERSZ])).toEqual({ ok: true });
    expect(tables.page_rows.update).toHaveBeenLastCalledWith({ deleted_at: null });
  });

  it("więcej niż 500 id, puste i złe id to błąd bez zapytań", async () => {
    expect((await deleteRows(ZA_DUZO)).ok).toBe(false);
    expect((await restoreRows(ZA_DUZO)).ok).toBe(false);
    expect((await duplicateRows(ZA_DUZO)).ok).toBe(false);
    expect((await setRowsValue(ZA_DUZO, POLE_LICZBA, 1)).ok).toBe(false);
    expect((await deleteRows([])).ok).toBe(false);
    expect((await deleteRows(["zle"])).ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("duplicateRows kopiuje wartości na koniec bloku (pozycje liczy serwer), tytuł z dopiskiem „ (kopia)”", async () => {
    const zrodlowe = [
      { id: WIERSZ, block_id: BLOK, values: { [POLE_TYTUL]: "Dune" }, position: 2, deleted_at: null },
    ];
    tables.page_rows = fakeTable({ data: zrodlowe, single: { position: 7 } });
    tables.page_blocks = fakeTable({ data: [{ id: BLOK }] });
    tables.page_fields = fakeTable({ data: [{ id: POLE_TYTUL, block_id: BLOK, is_title: true }] });
    const w = await duplicateRows([WIERSZ]);
    expect(tables.page_blocks.is).toHaveBeenCalledWith("deleted_at", null);
    expect(tables.page_blocks.is).toHaveBeenCalledWith("pages.deleted_at", null);
    expect(tables.page_rows.insert).toHaveBeenCalledWith([
      { block_id: BLOK, user_id: "u1", values: { [POLE_TYTUL]: "Dune (kopia)" }, position: 8 },
    ]);
    expect(tables.page_fields.eq).toHaveBeenCalledWith("is_title", true);
    expect(w).toEqual({
      ok: true,
      rows: [{ id: WIERSZ, values: { [POLE_TYTUL]: "Dune" }, position: 2 }],
    });
  });

  it("duplicateRows: pusty tytuł zostaje pusty (bez samego „ (kopia)”), inne pola bez zmian", async () => {
    tables.page_rows = fakeTable({
      data: [{ id: WIERSZ, block_id: BLOK, values: { [POLE_TYTUL]: "  ", [POLE_LICZBA]: 3 }, position: 2, deleted_at: null }],
      single: { position: 7 },
    });
    tables.page_blocks = fakeTable({ data: [{ id: BLOK }] });
    tables.page_fields = fakeTable({ data: [{ id: POLE_TYTUL, block_id: BLOK, is_title: true }] });
    await duplicateRows([WIERSZ]);
    expect(tables.page_rows.insert).toHaveBeenCalledWith([
      { block_id: BLOK, user_id: "u1", values: { [POLE_TYTUL]: "  ", [POLE_LICZBA]: 3 }, position: 8 },
    ]);
  });

  it("duplicateRows odmawia, gdy blok lub jego strona jest w koszu", async () => {
    tables.page_rows = fakeTable({
      data: [{ id: WIERSZ, block_id: BLOK, values: {}, position: 2, deleted_at: null }],
      single: { position: 7 },
    });
    tables.page_blocks = fakeTable({ data: [] });
    expect(await duplicateRows([WIERSZ])).toEqual({ ok: false, message: "Nie znaleziono bloku." });
    expect(tables.page_rows.insert).not.toHaveBeenCalled();
  });

  it("setRowsValue normalizuje wartość i zmienia tylko to pole", async () => {
    tables.page_fields = fakeTable({
      single: { id: POLE_LICZBA, block_id: BLOK, name: "Cena", type: "number", config: {}, position: 1, is_title: false },
    });
    tables.page_rows = fakeTable({
      data: [{ id: WIERSZ, values: { [POLE_TYTUL]: "Dune", [POLE_LICZBA]: 1 } }],
    });
    expect(await setRowsValue([WIERSZ], POLE_LICZBA, "43,5")).toEqual({ ok: true });
    expect(tables.page_rows.update).toHaveBeenCalledWith({
      values: { [POLE_TYTUL]: "Dune", [POLE_LICZBA]: 43.5 },
    });
  });

  it("setRowsValue odrzuca pole Sekret i wiersze spoza bloku pola", async () => {
    tables.page_fields = fakeTable({
      single: { id: POLE_LICZBA, block_id: BLOK, name: "Hasło", type: "secret", config: {}, position: 1, is_title: false },
    });
    expect((await setRowsValue([WIERSZ], POLE_LICZBA, "x")).ok).toBe(false);
    tables.page_fields = fakeTable({
      single: { id: POLE_LICZBA, block_id: BLOK, name: "Cena", type: "number", config: {}, position: 1, is_title: false },
    });
    tables.page_rows = fakeTable({ data: [] });
    expect((await setRowsValue([WIERSZ], POLE_LICZBA, 1)).ok).toBe(false);
    expect(tables.page_rows.update).not.toHaveBeenCalled();
  });
});

describe("importCsvRows", () => {
  const NOWE_POLE = "a3000000-0000-4000-8000-000000000009";
  beforeEach(() => {
    tables.page_blocks = fakeTable({ single: { type: "table", page_id: STRONA, content: {} } });
    tables.pages = fakeTable({ single: { is_system: false } });
    tables.page_rows = fakeTable({ data: [], single: { position: 4 } });
  });

  it("odmawia dla bloku strony systemowej (Hasła)", async () => {
    tables.pages = fakeTable({ single: { is_system: true, template_key: "passwords" } });
    const w = await importCsvRows(BLOK, [], [{ [POLE_TYTUL]: "x" }]);
    expect(w.ok).toBe(false);
    expect(tables.page_rows.insert).not.toHaveBeenCalled();
    expect(tables.page_fields.insert).not.toHaveBeenCalled();
  });

  it("import do subskrypcji: najpierw zaległe odnowienia, a nieudany zapis przerywa import", async () => {
    tables.pages = fakeTable({ single: { is_system: true, template_key: "subscriptions" } });
    tables.profiles = fakeTable({ single: { timezone: "Europe/Warsaw" } });
    tables.page_fields = fakeTable({ data: pola });
    syncRenewals.mockResolvedValue({ ok: false });
    expect((await importCsvRows(BLOK, [], [{ [POLE_TYTUL]: "Netflix" }])).ok).toBe(false);
    expect(tables.page_rows.insert).not.toHaveBeenCalled();

    syncRenewals.mockResolvedValue({ ok: true });
    expect((await importCsvRows(BLOK, [], [{ [POLE_TYTUL]: "Netflix" }])).ok).toBe(true);
    expect(syncRenewals.mock.invocationCallOrder[1]).toBeLessThan(tables.page_rows.insert.mock.invocationCallOrder[0]);
    expect(revalidatePath).toHaveBeenCalledWith("/pieniadze");
  });

  it("odmawia, gdy blok lub strona jest w koszu", async () => {
    tables.page_blocks = fakeTable({ single: null });
    expect(await importCsvRows(BLOK, [], [{}])).toEqual({ ok: false, message: "Nie znaleziono bloku." });
    expect(tables.page_blocks.is).toHaveBeenCalledWith("deleted_at", null);
    tables.page_blocks = fakeTable({ single: { type: "table", page_id: STRONA, content: {} } });
    tables.pages = fakeTable({ single: null });
    expect(await importCsvRows(BLOK, [], [{}])).toEqual({ ok: false, message: "Nie znaleziono strony." });
    expect(tables.pages.is).toHaveBeenCalledWith("deleted_at", null);
    expect(tables.page_rows.insert).not.toHaveBeenCalled();
  });

  it("odrzuca nowe opcje z kolorem spoza hex", async () => {
    const w = await importCsvRows(BLOK, [], [{}], { x: [{ id: "o", label: "A", color: "red" }] });
    expect(w.ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("błąd drugiej paczki wierszy: sprząta wiersze, nowe pola i przywraca opcje", async () => {
    const POLE_WYBOR = "a3000000-0000-4000-8000-000000000007";
    const NOWE = "a3000000-0000-4000-8000-000000000009";
    const stary = { options: [{ id: "o1", label: "A", color: "#000" }] };
    tables.page_fields = fakeTable({
      data: [
        pola[0],
        { id: POLE_WYBOR, name: "Status", type: "status", config: stary, position: 1, is_title: false },
      ],
      single: { id: NOWE, name: "Uwagi", type: "text", config: {}, position: 2, is_title: false },
    });
    const udane = { select: vi.fn(() => Promise.resolve({ data: [{ id: "r1" }, { id: "r2" }], error: null })) };
    const nieudane = { select: vi.fn(() => Promise.resolve({ data: null, error: { message: "x" } })) };
    tables.page_rows.insert.mockReturnValueOnce(udane).mockReturnValueOnce(nieudane);
    const w = await importCsvRows(
      BLOK,
      [{ name: "Uwagi", type: "text" }],
      Array.from({ length: 501 }, () => ({ [POLE_TYTUL]: "x" })),
      { [POLE_WYBOR]: [{ id: "o2", label: "B", color: "#15803d" }] },
    );
    expect(w).toEqual({ ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." });
    expect(tables.page_rows.delete).toHaveBeenCalled();
    expect(tables.page_rows.in).toHaveBeenCalledWith("id", ["r1", "r2"]);
    expect(tables.page_fields.delete).toHaveBeenCalled();
    expect(tables.page_fields.in).toHaveBeenCalledWith("id", [NOWE]);
    expect(tables.page_fields.update).toHaveBeenLastCalledWith({ config: stary });
    expect(tables.page_rows.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(tables.page_fields.eq).toHaveBeenCalledWith("user_id", "u1");
  });

  it("kolumny bez mapowania dostają wartości domyślne pola (checkbox, wybór), zmapowane puste nie", async () => {
    const POLE_AKTYWNA = "a3000000-0000-4000-8000-0000000000a1";
    const POLE_KAT = "a3000000-0000-4000-8000-0000000000a2";
    const POLE_KAT2 = "a3000000-0000-4000-8000-0000000000a3";
    tables.page_fields = fakeTable({
      data: [
        pola[0],
        { id: POLE_AKTYWNA, name: "Aktywna", type: "checkbox", config: { default_checked: true }, position: 1, is_title: false },
        {
          id: POLE_KAT,
          name: "Kategoria",
          type: "select",
          config: { options: [{ id: "o1", label: "A", color: "#000000" }], default_option: "o1" },
          position: 2,
          is_title: false,
        },
        {
          id: POLE_KAT2,
          name: "Inna",
          type: "select",
          config: { options: [{ id: "o1", label: "A", color: "#000000" }], default_option: "nie-ma" },
          position: 3,
          is_title: false,
        },
      ],
    });
    const w = await importCsvRows(BLOK, [], [{ [POLE_TYTUL]: "Netflix" }, { [POLE_TYTUL]: "HBO", [POLE_AKTYWNA]: false, [POLE_KAT]: null }]);
    expect(w.ok).toBe(true);
    const wstawione = tables.page_rows.insert.mock.calls[0][0];
    expect(wstawione[0].values).toEqual({ [POLE_TYTUL]: "Netflix", [POLE_AKTYWNA]: true, [POLE_KAT]: "o1" });
    expect(wstawione[1].values).toEqual({ [POLE_TYTUL]: "HBO", [POLE_AKTYWNA]: false });
  });

  it("odmawia dla więcej niż 5000 wierszy", async () => {
    const w = await importCsvRows(BLOK, [], Array.from({ length: 5001 }, () => ({})));
    expect(w.ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("nie przyjmuje nowego pola Sekret", async () => {
    const w = await importCsvRows(BLOK, [{ name: "H", type: "secret" }], []);
    expect(w.ok).toBe(false);
  });

  it("dodaje nowe pola na końcu, potem wiersze z pozycją po ostatnim; wartości przez normalizeValue", async () => {
    tables.page_fields = fakeTable({
      data: pola,
      single: { id: NOWE_POLE, name: "Uwagi", type: "text", config: {}, position: 2, is_title: false },
    });
    const w = await importCsvRows(
      BLOK,
      [{ name: "Uwagi", type: "text" }],
      [
        { [POLE_TYTUL]: "Dune", [POLE_LICZBA]: "tekst", "new:0": "hej", obce: "x" },
        { [POLE_LICZBA]: 5 },
      ],
    );
    expect(w).toEqual({ ok: true, fieldIds: [NOWE_POLE], count: 2 });
    expect(tables.page_fields.insert).toHaveBeenCalledWith(
      expect.objectContaining({ block_id: BLOK, user_id: "u1", name: "Uwagi", type: "text", position: 2, is_title: false }),
    );
    const wstawione = tables.page_rows.insert.mock.calls[0][0];
    expect(wstawione).toHaveLength(2);
    expect(wstawione[0]).toMatchObject({ block_id: BLOK, user_id: "u1", position: 5 });
    expect(wstawione[0].values).toEqual({ [POLE_TYTUL]: "Dune", [NOWE_POLE]: "hej" });
    // pusty tytuł dostaje etykietę pola
    expect(wstawione[1]).toMatchObject({ position: 6, values: { [POLE_TYTUL]: "Bez nazwy", [POLE_LICZBA]: 5 } });
  });

  it("nowe opcje rozszerzają config pola wyboru, a wartość spoza opcji jest odrzucana", async () => {
    const POLE_WYBOR = "a3000000-0000-4000-8000-000000000007";
    tables.page_fields = fakeTable({
      data: [
        pola[0],
        { id: POLE_WYBOR, name: "Status", type: "status", config: { options: [{ id: "o1", label: "A", color: "#000" }] }, position: 1, is_title: false },
      ],
    });
    const w = await importCsvRows(
      BLOK,
      [],
      [{ [POLE_WYBOR]: "o2" }, { [POLE_WYBOR]: "zly" }],
      { [POLE_WYBOR]: [{ id: "o2", label: "B", color: "#15803d" }] },
    );
    expect(w).toEqual({ ok: true, fieldIds: [], count: 2 });
    expect(tables.page_fields.update).toHaveBeenCalledWith({
      config: { options: [{ id: "o1", label: "A", color: "#000" }, { id: "o2", label: "B", color: "#15803d" }] },
    });
    const wstawione = tables.page_rows.insert.mock.calls[0][0];
    expect(wstawione[0].values[POLE_WYBOR]).toBe("o2");
    expect(wstawione[1].values[POLE_WYBOR]).toBeUndefined();
  });

  it("nie zapisuje wartości pól secret", async () => {
    const POLE_S = "a3000000-0000-4000-8000-000000000008";
    tables.page_fields = fakeTable({
      data: [pola[0], { id: POLE_S, name: "Hasło", type: "secret", config: {}, position: 1, is_title: false }],
    });
    await importCsvRows(BLOK, [], [{ [POLE_TYTUL]: "x", [POLE_S]: { v: 1, g: 1, iv: "a", ct: "b" } }]);
    const wstawione = tables.page_rows.insert.mock.calls[0][0];
    expect(wstawione[0].values).toEqual({ [POLE_TYTUL]: "x" });
  });
});
