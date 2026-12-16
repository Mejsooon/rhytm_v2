import { describe, expect, it } from "vitest";

import { blockName, itemOf, itemType, searchMenu } from "./menu";

const nazwy = (q: string) => searchMenu(q).map((x) => x.name);

describe("menu „/”", () => {
  it("bez zapytania pokazuje grupy po kolei", () => {
    expect([...new Set(searchMenu("").map((x) => x.group))]).toEqual(["Najczęściej", "Podstawowe", "Media", "Baza danych"]);
    expect(searchMenu("")[0].id).toBe("database");
  });
  it("szuka bez ogonków, po polsku i po angielsku", () => {
    expect(nazwy("wyroz")).toEqual(["Wyróżnienie"]);
    expect(nazwy("NAGŁÓWEK 2")).toEqual(["Nagłówek 2"]);
    expect(nazwy("heading")).toEqual(["Nagłówek 1", "Nagłówek 2", "Nagłówek 3"]);
    expect(nazwy("kanban")).toEqual(["Widok: Tablica"]);
    expect(nazwy("xyz")).toEqual([]);
  });
  it("przy szukaniu pierwsza grupa nazywa się „Wyniki”", () => {
    expect(searchMenu("baza").map((x) => x.group).slice(0, 2)).toEqual(["Wyniki", "Baza danych"]);
  });
  it("pozycja i typ bloku przechodzą w obie strony", () => {
    expect(itemType("h2")).toEqual({ type: "heading", props: { level: 2 } });
    expect(itemOf("heading", { level: 2 })).toBe("h2");
    expect(blockName("heading", { level: 3 })).toBe("Nagłówek 3");
    expect(blockName("database", {})).toBe("Baza danych");
  });
});
