import { describe, expect, it } from "vitest";

import { parseCsv, suggestMapping } from "./csv";
import {
  activeLayout, addView, applySettings, boardField, boardLanes, calendarDays, cellText, cellValue, columnSums, changeLayout, changeWarning, dateField, detectColumns, draftChanged, draftErrors, draftOf, draftWithFormat,
  draftWithType, duplicateView, editText, endSeason, exportCsv, favicon, filterChip, formatNumber, importPlan, importPreview, isLink, isReady, isRowSelected, linkHref, linkName, meter, movedOrder,
  neededColumn, newRowValues, nextEpisode, pageFromCsv, parseCell, planColumnChange, readSettings, removeView, renameView, rowProps, settingsAfterChange, storedSettings, toggleRow, valuesFromFilters, viewHits,
  visibleTree, watching,
  type FilterCond, type PageField, type PageRow, type TreeOptions,
} from "./page-model";
import { DZIS, filmy, pluginy, stronyInternetowe, zakupy, zakupySzerokie } from "./test-data";

const { fields, rows } = zakupy();
const pole = (id: string, lista: PageField[] = fields) => lista.find((f) => f.id === id)!;
const wiersz = (id: string, lista: PageRow[] = rows) => lista.find((r) => r.id === id)!;
const drzewo = (o: Partial<TreeOptions> = {}, f = fields, r = rows) => visibleTree(f, r, { query: "", filters: [], sort: [], expanded: new Set(), today: DZIS, ...o });
const ids = (t: ReturnType<typeof drzewo>) => t.nodes.map((n) => n.row.id);
const zbieram: FilterCond = { field_id: "st", op: "in", value: ["st-zbieram"] };
const zwykly = (t: string) => t.replaceAll(" ", " ");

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
  const cena = (t: ReturnType<typeof drzewo>) => zwykly(columnSums([pole("price")], t.nodes, t.rows)[0]!.text);
  it("pod kolumną każda kwota liczy się raz; filtr liczy tylko pasujące", () => {
    expect(columnSums(fields, drzewo().nodes, rows).map((s) => s?.label ?? null)).toEqual([null, null, null, "suma", null]);
    expect(cena(drzewo())).toBe("40 500 zł");
    const t = drzewo({ filters: [zbieram] });
    expect(ids(t)).toEqual(["a", "b", "d"]);
    expect(cena(t)).toBe("34 250 zł");
  });
  it("pasuje tylko podwiersz: nadrzędny zostaje z samymi pasującymi", () => {
    const t = drzewo({ filters: [{ field_id: "st", op: "in", value: ["st-kupione"] }] });
    expect(ids(t)).toEqual(["a", "b", "e"]);
    expect(t.order).toEqual(["a", "a3", "b", "b1", "e"]);
    expect(cena(t)).toBe("7 750 zł");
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
    const { fields: f, rows: r } = zakupySzerokie();
    for (const dir of ["asc", "desc"] as const) expect(ids(drzewo({ sort: [{ field_id: "term", dir }] }, f, r)).slice(-2)).toEqual(["c", "e"]);
  });
});

describe("filtry", () => {
  const { fields: f, rows: r } = zakupySzerokie();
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
  const cena = { field_id: "price", dir: "desc" as const };
  it("dawny zapis: „Wszystkie” jest pierwszym widokiem, a zapisany następnym", () => {
    const widok = { id: "v1", name: "Zbieram", filters: [zbieram], sort: [], group_by: "st", hidden_field_ids: [] };
    const s = readSettings({ layout: "board", sort: [cena], hidden_field_ids: ["desc", "name", "nie-ma"], views: [widok], active_view_id: null }, fields);
    expect(s.views.map((v) => [v.id, v.name, v.layout, v.filters.length])).toEqual([["all", "Tablica", "board", 0], ["v1", "Zbieram", "table", 1]]);
    // Kolumny nazwy nie da się ukryć, a śladów po usuniętej nie ma
    expect(s).toMatchObject({ active_view_id: "all", layout: "board", sort: [cena], hidden_field_ids: ["desc"] });
  });
  it("dawny zapis z otwartym widokiem: bierze on to, co było na ekranie, a „Wszystkie” swój stan", () => {
    const widok = { id: "v1", name: "Tabela", filters: [], sort: [], hidden_field_ids: [] };
    const s = readSettings({ filters: [zbieram], sort: [cena], hidden_field_ids: [], all_view: { sort: [{ field_id: "st", dir: "asc" }] }, views: [widok], active_view_id: "v1" }, fields);
    expect(s).toMatchObject({ active_view_id: "v1", filters: [zbieram], sort: [cena] });
    expect(s.views.map((v) => v.name)).toEqual(["Tabela", "Tabela 2"]);
    expect(s.views[0]).toMatchObject({ id: "all", filters: [], sort: [{ field_id: "st", dir: "asc" }] });
  });
  it("najdawniejszy zapis bez all_view: filtry i sortowanie należały do „Wszystkich”", () => {
    const widok = { id: "v1", name: "Zbieram", filters: [zbieram], sort: [], group_by: "st", hidden_field_ids: [] };
    const s = readSettings({ views: [widok], active_view_id: "v1", filters: [], sort: [cena] }, fields);
    expect(s).toMatchObject({ active_view_id: "v1", filters: [zbieram], sort: [] });
    expect(s.views[0]).toMatchObject({ id: "all", sort: [cena] });
  });
  it("nowy zapis wraca bez zmian, a pusty albo zepsuty daje jedną Tabelę", () => {
    const { settings } = zakupy();
    expect(storedSettings(readSettings(settings, fields))).toEqual(settings);
    for (const zly of [null, {}, { version: 2, views: [] }, { version: 2, views: "x" }]) expect(readSettings(zly, fields).views.map((v) => [v.name, v.layout])).toEqual([["Tabela", "table"]]);
  });
  it("applySettings zmienia tylko otwarty widok, a przejście pokazuje stan innego", () => {
    const s = readSettings(zakupy().settings, fields);
    const zmieniony = applySettings(s, { filters: [zbieram], hidden_field_ids: ["st"] });
    expect(zmieniony.views.map((v) => v.filters.length)).toEqual([1, 0, 1]);
    const lista = applySettings(zmieniony, { active_view_id: "v2" });
    expect(lista).toMatchObject({ layout: "list", hidden_field_ids: ["desc"], sort: [cena] });
    expect(applySettings(lista, { active_view_id: "v0" })).toMatchObject({ filters: [zbieram], hidden_field_ids: ["st"] });
  });
  it("dodanie, kopia, nazwa i usunięcie; ostatni widok zostaje", () => {
    let s = readSettings(null, fields);
    expect(removeView(s, "all")).toEqual({});
    s = applySettings(s, addView(s, "table"));
    expect([s.views.map((v) => v.name), s.active_view_id]).toEqual([["Tabela", "Tabela 2"], s.views[1].id]);
    s = applySettings(s, duplicateView(s, "all"));
    expect([s.views.map((v) => v.name), s.active_view_id]).toEqual([["Tabela", "Tabela 3", "Tabela 2"], s.views[1].id]);
    expect(renameView(s, "all", "  ")).toEqual({});
    s = applySettings(s, renameView(s, "all", " Moje "));
    s = applySettings(s, removeView(s, s.active_view_id));
    expect([s.views.map((v) => v.name), s.active_view_id]).toEqual([["Moje", "Tabela 2"], "all"]);
  });
  it("changeLayout przemianowuje tylko nazwę nadaną od układu", () => {
    const s = readSettings(zakupy().settings, fields);
    expect(applySettings(s, changeLayout(s, "board")).views.map((v) => [v.name, v.layout])).toEqual([["Tablica 2", "board"], ["Tablica", "board"], ["Zbieram", "list"]]);
    const zbieramy = applySettings(s, { active_view_id: "v2" });
    expect(applySettings(zbieramy, changeLayout(zbieramy, "cards")).views[2]).toMatchObject({ name: "Zbieram", layout: "cards", filters: [zbieram] });
    expect(changeLayout(s, "table").views).toEqual(s.views);
  });
  it("brakująca kolumna: Status dla Tablicy, Data dla Kalendarza; bez niej widok wraca do Tabeli", () => {
    const tytul = fields.slice(0, 1);
    expect(neededColumn("board", tytul)).toMatchObject({ name: "Status", type: "status", options: [{ label: "Do zrobienia" }, { label: "W trakcie" }, { label: "Gotowe" }] });
    expect(neededColumn("calendar", [{ ...tytul[0], name: "data" }])).toMatchObject({ name: "Data 2", type: "date" });
    expect([neededColumn("board", fields), neededColumn("list", tytul)]).toEqual([null, null]);
    expect(activeLayout(readSettings({ layout: "board" }, tytul), tytul)).toBe("table");
  });
  it("liczba trafień liczy też podwiersze", () => {
    expect(viewHits([zbieram], fields, rows, DZIS)).toBe(3);
  });
});

describe("komórki i nowy wiersz", () => {
  it("czyta liczby i daty albo mówi, co poprawić", () => {
    expect(parseCell(pole("price"), "1 234,50 zł")).toEqual({ ok: true, value: 1234.5 });
    expect(parseCell(pole("price"), "dużo")).toEqual({ ok: false, message: "To pole przyjmuje tylko liczby." });
    const termin = pole("term", zakupySzerokie().fields);
    expect(parseCell(termin, "01.04.2027")).toEqual({ ok: true, value: "2027-04-01" });
    for (const zla of ["31.02.2027", "2027"]) expect(parseCell(termin, zla)).toEqual({ ok: false, message: "Datę wpisz jako dd.mm.rrrr." });
    expect(parseCell(pole("name"), " ")).toEqual({ ok: true, value: null });
    expect(parseCell(pole("desc"), " ")).toEqual({ ok: true, value: null });
  });
  it("pole edycji nie zaokrągla, a ekran tak", () => {
    expect([zwykly(editText(1234.5678, pole("price"))), zwykly(formatNumber(1234.5678, "eur")), cellText(0, pole("price")), cellText(null, pole("price"))]).toEqual(["1 234,5678", "1 234,57 €", "za darmo", "—"]);
  });
  it("wartości nowego wiersza: domyślna opcja szablonu, „Dodano” = dziś, inna data pusta", () => {
    expect(newRowValues(pluginy().fields, DZIS)).toEqual({ st: "st-do-sprawdzenia", add: DZIS });
    expect(newRowValues(zakupySzerokie().fields, DZIS)).toEqual({ st: "st-kupione" });
  });
  it("nowy wiersz bierze z filtra pierwszą opcję z warunków „to”", () => {
    expect(valuesFromFilters([{ ...zbieram, value: ["nie-ma", "st-pomysł", "st-zbieram"] }, { field_id: "price", op: "gte", value: "5" }, { field_id: "st", op: "not_in", value: ["st-kupione"] }], fields)).toEqual({ st: "st-zbieram" });
    expect(valuesFromFilters([{ field_id: "st", op: "in", value: [] }], fields)).toEqual({});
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
    expect(settingsAfterChange(s, pole("st"), { ...pole("st"), type: "text" })).toMatchObject({ sort: [], filters: [], views: [{ sort: [], filters: [] }, { filters: [] }] });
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
    const { fields: f, rows: r } = filmy();
    const inne = f.map((x) => ({ ...x, name: `${x.name} 2`, config: { ...x.config, options: x.config.options?.map((o) => ({ ...o, label: `${o.label}…` })) } }));
    expect(r.filter((x) => watching(x, inne)).map((x) => x.values.name)).toEqual(["The Last of Us", "Severance"]);
    expect(nextEpisode(r[0], inne)).toEqual({ values: { odc: 5 }, toast: "The Last of Us · sezon 2, odcinek 5" });
    expect(endSeason(r[0], f)).toEqual({ values: { sez: 3, odc: 1 }, toast: "The Last of Us · koniec sezonu, teraz sezon 3, odcinek 1" });
    expect(nextEpisode(r[5], f)).toBeNull();
    expect(nextEpisode(r[0], f.filter((x) => x.id !== "odc"))).toBeNull();
  });
});

describe("tablica, właściwości i kalendarz", () => {
  it("kolumna „Bez statusu” jest tylko wtedy, gdy ma wiersze; grupować da się też po Wyborze", () => {
    const { fields: f, rows: r } = pluginy();
    const status = boardField(f)!;
    expect(status.id).toBe("st");
    expect(boardLanes(status, drzewo({}, f, r)).map((l) => [l.label, l.rows.length])).toEqual([["Używam", 4], ["Do sprawdzenia", 2], ["Porzucone", 1]]);
    const bez = r.map((x, i) => (i ? x : { ...x, values: { name: "X" } }));
    expect(boardLanes(status, drzewo({}, f, bez)).at(-1)).toMatchObject({ id: "", label: "Bez statusu", rows: [{ id: "r0" }] });
    const cat = boardField(f, { group_by: "cat" })!;
    expect(boardLanes(cat, drzewo({}, f, bez)).map((l) => l.label)).toEqual(["Workflow", "Frontend", "Bezpieczeństwo", "Dane", "Design", "Bez wyboru"]);
  });
  it("właściwości: bez nazwy, ukrytych, pustych, zer i kolumny grupującej", () => {
    const s = stronyInternetowe();
    const u = readSettings(s.settings, s.fields);
    const teksty = (nazwa: string, ust = u, skip?: string) => rowProps(s.rows.find((x) => x.values.name === nazwa)!, s.fields, ust, s.rows, skip).map((p) => zwykly(p.text));
    expect(teksty("Framer")).toEqual(["framer.com", "Narzędzia", "★★★★", "Strony dla klientów."]);
    const zKosztem = applySettings(u, { hidden_field_ids: [] });
    expect(teksty("Framer", zKosztem, "cat")).toEqual(["framer.com", "★★★★", "60 zł", "Strony dla klientów."]);
    expect(teksty("LeetCode", zKosztem)).toEqual(["leetcode.com", "Nauka", "★★★"]);
    const f = filmy();
    expect(rowProps(f.rows[0], f.fields, readSettings(null, f.fields), f.rows).map((p) => p.text)).toContain("Sezon 2");
    // Nadrzędny pokazuje sumę podwierszy
    expect(rowProps(wiersz("a"), fields, readSettings(null, fields), rows).map((p) => zwykly(p.text))).toEqual(["Do końca wakacji", "Zbieram", "21 400 zł", "45%"]);
  });
  it("kalendarz: pełne tygodnie od poniedziałku, wiersze w swoim dniu, licznik bez daty", () => {
    const { fields: f, rows: r } = zakupySzerokie();
    const termin = dateField(f)!;
    const { days, undated } = calendarDays("2026-11", termin, drzewo({}, f, r));
    expect([days.length, days[0].iso, days.at(-1)!.iso, days[0].outside, days[5].weekend]).toEqual([42, "2026-10-26", "2026-12-06", true, true]);
    expect(days.filter((d) => d.rows.length).map((d) => [d.iso, d.rows.map((x) => x.id)])).toEqual([["2026-11-10", ["a3"]], ["2026-11-20", ["b2"]]]);
    expect(undated).toBe(5);
    expect(calendarDays("2027-02", termin, drzewo({}, f, r)).days).toHaveLength(28);
  });
  it("kalendarz z filtrem pomija nadrzędny, który sam nie pasuje", () => {
    const { fields: f, rows: r } = zakupySzerokie();
    const t = drzewo({ filters: [{ field_id: "st", op: "in", value: ["st-kupione"] }] }, f, r);
    const widoczne = (m: string) => calendarDays(m, dateField(f)!, t).days.flatMap((d) => d.rows.map((x) => x.id));
    expect([widoczne("2026-11"), widoczne("2027-08")]).toEqual([["a3"], []]);
  });
});

describe("linki", () => {
  it("rozpoznaje adresy, a do href wpuszcza tylko http i https", () => {
    expect(["ikea.com/pl", "https://x.pl", "nic", "a b.pl"].map(isLink)).toEqual([true, true, false, false]);
    expect(["ikea.com/pl", "http://x.pl/", "javascript:alert(1)", "data:text/html,x", ""].map(linkHref)).toEqual(["https://ikea.com/pl", "http://x.pl/", null, null, null]);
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
    for (const [skip, ile] of [[true, 3], [false, 5]] as const) {
      const p = importPreview(csv, suggestMapping(csv.header, fields), fields, rows, skip);
      expect(p).toEqual({ error: null, duplicates: ["Remont mieszkania"], count: ile, warnings: {} });
      expect(importPlan(csv, suggestMapping(csv.header, fields), fields, rows, skip).rows).toHaveLength(ile);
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
