import { describe, expect, it } from "vitest";

import { parseCsv, suggestMapping } from "./csv";
import {
  addView, boardLanes, canNest, cardOf, cellText, cellValue, changeWarning, detectColumns, draftChanged, draftErrors, draftOf, draftWithFormat, draftWithType, editText, endSeason,
  exportCsv, favicon, filterChip, footer, formatNumber, importPlan, importPreview, initials, isLink, isReady, kicker, linkHref, linkName, meter, movedOrder, newRowValues, nextEpisode, openView,
  isRowSelected, pageFromCsv, parseCell, planColumnChange, readSettings, removeView, rowNameError, settingsAfterChange, splitLinks, splitText, toggleRow, viewEquals, viewHits, viewNameError, visibleTree, watching,
  type FilterCond, type PageField, type PageRow, type TreeOptions,
} from "./page-model";
import { DZIS, filmy, pluginy, pusta, stronyInternetowe, zakupy, zakupySzerokie } from "./test-data";

const tabela = (dane: ReturnType<typeof zakupy>) => ({ ...dane.blocks[0], page: dane.page });
const { fields, rows } = tabela(zakupy());
const pole = (id: string, lista: PageField[] = fields) => lista.find((f) => f.id === id)!;
const wiersz = (id: string, lista: PageRow[] = rows) => lista.find((r) => r.id === id)!;
const drzewo = (o: Partial<TreeOptions> = {}, f = fields, r = rows) => visibleTree(f, r, { query: "", filters: [], sort: [], expanded: new Set(), today: DZIS, ...o });
const ids = (t: ReturnType<typeof drzewo>) => t.nodes.map((n) => n.row.id);
const zbieram: FilterCond = { field_id: "st", op: "in", value: ["st-zbieram"] };
const zwykly = (t: string) => t.replaceAll(" ", " ");

describe("strona", () => {
  it("inicjały i nadtytuł", () => {
    expect([initials("Filmy i seriale"), initials("Zakupy"), initials("")]).toEqual(["FS", "ZA", "BT"]);
    const p = tabela(pusta());
    expect(kicker(p.page, p.fields, p.rows)).toBe("pusta tabela");
    expect(kicker({ templateKey: null }, fields, rows)).toBe("nowa tabela");
    expect(kicker({ templateKey: "films" }, fields, [])).toBe("tabela z szablonu");
    expect(canNest({ templateKey: "films" })).toBe(false);
  });
});

describe("podwiersze i sumy", () => {
  it("Remont to suma podwierszy, a procent zostaje własny", () => {
    expect(cellValue(wiersz("a"), pole("price"), rows)).toBe(21400);
    expect(zwykly(cellText(21400, pole("price")))).toBe("21 400 zł");
    expect(cellValue(wiersz("a"), pole("saved"), rows)).toBe(45);
  });
  it("własna liczba wraca po usunięciu podwierszy", () => {
    const r = rows.filter((x) => x.parentId !== "a").map((x) => (x.id === "a" ? { ...x, values: { ...x.values, price: 500 } } : x));
    expect(cellValue(wiersz("a", r), pole("price"), r)).toBe(500);
  });
  it("bez liczby w żadnym podwierszu suma jest pusta, a nie „za darmo”", () => {
    const bez = rows.map((x) => (x.parentId === "a" ? { ...x, values: { ...x.values, price: null } } : x));
    expect(cellText(cellValue(wiersz("a", bez), pole("price"), bez), pole("price"))).toBe("—");
    const zero = bez.map((x) => (x.id === "a1" ? { ...x, values: { ...x.values, price: 0 } } : x));
    expect(cellText(cellValue(wiersz("a", zero), pole("price"), zero), pole("price"))).toBe("za darmo");
  });
  it("pod tabelą każda kwota liczy się raz; filtr liczy tylko pasujące", () => {
    expect(zwykly(footer(fields, drzewo()))).toBe("Cena, suma: 40 500 zł");
    const t = drzewo({ filters: [zbieram] });
    expect(ids(t)).toEqual(["a", "b", "d"]);
    expect(zwykly(footer(fields, t))).toBe("widoczne 3 z 5 · Cena, suma: 34 250 zł");
  });
  it("pasuje tylko podwiersz: nadrzędny zostaje z samymi pasującymi", () => {
    const t = drzewo({ filters: [{ field_id: "st", op: "in", value: ["st-kupione"] }] });
    expect(ids(t)).toEqual(["a", "b", "e"]);
    expect(t.order).toEqual(["a", "a3", "b", "b1", "e"]);
    expect(zwykly(footer(fields, t))).toContain("7 750 zł");
  });
  it("pasek Kuchni to 46% z największej w kolumnie, pierścień liczy od 100%", () => {
    expect(meter(9800, pole("price"), rows)).toMatchObject({ show: "bar", color: "#3f7350" });
    expect(zwykly(meter(9800, pole("price"), rows)!.label)).toBe("46% z 21 400 zł");
    expect(meter(60, pole("saved"), rows)).toMatchObject({ show: "ring", percent: 60, label: "60% z 100%" });
    const swoj = { ...pole("price"), config: { ...pole("price").config, max: 4900 } };
    expect(meter(9800, swoj, rows)!.percent).toBe(100);
    expect(meter(null, pole("price"), rows)).toBeNull();
  });
});

describe("szukanie i sortowanie", () => {
  it("szuka po podwierszach i bez ogonków", () => {
    const t = drzewo({ query: "lazienka" });
    expect(t.order).toEqual(["a", "a1", "a2", "a3", "a4"]);
    expect(ids(drzewo({ query: "9 800" }))).toEqual(["a"]);
    expect(ids(drzewo({ query: "xyz" }))).toEqual([]);
  });
  it("sortuje wiersze główne po sumie, puste na końcu w obu kierunkach", () => {
    expect(ids(drzewo({ sort: [{ field_id: "price", dir: "desc" }] }))).toEqual(["a", "d", "b", "c", "e"]);
    const { fields: f, rows: r } = tabela(zakupySzerokie());
    for (const dir of ["asc", "desc"] as const) expect(ids(drzewo({ sort: [{ field_id: "term", dir }] }, f, r)).slice(-2)).toEqual(["c", "e"]);
  });
});

describe("filtry", () => {
  const { fields: f, rows: r } = tabela(zakupySzerokie());
  it("warunek bez wartości, z błędną albo z niepasującym typem nic nie filtruje", () => {
    for (const c of [
      { field_id: "st", op: "in", value: [] },
      { field_id: "price", op: "gte", value: "dużo" },
      { field_id: "term", op: "before", value: "31.02.2027" },
      { field_id: "price", op: "contains", value: "9" },
      { field_id: "nie-ma", op: "empty" },
    ] as FilterCond[]) {
      expect(isReady(c, f)).toBe(false);
      expect(ids(drzewo({ filters: [c] }, f, r))).toHaveLength(5);
    }
  });
  it("liczba i data przyjmują tekst z pola; „od” jest włącznie, „w ciągu” liczy od dziś", () => {
    expect(ids(drzewo({ filters: [{ field_id: "price", op: "gte", value: "6 900" }] }, f, r))).toEqual(["a", "d"]);
    expect(ids(drzewo({ filters: [{ field_id: "term", op: "after", value: "31.08.2027" }] }, f, r))).toEqual(["a"]);
    const t = drzewo({ filters: [{ field_id: "term", op: "within_days", value: "3" }] }, f, r);
    expect(t.order).toEqual(["b", "b2"]);
  });
  it("napisy plakietek", () => {
    expect(filterChip(zbieram, f)).toBe("Status: Zbieram");
    expect(zwykly(filterChip({ field_id: "price", op: "gte", value: "2000" }, f)!)).toBe("Cena co najmniej 2 000 zł");
    expect(filterChip({ field_id: "term", op: "within_days", value: 30 }, f)).toBe("Termin w ciągu 30 dni");
    expect(filterChip({ field_id: "term", op: "before", value: "2027-01-31" }, f)).toBe("Termin przed 31.01.2027");
    expect(filterChip({ field_id: "desc", op: "empty" }, f)).toBe("Opis jest puste");
    expect(filterChip({ field_id: "st", op: "in", value: [] }, f)).toBeNull();
  });
});

describe("widoki", () => {
  const start = readSettings({ filters: [zbieram], sort: [{ field_id: "price", dir: "desc" }], hidden_field_ids: ["desc"] }, fields);
  it("zapis, zmiana, powrót do „Wszystkich” i usunięcie", () => {
    const s = { ...start, ...addView(start, fields, " Zbieram ") };
    const v = s.views[0];
    expect([v.name, s.active_view_id]).toEqual(["Zbieram", v.id]);
    expect(viewEquals(v, s, fields)).toBe(true);
    expect(viewEquals(v, { ...s, filters: [...s.filters, { field_id: "price", op: "gte", value: "" }] }, fields)).toBe(true);
    expect(viewEquals(v, { ...s, sort: [] }, fields)).toBe(false);
    expect(viewHits(v.filters, fields, rows, DZIS)).toBe(3);
    const wszystkie = { ...s, ...openView(s, null) };
    expect(wszystkie).toMatchObject({ active_view_id: null, filters: [], sort: [], hidden_field_ids: [], all_view: null });
    expect({ ...wszystkie, ...openView(wszystkie, v.id) }).toMatchObject({ filters: [zbieram], hidden_field_ids: ["desc"] });
    expect({ ...s, ...removeView(s, v.id) }).toMatchObject({ views: [], active_view_id: null, filters: [] });
  });
  it("nazwa „Wszystkie” i powtórzona są zajęte", () => {
    const { views = [] } = addView(start, fields, "Zbieram");
    expect([viewNameError("wszystkie", []), viewNameError("zbieram", views), viewNameError("zbieram", views, views[0].id), viewNameError(" ", [])]).toEqual([
      "Taki widok już jest.", "Taki widok już jest.", null, "Wpisz nazwę widoku.",
    ]);
  });
  it("dawny zapis z otwartym widokiem pokazuje jego filtry, a „Wszystkie” pamiętają swoje sortowanie", () => {
    const widok = { id: "v1", name: "Zbieram", filters: [zbieram], sort: [], group_by: "st", layout: "table" as const, hidden_field_ids: [] };
    const s = readSettings({ views: [widok], active_view_id: "v1", filters: [], sort: [{ field_id: "price", dir: "asc" }], group_by: "st" }, fields);
    expect(s).toMatchObject({ filters: [zbieram], sort: [], group_by: null, all_view: { sort: [{ field_id: "price", dir: "asc" }] } });
    expect(viewEquals(s.views[0], s, fields)).toBe(true);
  });
});

describe("komórki i nowy wiersz", () => {
  it("czyta liczby i daty albo mówi, co poprawić", () => {
    expect(parseCell(pole("price"), "1 234,50 zł")).toEqual({ ok: true, value: 1234.5 });
    expect(parseCell(pole("price"), "dużo")).toEqual({ ok: false, message: "To pole przyjmuje tylko liczby." });
    const termin = pole("term", tabela(zakupySzerokie()).fields);
    expect(parseCell(termin, "01.04.2027")).toEqual({ ok: true, value: "2027-04-01" });
    for (const zla of ["31.02.2027", "2027"]) expect(parseCell(termin, zla)).toEqual({ ok: false, message: "Datę wpisz jako dd.mm.rrrr." });
    expect(parseCell(pole("name"), " ")).toEqual({ ok: false, message: "Wiersz musi mieć nazwę." });
    expect(parseCell(pole("desc"), " ")).toEqual({ ok: true, value: null });
  });
  it("pole edycji nie zaokrągla, a ekran tak", () => {
    expect([zwykly(editText(1234.5678, pole("price"))), zwykly(formatNumber(1234.5678, "eur")), cellText(0, pole("price")), cellText(null, pole("price"))]).toEqual(["1 234,5678", "1 234,57 €", "za darmo", "—"]);
  });
  it("powtórzona nazwa jest zajęta tylko wśród wierszy głównych", () => {
    expect([rowNameError("APARAT ", rows, fields), rowNameError("Kuchnia", rows, fields), rowNameError(" ", rows, fields)]).toEqual(["Taki wiersz już jest.", null, "Wpisz nazwę wiersza."]);
  });
  it("wartości nowego wiersza: domyślna opcja szablonu, „Dodano” = dziś, inna data pusta", () => {
    expect(newRowValues(pluginy().blocks[0].fields, DZIS)).toEqual({ st: "st-do-sprawdzenia", add: DZIS });
    expect(newRowValues(tabela(zakupySzerokie()).fields, DZIS)).toEqual({ st: "st-kupione" });
  });
});

describe("kolumny", () => {
  it("zmiana typu mówi, ile przepadnie, i liczy podwiersze", () => {
    const d = { ...draftOf(pole("desc")), type: "number" as const };
    const plan = planColumnChange(pole("desc"), d, rows);
    expect([plan.lost, plan.full]).toEqual([7, 7]);
    expect(changeWarning(pole("desc"), d, rows)).toBe("Nie pasuje do nowego typu: 7 z 7. Te pola będą puste.");
    expect(plan.values).toMatchObject({ a: null, a1: null });
  });
  it("liczba → tekst → liczba wraca do tych samych wartości", () => {
    const naTekst = planColumnChange(pole("price"), { ...draftOf(pole("price")), type: "text" }, rows);
    expect(naTekst.lost).toBe(0);
    const poZmianie = rows.map((r) => ({ ...r, values: { ...r.values, ...(r.id in naTekst.values && { price: naTekst.values[r.id] }) } }));
    const zPowrotem = planColumnChange(naTekst.field, draftOf(pole("price")), poZmianie);
    expect([zPowrotem.lost, zPowrotem.values.a1]).toEqual([0, 9800]);
  });
  it("usunięta opcja czyści swoje wiersze, zmiana nazwy niczego nie rusza", () => {
    const d = draftOf(pole("st"));
    expect(planColumnChange(pole("st"), { ...d, options: d.options.map((o) => ({ ...o, label: `${o.label}!` })) }, rows).values).toEqual({});
    const bez = { ...d, options: d.options.filter((o) => o.id !== "st-pomysł") };
    expect(planColumnChange(pole("st"), bez, rows).values).toEqual({ a4: null, b3: null, c: null });
    expect(changeWarning(pole("st"), bez, rows)).toBe("Usunięta opcja była w 3 wierszach. Te pola będą puste.");
  });
  it("tekst → Wybór bierze opcje z wartości, także po zmianie ich nazw", () => {
    const d = draftWithType(draftOf(pole("desc")), "select", pole("desc"), rows);
    expect(d.options).toHaveLength(7);
    const plan = planColumnChange(pole("desc"), { ...d, options: d.options.map((o, i) => ({ ...o, label: `Opcja ${i}` })) }, rows);
    expect([plan.lost, plan.values.a]).toEqual([0, d.options[0].id]);
  });
  it("kolumna nazwy zmienia tylko nazwę; „Zapisz” dopiero po zmianie", () => {
    const d = draftOf(pole("name"));
    expect(draftChanged(d, pole("name"))).toBe(false);
    expect(planColumnChange(pole("name"), { ...d, name: "Co", type: "number" }, rows)).toMatchObject({ field: { name: "Co", type: "text" }, values: {} });
    expect(draftChanged({ ...draftOf(pole("price")), show: "ring" }, pole("price"))).toBe(true);
  });
  it("błędy okienka i suma zależna od formatu", () => {
    expect(draftErrors({ ...draftOf(pole("desc")), name: "cena" }, fields, "desc").name).toBe("Taka kolumna już jest.");
    expect(draftErrors({ ...draftOf(pole("st")), options: [] }, fields, "st").options).toBe("Dodaj co najmniej jedną opcję.");
    expect(draftErrors({ ...draftOf(pole("price")), max: " " }, fields, "price").max).toBe("Wpisz liczbę większą od zera.");
    const kwota = draftWithFormat(draftOf({ ...pole("price"), config: {} }), "eur");
    expect([kwota.sum, draftWithFormat(kwota, "percent").sum]).toEqual(["sum", "none"]);
  });
  it("zmiana typu zdejmuje sortowanie i warunki tej kolumny, także z widoków", () => {
    const s = readSettings({ filters: [zbieram], sort: [{ field_id: "st", dir: "asc" }], views: [{ id: "v", name: "V", filters: [zbieram], sort: [], group_by: null, layout: "table", hidden_field_ids: [] }] }, fields);
    expect(settingsAfterChange(s, pole("st"), { ...pole("st"), type: "text" })).toMatchObject({ sort: [], filters: [], views: [{ filters: [] }] });
    expect(settingsAfterChange(s, pole("st"), { ...pole("st"), type: "select" })).toMatchObject({ filters: [zbieram] });
    expect(settingsAfterChange(s, pole("st"), pole("st"))).toBeNull();
  });
  it("przenoszenie zostawia ukryte kolumny na miejscu", () => {
    const s = readSettings({ hidden_field_ids: ["desc"] }, fields);
    expect(movedOrder(fields, s, "saved", 0)).toEqual(["saved", "desc", "name", "st", "price"]);
  });
});

describe("filmy", () => {
  it("„+1” i „Koniec sezonu” działają po rolach, więc zmiana nazw ich nie psuje", () => {
    const { fields: f, rows: r } = tabela(filmy());
    const inne = f.map((x) => ({ ...x, name: `${x.name} 2`, config: { ...x.config, options: x.config.options?.map((o) => ({ ...o, label: `${o.label}…` })) } }));
    expect(r.filter((x) => watching(x, inne)).map((x) => x.values.name)).toEqual(["The Last of Us", "Severance"]);
    expect(nextEpisode(r[0], inne)).toEqual({ values: { odc: 5 }, toast: "The Last of Us · sezon 2, odcinek 5" });
    expect(endSeason(r[0], f)).toEqual({ values: { sez: 3, odc: 1 }, toast: "The Last of Us · koniec sezonu, teraz sezon 3, odcinek 1" });
    expect(nextEpisode(r[5], f)).toBeNull();
    expect(nextEpisode(r[0], f.filter((x) => x.id !== "odc"))).toBeNull();
  });
});

describe("karty i tablica", () => {
  it("kolumna „Bez statusu” jest tylko wtedy, gdy ma wiersze", () => {
    const { fields: f, rows: r } = tabela(pluginy());
    expect(boardLanes(f, drzewo({}, f, r)).map((l) => [l.label, l.rows.length])).toEqual([["Używam", 4], ["Do sprawdzenia", 2], ["Porzucone", 1]]);
    const bez = r.map((x, i) => (i ? x : { ...x, values: { name: "X" } }));
    expect(boardLanes(f, drzewo({}, f, bez)).at(-1)).toMatchObject({ id: "", label: "Bez statusu", rows: [{ id: "r0" }] });
  });
  it("karta strony i karta serialu", () => {
    const s = tabela(stronyInternetowe());
    const framer = s.rows.find((x) => x.values.name === "Framer")!;
    expect({ ...cardOf(framer, s.fields, s.rows), price: zwykly(cardOf(framer, s.fields, s.rows).price!) }).toMatchObject({ domain: "framer.com", note: "Strony dla klientów.", rating: "4 / 5", price: "60 zł / mies.", tag: { label: "Narzędzia" } });
    expect(cardOf(s.rows[0], s.fields, s.rows).price).toBe("za darmo");
    expect(cardOf({ ...s.rows[0], values: { name: "Bez ceny" } }, s.fields, s.rows).price).toBeNull();
    const f = tabela(filmy());
    expect(cardOf(f.rows[0], f.fields, f.rows).sub).toBe("Serial · HBO Max · S2 E4");
  });
});

describe("linki", () => {
  it("rozpoznaje adresy, a do href wpuszcza tylko http i https", () => {
    expect(["ikea.com/pl", "https://x.pl", "nic", "a b.pl"].map(isLink)).toEqual([true, true, false, false]);
    expect(["ikea.com/pl", "http://x.pl/", "javascript:alert(1)", "data:text/html,x", ""].map(linkHref)).toEqual(["https://ikea.com/pl", "http://x.pl/", null, null, null]);
    expect(splitLinks("roadmap.sh\n\n nie link \nhttps://mdn.dev")).toEqual({ links: ["roadmap.sh", "https://mdn.dev"], bad: 1 });
    expect([linkName("https://www.roadmap.sh/x"), favicon("www.ikea.com").letter]).toEqual(["Roadmap", "I"]);
  });
});

describe("CSV", () => {
  const plik = (t: string) => parseCsv(t);
  const plan = (t: string, skip = true) => importPlan(plik(t), suggestMapping(plik(t).header, fields), fields, rows, skip);
  it("pomija powtórzone, dodaje kolumny i nieznane opcje", () => {
    const p = plan("Rzecz;Status;Cena;Uwagi\nLampa;Pomysł;240;do biurka\nDywan;Nowy;1 890,50 zł;\naparat;Kupione;1;x\n;;;\n");
    expect([p.error, p.duplicates, p.rows.length]).toEqual([null, ["aparat"], 2]);
    const [uwagi] = p.newFields;
    expect([uwagi.name, uwagi.type]).toEqual(["Uwagi", "text"]);
    expect(p.newOptions.st.map((o) => [o.label, o.color])).toEqual([["Nowy", "#dc2626"]]);
    expect(p.rows[0].values).toEqual({ name: "Lampa", st: "st-pomysł", price: 240, [uwagi.id]: "do biurka" });
    expect(p.rows[1].values).toEqual({ name: "Dywan", st: p.newOptions.st[0].id, price: 1890.5 });
    expect(p.rows.map((r) => r.position)).toEqual([12, 13]);
    expect(plan("Rzecz\nAparat", false).rows).toHaveLength(1);
  });
  it("podgląd liczy tyle wierszy, ile doda import, także podwiersze", () => {
    const csv = plik("Rzecz;Wiersz nadrzędny\nRemont mieszkania;\nKuchnia;Remont mieszkania\nBalkon;Remont mieszkania\nOgród;\nAltana;Ogród\n");
    for (const [skip, nested, ile] of [[true, true, 3], [false, true, 5], [true, false, 4]] as const) {
      const p = importPreview(csv, suggestMapping(csv.header, fields), fields, rows, skip, nested);
      expect(p).toEqual({ error: null, duplicates: ["Remont mieszkania"], count: ile, warnings: {} });
      expect(importPlan(csv, suggestMapping(csv.header, fields), fields, rows, skip, nested).rows).toHaveLength(ile);
    }
  });
  it("podgląd mówi, ile wartości nie pasuje do typu kolumny, licząc tylko dodawane wiersze", () => {
    const csv = plik("Rzecz;Cena;Status\nLampa;dużo;Nowy\nDywan;12 zł;\nFotel;ok. 5;\nSzafa;;\nAparat;brak;\n");
    const ostrzezenia = (skip: boolean) => importPreview(csv, suggestMapping(csv.header, fields), fields, rows, skip).warnings;
    expect(ostrzezenia(true)).toEqual({ 1: "Nie pasuje do typu kolumny: 2 z 3. Te pola będą puste." });
    expect(ostrzezenia(false)).toEqual({ 1: "Nie pasuje do typu kolumny: 3 z 4. Te pola będą puste." });
  });
  it("ta sama kolumna dwa razy albo brak nazwy blokują import", () => {
    const csv = plik("A;B\n1;2");
    const cel = (field_id: string, column: number) => ({ column, target: { kind: "field" as const, field_id } });
    expect(importPlan(csv, [cel("price", 0), cel("price", 1)], fields, rows, true).error).toBe("Kolumna „Cena” jest wybrana dwa razy.");
    expect(importPlan(csv, [cel("price", 0)], fields, rows, true).error).toBe("Wskaż, która kolumna pliku to „Rzecz”.");
  });
  it("eksport oddaje podwiersze z nadrzędnym, a import je odtwarza", () => {
    const e = exportCsv("Zakupy na łódź", fields, rows, null);
    expect([e.name, e.count]).toEqual(["zakupy-na-lodz.csv", 12]);
    expect(e.text.split("\r\n")[2]).toBe("Kuchnia,\"Meble, blat i sprzęt\",Zbieram,9800,60,Remont mieszkania");
    const csv = plik(e.text);
    const p = importPlan(csv, suggestMapping(csv.header, fields), fields, [], false);
    expect(p.newFields).toEqual([]);
    const remont = p.rows.find((r) => r.values.name === "Remont mieszkania")!;
    expect(p.rows.filter((r) => r.parentId === remont.id).map((r) => r.values.name)).toEqual(["Kuchnia", "Łazienka", "Podłogi", "Oświetlenie"]);
    // Drugi raz do tej samej tabeli nie dokłada niczego
    expect(importPlan(csv, suggestMapping(csv.header, fields), fields, rows, true).rows).toEqual([]);
    expect(exportCsv("", fields, rows, ["c", "d"]).text).not.toContain("Wiersz nadrzędny");
  });
  it("przy zakładaniu strony rozpoznaje typy, a kody i mieszane kolumny zostawia tekstem", () => {
    const csv = plik("Nazwa;Adres;Kategoria;Ocena;Cena;Dodano;Gotowe;Kod;Różne\nMDN;mdn.dev;Nauka;5;12 zł;01.02.2026;tak;00123;1\nRegex101;regex101.com;Narzędzia;4;3,50 zł;2026-02-03;nie;00456;x\nCan I use;caniuse.com;Narzędzia;4;;;;;");
    expect(detectColumns(csv).map((k) => k.type)).toEqual(["text", "url", "select", "rating", "number", "date", "checkbox", "text", "text"]);
    const s = pageFromCsv(csv);
    expect(s.fields[4].config).toEqual({ number_format: "pln" });
    expect(s.fields[2].config.options!.map((o) => o.label)).toEqual(["Nauka", "Narzędzia"]);
    expect(Object.values(s.rows[0].values)).toContain("2026-02-01");
    expect(s.rows).toHaveLength(3);
  });
});

describe("kolumny z dawnych tabel", () => {
  it("kwota cykliczna i data odnowienia dają się czytać, edytować i zamienić na zwykłą kolumnę", () => {
    const kwota: PageField = { id: "k", name: "Cena", type: "recurring", config: {}, position: 9, isTitle: false };
    const odnowienie: PageField = { ...kwota, id: "o", type: "renewal" };
    expect(zwykly(cellText({ amount: 1249.5, cycle: "year" }, kwota).replace("\u00a0", " "))).toBe("1 249,50 zł / rok");
    expect(cellText("2026-11-21", odnowienie)).toBe("21.11.2026");
    expect(parseCell(kwota, "249,99 zł / rok")).toEqual({ ok: true, value: { amount: 249.99, cycle: "year" } });
    expect(parseCell(kwota, "43")).toEqual({ ok: true, value: { amount: 43, cycle: "month" } });
    expect(parseCell(kwota, "dużo").ok).toBe(false);
    expect(parseCell(odnowienie, "21.11.2026")).toEqual({ ok: true, value: "2026-11-21" });
    const wiersze = [{ ...rows[0], values: { ...rows[0].values, k: { amount: 43, cycle: "month" } } }];
    expect(planColumnChange(kwota, { ...draftOf(kwota), type: "number" }, wiersze)).toMatchObject({ values: { [rows[0].id]: 43 }, lost: 0 });
  });
});

describe("zaznaczanie", () => {
  it("nadrzędny obejmuje podwiersze, a odznaczenie jednego zostawia pozostałe", () => {
    let z = toggleRow(wiersz("a2"), new Set<string>(), rows);
    z = toggleRow(wiersz("a"), z, rows);
    expect([...z]).toEqual(["a"]);
    expect(isRowSelected(wiersz("a1"), z)).toBe(true);
    z = toggleRow(wiersz("a1"), z, rows);
    expect([...z]).toEqual(["a2", "a3", "a4"]);
    expect([...toggleRow(wiersz("a2"), z, rows)]).toEqual(["a3", "a4"]);
  });
});

it("splitText: nic nie ginie, nie tnie słów ani znaków złożonych z dwóch", () => {
  const slowa = Array.from({ length: 3000 }, (_, i) => `s${i}`).join(" ");
  const czesci = splitText(slowa);
  expect(czesci.join(" ")).toBe(slowa);
  const emoji = `a${"😀".repeat(4000)}`;
  expect(splitText(emoji).join("")).toBe(emoji);
  for (const c of [...czesci, ...splitText(emoji)]) {
    expect(c.length).toBeLessThanOrEqual(5000);
    expect(c.isWellFormed()).toBe(true);
  }
  expect(splitText("krótki")).toEqual(["krótki"]);
});
