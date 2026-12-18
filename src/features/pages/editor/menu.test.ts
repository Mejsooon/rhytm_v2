import { describe, expect, it } from "vitest";

import { blockName, itemOf, itemType, searchMenu } from "./menu";

const names = (q: string) => searchMenu(q).map((x) => x.name);

describe("slash menu", () => {
  it("shows the groups in order without a query", () => {
    expect([...new Set(searchMenu("").map((x) => x.group))]).toEqual(["Najczęściej", "Podstawowe", "Media", "Baza danych"]);
    expect(searchMenu("")[0].id).toBe("database");
  });
  it("searches without diacritics, in Polish and in English", () => {
    expect(names("wyroz")).toEqual(["Wyróżnienie"]);
    expect(names("NAGŁÓWEK 2")).toEqual(["Nagłówek 2"]);
    expect(names("heading")).toEqual(["Nagłówek 1", "Nagłówek 2", "Nagłówek 3"]);
    expect(names("kanban")).toEqual(["Widok: Tablica"]);
    expect(names("xyz")).toEqual([]);
  });
  it("the first group is called \"Wyniki\" while searching", () => {
    expect(searchMenu("baza").map((x) => x.group).slice(0, 2)).toEqual(["Wyniki", "Baza danych"]);
  });
  it("item and block type convert both ways", () => {
    expect(itemType("h2")).toEqual({ type: "heading", props: { level: 2 } });
    expect(itemOf("heading", { level: 2 })).toBe("h2");
    expect(blockName("heading", { level: 3 })).toBe("Nagłówek 3");
    expect(blockName("database", {})).toBe("Baza danych");
  });
});
