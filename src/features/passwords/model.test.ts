import { describe, expect, it } from "vitest";

import {
  categoryTabs,
  effectiveCategory,
  filterEntries,
  healthOf,
  initials,
  issuesOf,
  newEntryCategory,
  problemOf,
  readouts,
  safeHref,
  score,
  type Check,
  type Entry,
  type Issue,
  type PasswordsData,
} from "./model";

const TODAY = "2026-11-17";
const SECRET = { v: 1, g: 1, iv: "iv", ct: "ct" } as const;
const CATEGORIES = ["Praca", "Studia", "Prywatne"].map((name) => ({ id: name, name }));

// BASE from the mockup: [service, login, password, category, note, changed, 2FA]
const BASE = (
  [
    ["GitHub", "mejsooon", "Gh_42!xTr8w-Lp", "Praca", true, "2026-10-02", true],
    ["Supabase", "mejson@example.com", "Sb#9vK2pQx7!m", "Praca", false, "2026-08-18", true],
    ["Vercel", "mejson@example.com", "Vc!4mR8tZw2_q", "Praca", false, "2026-08-18", false],
    ["USOS", "s123456", "Uczelnia#2024", "Studia", true, "2024-09-03", false],
    ["Framer", "mejson@example.com", "Fr4mer!Site#88", "Praca", false, "2026-11-11", true],
    ["OVH", "mejson@example.com", "Ov#7hLq3!Dm2k", "Praca", true, "2026-05-20", true],
    ["Moodle", "s123456", "Kanapa2024!", "Studia", false, "2025-10-01", false],
    ["Spotify", "mejson@example.com", "spotify123", "Prywatne", false, "2023-02-14", false],
    ["Strava", "mejson@example.com", "Str4va#run10k!", "Prywatne", false, "2026-06-09", true],
    ["Netflix", "mejson@example.com", "Kanapa2024!", "Prywatne", true, "2025-01-12", false],
  ] as const
).map(([service, login, pw, categoryId, note, changed, tfa]) => ({
  entry: { id: service, version: "1", service, login, url: "", categoryId, password: SECRET, note: note ? SECRET : null, changed, tfa } satisfies Entry,
  check: { state: "ok", score: score(pw), length: pw.length, print: `odcisk ${pw}` } satisfies Check,
}));
const ENTRIES: Entry[] = BASE.map((b) => b.entry);
const CHECKS: Record<string, Check> = Object.fromEntries(BASE.map((b) => [b.entry.id, b.check]));

const entry = (id: string, o: Partial<Entry> = {}): Entry => ({ ...ENTRIES[0], id, service: id, ...o });
const ok = (o: Partial<Check> = {}): Check => ({ state: "ok", score: 4, length: 14, print: "a", ...o });
const MISSING: Check = { state: "none", score: 0, length: 0, print: "" };
const BROKEN: Check = { state: "broken", score: 0, length: 0, print: "" };
const data = (o: Partial<PasswordsData> = {}): PasswordsData => ({
  blockId: "b",
  fields: { service: "", login: "", password: "", url: "", category: "", note: "", changed: "", tfa: "" },
  categories: CATEGORIES,
  defaultCategoryId: "Prywatne",
  entries: ENTRIES,
  lastAddedCategoryId: null,
  today: TODAY,
  timezone: "Europe/Warsaw",
  ...o,
});
const count = (k: Issue) => ENTRIES.filter((e) => issuesOf(e, CHECKS, TODAY)[k]).length;

describe("score", () => {
  it.each([
    ["", 0],
    ["spotify123", 1],
    ["Aa1!Aa1!", 2],
    ["bardzodlugiehaslo", 2],
    ["Kanapa2024!", 3],
    ["Uczelnia#2024", 4],
  ])("%s → %i", (pw, s) => expect(score(pw)).toBe(s));

  it("an emoji is one character", () => expect(score("🐢🐢🐢🐢")).toBe(0));
});

describe("report", () => {
  it("counts the sample entries of the mockup", () => {
    expect([count("weak"), count("reuse"), count("old"), count("notfa")]).toEqual([1, 2, 4, 5]);
    expect(healthOf(ENTRIES, CHECKS, TODAY)).toBe(59);
  });

  it("a password is old after more than 365 days", () => {
    const checks = { a: ok() };
    expect(problemOf(entry("a", { changed: "2025-11-17" }), checks, TODAY)).toBeNull();
    expect(problemOf(entry("a", { changed: "2025-11-16" }), checks, TODAY)).toBe("old");
  });

  it("of several problems shows the first: weak, repeated, old", () => {
    const e = entry("a", { changed: "2020-01-01" });
    expect(problemOf(e, { a: ok({ score: 2 }), b: ok() }, TODAY)).toBe("weak");
    expect(problemOf(e, { a: ok(), b: ok() }, TODAY)).toBe("reuse");
    expect(problemOf(e, { a: ok(), b: ok({ print: "b" }) }, TODAY)).toBe("old");
  });

  it("a missing and an unreadable password lower the score, but are not weak, repeated or old", () => {
    const entries = ["a", "b", "c", "d"].map((id) => entry(id, { changed: "2020-01-01" }));
    const checks = { a: MISSING, b: MISSING, c: BROKEN, d: BROKEN };
    expect(entries.map((e) => problemOf(e, checks, TODAY))).toEqual(["missing", "missing", "broken", "broken"]);
    for (const e of entries) expect(issuesOf(e, checks, TODAY)).toEqual({ weak: false, reuse: false, old: false, notfa: false });
    expect(healthOf(entries, checks, TODAY)).toBe(15);
  });

  it("an empty vault and an incomplete analysis have no score", () => {
    expect(healthOf([], {}, TODAY)).toBeNull();
    expect(healthOf(ENTRIES, {}, TODAY)).toBeNull();
    expect(problemOf(entry("a", { changed: "2020-01-01" }), {}, TODAY)).toBeNull();
  });
});

describe("readouts", () => {
  const summary = (d: PasswordsData, checks: Record<string, Check>, issue: Issue | null = null) =>
    readouts(d, checks, issue).map((r) => `${r.k}: ${r.v}${r.u && ` ${r.u}`} | ${r.d}${r.dEnd ?? ""} | ${r.sub}`);

  it("six numbers from the mockup", () => {
    expect(summary(data(), CHECKS, "weak")).toEqual([
      "Wynik: 59 / 100 | wymaga uwagi | sprawdzane lokalnie",
      "Słabe: 1 wpis | Spotify | filtr włączony · klik czyści",
      "Powtórzone: 2 wpisy | Moodle, Netflix | klik: pokaż w tabeli",
      "Stare: 4 wpisy | Moodle, Netflix +2 | klik: pokaż w tabeli",
      "Bez 2FA: 5 wpisów | Moodle, Netflix +3 | klik: pokaż w tabeli",
      "Wpisy: 10 w sejfie | 3 kategorie | 4 z notatką",
    ]);
    expect(readouts(data(), CHECKS, null).map((r) => r.issue)).toEqual([null, "weak", "reuse", "old", "notfa", null]);
  });

  it("without all the analysis results shows \"—\" instead of good numbers", () => {
    const incomplete = Object.fromEntries(Object.entries(CHECKS).slice(1));
    for (const checks of [{}, incomplete]) expect(readouts(data(), checks, null).map((r) => r.v)).toEqual(["—", "—", "—", "—", "5", "10"]);
  });

  it("empty vault: the score is \"—\", the rest are zeros", () => {
    expect(readouts(data({ entries: [] }), {}, null).map((r) => r.v)).toEqual(["—", "0", "0", "0", "0", "0"]);
  });
});

describe("categories", () => {
  it("unknown or empty: the default one, then \"Prywatne\", then the first", () => {
    expect(effectiveCategory("Praca", CATEGORIES, "Studia")).toBe("Praca");
    expect(effectiveCategory("nie ma", CATEGORIES, "Studia")).toBe("Studia");
    expect(effectiveCategory(null, CATEGORIES, "nie ma")).toBe("Prywatne");
    expect(effectiveCategory(null, [{ id: "1", name: "Praca" }, { id: "2", name: " PRYWATNE " }])).toBe("2");
    expect(effectiveCategory(null, CATEGORIES.slice(0, 2))).toBe("Praca");
  });

  it("tabs only for categories with entries; from the fifth on they go to the rest, and the selected one takes the fourth place", () => {
    const categories = ["a", "b", "pusta", "c", "d", "e", "f"].map((id) => ({ id, name: id }));
    const entries = ["a", "a", "b", "c", "d", "e", "f"].map((c, i) => entry(String(i), { categoryId: c }));
    const names = (selected: string | null) => {
      const t = categoryTabs(data({ categories, entries }), selected);
      return [t.top, t.rest].map((l) => l.map((c) => c.id + c.n).join(" "));
    };
    expect(names(null)).toEqual(["a2 b1 c1 d1", "e1 f1"]);
    expect(names("b")).toEqual(["a2 b1 c1 d1", "e1 f1"]);
    expect(names("f")).toEqual(["a2 b1 c1 f1", "d1 e1"]);
    expect(names("pusta")).toEqual(["a2 b1 c1 d1", "e1 f1"]);
  });

  it("new entry: the open tab, then the last added one, then the default", () => {
    expect(newEntryCategory(data({ lastAddedCategoryId: "Praca" }), "Studia")).toBe("Studia");
    expect(newEntryCategory(data({ lastAddedCategoryId: "Praca" }), null)).toBe("Praca");
    expect(newEntryCategory(data({ lastAddedCategoryId: "usunięta" }), "usunięta")).toBe("Prywatne");
  });
});

describe("filterEntries", () => {
  const search = (f: Partial<Parameters<typeof filterEntries>[3]>) =>
    filterEntries(ENTRIES, CHECKS, TODAY, { tab: null, issue: null, q: "", ...f }).map((e) => e.service);

  it("searches by service and login regardless of case, alphabetically", () => {
    expect(search({ q: " GITHUB " })).toEqual(["GitHub"]);
    expect(search({ q: "S1234" })).toEqual(["Moodle", "USOS"]);
    expect(search({})).toHaveLength(10);
    const turtle = [{ ...ENTRIES[0], id: "z", service: "Żółw łódzki" }];
    expect(filterEntries(turtle, {}, TODAY, { tab: null, issue: null, q: "zolw lodzki" })).toHaveLength(1);
  });

  it("the tab, problem and search work together", () => {
    expect(search({ tab: "Prywatne", issue: "old" })).toEqual(["Netflix", "Spotify"]);
    expect(search({ tab: "Prywatne", issue: "old", q: "spot" })).toEqual(["Spotify"]);
  });

  it("a tab without entries means \"Wszystkie\"", () => expect(search({ tab: "usunięta" })).toHaveLength(10));
});

describe("safeHref", () => {
  it.each([
    ["github.com", "https://github.com/"],
    [" a.pl:8443/x?y=1 ", "https://a.pl:8443/x?y=1"],
    ["http://a.pl", "http://a.pl/"],
    ["HTTPS://a.pl/b", "https://a.pl/b"],
    ["http://localhost:3000", "http://localhost:3000/"],
  ])("%s → %s", (url, href) => expect(safeHref(url)).toBe(href));

  it.each(["javascript:alert(1)", "JavaScript:alert(1)//a.pl", "java\tscript:alert(1)", "javascript:1", "data:text/html,<b>a.pl</b>", "file:///x", "file:///x.pl", "ftp://a.pl", "https://github.com@evil.com", "http://:haslo@evil.com", "mailto:a@b.pl", "a@b.pl", "tel:123", "", "—", "to nie adres"])(
    "%s → null",
    (url) => expect(safeHref(url)).toBeNull(),
  );
});

it("initials as in the mockup, also with Polish letters", () => {
  expect(["GitHub", "OVH", "x-kom", "Łódź", "X", "—"].map(initials)).toEqual(["Gi", "Ov", "Xk", "Łó", "X", "?"]);
});
