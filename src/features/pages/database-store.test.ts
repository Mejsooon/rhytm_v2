// Silnik bazy danych bez Reacta: kolejka zapisów, „Cofnij”, konflikty i zerwane odpowiedzi
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { akcje, toast, refresh } = vi.hoisted(() => ({
  akcje: Object.fromEntries(
    [
      "addColumn", "addOption", "copyRows", "deleteColumn", "deletePageRows", "importRows", "insertRow", "purgePageRows", "reorderFields", "restoreColumn", "restorePageRows",
      "saveColumn", "saveRowBody", "saveTableSettings", "setRowValues", "fillDatabase", "setDatabase", "setRowIcon",
    ].map((n) => [n, vi.fn()]),
  ) as Record<string, ReturnType<typeof vi.fn>>,
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
  refresh: vi.fn(),
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => akcje);
vi.mock("./doc-actions", () => akcje);

import { suggestMapping } from "./csv";
import { createDatabaseStore } from "./database-store";
import type { DocBlock } from "./doc-model";
import { draftOf, emptyDraft, importPlan, newView, visibleTree } from "./page-model";
import { DZIS, filmy, pusta, zakupy } from "./test-data";

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn(async () => new Response()));
  for (const a of Object.values(akcje)) a.mockResolvedValue({ ok: true });
  akcje.saveRowBody.mockImplementation(async (_id, _b, wersja: number) => ({ ok: true, version: wersja + 1 }));
  akcje.copyRows.mockResolvedValue({ ok: true, bodies: {} });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const start = (dane = zakupy()) => {
  const silnik = createDatabaseStore(dane, DZIS, refresh);
  return {
    get s() {
      return silnik.get();
    },
    adopt: silnik.adopt,
    leave: silnik.leave,
    unsaved: silnik.unsaved,
  };
};
type Baza = ReturnType<typeof start>;
const wiersz = (e: Baza, id: string) => e.s.rows.find((r) => r.id === id);
// Kolejka zapisów bez ruszania zegara
const chwila = () => vi.advanceTimersByTimeAsync(0);
const spokoj = () => vi.advanceTimersByTimeAsync(700);
const cofnij = async () => {
  toast.mock.calls.at(-1)![1].action.onClick();
  await chwila();
};
const tresc = (text: string): DocBlock[] => [{ id: "k1", type: "paragraph", content: [{ type: "text", text, styles: {} }] }];

function wstrzymaj(akcja: ReturnType<typeof vi.fn>, wynik: unknown = { ok: true }) {
  const zwolnij: (() => void)[] = [];
  akcja.mockImplementation(() => new Promise((ok) => zwolnij.push(() => ok(wynik))));
  return zwolnij;
}

it("komórka i treść tego samego wiersza zapisują się osobno i obie zostają (Review Focus 1)", async () => {
  const e = start();
  e.s.setBody("a1", tresc("nowa"));
  void e.s.setCell("a1", "price", 10000);
  void e.s.setCell("a1", "desc", "Meble");
  await chwila();
  await spokoj();
  expect(akcje.setRowValues.mock.calls.map((c) => c[1])).toEqual([{ a1: { price: 10000 } }, { a1: { desc: "Meble" } }]);
  expect(akcje.saveRowBody).toHaveBeenCalledWith("a1", tresc("nowa"), 0, [], []);
  expect(wiersz(e, "a1")).toMatchObject({ values: { price: 10000, desc: "Meble" }, body: tresc("nowa"), bodyVersion: 1 });
});

it("drugi zapis treści idzie z wersją z pierwszego", async () => {
  const e = start();
  for (const t of ["a", "ab"]) {
    e.s.setBody("a1", tresc(t));
    e.s.flushBody();
  }
  await spokoj();
  expect(akcje.saveRowBody.mock.calls.map((c) => c[2])).toEqual([0, 1]);
});

it("nieudany zapis cofa tylko swoją zmianę", async () => {
  const zwolnij = wstrzymaj(akcje.setRowValues, { ok: false, message: "Nie udało się." });
  const e = start();
    void e.s.setCell("c", "desc", "x");
  void e.s.moveField("saved", 0);
  await chwila();
  expect(wiersz(e, "c")!.values.desc).toBe("x");
  zwolnij[0]();
  await chwila();
  expect(wiersz(e, "c")!.values.desc).toBe("Używany, z jednym obiektywem");
  expect(e.s.fields[0].id).toBe("saved");
  expect(toast.error.mock.calls[0][0]).toBe("Nie udało się.");
});

it("nowe dane z serwera nie gubią zmian z kolejki ani tych potwierdzonych przed chwilą", async () => {
  const e = start();
  void e.s.setCell("c", "price", 1);
  await chwila();
  const zwolnij = wstrzymaj(akcje.setRowValues);
  void e.s.setCell("d", "price", 2);
  await chwila();
  e.s.setBody("e", tresc("piszę"));
  // Serwer czytał bazę przed oboma zapisami
  const swieze = zakupy();
  swieze.title = "Nowa nazwa";
  e.adopt(swieze);
  expect([wiersz(e, "c")!.values.price, wiersz(e, "d")!.values.price, wiersz(e, "e")!.body]).toEqual([1, 2, tresc("piszę")]);
  expect(e.s.title).toBe("Nowa nazwa");
  zwolnij[0]();
  await chwila();
});

it("nowy wiersz ma od razu id, więc podwiersz, komórka i treść idą zaraz po nim", async () => {
  const e = start();
  const { id } = e.s.addRow({ name: " Dywan " });
  e.s.addRow({ name: "Mały", parentId: id });
  void e.s.setCell(id, "price", 5);
  e.s.setBody(id, tresc("opis"));
  await chwila();
  await spokoj();
  expect(akcje.insertRow.mock.calls.map((c) => [c[1].id === id, c[1].parentId, c[1].values])).toEqual([
    [true, null, { name: "Dywan", st: "st-kupione" }],
    [false, id, { name: "Mały", st: "st-kupione" }],
  ]);
  expect(akcje.saveRowBody).toHaveBeenCalledWith(id, tresc("opis"), 0, [], []);
  expect(e.s.rows.at(-1)!.parentId).toBe(id);
});

it("treść zmieniona w innej karcie: zapis jest odrzucony, a tekst zostaje na ekranie", async () => {
  akcje.saveRowBody.mockImplementation(async (_id, _b, wersja: number) => (wersja === 3 ? { ok: true, version: 4 } : { ok: false, message: "Ta treść zmieniła się w innej karcie.", code: "conflict" }));
  const e = start();
  e.s.setBody("a1", tresc("moje"));
  await spokoj();
  expect(wiersz(e, "a1")!.body).toEqual(tresc("moje"));
  // Odświeżenie danych w tle nie może zamienić konfliktu w ciche nadpisanie
  const swieze = zakupy();
  Object.assign(swieze.rows.find((r) => r.id === "a1")!, { bodyVersion: 3, body: tresc("cudze") });
  e.adopt(swieze);
  e.s.setBody("a1", tresc("moje 2"));
  await spokoj();
  expect(akcje.saveRowBody.mock.calls.map((c) => c[2])).toEqual([0, 0]);
  expect(toast.error).toHaveBeenCalledTimes(2);
});

it("usunięcie zabiera podwiersze, a „Cofnij” oddaje je z treścią", async () => {
  const e = start();
  void e.s.deleteRows(["a", "a2"]);
  await chwila();
  expect(e.s.rows.some((r) => r.id.startsWith("a"))).toBe(false);
  expect(akcje.deletePageRows).toHaveBeenCalledWith(["a"]);
  expect(toast.mock.calls[0][0]).toBe("Usunięto „Remont mieszkania” i 4 podwiersze, jest w Koszu");
  await cofnij();
  expect(akcje.restorePageRows).toHaveBeenCalledWith(["a"]);
  expect(e.s.rows).toEqual(zakupy().rows);
});

it("zmiana typu i usunięcie kolumny po „Cofnij” oddają wartości, też w podwierszach, miejsce i filtr (Review Focus 2)", async () => {
  const undo = { field: {}, values: { a1: 9800, wKoszu: 7 }, settings: null };
  akcje.saveColumn.mockResolvedValue({ ok: true, undo });
  akcje.deleteColumn.mockResolvedValue({ ok: true, undo });
  const e = start();
  e.s.setSettings({ filters: [{ field_id: "price", op: "gte", value: 1 }], hidden_field_ids: ["price"] });
  await spokoj();
  const przed = e.s;
  const cena = przed.fields.find((f) => f.id === "price")!;

  void e.s.saveField("price", { ...draftOf(cena), name: "Kiedy", type: "date" });
  await chwila();
  expect(wiersz(e, "a1")!.values.price).toBeUndefined();
  expect(e.s.settings.filters).toEqual([]);
  await cofnij();
  expect(akcje.restoreColumn).toHaveBeenLastCalledWith("zakupy", undo);
  expect([e.s.fields, e.s.rows, e.s.settings]).toEqual([przed.fields, przed.rows, przed.settings]);

  void e.s.deleteField("price");
  await chwila();
  expect(toast.mock.calls.at(-1)![0]).toBe("Usunięto kolumnę „Cena”");
  expect(e.s.settings).toMatchObject({ filters: [], hidden_field_ids: [] });
  await cofnij();
  expect([e.s.fields, e.s.rows, e.s.settings]).toEqual([przed.fields, przed.rows, przed.settings]);
  expect(await e.s.deleteField("name")).toBe(false);
});

it("zmiana wielu wierszy cofa tylko to, czego nikt potem nie zmienił", async () => {
  const e = start();
  void e.s.setCells(["c", "d"], "st", "st-kupione", "Status „Kupione” · 2 wiersze");
  await chwila();
  void e.s.setCell("d", "st", "st-pomysł");
  await chwila();
  await cofnij();
  expect([wiersz(e, "c")!.values.st, wiersz(e, "d")!.values.st]).toEqual(["st-pomysł", "st-pomysł"]);
  expect(akcje.setRowValues).toHaveBeenLastCalledWith("zakupy", { c: { st: "st-pomysł" } });
});

it("kopia staje pod oryginałem, z podwierszami i dopiskiem", async () => {
  const e = start();
  void e.s.duplicate(["b", "b1", "c"]);
  await chwila();
  const { fields, rows } = e.s;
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
  void e.s.addField({ ...emptyDraft(), name: "Etap", type: "status", options });
  await chwila();
  const pole = e.s.fields.at(-1)!;
  expect(e.s.rows.every((r) => r.values[pole.id] === "o1")).toBe(true);
  expect(toast.mock.calls[0][0]).toBe("Dodano kolumnę „Etap” (status)");
  void e.s.setCell("c", pole.id, null);
  await chwila();
  expect(toast.dismiss).toHaveBeenCalledWith(toast.mock.calls[0][1].id);
  // Kliknięte w ostatniej chwili
  toast.mock.calls[0][1].action.onClick();
  await chwila();
  expect(akcje.deleteColumn).not.toHaveBeenCalled();
});

it("ustawienia zapisują się raz po serii zmian; z toastem od razu i z cofnięciem", async () => {
  const e = start();
  for (const value of ["2", "20", "200"]) e.s.setSettings({ filters: [{ field_id: "price", op: "gte", value }] });
  e.s.setWidth("desc", 9999);
  await spokoj();
  expect(akcje.saveTableSettings).toHaveBeenCalledTimes(1);
  expect(akcje.saveTableSettings.mock.calls[0][1]).toMatchObject({ version: 2, views: [{ filters: [{ value: "200" }] }, { filters: [] }, { name: "Zbieram" }], column_widths: { name: 274, desc: 640 } });
  e.s.setSettings({ hidden_field_ids: ["desc"] }, "Ukryto kolumnę „Opis”, dane zostają");
  await chwila();
  expect(e.s.settings.hidden_field_ids).toEqual(["desc"]);
  await cofnij();
  expect(e.s.settings.hidden_field_ids).toEqual([]);
});

it("import dodaje kolumny, opcje i wiersze, a „Cofnij” zabiera cały", async () => {
  const e = start();
  const csv = { header: ["Rzecz", "Status", "Uwagi"], rows: [["Lampa", "Nowy", "x"]] };
  const plan = importPlan(csv, suggestMapping(csv.header, e.s.fields), e.s.fields, e.s.rows, true);
  void e.s.importRows(plan);
  await chwila();
  const [, wyslane] = akcje.importRows.mock.calls[0];
  expect(wyslane.columns).toEqual(["name", "st", plan.newFields[0].id]);
  expect(wyslane.rows[0].cells).toEqual(["Lampa", plan.newOptions.st[0].id, "x"]);
  expect(toast.mock.calls[0][0]).toBe("Dodano 1 wiersz z pliku");
  await cofnij();
  expect(akcje.purgePageRows).toHaveBeenCalledWith("zakupy", [plan.rows[0].id], [plan.newFields[0].id], { st: [plan.newOptions.st[0].id] });
  expect([e.s.fields, e.s.rows]).toEqual([zakupy().fields, zakupy().rows]);
});

it("„+1 odcinek” z cofnięciem", async () => {
  const e = start(filmy());
  void e.s.episode("r0", "next");
  await chwila();
  expect(wiersz(e, "r0")!.values.odc).toBe(5);
  expect(toast.mock.calls[0][0]).toBe("The Last of Us · sezon 2, odcinek 5");
  await cofnij();
  expect(wiersz(e, "r0")!.values.odc).toBe(4);
});

// ---------- Zerwane odpowiedzi i dwie karty ----------

// Baza jak save_row_body; `zerwij` = zapis doszedł, a odpowiedź nie
function bazaTresci() {
  const db = { body: "[]", wersja: 0, zerwij: 0 };
  akcje.saveRowBody.mockImplementation(async (_id, b: DocBlock[], wersja: number) => {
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
    e.s.setBody("a1", tresc(t));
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
    e.s.setBody("a1", tresc("Ala"));
    await spokoj();
    Object.assign(db, { body: JSON.stringify(tresc("cudze")), wersja: 2 });
    if (odswiezone) {
      const swieze = zakupy();
      Object.assign(swieze.rows.find((r) => r.id === "a1")!, { bodyVersion: 2, body: tresc("cudze") });
      e.adopt(swieze);
    }
    for (const t of ["Ala ma", "Ala ma kota"]) {
      e.s.setBody("a1", tresc(t));
      await spokoj();
    }
    expect(JSON.parse(db.body)).toEqual(tresc("cudze"));
    expect(wiersz(e, "a1")!.body).toEqual(tresc("Ala ma kota"));
    await e.leave();
  }
});

it("świeże dane z naszym zapisem bez odpowiedzi to nie konflikt", async () => {
  const db = bazaTresci();
  db.zerwij = 1;
  const e = start();
  e.s.setBody("a1", tresc("Ala"));
  await spokoj();
  const swieze = zakupy();
  Object.assign(swieze.rows.find((r) => r.id === "a1")!, { bodyVersion: 1, body: tresc("Ala") });
  e.adopt(swieze);
  e.s.setBody("a1", tresc("Ala ma"));
  await spokoj();
  expect(JSON.parse(db.body)).toEqual(tresc("Ala ma"));
});

it("błąd bez odpowiedzi pobiera dane od nowa, ale dopiero gdy wróci sieć; ponowiony wiersz ma to samo id", async () => {
  const siec = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(new Response());
  vi.stubGlobal("fetch", siec);
  akcje.insertRow.mockRejectedValueOnce(new Error("fetch failed"));
  const e = start();
  void e.s.addRow({ name: "Lampa" });
  await chwila();
  expect(e.s.rows.some((r) => r.values.name === "Lampa")).toBe(false);
  expect(refresh).not.toHaveBeenCalled();
  void e.s.addRow({ name: "lampa" });
  await chwila();
  const ids = akcje.insertRow.mock.calls.map((c) => c[1].id);
  expect(ids[1]).toBe(ids[0]);
  await vi.advanceTimersByTimeAsync(5000);
  expect(refresh).toHaveBeenCalledTimes(1);
  // Po świeżych danych to już nowy wiersz
  akcje.insertRow.mockRejectedValueOnce(new Error("fetch failed"));
  void e.s.addRow({ name: "Stolik" });
  await chwila();
  e.adopt(zakupy());
  void e.s.addRow({ name: "Stolik" });
  await chwila();
  expect(akcje.insertRow.mock.calls[3][1].id).not.toBe(akcje.insertRow.mock.calls[2][1].id);
});

const CSV = { header: ["Rzecz", "Status", "Uwagi"], rows: [["Lampa", "Nowy", "x"]] };
const plan = (e: Baza, csv = CSV) => importPlan(csv, suggestMapping(csv.header, e.s.fields), e.s.fields, e.s.rows, false);

it("import powtórzony po zerwanej odpowiedzi idzie z tymi samymi id, a inny plik z nowymi", async () => {
  akcje.importRows.mockRejectedValueOnce(new Error("fetch failed")).mockRejectedValueOnce(new Error("fetch failed"));
  const e = start();
  void e.s.importRows(plan(e));
  await chwila();
  void e.s.importRows(plan(e));
  await chwila();
  expect(akcje.importRows.mock.calls[1][1]).toEqual(akcje.importRows.mock.calls[0][1]);
  void e.s.importRows(plan(e, { ...CSV, rows: [["Sofa", "Nowy", "x"]] }));
  await chwila();
  expect(akcje.importRows.mock.calls[2][1].rows[0].id).not.toBe(akcje.importRows.mock.calls[0][1].rows[0].id);
});

it("nieaktualny ekran (kod stale) pobiera dane i zdejmuje zmianę", async () => {
  akcje.setRowValues.mockResolvedValue({ ok: false, message: "Tego wiersza już nie ma.", code: "stale" });
  const e = start();
  void e.s.setCells(["c", "d"], "desc", "x", "Opis · 2 wiersze");
  await chwila();
  expect([wiersz(e, "c")!.values.desc, refresh.mock.calls.length]).toEqual(["Używany, z jednym obiektywem", 1]);
  expect(toast).not.toHaveBeenCalled();
});

it("„Cofnij” kopii znika po zmianie w niej, a po zmianie gdzie indziej zostaje", async () => {
  const e = start();
  const kopia = async () => {
    void e.s.duplicate(["c"]);
    await chwila();
    return akcje.copyRows.mock.calls.at(-1)![1][0].id as string;
  };
  for (const zmien of [
    (id: string) => void e.s.setCell(id, "price", 5),
    (id: string) => e.s.setBody(id, tresc("długa notatka")),
    (id: string) => void e.s.addRow({ name: "pod", parentId: id }),
  ]) {
    zmien(await kopia());
    await chwila();
    await cofnij();
  }
  expect(akcje.purgePageRows).not.toHaveBeenCalled();
  await kopia();
  void e.s.setCell("d", "price", 77);
  await chwila();
  await cofnij();
  expect(akcje.purgePageRows).toHaveBeenCalledTimes(1);
});

it("„Cofnij” importu z nową kolumną, nowej kolumny i zmiany typu znika po późniejszych zmianach", async () => {
  const e = start();
  void e.s.importRows(plan(e));
  await chwila();
  void e.s.setCell("c", e.s.fields.at(-1)!.id, "moje");
  await chwila();
  await cofnij();
  expect(akcje.purgePageRows).not.toHaveBeenCalled();

  void e.s.addField({ ...emptyDraft(), name: "Sklep" });
  await chwila();
  void e.s.setCell("c", e.s.fields.at(-1)!.id, "moje");
  await chwila();
  await cofnij();
  expect(akcje.deleteColumn).not.toHaveBeenCalled();

  akcje.saveColumn.mockResolvedValue({ ok: true, undo: { field: {}, values: {}, settings: null } });
  const cena = e.s.fields.find((f) => f.id === "price")!;
  void e.s.saveField("price", { ...draftOf(cena), type: "status", options: [{ id: "o1", label: "A", color: "#000" }] });
  await chwila();
  void e.s.addRow({ name: "pod", parentId: "a" });
  await chwila();
  await cofnij();
  expect(akcje.restoreColumn).not.toHaveBeenCalled();
});

it("nowa opcja z komórki: ekran bierze tę, którą wybrała baza, a po błędzie nie zostaje nic", async () => {
  akcje.addOption.mockImplementation(async (_f, o) => ({ ok: true, option: { ...o, id: "z-drugiej-karty" } }));
  const e = start();
  void e.s.createOption("st", " Pilne ", ["c"]);
  await chwila();
  expect(akcje.addOption).toHaveBeenCalledWith("st", expect.objectContaining({ label: "Pilne" }), ["c"]);
  const opcje = () => e.s.fields.find((f) => f.id === "st")!.config.options!.map((o) => o.id);
  expect([wiersz(e, "c")!.values.st, opcje().at(-1)]).toEqual(["z-drugiej-karty", "z-drugiej-karty"]);
  const przed = [opcje(), wiersz(e, "d")!.values.st];
  akcje.addOption.mockResolvedValue({ ok: false, message: "Tego wiersza już nie ma.", code: "stale" });
  void e.s.createOption("st", "Inna", ["d"]);
  await chwila();
  expect([opcje(), wiersz(e, "d")!.values.st]).toEqual(przed);
});

it("dawny zapis z otwartym widokiem przechodzi na nowy kształt w całości", async () => {
  const dane = zakupy();
  const widok = { id: "v1", name: "Drogie", filters: [], sort: [], group_by: null, layout: "table", hidden_field_ids: [] };
  dane.settings = { views: [widok], active_view_id: "v1", sort: [{ field_id: "price", dir: "asc" }], filters: [] };
  const e = start(dane);
  e.s.setSettings({ sort: [{ field_id: "desc", dir: "desc" }] });
  await spokoj();
  expect(akcje.saveTableSettings.mock.calls[0][1]).toMatchObject({
    version: 2,
    active_view_id: "v1",
    views: [{ id: "all", name: "Tabela", sort: [{ field_id: "price", dir: "asc" }] }, { id: "v1", name: "Drogie", sort: [{ field_id: "desc", dir: "desc" }] }],
  });
});

it("wiersz bez nazwy jest za każdym razem nowy i chowa ramkę nowej bazy", async () => {
  const e = start(pusta());
  expect(e.s.fresh).toBe(true);
  const a = e.s.addRow();
  const b = e.s.addRow();
  await chwila();
  expect(a.id).not.toBe(b.id);
  expect([e.s.fresh, e.s.rows.map((r) => r.values)]).toEqual([false, [{}, {}]]);
  expect(akcje.setDatabase).toHaveBeenCalledWith("pusta", { fresh: false });
});

it("szablon zastępuje kolumny, a gdy serwer go odrzuci, wraca poprzednia baza", async () => {
  const e = start(pusta());
  const widok = newView("table");
  const dane = { title: "Filmy", settings: { version: 2 as const, views: [widok], active_view_id: widok.id, column_widths: {} }, fields: filmy().fields, rows: [], toast: "Dodano" };
  akcje.fillDatabase.mockResolvedValueOnce({ ok: false, message: "Ta baza ma już wiersze.", code: "stale" });
  void e.s.start(dane);
  expect(e.s.fields).toHaveLength(8);
  await chwila();
  expect([e.s.title, e.s.fresh, e.s.fields.length]).toEqual(["", true, 1]);
  void e.s.start(dane);
  await chwila();
  expect([e.s.title, e.s.fresh, e.s.fields.length]).toEqual(["Filmy", false, 8]);
});

it("niezapisane zmiany są widoczne, a wyjście je zapisuje", async () => {
  const e = start();
  expect(e.unsaved()).toBe(false);
  e.s.setBody("a1", tresc("ostatnie znaki"));
  expect(e.unsaved()).toBe(true);
  expect(await e.leave()).toBe(true);
  expect(akcje.saveRowBody).toHaveBeenCalledTimes(1);
  expect([e.unsaved(), await e.leave()]).toEqual([false, false]);
});
