import { describe, expect, it } from "vitest";

import { groupRows, toggleGroup } from "./group-model";
import { newGrouping, readSettings, settingsAfterChange, visibleTree, type Grouping, type PageField, type PageRow, type StoredSettings, type TreeOptions } from "./page-model";
import { DZIS, zakupySzerokie } from "./test-data";

const { fields, rows, ...baza } = zakupySzerokie();
const settings = baza.settings as StoredSettings;
const pole = (id: string) => fields.find((f) => f.id === id)!;
const grupuj = (id: string, zmiany: Partial<Grouping> = {}, o: Partial<TreeOptions> = {}, r: PageRow[] = rows, f: PageField[] = fields) =>
  groupRows(visibleTree(f, r, { query: "", filters: [], sort: [], expanded: new Set(), today: DZIS, ...o }), f, { ...newGrouping(id), ...zmiany })!;
const opis = (g: ReturnType<typeof grupuj>) => g.groups.map((x) => `${x.label.replaceAll("\u00a0", " ")}: ${x.nodes.map((n) => n.row.id).join(",")}`);

describe("podział na grupy", () => {
  it("Status: kolejność opcji z kolumny, podwiersze zostają przy nadrzędnym", () => {
    const g = grupuj("st");
    expect(opis(g).sort()).toEqual(["Kupione: e", "Pomysł: c", "Zbieram: a,b,d"]);
    expect(g.groups.map((x) => x.key)).toEqual(pole("st").config.options!.map((o) => o.id));
    expect(grupuj("st", { dir: "desc" }).groups.map((x) => x.key)).toEqual(g.groups.map((x) => x.key).reverse());
  });
  it("Liczba w okrągłych przedziałach, data po miesiącu, tekst po pierwszej literze, link po domenie", () => {
    expect(opis(grupuj("price"))).toEqual(["0–5 000 zł: c,e", "5 000–10 000 zł: b,d", "20 000–25 000 zł: a"]);
    expect(opis(grupuj("saved"))).toEqual(["0–20%: c", "20–40%: d", "40–60%: a", "60–80%: b", "100%: e"]);
    expect(opis(grupuj("term"))).toEqual(["styczeń 2027: b", "kwiecień 2027: d", "sierpień 2027: a", "Termin: brak: c,e"]);
    expect(opis(grupuj("name"))).toEqual(["A: c", "R: a,d", "S: b", "Z: e"]);
    expect(opis(grupuj("shop"))).toEqual(["fotoforma.pl: c", "Sklep: brak: a,b,d,e"]);
  });
  it("ułamki nie mnożą grup, a same zera i liczby ujemne nie psują podziału", () => {
    const z = (ceny: number[]) => grupuj("price", {}, {}, ceny.map((price, i) => ({ ...rows[0], id: `x${i}`, parentId: null, position: i, values: { price } }))).groups.map((g) => g.key);
    expect(z([0.6, 0.65, 1])).toEqual(["0.6:0.2", "1:0.2"]);
    expect(z([0, 0])).toEqual(["0:0.2"]);
    expect(z([-30, 5])).toEqual(["-30:10", "0:10"]);
  });
  it("„brak” stoi na końcu w obu kierunkach, chyba że ktoś go przestawi", () => {
    expect(grupuj("term", { dir: "desc" }).groups.map((g) => g.key)).toEqual(["2027-08", "2027-04", "2027-01", ""]);
    // Miesiąc, którego przy układaniu nie było, nie staje za „brak”
    expect(grupuj("term", { order: ["2027-08", "2027-01", ""] }).groups.map((g) => g.key)).toEqual(["2027-08", "2027-01", "2027-04", ""]);
    expect(grupuj("term", { order: ["", "2027-04"] }).groups.map((g) => g.key)).toEqual(["", "2027-04", "2027-01", "2027-08"]);
  });
  it("puste, schowane i zwinięte grupy: w tabeli zostają tylko wiersze rozwiniętych", () => {
    const filtr = { filters: [{ field_id: "price", op: "gte" as const, value: 5000 }] };
    const g = grupuj("st", {}, filtr);
    expect(g.groups.filter((x) => x.shown).map((x) => x.label)).toEqual(["Zbieram"]);
    expect(grupuj("st", { hide_empty: false }, filtr).groups.every((x) => x.shown)).toBe(true);
    expect(grupuj("st", { collapsed: ["st-zbieram"], hidden: ["st-kupione"] }).tree.order).toEqual(["c"]);
    expect(grupuj("st", {}, { expanded: new Set(["b"]) }).tree.order).toEqual(expect.arrayContaining(["b", "b1", "b2", "b3"]));
  });
  it("nowy wiersz w grupie dostaje jej wartość; z litery i przedziału nie da się jej wziąć", () => {
    expect(grupuj("term").groups.map((g) => g.value)).toEqual(["2027-01-01", "2027-04-01", "2027-08-01", null]);
    expect(grupuj("prio").groups.at(-1)!.value).toBe(null);
    expect(["st", "term", "prio", "shop"].every((id) => grupuj(id).canAdd)).toBe(true);
    expect(["name", "price"].some((id) => grupuj(id).canAdd)).toBe(false);
  });
});

describe("oko przy grupie", () => {
  it("chowa i pokazuje; pusta grupa pokazuje się sama, bez pozostałych pustych", () => {
    const g = newGrouping("prio");
    const { groups } = grupuj("prio");
    const schowana = toggleGroup(g, groups, "5");
    expect(schowana.hidden).toEqual(["5"]);
    expect(toggleGroup(schowana, grupuj("prio", schowana).groups, "5").hidden).toEqual([]);
    const pusta = toggleGroup(g, groups, "1");
    expect(grupuj("prio", pusta).groups.filter((x) => x.shown).map((x) => x.key)).toEqual([...groups.filter((x) => x.shown || x.key === "1").map((x) => x.key)]);
  });
});

it("pokazanie grupy pustej przez filtr nie chowa innych grup na stałe", () => {
  const { groups } = grupuj("st", {}, { filters: [{ field_id: "price", op: "gte", value: 5000 }] });
  const po = toggleGroup(newGrouping("st"), groups, "st-kupione");
  expect(grupuj("st", po).tree.order).toEqual(expect.arrayContaining(["a", "b", "c", "d", "e"]));
});

it("schowany przedział nie rozrasta się po dodaniu dużej kwoty", () => {
  const maly = grupuj("price").groups[0];
  const duzy = { ...rows[0], id: "dom", parentId: null, position: 99, values: { price: 600_000 } };
  expect(grupuj("price", { hidden: [maly.key] }).tree.order).not.toContain("c");
  expect(grupuj("price", { hidden: [maly.key] }, {}, [...rows, duzy]).tree.order).toContain("c");
});

it("domena linku nie zależy od wielkości liter", () => {
  const r = ["Allegro.pl/a", "allegro.pl/b"].map((shop, i) => ({ ...rows[0], id: `x${i}`, parentId: null, position: i, values: { shop } }));
  expect(grupuj("shop", {}, {}, r).groups.map((g) => g.key)).toEqual(["allegro.pl"]);
});

describe("zapis grupowania w widoku", () => {
  const zapis = (grouping: unknown) => readSettings({ ...settings, views: [{ ...settings.views[0], grouping }] }, fields);
  it("czyta tylko dobre wartości, a grupowanie po nieistniejącej kolumnie znika", () => {
    expect(zapis(undefined).grouping).toBeNull();
    expect(zapis({ field_id: "nie-ma" }).grouping).toBeNull();
    expect(zapis({ field_id: "st", hidden: ["a", 5], order: "x" }).grouping).toEqual({ ...newGrouping("st"), hidden: ["a"] });
  });
  it("zmiana typu kolumny czyści kolejność i schowane grupy", () => {
    const s = zapis({ ...newGrouping("st"), hidden: ["st-kupione"], hide_empty: false });
    expect(settingsAfterChange(s, pole("st"), { ...pole("st"), type: "text" })!.grouping).toEqual({ ...newGrouping("st"), hide_empty: false });
  });
});
