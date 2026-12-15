import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { akcje, toast, refresh } = vi.hoisted(() => ({
  akcje: Object.fromEntries(
    [
      "addColumn", "addOption", "copyRows", "deleteColumn", "deletePageRows", "importRows", "insertRow", "purgePageRows", "reorderFields", "restoreColumn", "restorePageRows",
      "saveColumn", "saveRowBody", "saveTableSettings", "setRowValues", "updatePage",
    ].map((n) => [n, vi.fn()]),
  ) as Record<string, ReturnType<typeof vi.fn>>,
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => akcje);

import { draftOf, emptyDraft, importPlan, visibleTree, type RowBlock } from "./page-model";
import { suggestMapping } from "./csv";
import { filmy, zakupy } from "./test-data";
import { usePageStore } from "./use-page-store";
import { ROW_COUNT_EVENT } from "./rows-label";

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn(async () => new Response()));
  for (const a of Object.values(akcje)) a.mockResolvedValue({ ok: true });
  akcje.saveRowBody.mockImplementation(async (_id, _b, wersja: number) => ({ ok: true, version: wersja + 1 }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const start = (dane = zakupy()) => renderHook(({ d }) => usePageStore(d), { initialProps: { d: dane } });
type Ekran = ReturnType<typeof start>;
const wiersz = (e: Ekran, id: string) => e.result.current.rows.find((r) => r.id === id);
const spokoj = () => act(async () => void (await vi.advanceTimersByTimeAsync(700)));
const cofnij = () => act(async () => toast.mock.calls.at(-1)![1].action.onClick());
const tresc = (v: string): RowBlock[] => [{ id: "k1", t: "text", v }];

function wstrzymaj(akcja: ReturnType<typeof vi.fn>, wynik: unknown = { ok: true }) {
  const zwolnij: (() => void)[] = [];
  akcja.mockImplementation(() => new Promise((ok) => zwolnij.push(() => ok(wynik))));
  return zwolnij;
}

it("komórka i treść tego samego wiersza zapisują się osobno i obie zostają (Review Focus 1)", async () => {
  const e = start();
  await act(async () => {
    e.result.current.setBody("a1", tresc("nowa"));
    void e.result.current.setCell("a1", "price", 10000);
    void e.result.current.setCell("a1", "desc", "Meble");
  });
  await spokoj();
  expect(akcje.setRowValues.mock.calls.map((c) => c[1])).toEqual([{ a1: { price: 10000 } }, { a1: { desc: "Meble" } }]);
  expect(akcje.saveRowBody).toHaveBeenCalledWith("a1", tresc("nowa"), 0);
  expect(wiersz(e, "a1")).toMatchObject({ values: { price: 10000, desc: "Meble" }, body: tresc("nowa"), bodyVersion: 1 });
});

it("drugi zapis treści idzie z wersją z pierwszego", async () => {
  const e = start();
  for (const t of ["a", "ab"]) {
    act(() => {
      e.result.current.setBody("a1", tresc(t));
      e.result.current.flushBody();
    });
  }
  await spokoj();
  expect(akcje.saveRowBody.mock.calls.map((c) => c[2])).toEqual([0, 1]);
});

it("nieudany zapis cofa tylko swoją zmianę", async () => {
  const zwolnij = wstrzymaj(akcje.setRowValues, { ok: false, message: "Nie udało się." });
  const e = start();
  await act(async () => {
    void e.result.current.setCell("c", "desc", "x");
    void e.result.current.moveField("saved", 0);
  });
  expect(wiersz(e, "c")!.values.desc).toBe("x");
  await act(async () => zwolnij[0]());
  expect(wiersz(e, "c")!.values.desc).toBe("Używany, z jednym obiektywem");
  expect(e.result.current.fields[0].id).toBe("saved");
  expect(toast.error.mock.calls[0][0]).toBe("Nie udało się.");
});

it("nowe dane z serwera nie gubią zmian z kolejki ani tych potwierdzonych przed chwilą", async () => {
  const e = start();
  await act(async () => void e.result.current.setCell("c", "price", 1));
  const zwolnij = wstrzymaj(akcje.setRowValues);
  await act(async () => void e.result.current.setCell("d", "price", 2));
  act(() => e.result.current.setBody("e", tresc("piszę")));
  // Serwer czytał bazę przed oboma zapisami
  const swieze = zakupy();
  swieze.page = { ...swieze.page, title: "Nowa nazwa" };
  e.rerender({ d: swieze });
  expect([wiersz(e, "c")!.values.price, wiersz(e, "d")!.values.price, wiersz(e, "e")!.body]).toEqual([1, 2, tresc("piszę")]);
  expect(e.result.current.page.title).toBe("Nowa nazwa");
  await act(async () => zwolnij[0]());
});

it("nowy wiersz ma od razu id, więc podwiersz, komórka i treść idą zaraz po nim", async () => {
  const e = start();
  let id = "";
  await act(async () => {
    const w = e.result.current.addRow(" Dywan ");
    if (w.ok) id = w.id;
    e.result.current.addRow("Mały", id);
    void e.result.current.setCell(id, "price", 5);
    e.result.current.setBody(id, tresc("opis"));
  });
  await spokoj();
  expect(akcje.insertRow.mock.calls.map((c) => [c[1].id === id, c[1].parentId, c[1].values])).toEqual([
    [true, null, { name: "Dywan", st: "st-kupione" }],
    [false, id, { name: "Mały", st: "st-kupione" }],
  ]);
  expect(akcje.saveRowBody).toHaveBeenCalledWith(id, tresc("opis"), 0);
  expect(e.result.current.addRow("dywan")).toEqual({ ok: false, message: "Taki wiersz już jest." });
  expect(e.result.current.rows.at(-1)!.parentId).toBe(id);
});

it("wyjście ze strony w trakcie pisania zapisuje ostatnie znaki (Review Focus 5)", async () => {
  const e = start();
  act(() => e.result.current.setBody("a1", tresc("ostatnie znaki")));
  e.unmount();
  await spokoj();
  expect(akcje.saveRowBody).toHaveBeenCalledWith("a1", tresc("ostatnie znaki"), 0);
  expect(akcje.saveRowBody).toHaveBeenCalledTimes(1);
});

it("ukrycie karty też zapisuje", async () => {
  const e = start();
  act(() => e.result.current.setBody("a1", tresc("x")));
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
  expect(akcje.saveRowBody).toHaveBeenCalledTimes(1);
  vi.restoreAllMocks();
});

it("treść zmieniona w innej karcie: zapis jest odrzucony, a tekst zostaje na ekranie", async () => {
  akcje.saveRowBody.mockImplementation(async (_id, _b, wersja: number) => (wersja === 3 ? { ok: true, version: 4 } : { ok: false, message: "Ta treść zmieniła się w innej karcie.", code: "conflict" }));
  const e = start();
  act(() => e.result.current.setBody("a1", tresc("moje")));
  await spokoj();
  expect(wiersz(e, "a1")!.body).toEqual(tresc("moje"));
  // Odświeżenie danych w tle nie może zamienić konfliktu w ciche nadpisanie
  const swieze = zakupy();
  Object.assign(swieze.blocks[0].rows.find((r) => r.id === "a1")!, { bodyVersion: 3, body: tresc("cudze") });
  e.rerender({ d: swieze });
  act(() => e.result.current.setBody("a1", tresc("moje 2")));
  await spokoj();
  expect(akcje.saveRowBody.mock.calls.map((c) => c[2])).toEqual([0, 0]);
  expect(toast.error).toHaveBeenCalledTimes(2);
});

it("usunięcie zabiera podwiersze, a „Cofnij” oddaje je z treścią", async () => {
  const e = start();
  await act(async () => void e.result.current.deleteRows(["a", "a2"]));
  expect(e.result.current.rows.some((r) => r.id.startsWith("a"))).toBe(false);
  expect(akcje.deletePageRows).toHaveBeenCalledWith(["a"]);
  expect(toast.mock.calls[0][0]).toBe("Usunięto „Remont mieszkania” i 4 podwiersze, jest w Koszu");
  await cofnij();
  expect(akcje.restorePageRows).toHaveBeenCalledWith(["a"]);
  expect(e.result.current.rows).toEqual(zakupy().blocks[0].rows);
});

it("zmiana typu i usunięcie kolumny po „Cofnij” oddają wartości, też w podwierszach, miejsce i filtr (Review Focus 2)", async () => {
  const undo = { field: {}, values: { a1: 9800, wKoszu: 7 }, settings: null };
  akcje.saveColumn.mockResolvedValue({ ok: true, undo });
  akcje.deleteColumn.mockResolvedValue({ ok: true, undo });
  const e = start();
  act(() => e.result.current.setSettings({ filters: [{ field_id: "price", op: "gte", value: 1 }], hidden_field_ids: ["price"] }));
  await spokoj();
  const przed = e.result.current;
  const cena = przed.fields.find((f) => f.id === "price")!;

  await act(async () => void e.result.current.saveField("price", { ...draftOf(cena), name: "Kiedy", type: "date" }));
  expect(wiersz(e, "a1")!.values.price).toBeUndefined();
  expect(e.result.current.settings.filters).toEqual([]);
  await cofnij();
  expect(akcje.restoreColumn).toHaveBeenLastCalledWith("blok-zakupy", undo);
  expect([e.result.current.fields, e.result.current.rows, e.result.current.settings]).toEqual([przed.fields, przed.rows, przed.settings]);

  await act(async () => void e.result.current.deleteField("price"));
  expect(toast.mock.calls.at(-1)![0]).toBe("Usunięto kolumnę „Cena”");
  expect(e.result.current.settings).toMatchObject({ filters: [], hidden_field_ids: [] });
  await cofnij();
  expect([e.result.current.fields, e.result.current.rows, e.result.current.settings]).toEqual([przed.fields, przed.rows, przed.settings]);
  await act(async () => void expect(await e.result.current.deleteField("name")).toBe(false));
});

it("zmiana wielu wierszy cofa tylko to, czego nikt potem nie zmienił", async () => {
  const e = start();
  await act(async () => void e.result.current.setCells(["c", "d"], "st", "st-kupione", "Status „Kupione” · 2 wiersze"));
  await act(async () => void e.result.current.setCell("d", "st", "st-pomysł"));
  await cofnij();
  expect([wiersz(e, "c")!.values.st, wiersz(e, "d")!.values.st]).toEqual(["st-pomysł", "st-pomysł"]);
  expect(akcje.setRowValues).toHaveBeenLastCalledWith("blok-zakupy", { c: { st: "st-pomysł" } });
});

it("kopia staje pod oryginałem, z podwierszami i dopiskiem", async () => {
  const e = start();
  await act(async () => void e.result.current.duplicate(["b", "b1", "c"]));
  const { fields, rows } = e.result.current;
  const t = visibleTree(fields, rows, { query: "", filters: [], sort: [], expanded: new Set(), today: "2026-11-17" });
  expect(t.nodes.map((n) => [n.row.values.name, n.children.length])).toEqual([
    ["Remont mieszkania", 4], ["Stanowisko do pracy", 3], ["Stanowisko do pracy (kopia)", 3], ["Aparat", 0], ["Aparat (kopia)", 0], ["Rower gravel", 0], ["Zegarek do biegania", 0],
  ]);
  expect(toast.mock.calls[0][0]).toBe("Zduplikowano 5 wierszy");
  await cofnij();
  expect(akcje.purgePageRows.mock.calls[0][1]).toHaveLength(5);
});

it("nowa kolumna Status daje wszystkim pierwszą opcję, a kolejny komunikat chowa poprzedni", async () => {
  const e = start();
  const options = [{ id: "o1", label: "Do zrobienia", color: "#3f7350" }];
  await act(async () => void e.result.current.addField({ ...emptyDraft(), name: "Etap", type: "status", options }));
  const pole = e.result.current.fields.at(-1)!;
  expect(e.result.current.rows.every((r) => r.values[pole.id] === "o1")).toBe(true);
  expect(toast.mock.calls[0][0]).toBe("Dodano kolumnę „Etap” (status)"); // Tablica już była: strona ma Status
  await act(async () => void e.result.current.addRow("Dywan"));
  expect(toast.dismiss).toHaveBeenCalledWith(toast.mock.calls[0][1].id);
  // Kliknięte w ostatniej chwili
  await act(async () => toast.mock.calls[0][1].action.onClick());
  expect(akcje.deleteColumn).not.toHaveBeenCalled();
});

it("ustawienia zapisują się raz po serii zmian; z toastem od razu i z cofnięciem", async () => {
  const e = start();
  for (const value of ["2", "20", "200"]) act(() => e.result.current.setSettings({ filters: [{ field_id: "price", op: "gte", value }] }));
  act(() => e.result.current.setWidth("desc", 9999));
  await spokoj();
  expect(akcje.saveTableSettings).toHaveBeenCalledTimes(1);
  expect(akcje.saveTableSettings.mock.calls[0][1]).toMatchObject({ filters: [{ value: "200" }], column_widths: { name: 274, desc: 640 } });
  // Druga karta nie traci kluczy, których ta nie ruszała
  expect(Object.keys(akcje.saveTableSettings.mock.calls[0][1]).sort()).toEqual(["column_widths", "filters"]);
  await act(async () => e.result.current.setSettings({ hidden_field_ids: ["desc"] }, "Ukryto kolumnę „Opis”, dane zostają"));
  expect(e.result.current.settings.hidden_field_ids).toEqual(["desc"]);
  await cofnij();
  expect(e.result.current.settings.hidden_field_ids).toEqual([]);
});

it("import dodaje kolumny, opcje i wiersze, a „Cofnij” zabiera cały", async () => {
  const e = start();
  const csv = { header: ["Rzecz", "Status", "Uwagi"], rows: [["Lampa", "Nowy", "x"]] };
  const plan = importPlan(csv, suggestMapping(csv.header, e.result.current.fields), e.result.current.fields, e.result.current.rows, true);
  await act(async () => void e.result.current.importRows(plan));
  const [, wyslane] = akcje.importRows.mock.calls[0];
  expect(wyslane.columns).toEqual(["name", "st", plan.newFields[0].id]);
  expect(wyslane.rows[0].cells).toEqual(["Lampa", plan.newOptions.st[0].id, "x"]);
  expect(toast.mock.calls[0][0]).toBe("Dodano 1 wiersz z pliku");
  await cofnij();
  expect(akcje.purgePageRows).toHaveBeenCalledWith("blok-zakupy", [plan.rows[0].id], [plan.newFields[0].id], { st: [plan.newOptions.st[0].id] });
  expect([e.result.current.fields, e.result.current.rows]).toEqual([zakupy().blocks[0].fields, zakupy().blocks[0].rows]);
});

it("„+1 odcinek” z cofnięciem", async () => {
  const e = start(filmy());
  await act(async () => void e.result.current.episode("r0", "next"));
  expect(wiersz(e, "r0")!.values.odc).toBe(5);
  expect(toast.mock.calls[0][0]).toBe("The Last of Us · sezon 2, odcinek 5");
  await cofnij();
  expect(wiersz(e, "r0")!.values.odc).toBe(4);
});

// ---------- Zerwane odpowiedzi i dwie karty ----------

// Baza jak save_row_body; `zerwij` = zapis doszedł, a odpowiedź nie
function bazaTresci() {
  const db = { body: "[]", wersja: 0, zerwij: 0 };
  akcje.saveRowBody.mockImplementation(async (_id, b: RowBlock[], wersja: number) => {
    const s = JSON.stringify(b);
    if (s !== db.body) {
      if (wersja !== db.wersja) return { ok: false, message: "Ta treść zmieniła się w innej karcie.", code: "conflict" };
      db.body = s;
      db.wersja += 1;
    }
    if (db.zerwij-- > 0) throw new Error("fetch failed");
    return { ok: true, version: db.wersja };
  });
  return db;
}

it("zerwana odpowiedź zapisu treści nie robi konfliktu i nie blokuje następnych", async () => {
  const db = bazaTresci();
  db.zerwij = 2;
  const e = start();
  for (const t of ["Ala", "Ala ma", "Ala ma kota", "Ala ma kota i psa"]) {
    act(() => e.result.current.setBody("a1", tresc(t)));
    await spokoj();
  }
  expect(JSON.parse(db.body)).toEqual(tresc("Ala ma kota i psa"));
  expect(wiersz(e, "a1")!.body).toEqual(tresc("Ala ma kota i psa"));
  expect(toast.error).toHaveBeenCalledTimes(2);
});

it("zerwana odpowiedź, a potem druga karta: prawdziwy konflikt dalej nie nadpisuje, także po świeżych danych", async () => {
  for (const odswiezone of [false, true]) {
    const db = bazaTresci();
    db.zerwij = 1;
    const e = start();
    act(() => e.result.current.setBody("a1", tresc("Ala")));
    await spokoj();
    Object.assign(db, { body: JSON.stringify(tresc("cudze")), wersja: 2 });
    if (odswiezone) {
      const swieze = zakupy();
      Object.assign(swieze.blocks[0].rows.find((r) => r.id === "a1")!, { bodyVersion: 2, body: tresc("cudze") });
      e.rerender({ d: swieze });
    }
    for (const t of ["Ala ma", "Ala ma kota"]) {
      act(() => e.result.current.setBody("a1", tresc(t)));
      await spokoj();
    }
    expect(JSON.parse(db.body)).toEqual(tresc("cudze"));
    expect(wiersz(e, "a1")!.body).toEqual(tresc("Ala ma kota"));
    e.unmount();
  }
});

it("świeże dane z naszym zapisem bez odpowiedzi to nie konflikt", async () => {
  const db = bazaTresci();
  db.zerwij = 1;
  const e = start();
  act(() => e.result.current.setBody("a1", tresc("Ala")));
  await spokoj();
  const swieze = zakupy();
  Object.assign(swieze.blocks[0].rows.find((r) => r.id === "a1")!, { bodyVersion: 1, body: tresc("Ala") });
  e.rerender({ d: swieze });
  act(() => e.result.current.setBody("a1", tresc("Ala ma")));
  await spokoj();
  expect(JSON.parse(db.body)).toEqual(tresc("Ala ma"));
});

it("błąd bez odpowiedzi pobiera dane od nowa, ale dopiero gdy wróci sieć; ponowiony wiersz ma to samo id", async () => {
  const siec = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(new Response());
  vi.stubGlobal("fetch", siec);
  akcje.insertRow.mockRejectedValueOnce(new Error("fetch failed"));
  const e = start();
  await act(async () => void e.result.current.addRow("Lampa"));
  expect(e.result.current.rows.some((r) => r.values.name === "Lampa")).toBe(false);
  expect(refresh).not.toHaveBeenCalled();
  await act(async () => void e.result.current.addRow("lampa"));
  const ids = akcje.insertRow.mock.calls.map((c) => c[1].id);
  expect(ids[1]).toBe(ids[0]);
  await act(async () => void (await vi.advanceTimersByTimeAsync(5000)));
  expect(refresh).toHaveBeenCalledTimes(1);
  // Po świeżych danych to już nowy wiersz
  akcje.insertRow.mockRejectedValueOnce(new Error("fetch failed"));
  await act(async () => void e.result.current.addRow("Stolik"));
  e.rerender({ d: zakupy() });
  await act(async () => void e.result.current.addRow("Stolik"));
  expect(akcje.insertRow.mock.calls[3][1].id).not.toBe(akcje.insertRow.mock.calls[2][1].id);
});

const CSV = { header: ["Rzecz", "Status", "Uwagi"], rows: [["Lampa", "Nowy", "x"]] };
const plan = (e: Ekran, csv = CSV) => importPlan(csv, suggestMapping(csv.header, e.result.current.fields), e.result.current.fields, e.result.current.rows, false);

it("import powtórzony po zerwanej odpowiedzi idzie z tymi samymi id, a inny plik z nowymi", async () => {
  akcje.importRows.mockRejectedValueOnce(new Error("fetch failed")).mockRejectedValueOnce(new Error("fetch failed"));
  const e = start();
  await act(async () => void e.result.current.importRows(plan(e)));
  await act(async () => void e.result.current.importRows(plan(e)));
  expect(akcje.importRows.mock.calls[1][1]).toEqual(akcje.importRows.mock.calls[0][1]);
  await act(async () => void e.result.current.importRows(plan(e, { ...CSV, rows: [["Sofa", "Nowy", "x"]] })));
  expect(akcje.importRows.mock.calls[2][1].rows[0].id).not.toBe(akcje.importRows.mock.calls[0][1].rows[0].id);
});

it("nieaktualny ekran (kod stale) pobiera dane i zdejmuje zmianę", async () => {
  akcje.setRowValues.mockResolvedValue({ ok: false, message: "Tego wiersza już nie ma.", code: "stale" });
  const e = start();
  await act(async () => void e.result.current.setCells(["c", "d"], "desc", "x", "Opis · 2 wiersze"));
  expect([wiersz(e, "c")!.values.desc, refresh.mock.calls.length]).toEqual(["Używany, z jednym obiektywem", 1]);
  expect(toast).not.toHaveBeenCalled();
});

it("„Cofnij” dodania wiersza i kopii znika po zmianie w nich, a po zmianie gdzie indziej zostaje", async () => {
  const e = start();
  const zmiany: ((id: string) => unknown)[] = [
    (id) => e.result.current.setCell(id, "price", 5),
    (id) => e.result.current.setBody(id, tresc("długa notatka")),
    (id) => e.result.current.addRow("pod", id),
  ];
  for (const [i, zmien] of zmiany.entries()) {
    let id = "";
    await act(async () => {
      const w = e.result.current.addRow(`Nowy ${i}`);
      if (w.ok) id = w.id;
    });
    await act(async () => void zmien(id));
    await cofnij();
  }
  await act(async () => void e.result.current.duplicate(["c"]));
  const kopia = e.result.current.rows.find((r) => r.values.name === "Aparat (kopia)")!.id;
  await act(async () => void e.result.current.setCell(kopia, "price", 1));
  await cofnij();
  expect(akcje.purgePageRows).not.toHaveBeenCalled();

  await act(async () => void e.result.current.addRow("Ostatni"));
  await act(async () => void e.result.current.setCell("c", "price", 77));
  await cofnij();
  expect(akcje.purgePageRows).toHaveBeenCalledTimes(1);
});

it("„Cofnij” importu z nową kolumną, nowej kolumny i zmiany typu znika po późniejszych zmianach", async () => {
  const e = start();
  await act(async () => void e.result.current.importRows(plan(e)));
  await act(async () => void e.result.current.setCell("c", e.result.current.fields.at(-1)!.id, "moje"));
  await cofnij();
  expect(akcje.purgePageRows).not.toHaveBeenCalled();

  await act(async () => void e.result.current.addField({ ...emptyDraft(), name: "Sklep" }));
  await act(async () => void e.result.current.setCell("c", e.result.current.fields.at(-1)!.id, "moje"));
  await cofnij();
  expect(akcje.deleteColumn).not.toHaveBeenCalled();

  akcje.saveColumn.mockResolvedValue({ ok: true, undo: { field: {}, values: {}, settings: null } });
  const cena = e.result.current.fields.find((f) => f.id === "price")!;
  await act(async () => void e.result.current.saveField("price", { ...draftOf(cena), type: "status", options: [{ id: "o1", label: "A", color: "#000" }] }));
  await act(async () => void e.result.current.addRow("pod", "a"));
  await cofnij();
  expect(akcje.restoreColumn).not.toHaveBeenCalled();
});

it("nowa opcja z komórki: ekran bierze tę, którą wybrała baza, a po błędzie nie zostaje nic", async () => {
  akcje.addOption.mockImplementation(async (_f, o) => ({ ok: true, option: { ...o, id: "z-drugiej-karty" } }));
  const e = start();
  await act(async () => void e.result.current.createOption("st", " Pilne ", ["c"]));
  expect(akcje.addOption).toHaveBeenCalledWith("st", expect.objectContaining({ label: "Pilne" }), ["c"]);
  const opcje = () => e.result.current.fields.find((f) => f.id === "st")!.config.options!.map((o) => o.id);
  expect([wiersz(e, "c")!.values.st, opcje().at(-1)]).toEqual(["z-drugiej-karty", "z-drugiej-karty"]);
  const przed = [opcje(), wiersz(e, "d")!.values.st];
  akcje.addOption.mockResolvedValue({ ok: false, message: "Tego wiersza już nie ma.", code: "stale" });
  await act(async () => void e.result.current.createOption("st", "Inna", ["d"]));
  expect([opcje(), wiersz(e, "d")!.values.st]).toEqual(przed);
});

it("nowy i usunięty wiersz zmieniają licznik w pasku bez odświeżania strony; inne ekrany odświeżają się po wyjściu", async () => {
  const liczby: unknown[] = [];
  const sluchaj = (z: Event) => void liczby.push((z as CustomEvent).detail);
  window.addEventListener(ROW_COUNT_EVENT, sluchaj);
  const e = start();
  const { id } = e.result.current.page;
  const bylo = e.result.current.rows.filter((r) => !r.parentId).length;
  await act(async () => void e.result.current.addRow("Dywan"));
  await act(async () => void e.result.current.deleteRows(["a"]));
  expect(liczby).toEqual([{ pageId: id, rowCount: bylo + 1 }, { pageId: id, rowCount: bylo }]);
  expect(refresh).not.toHaveBeenCalled();
  await act(async () => e.unmount());
  expect(refresh).toHaveBeenCalledTimes(1);
  window.removeEventListener(ROW_COUNT_EVENT, sluchaj);
});

it("zamknięcie karty pyta tylko wtedy, gdy coś czeka na zapis", async () => {
  const zamknij = () => {
    const z = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(z);
    return z.defaultPrevented;
  };
  const e = start();
  expect(zamknij()).toBe(false);
  act(() => e.result.current.setBody("a1", tresc("x")));
  expect(zamknij()).toBe(true);
  await spokoj();
  expect(akcje.saveRowBody).toHaveBeenCalledTimes(1);
  expect(zamknij()).toBe(false);
  act(() => e.result.current.setSettings({ filters: [] }));
  expect(zamknij()).toBe(true);
  await spokoj();
});

it("dawny zapis z otwartym widokiem przechodzi na nowy kształt w całości", async () => {
  const dane = zakupy();
  const widok = { id: "v1", name: "Drogie", filters: [], sort: [], group_by: null, layout: "table", hidden_field_ids: [] };
  dane.blocks[0].content = { settings: { views: [widok], active_view_id: "v1", sort: [{ field_id: "price", dir: "asc" }], filters: [] } };
  const e = start(dane);
  act(() => e.result.current.setSettings({ sort: [{ field_id: "desc", dir: "desc" }] }));
  await spokoj();
  expect(akcje.saveTableSettings.mock.calls[0][1]).toMatchObject({ active_view_id: "v1", sort: [{ field_id: "desc", dir: "desc" }], all_view: { sort: [{ field_id: "price", dir: "asc" }] } });
});
