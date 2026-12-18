import { describe, expect, it } from "vitest";

import { groupRows, toggleGroup } from "./group-model";
import { newGrouping, readSettings, settingsAfterChange, visibleTree, type Grouping, type PageField, type PageRow, type StoredSettings, type TreeOptions } from "./page-model";
import { TODAY, wideShoppingDatabase } from "./test-data";

const { fields, rows, ...rest } = wideShoppingDatabase();
const settings = rest.settings as StoredSettings;
const field = (id: string) => fields.find((f) => f.id === id)!;
const groupBy = (id: string, changes: Partial<Grouping> = {}, o: Partial<TreeOptions> = {}, r: PageRow[] = rows, f: PageField[] = fields) =>
  groupRows(visibleTree(f, r, { query: "", filters: [], sort: [], expanded: new Set(), today: TODAY, ...o }), f, { ...newGrouping(id), ...changes })!;
const summary = (g: ReturnType<typeof groupBy>) => g.groups.map((x) => `${x.label.replaceAll("\u00a0", " ")}: ${x.nodes.map((n) => n.row.id).join(",")}`);

describe("splitting into groups", () => {
  it("Status: option order from the column, children stay with their parent", () => {
    const g = groupBy("st");
    expect(summary(g).sort()).toEqual(["Kupione: e", "Pomysł: c", "Zbieram: a,b,d"]);
    expect(g.groups.map((x) => x.key)).toEqual(field("st").config.options!.map((o) => o.id));
    expect(groupBy("st", { dir: "desc" }).groups.map((x) => x.key)).toEqual(g.groups.map((x) => x.key).reverse());
  });
  it("a number in round ranges, a date by month, text by first letter, a link by domain", () => {
    expect(summary(groupBy("price"))).toEqual(["0–5 000 zł: c,e", "5 000–10 000 zł: b,d", "20 000–25 000 zł: a"]);
    expect(summary(groupBy("saved"))).toEqual(["0–20%: c", "20–40%: d", "40–60%: a", "60–80%: b", "100%: e"]);
    expect(summary(groupBy("term"))).toEqual(["styczeń 2027: b", "kwiecień 2027: d", "sierpień 2027: a", "Termin: brak: c,e"]);
    expect(summary(groupBy("name"))).toEqual(["A: c", "R: a,d", "S: b", "Z: e"]);
    expect(summary(groupBy("shop"))).toEqual(["fotoforma.pl: c", "Sklep: brak: a,b,d,e"]);
  });
  it("fractions do not multiply groups, and all zeros or negative numbers do not break the split", () => {
    const byPrices = (prices: number[]) => groupBy("price", {}, {}, prices.map((price, i) => ({ ...rows[0], id: `x${i}`, parentId: null, position: i, values: { price } }))).groups.map((g) => g.key);
    expect(byPrices([0.6, 0.65, 1])).toEqual(["0.6:0.2", "1:0.2"]);
    expect(byPrices([0, 0])).toEqual(["0:0.2"]);
    expect(byPrices([-30, 5])).toEqual(["-30:10", "0:10"]);
  });
  it("the group without a value stands last in both directions unless someone moves it", () => {
    expect(groupBy("term", { dir: "desc" }).groups.map((g) => g.key)).toEqual(["2027-08", "2027-04", "2027-01", ""]);
    // A month that did not exist when the order was set does not go after the group without a value
    expect(groupBy("term", { order: ["2027-08", "2027-01", ""] }).groups.map((g) => g.key)).toEqual(["2027-08", "2027-01", "2027-04", ""]);
    expect(groupBy("term", { order: ["", "2027-04"] }).groups.map((g) => g.key)).toEqual(["", "2027-04", "2027-01", "2027-08"]);
  });
  it("empty, hidden and collapsed groups: the table keeps only the rows of open ones", () => {
    const filtered = { filters: [{ field_id: "price", op: "gte" as const, value: 5000 }] };
    const g = groupBy("st", {}, filtered);
    expect(g.groups.filter((x) => x.shown).map((x) => x.label)).toEqual(["Zbieram"]);
    expect(groupBy("st", { hide_empty: false }, filtered).groups.every((x) => x.shown)).toBe(true);
    expect(groupBy("st", { collapsed: ["st-zbieram"], hidden: ["st-kupione"] }).tree.order).toEqual(["c"]);
    expect(groupBy("st", {}, { expanded: new Set(["b"]) }).tree.order).toEqual(expect.arrayContaining(["b", "b1", "b2", "b3"]));
  });
  it("a new row in a group gets its value; a letter or a range cannot give one", () => {
    expect(groupBy("term").groups.map((g) => g.value)).toEqual(["2027-01-01", "2027-04-01", "2027-08-01", null]);
    expect(groupBy("prio").groups.at(-1)!.value).toBe(null);
    expect(["st", "term", "prio", "shop"].every((id) => groupBy(id).canAdd)).toBe(true);
    expect(["name", "price"].some((id) => groupBy(id).canAdd)).toBe(false);
  });
});

describe("the eye next to a group", () => {
  it("hides and shows; an empty group shows up alone, without the other empty ones", () => {
    const g = newGrouping("prio");
    const { groups } = groupBy("prio");
    const hidden = toggleGroup(g, groups, "5");
    expect(hidden.hidden).toEqual(["5"]);
    expect(toggleGroup(hidden, groupBy("prio", hidden).groups, "5").hidden).toEqual([]);
    const shownEmpty = toggleGroup(g, groups, "1");
    expect(groupBy("prio", shownEmpty).groups.filter((x) => x.shown).map((x) => x.key)).toEqual([...groups.filter((x) => x.shown || x.key === "1").map((x) => x.key)]);
  });
});

it("showing a group emptied by a filter does not hide other groups for good", () => {
  const { groups } = groupBy("st", {}, { filters: [{ field_id: "price", op: "gte", value: 5000 }] });
  const after = toggleGroup(newGrouping("st"), groups, "st-kupione");
  expect(groupBy("st", after).tree.order).toEqual(expect.arrayContaining(["a", "b", "c", "d", "e"]));
});

it("a hidden range does not grow after a large amount is added", () => {
  const small = groupBy("price").groups[0];
  const large = { ...rows[0], id: "dom", parentId: null, position: 99, values: { price: 600_000 } };
  expect(groupBy("price", { hidden: [small.key] }).tree.order).not.toContain("c");
  expect(groupBy("price", { hidden: [small.key] }, {}, [...rows, large]).tree.order).toContain("c");
});

it("the domain of a link ignores case", () => {
  const r = ["Allegro.pl/a", "allegro.pl/b"].map((shop, i) => ({ ...rows[0], id: `x${i}`, parentId: null, position: i, values: { shop } }));
  expect(groupBy("shop", {}, {}, r).groups.map((g) => g.key)).toEqual(["allegro.pl"]);
});

describe("grouping stored in a view", () => {
  const stored = (grouping: unknown) => readSettings({ ...settings, views: [{ ...settings.views[0], grouping }] }, fields);
  it("reads only valid values, and grouping by a missing column disappears", () => {
    expect(stored(undefined).grouping).toBeNull();
    expect(stored({ field_id: "nie-ma" }).grouping).toBeNull();
    expect(stored({ field_id: "st", hidden: ["a", 5], order: "x" }).grouping).toEqual({ ...newGrouping("st"), hidden: ["a"] });
  });
  it("a column type change clears the order and the hidden groups", () => {
    const s = stored({ ...newGrouping("st"), hidden: ["st-kupione"], hide_empty: false });
    expect(settingsAfterChange(s, field("st"), { ...field("st"), type: "text" })!.grouping).toEqual({ ...newGrouping("st"), hide_empty: false });
  });
});
