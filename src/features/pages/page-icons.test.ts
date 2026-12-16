import { describe, expect, it } from "vitest";

import emoji from "./emoji-pl.json";
import { ICON_FORMAT, parseIcon } from "./icons";
import { ICON_KEYWORDS, searchIcons } from "./page-icons";

const ALL = ["arrow-up", "arrow-down", "book-open", "book", "rocket", "table"];

describe("ICON_KEYWORDS", () => {
  it("nazwy bez duplikatów, w poprawnym formacie", () => {
    const nazwy = ICON_KEYWORDS.map(([n]) => n);
    expect(new Set(nazwy).size).toBe(nazwy.length);
    for (const n of nazwy) expect(parseIcon(`lucide:${n}#0`)).toEqual({ kind: "lucide", name: n, color: 0 });
  });
});

describe("searchIcons", () => {
  it("puste zapytanie → polecane, potem reszta zestawu bez powtórzeń", () => {
    expect(searchIcons("  ", ALL)).toEqual([...ICON_KEYWORDS.map(([n]) => n), "arrow-up", "arrow-down"]);
  });

  it("polskie słowa (bez wielkości liter i polskich znaków) idą przed nazwą z całego zestawu", () => {
    expect(searchIcons("książ", ALL)).toEqual(["book-open", "book"]);
    expect(searchIcons("KSIAZ", ALL)).toEqual(["book-open", "book"]);
    expect(searchIcons("arrow", ALL)).toEqual(["arrow-up", "arrow-down"]);
    expect(searchIcons("xyzxyz", ALL)).toEqual([]);
  });
});

describe("emoji-pl.json", () => {
  it("każde emoji mieści się w zapisie ikony, ma polską nazwę i nie powtarza się", () => {
    const wszystkie = emoji.grupy.flatMap((g) => g.emoji);
    expect(wszystkie.length).toBeGreaterThan(1800);
    expect(new Set(wszystkie.map(([znak]) => znak)).size).toBe(wszystkie.length);
    expect(wszystkie.filter(([znak, nazwa]) => !nazwa || !ICON_FORMAT.test(`emoji:${znak}`))).toEqual([]);
  });
});
