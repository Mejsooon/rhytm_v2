import { describe, expect, it } from "vitest";

import emoji from "./emoji-pl.json";
import { ICON_FORMAT, parseIcon } from "./icons";
import { ICON_KEYWORDS, searchIcons } from "./page-icons";

const ALL = ["arrow-up", "arrow-down", "book-open", "book", "rocket", "table"];

describe("ICON_KEYWORDS", () => {
  it("names are unique and well formed", () => {
    const names = ICON_KEYWORDS.map(([n]) => n);
    expect(new Set(names).size).toBe(names.length);
    for (const n of names) expect(parseIcon(`lucide:${n}#0`)).toEqual({ kind: "lucide", name: n, color: 0 });
  });
});

describe("searchIcons", () => {
  it("an empty query → recommended ones, then the rest of the set without repeats", () => {
    expect(searchIcons("  ", ALL)).toEqual([...ICON_KEYWORDS.map(([n]) => n), "arrow-up", "arrow-down"]);
  });

  it("Polish words (ignoring case and diacritics) come before names from the whole set", () => {
    expect(searchIcons("książ", ALL)).toEqual(["book-open", "book"]);
    expect(searchIcons("KSIAZ", ALL)).toEqual(["book-open", "book"]);
    expect(searchIcons("arrow", ALL)).toEqual(["arrow-up", "arrow-down"]);
    expect(searchIcons("xyzxyz", ALL)).toEqual([]);
  });
});

describe("emoji-pl.json", () => {
  it("every emoji fits the icon record, has a Polish name and does not repeat", () => {
    const all = emoji.groups.flatMap((g) => g.emoji);
    expect(all.length).toBeGreaterThan(1800);
    expect(new Set(all.map(([char]) => char)).size).toBe(all.length);
    expect(all.filter(([char, name]) => !name || !ICON_FORMAT.test(`emoji:${char}`))).toEqual([]);
  });
});
