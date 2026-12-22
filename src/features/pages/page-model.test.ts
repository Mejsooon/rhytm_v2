import { describe, expect, it } from "vitest";

import { parseCsv, suggestMapping } from "./csv";
import {
  activeLayout, addView, applySettings, boardField, boardLanes, calendarDays, cellText, cellValue, columnSums, changeLayout, changeWarning, dateField, detectColumns, draftChanged, draftErrors, draftOf, draftWithFormat,
  draftWithType, duplicateView, editText, endSeason, exportCsv, favicon, filterChip, formatNumber, importPlan, importPreview, isLink, isReady, isRowSelected, linkHref, linkName, meter, movedOrder,
  neededColumn, newRowValues, nextEpisode, optionsFromText, pageFromCsv, parseCell, planColumnChange, readSettings, removeView, renameView, rowProps, settingsAfterChange, storedSettings, toggleRow, valuesFromFilters, viewHits,
  visibleTree, watching,
  type FilterCond, type PageField, type PageRow, type TreeOptions,
} from "./page-model";
import { TODAY, filmsDatabase, pluginsDatabase, websitesDatabase, shoppingDatabase, wideShoppingDatabase } from "./test-data";

const { fields, rows } = shoppingDatabase();
const field = (id: string, list: PageField[] = fields) => list.find((f) => f.id === id)!;
const row = (id: string, list: PageRow[] = rows) => list.find((r) => r.id === id)!;
const treeOf = (o: Partial<TreeOptions> = {}, f = fields, r = rows) => visibleTree(f, r, { query: "", filters: [], sort: [], expanded: new Set(), today: TODAY, ...o });
const ids = (t: ReturnType<typeof treeOf>) => t.nodes.map((n) => n.row.id);
const collecting: FilterCond = { field_id: "st", op: "in", value: ["st-zbieram"] };
const plain = (t: string) => t.replaceAll(" ", " ");

describe("children and sums", () => {
  it("a parent is the sum of its children, and a percentage stays its own", () => {
    expect(cellValue(row("a"), field("price"), rows)).toBe(21400);
    expect(plain(cellText(21400, field("price")))).toBe("21 400 zł");
    expect(cellValue(row("a"), field("saved"), rows)).toBe(45);
  });
  it("its own number returns after the children are deleted", () => {
    const r = rows.filter((x) => x.parentId !== "a").map((x) => (x.id === "a" ? { ...x, values: { ...x.values, price: 500 } } : x));
    expect(cellValue(row("a", r), field("price"), r)).toBe(500);
  });
  it("without a number in any child the sum is empty, not \"za darmo\"", () => {
    const withoutPrices = rows.map((x) => (x.parentId === "a" ? { ...x, values: { ...x.values, price: null } } : x));
    expect(cellText(cellValue(row("a", withoutPrices), field("price"), withoutPrices), field("price"))).toBe("—");
    const zero = withoutPrices.map((x) => (x.id === "a1" ? { ...x, values: { ...x.values, price: 0 } } : x));
    expect(cellText(cellValue(row("a", zero), field("price"), zero), field("price"))).toBe("za darmo");
  });
  const priceSum = (t: ReturnType<typeof treeOf>) => plain(columnSums([field("price")], t.nodes, t.rows)[0]!.text);
  it("below a column every amount counts once; a filter counts only matching ones", () => {
    expect(columnSums(fields, treeOf().nodes, rows).map((s) => s?.label ?? null)).toEqual([null, null, null, "suma", null]);
    expect(priceSum(treeOf())).toBe("40 500 zł");
    const t = treeOf({ filters: [collecting] });
    expect(ids(t)).toEqual(["a", "b", "d"]);
    expect(priceSum(t)).toBe("34 250 zł");
  });
  it("only a child matches: the parent stays with the matching ones only", () => {
    const t = treeOf({ filters: [{ field_id: "st", op: "in", value: ["st-kupione"] }] });
    expect(ids(t)).toEqual(["a", "b", "e"]);
    expect(t.order).toEqual(["a", "a3", "b", "b1", "e"]);
    expect(priceSum(t)).toBe("7 750 zł");
  });
  it("a bar shows 46% of the largest in the column, a ring counts from 100%", () => {
    expect(meter(9800, field("price"), rows)).toMatchObject({ show: "bar", color: "#3f7350" });
    expect(plain(meter(9800, field("price"), rows)!.label)).toBe("46% z 21 400 zł");
    expect(meter(60, field("saved"), rows)).toMatchObject({ show: "ring", percent: 60, label: "60% z 100%" });
    const customMax = { ...field("price"), config: { ...field("price").config, max: 4900 } };
    expect(meter(9800, customMax, rows)!.percent).toBe(100);
    expect(meter(null, field("price"), rows)).toBeNull();
  });
});

describe("searching and sorting", () => {
  it("searches children and ignores diacritics", () => {
    const t = treeOf({ query: "lazienka" });
    expect(t.order).toEqual(["a", "a1", "a2", "a3", "a4"]);
    expect(ids(treeOf({ query: "9 800" }))).toEqual(["a"]);
    expect(ids(treeOf({ query: "xyz" }))).toEqual([]);
  });
  it("sorts top-level rows by sum, empty ones last in both directions", () => {
    expect(ids(treeOf({ sort: [{ field_id: "price", dir: "desc" }] }))).toEqual(["a", "d", "b", "c", "e"]);
    const { fields: f, rows: r } = wideShoppingDatabase();
    for (const dir of ["asc", "desc"] as const) expect(ids(treeOf({ sort: [{ field_id: "term", dir }] }, f, r)).slice(-2)).toEqual(["c", "e"]);
  });
});

describe("filters", () => {
  const { fields: f, rows: r } = wideShoppingDatabase();
  it("a condition without a value, with a bad one or with a mismatched type filters nothing", () => {
    for (const c of [
      { field_id: "st", op: "in", value: [] },
      { field_id: "price", op: "gte", value: "dużo" },
      { field_id: "term", op: "before", value: "31.02.2027" },
      { field_id: "price", op: "contains", value: "9" },
      { field_id: "nie-ma", op: "empty" },
    ] as FilterCond[]) {
      expect(isReady(c, f)).toBe(false);
      expect(ids(treeOf({ filters: [c] }, f, r))).toHaveLength(5);
    }
  });
  it("a number and a date accept text from the field; \"after\" is inclusive, \"within\" counts from today", () => {
    expect(ids(treeOf({ filters: [{ field_id: "price", op: "gte", value: "6 900" }] }, f, r))).toEqual(["a", "d"]);
    expect(ids(treeOf({ filters: [{ field_id: "term", op: "after", value: "31.08.2027" }] }, f, r))).toEqual(["a"]);
    const t = treeOf({ filters: [{ field_id: "term", op: "within_days", value: "3" }] }, f, r);
    expect(t.order).toEqual(["b", "b2"]);
  });
  it("chip texts", () => {
    expect(filterChip(collecting, f)).toBe("Status: Zbieram");
    expect(plain(filterChip({ field_id: "price", op: "gte", value: "2000" }, f)!)).toBe("Cena co najmniej 2 000 zł");
    expect(filterChip({ field_id: "term", op: "within_days", value: 30 }, f)).toBe("Termin w ciągu 30 dni");
    expect(filterChip({ field_id: "term", op: "before", value: "2027-01-31" }, f)).toBe("Termin przed 31.01.2027");
    expect(filterChip({ field_id: "desc", op: "empty" }, f)).toBe("Opis jest puste");
    expect(filterChip({ field_id: "st", op: "in", value: [] }, f)).toBeNull();
  });
});

describe("views", () => {
  const byPrice = { field_id: "price", dir: "desc" as const };
  it("old record: \"Wszystkie\" is the first view and the saved one is next", () => {
    const view = { id: "v1", name: "Zbieram", filters: [collecting], sort: [], group_by: "st", hidden_field_ids: [] };
    const s = readSettings({ layout: "board", sort: [byPrice], hidden_field_ids: ["desc", "name", "nie-ma"], views: [view], active_view_id: null }, fields);
    expect(s.views.map((v) => [v.id, v.name, v.layout, v.filters.length])).toEqual([["all", "Tablica", "board", 0], ["v1", "Zbieram", "table", 1]]);
    // The name column cannot be hidden, and a deleted one leaves no trace
    expect(s).toMatchObject({ active_view_id: "all", layout: "board", sort: [byPrice], hidden_field_ids: ["desc"] });
  });
  it("old record with an open view: it takes what was on screen, and \"Wszystkie\" its own state", () => {
    const view = { id: "v1", name: "Tabela", filters: [], sort: [], hidden_field_ids: [] };
    const s = readSettings({ filters: [collecting], sort: [byPrice], hidden_field_ids: [], all_view: { sort: [{ field_id: "st", dir: "asc" }] }, views: [view], active_view_id: "v1" }, fields);
    expect(s).toMatchObject({ active_view_id: "v1", filters: [collecting], sort: [byPrice] });
    expect(s.views.map((v) => v.name)).toEqual(["Tabela", "Tabela 2"]);
    expect(s.views[0]).toMatchObject({ id: "all", filters: [], sort: [{ field_id: "st", dir: "asc" }] });
  });
  it("the oldest record without all_view: filters and sorting belonged to \"Wszystkich\"", () => {
    const view = { id: "v1", name: "Zbieram", filters: [collecting], sort: [], group_by: "st", hidden_field_ids: [] };
    const s = readSettings({ views: [view], active_view_id: "v1", filters: [], sort: [byPrice] }, fields);
    expect(s).toMatchObject({ active_view_id: "v1", filters: [collecting], sort: [] });
    expect(s.views[0]).toMatchObject({ id: "all", sort: [byPrice] });
  });
  it("a new record returns unchanged, an empty or broken one gives a single table", () => {
    const { settings } = shoppingDatabase();
    expect(storedSettings(readSettings(settings, fields))).toEqual(settings);
    for (const bad of [null, {}, { version: 2, views: [] }, { version: 2, views: "x" }]) expect(readSettings(bad, fields).views.map((v) => [v.name, v.layout])).toEqual([["Tabela", "table"]]);
  });
  it("applySettings changes only the open view, and switching shows the state of the other", () => {
    const s = readSettings(shoppingDatabase().settings, fields);
    const bump = applySettings(s, { filters: [collecting], hidden_field_ids: ["st"] });
    expect(bump.views.map((v) => v.filters.length)).toEqual([1, 0, 1]);
    const list = applySettings(bump, { active_view_id: "v2" });
    expect(list).toMatchObject({ layout: "list", hidden_field_ids: ["desc"], sort: [byPrice] });
    expect(applySettings(list, { active_view_id: "v0" })).toMatchObject({ filters: [collecting], hidden_field_ids: ["st"] });
  });
  it("adding, copying, renaming and deleting; the last view stays", () => {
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
  it("changeLayout renames only a name taken from the layout", () => {
    const s = readSettings(shoppingDatabase().settings, fields);
    expect(applySettings(s, changeLayout(s, "board")).views.map((v) => [v.name, v.layout])).toEqual([["Tablica 2", "board"], ["Tablica", "board"], ["Zbieram", "list"]]);
    const collectingView = applySettings(s, { active_view_id: "v2" });
    expect(applySettings(collectingView, changeLayout(collectingView, "cards")).views[2]).toMatchObject({ name: "Zbieram", layout: "cards", filters: [collecting] });
    expect(changeLayout(s, "table").views).toEqual(s.views);
  });
  it("the missing column: Status for the board, a date for the calendar; without it the view returns to the table", () => {
    const title = fields.slice(0, 1);
    expect(neededColumn("board", title)).toMatchObject({ name: "Status", type: "status", options: [{ label: "Do zrobienia" }, { label: "W trakcie" }, { label: "Gotowe" }] });
    expect(neededColumn("calendar", [{ ...title[0], name: "data" }])).toMatchObject({ name: "Data 2", type: "date" });
    expect([neededColumn("board", fields), neededColumn("list", title)]).toEqual([null, null]);
    expect(activeLayout(readSettings({ layout: "board" }, title), title)).toBe("table");
  });
  it("the hit count includes children", () => {
    expect(viewHits([collecting], fields, rows, TODAY)).toBe(3);
  });
});

describe("cells and a new row", () => {
  it("reads numbers and dates or says what to fix", () => {
    expect(parseCell(field("price"), "1 234,50 zł")).toEqual({ ok: true, value: 1234.5 });
    expect(parseCell(field("price"), "dużo")).toEqual({ ok: false, message: "To pole przyjmuje tylko liczby." });
    const dueField = field("term", wideShoppingDatabase().fields);
    expect(parseCell(dueField, "01.04.2027")).toEqual({ ok: true, value: "2027-04-01" });
    for (const bad of ["31.02.2027", "2027"]) expect(parseCell(dueField, bad)).toEqual({ ok: false, message: "Datę wpisz jako dd.mm.rrrr." });
    expect(parseCell(field("name"), " ")).toEqual({ ok: true, value: null });
    expect(parseCell(field("desc"), " ")).toEqual({ ok: true, value: null });
  });
  it("the edit field does not round, the screen does", () => {
    expect([plain(editText(1234.5678, field("price"))), plain(formatNumber(1234.5678, "eur")), cellText(0, field("price")), cellText(null, field("price"))]).toEqual(["1 234,5678", "1 234,57 €", "za darmo", "—"]);
  });
  it("values of a new row: the default option of the template, \"Dodano\" = today, any other date empty", () => {
    expect(newRowValues(pluginsDatabase().fields, TODAY)).toEqual({ st: "st-do-sprawdzenia", add: TODAY });
    expect(newRowValues(wideShoppingDatabase().fields, TODAY)).toEqual({ st: "st-kupione" });
  });
  it("a new row takes the first option of \"is\" conditions from the filter", () => {
    expect(valuesFromFilters([{ ...collecting, value: ["nie-ma", "st-pomysł", "st-zbieram"] }, { field_id: "price", op: "gte", value: "5" }, { field_id: "st", op: "not_in", value: ["st-kupione"] }], fields)).toEqual({ st: "st-zbieram" });
    expect(valuesFromFilters([{ field_id: "st", op: "in", value: [] }], fields)).toEqual({});
  });
});

describe("columns", () => {
  it("default statuses get their colors by label, wherever they stand", () => {
    const colors = (text: string) => Object.fromEntries(optionsFromText(text, "status").map((o) => [o.label, o.color]));
    expect(colors("Gotowe, W trakcie, Do zrobienia")).toEqual(colors("Do zrobienia, W trakcie, Gotowe"));
  });
  it("a type change says how much will be lost and counts children", () => {
    const d = { ...draftOf(field("desc")), type: "number" as const };
    const plan = planColumnChange(field("desc"), d, rows);
    expect([plan.lost, plan.full]).toEqual([7, 7]);
    expect(changeWarning(field("desc"), d, rows)).toBe("Nie pasuje do nowego typu: 7 z 7. Te pola będą puste.");
    expect(plan.values).toMatchObject({ a: null, a1: null });
  });
  it("number → text → number returns to the same values", () => {
    const toText = planColumnChange(field("price"), { ...draftOf(field("price")), type: "text" }, rows);
    expect(toText.lost).toBe(0);
    const afterChange = rows.map((r) => ({ ...r, values: { ...r.values, ...(r.id in toText.values && { price: toText.values[r.id] }) } }));
    const backToNumber = planColumnChange(toText.field, draftOf(field("price")), afterChange);
    expect([backToNumber.lost, backToNumber.values.a1]).toEqual([0, 9800]);
  });
  it("a deleted option clears its rows, a renamed one changes nothing", () => {
    const d = draftOf(field("st"));
    expect(planColumnChange(field("st"), { ...d, options: d.options.map((o) => ({ ...o, label: `${o.label}!` })) }, rows).values).toEqual({});
    const withoutOption = { ...d, options: d.options.filter((o) => o.id !== "st-pomysł") };
    expect(planColumnChange(field("st"), withoutOption, rows).values).toEqual({ a4: null, b3: null, c: null });
    expect(changeWarning(field("st"), withoutOption, rows)).toBe("Usunięta opcja była w 3 wierszach. Te pola będą puste.");
  });
  it("text → select takes the options from the values, also after they are renamed", () => {
    const d = draftWithType(draftOf(field("desc")), "select", field("desc"), rows);
    expect(d.options).toHaveLength(7);
    const plan = planColumnChange(field("desc"), { ...d, options: d.options.map((o, i) => ({ ...o, label: `Opcja ${i}` })) }, rows);
    expect([plan.lost, plan.values.a]).toEqual([0, d.options[0].id]);
  });
  it("the name column changes only its name; saving is offered only after a change", () => {
    const d = draftOf(field("name"));
    expect(draftChanged(d, field("name"))).toBe(false);
    expect(planColumnChange(field("name"), { ...d, name: "Co", type: "number" }, rows)).toMatchObject({ field: { name: "Co", type: "text" }, values: {} });
    expect(draftChanged({ ...draftOf(field("price")), show: "ring" }, field("price"))).toBe(true);
  });
  it("popover errors and a sum that depends on the format", () => {
    expect(draftErrors({ ...draftOf(field("desc")), name: "cena" }, fields, "desc").name).toBe("Taka kolumna już jest.");
    expect(draftErrors({ ...draftOf(field("st")), options: [] }, fields, "st").options).toBe("Dodaj co najmniej jedną opcję.");
    expect(draftErrors({ ...draftOf(field("price")), max: " " }, fields, "price").max).toBe("Wpisz liczbę większą od zera.");
    const currency = draftWithFormat(draftOf({ ...field("price"), config: {} }), "eur");
    expect([currency.sum, draftWithFormat(currency, "percent").sum]).toEqual(["sum", "none"]);
  });
  it("a type change drops the sorting and conditions of the column, also from views", () => {
    const s = readSettings({ filters: [collecting], sort: [{ field_id: "st", dir: "asc" }], views: [{ id: "v", name: "V", filters: [collecting], sort: [], group_by: null, layout: "table", hidden_field_ids: [] }] }, fields);
    expect(settingsAfterChange(s, field("st"), { ...field("st"), type: "text" })).toMatchObject({ sort: [], filters: [], views: [{ sort: [], filters: [] }, { filters: [] }] });
    expect(settingsAfterChange(s, field("st"), { ...field("st"), type: "select" })).toMatchObject({ filters: [collecting] });
    expect(settingsAfterChange(s, field("st"), field("st"))).toBeNull();
  });
  it("moving keeps hidden columns in place", () => {
    const s = readSettings({ hidden_field_ids: ["desc"] }, fields);
    expect(movedOrder(fields, s, "saved", 0)).toEqual(["saved", "desc", "name", "st", "price"]);
  });
});

describe("films", () => {
  it("next episode and end of season work by roles, so renaming does not break them", () => {
    const { fields: f, rows: r } = filmsDatabase();
    const renamed = f.map((x) => ({ ...x, name: `${x.name} 2`, config: { ...x.config, options: x.config.options?.map((o) => ({ ...o, label: `${o.label}…` })) } }));
    expect(r.filter((x) => watching(x, renamed)).map((x) => x.values.name)).toEqual(["The Last of Us", "Severance"]);
    expect(nextEpisode(r[0], renamed)).toEqual({ values: { odc: 5 }, toast: "The Last of Us · sezon 2, odcinek 5" });
    expect(endSeason(r[0], f)).toEqual({ values: { sez: 3, odc: 1 }, toast: "The Last of Us · koniec sezonu, teraz sezon 3, odcinek 1" });
    expect(nextEpisode(r[5], f)).toBeNull();
    expect(nextEpisode(r[0], f.filter((x) => x.id !== "odc"))).toBeNull();
  });
});

describe("board, properties and calendar", () => {
  it("the \"Bez statusu\" column exists only when it has rows; grouping by a select works too", () => {
    const { fields: f, rows: r } = pluginsDatabase();
    const status = boardField(f)!;
    expect(status.id).toBe("st");
    expect(boardLanes(status, treeOf({}, f, r)).map((l) => [l.label, l.rows.length])).toEqual([["Używam", 4], ["Do sprawdzenia", 2], ["Porzucone", 1]]);
    const uncategorized = r.map((x, i) => (i ? x : { ...x, values: { name: "X" } }));
    expect(boardLanes(status, treeOf({}, f, uncategorized)).at(-1)).toMatchObject({ id: "", label: "Bez statusu", rows: [{ id: "r0" }] });
    const cat = boardField(f, { group_by: "cat" })!;
    expect(boardLanes(cat, treeOf({}, f, uncategorized)).map((l) => l.label)).toEqual(["Workflow", "Frontend", "Bezpieczeństwo", "Dane", "Design", "Bez wyboru"]);
  });
  it("properties: no name, hidden, empty, zero or grouping columns", () => {
    const s = websitesDatabase();
    const u = readSettings(s.settings, s.fields);
    const propTexts = (rowName: string, viewSettings = u, skip?: string) => rowProps(s.rows.find((x) => x.values.name === rowName)!, s.fields, viewSettings, s.rows, skip).map((p) => plain(p.text));
    expect(propTexts("Framer")).toEqual(["framer.com", "Narzędzia", "★★★★", "Strony dla klientów."]);
    const withCost = applySettings(u, { hidden_field_ids: [] });
    expect(propTexts("Framer", withCost, "cat")).toEqual(["framer.com", "★★★★", "60 zł", "Strony dla klientów."]);
    expect(propTexts("LeetCode", withCost)).toEqual(["leetcode.com", "Nauka", "★★★"]);
    const f = filmsDatabase();
    expect(rowProps(f.rows[0], f.fields, readSettings(null, f.fields), f.rows).map((p) => p.text)).toContain("Sezon 2");
    // A parent shows the sum of its children
    expect(rowProps(row("a"), fields, readSettings(null, fields), rows).map((p) => plain(p.text))).toEqual(["Do końca wakacji", "Zbieram", "21 400 zł", "45%"]);
  });
  it("calendar: full weeks from Monday, rows on their day, a counter of undated ones", () => {
    const { fields: f, rows: r } = wideShoppingDatabase();
    const dueField = dateField(f)!;
    const { days, undated } = calendarDays("2026-11", dueField, treeOf({}, f, r));
    expect([days.length, days[0].iso, days.at(-1)!.iso, days[0].outside, days[5].weekend]).toEqual([42, "2026-10-26", "2026-12-06", true, true]);
    expect(days.filter((d) => d.rows.length).map((d) => [d.iso, d.rows.map((x) => x.id)])).toEqual([["2026-11-10", ["a3"]], ["2026-11-20", ["b2"]]]);
    expect(undated).toBe(5);
    expect(calendarDays("2027-02", dueField, treeOf({}, f, r)).days).toHaveLength(28);
  });
  it("a filtered calendar skips a parent that does not match itself", () => {
    const { fields: f, rows: r } = wideShoppingDatabase();
    const t = treeOf({ filters: [{ field_id: "st", op: "in", value: ["st-kupione"] }] }, f, r);
    const visibleOn = (m: string) => calendarDays(m, dateField(f)!, t).days.flatMap((d) => d.rows.map((x) => x.id));
    expect([visibleOn("2026-11"), visibleOn("2027-08")]).toEqual([["a3"], []]);
  });
});

describe("links", () => {
  it("recognizes addresses and lets only http and https into href", () => {
    expect(["ikea.com/pl", "https://x.pl", "nic", "a b.pl"].map(isLink)).toEqual([true, true, false, false]);
    expect(["ikea.com/pl", "http://x.pl/", "javascript:alert(1)", "data:text/html,x", ""].map(linkHref)).toEqual(["https://ikea.com/pl", "http://x.pl/", null, null, null]);
    expect([linkName("https://www.roadmap.sh/x"), favicon("www.ikea.com").letter]).toEqual(["Roadmap", "I"]);
  });
});

describe("CSV", () => {
  const csvOf = (t: string) => parseCsv(t);
  const plan = (t: string, skip = true) => importPlan(csvOf(t), suggestMapping(csvOf(t).header, fields), fields, rows, skip);
  it("skips repeated ones, adds columns and unknown options", () => {
    const p = plan("Rzecz;Status;Cena;Uwagi\nLampa;Pomysł;240;do biurka\nDywan;Nowy;1 890,50 zł;\naparat;Kupione;1;x\n;;;\n");
    expect([p.error, p.duplicates, p.rows.length]).toEqual([null, ["aparat"], 2]);
    const [notesField] = p.newFields;
    expect([notesField.name, notesField.type]).toEqual(["Uwagi", "text"]);
    expect(p.newOptions.st.map((o) => [o.label, o.color])).toEqual([["Nowy", "#dc2626"]]);
    expect(p.rows[0].values).toEqual({ name: "Lampa", st: "st-pomysł", price: 240, [notesField.id]: "do biurka" });
    expect(p.rows[1].values).toEqual({ name: "Dywan", st: p.newOptions.st[0].id, price: 1890.5 });
    expect(p.rows.map((r) => r.position)).toEqual([12, 13]);
    expect(plan("Rzecz\nAparat", false).rows).toHaveLength(1);
  });
  it("the preview counts as many rows as the import adds, children included", () => {
    const csv = csvOf("Rzecz;Wiersz nadrzędny\nRemont mieszkania;\nKuchnia;Remont mieszkania\nBalkon;Remont mieszkania\nOgród;\nAltana;Ogród\n");
    for (const [skip, expectedCount] of [[true, 3], [false, 5]] as const) {
      const p = importPreview(csv, suggestMapping(csv.header, fields), fields, rows, skip);
      expect(p).toEqual({ error: null, duplicates: ["Remont mieszkania"], count: expectedCount, warnings: {} });
      expect(importPlan(csv, suggestMapping(csv.header, fields), fields, rows, skip).rows).toHaveLength(expectedCount);
    }
  });
  it("the preview says how many values do not fit the column type, counting only added rows", () => {
    const csv = csvOf("Rzecz;Cena;Status\nLampa;dużo;Nowy\nDywan;12 zł;\nFotel;ok. 5;\nSzafa;;\nAparat;brak;\n");
    const warningsFor = (skip: boolean) => importPreview(csv, suggestMapping(csv.header, fields), fields, rows, skip).warnings;
    expect(warningsFor(true)).toEqual({ 1: "Nie pasuje do typu kolumny: 2 z 3. Te pola będą puste." });
    expect(warningsFor(false)).toEqual({ 1: "Nie pasuje do typu kolumny: 3 z 4. Te pola będą puste." });
  });
  it("the same column twice or a missing name blocks the import", () => {
    const csv = csvOf("A;B\n1;2");
    const target = (field_id: string, column: number) => ({ column, target: { kind: "field" as const, field_id } });
    expect(importPlan(csv, [target("price", 0), target("price", 1)], fields, rows, true).error).toBe("Kolumna „Cena” jest wybrana dwa razy.");
    expect(importPlan(csv, [target("price", 0)], fields, rows, true).error).toBe("Wskaż, która kolumna pliku to „Rzecz”.");
  });
  it("export writes children with their parent, and import rebuilds them", () => {
    const e = exportCsv("Zakupy na łódź", fields, rows, null);
    expect([e.name, e.count]).toEqual(["zakupy-na-lodz.csv", 12]);
    expect(e.text.split("\r\n")[2]).toBe("Kuchnia,\"Meble, blat i sprzęt\",Zbieram,9800,60,Remont mieszkania");
    const csv = csvOf(e.text);
    const p = importPlan(csv, suggestMapping(csv.header, fields), fields, [], false);
    expect(p.newFields).toEqual([]);
    const renovation = p.rows.find((r) => r.values.name === "Remont mieszkania")!;
    expect(p.rows.filter((r) => r.parentId === renovation.id).map((r) => r.values.name)).toEqual(["Kuchnia", "Łazienka", "Podłogi", "Oświetlenie"]);
    // A second import into the same table adds nothing
    expect(importPlan(csv, suggestMapping(csv.header, fields), fields, rows, true).rows).toEqual([]);
    expect(exportCsv("", fields, rows, ["c", "d"]).text).not.toContain("Wiersz nadrzędny");
  });
  it("recognizes types when creating a page, and leaves codes and mixed columns as text", () => {
    const csv = csvOf("Nazwa;Adres;Kategoria;Ocena;Cena;Dodano;Gotowe;Kod;Różne\nMDN;mdn.dev;Nauka;5;12 zł;01.02.2026;tak;00123;1\nRegex101;regex101.com;Narzędzia;4;3,50 zł;2026-02-03;nie;00456;x\nCan I use;caniuse.com;Narzędzia;4;;;;;");
    expect(detectColumns(csv).map((k) => k.type)).toEqual(["text", "url", "select", "rating", "number", "date", "checkbox", "text", "text"]);
    const s = pageFromCsv(csv);
    expect(s.fields[4].config).toEqual({ number_format: "pln" });
    expect(s.fields[2].config.options!.map((o) => o.label)).toEqual(["Nauka", "Narzędzia"]);
    expect(Object.values(s.rows[0].values)).toContain("2026-02-01");
    expect(s.rows).toHaveLength(3);
  });
});

describe("columns from old tables", () => {
  it("a recurring amount and a renewal date can be read, edited and turned into a regular column", () => {
    const amountField: PageField = { id: "k", name: "Cena", type: "recurring", config: {}, position: 9, isTitle: false };
    const renewal: PageField = { ...amountField, id: "o", type: "renewal" };
    expect(plain(cellText({ amount: 1249.5, cycle: "year" }, amountField).replace("\u00a0", " "))).toBe("1 249,50 zł / rok");
    expect(cellText("2026-11-21", renewal)).toBe("21.11.2026");
    expect(parseCell(amountField, "249,99 zł / rok")).toEqual({ ok: true, value: { amount: 249.99, cycle: "year" } });
    expect(parseCell(amountField, "43")).toEqual({ ok: true, value: { amount: 43, cycle: "month" } });
    expect(parseCell(amountField, "dużo").ok).toBe(false);
    expect(parseCell(renewal, "21.11.2026")).toEqual({ ok: true, value: "2026-11-21" });
    const legacyRows = [{ ...rows[0], values: { ...rows[0].values, k: { amount: 43, cycle: "month" } } }];
    expect(planColumnChange(amountField, { ...draftOf(amountField), type: "number" }, legacyRows)).toMatchObject({ values: { [rows[0].id]: 43 }, lost: 0 });
  });
});

describe("selecting", () => {
  it("a parent covers its children, and clearing one leaves the others", () => {
    let selection = toggleRow(row("a2"), new Set<string>(), rows);
    selection = toggleRow(row("a"), selection, rows);
    expect([...selection]).toEqual(["a"]);
    expect(isRowSelected(row("a1"), selection)).toBe(true);
    selection = toggleRow(row("a1"), selection, rows);
    expect([...selection]).toEqual(["a2", "a3", "a4"]);
    expect([...toggleRow(row("a2"), selection, rows)]).toEqual(["a3", "a4"]);
  });
});

it("a long text in a number column is rejected without a slow match", () => {
  const start = performance.now();
  expect(parseCell(field("price"), `1${" ".repeat(200_000)}x`).ok).toBe(false);
  expect(performance.now() - start).toBeLessThan(1000);
  expect(parseCell(field("price"), "1 200,50 zł")).toEqual({ ok: true, value: 1200.5 });
});
