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

const DZIS = "2026-11-17";
const SEKRET = { v: 1, g: 1, iv: "iv", ct: "ct" } as const;
const KATEGORIE = ["Praca", "Studia", "Prywatne"].map((name) => ({ id: name, name }));

// BASE z makiety CMPasswords: [serwis, login, hasło, kategoria, notatka, zmienione, 2FA]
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
  entry: { id: service, version: "1", service, login, url: "", categoryId, password: SEKRET, note: note ? SEKRET : null, changed, tfa } satisfies Entry,
  check: { state: "ok", score: score(pw), length: pw.length, print: `odcisk ${pw}` } satisfies Check,
}));
const WPISY: Entry[] = BASE.map((b) => b.entry);
const WYNIKI: Record<string, Check> = Object.fromEntries(BASE.map((b) => [b.entry.id, b.check]));

const wpis = (id: string, o: Partial<Entry> = {}): Entry => ({ ...WPISY[0], id, service: id, ...o });
const ok = (o: Partial<Check> = {}): Check => ({ state: "ok", score: 4, length: 14, print: "a", ...o });
const BRAK: Check = { state: "none", score: 0, length: 0, print: "" };
const ZEPSUTE: Check = { state: "broken", score: 0, length: 0, print: "" };
const dane = (o: Partial<PasswordsData> = {}): PasswordsData => ({
  blockId: "b",
  fields: { service: "", login: "", password: "", url: "", category: "", note: "", changed: "", tfa: "" },
  categories: KATEGORIE,
  defaultCategoryId: "Prywatne",
  entries: WPISY,
  lastAddedCategoryId: null,
  today: DZIS,
  timezone: "Europe/Warsaw",
  ...o,
});
const ile = (k: Issue) => WPISY.filter((e) => issuesOf(e, WYNIKI, DZIS)[k]).length;

describe("score", () => {
  it.each([
    ["", 0],
    ["spotify123", 1],
    ["Aa1!Aa1!", 2],
    ["bardzodlugiehaslo", 2],
    ["Kanapa2024!", 3],
    ["Uczelnia#2024", 4],
  ])("%s → %i", (pw, s) => expect(score(pw)).toBe(s));

  it("emoji to jeden znak", () => expect(score("🐢🐢🐢🐢")).toBe(0));
});

describe("raport", () => {
  it("liczy przykładowe wpisy z makiety", () => {
    expect([ile("weak"), ile("reuse"), ile("old"), ile("notfa")]).toEqual([1, 2, 4, 5]);
    expect(healthOf(WPISY, WYNIKI, DZIS)).toBe(59);
  });

  it("hasło jest stare po ponad 365 dniach", () => {
    const w = { a: ok() };
    expect(problemOf(wpis("a", { changed: "2025-11-17" }), w, DZIS)).toBeNull();
    expect(problemOf(wpis("a", { changed: "2025-11-16" }), w, DZIS)).toBe("old");
  });

  it("z kilku problemów pokazuje pierwszy: słabe, powtórzone, stare", () => {
    const e = wpis("a", { changed: "2020-01-01" });
    expect(problemOf(e, { a: ok({ score: 2 }), b: ok() }, DZIS)).toBe("weak");
    expect(problemOf(e, { a: ok(), b: ok() }, DZIS)).toBe("reuse");
    expect(problemOf(e, { a: ok(), b: ok({ print: "b" }) }, DZIS)).toBe("old");
  });

  it("brak hasła i nieczytelne obniżają wynik, ale nie są słabe, powtórzone ani stare", () => {
    const wpisy = ["a", "b", "c", "d"].map((id) => wpis(id, { changed: "2020-01-01" }));
    const w = { a: BRAK, b: BRAK, c: ZEPSUTE, d: ZEPSUTE };
    expect(wpisy.map((e) => problemOf(e, w, DZIS))).toEqual(["missing", "missing", "broken", "broken"]);
    for (const e of wpisy) expect(issuesOf(e, w, DZIS)).toEqual({ weak: false, reuse: false, old: false, notfa: false });
    expect(healthOf(wpisy, w, DZIS)).toBe(15);
  });

  it("pusty sejf i niepełna analiza nie mają wyniku", () => {
    expect(healthOf([], {}, DZIS)).toBeNull();
    expect(healthOf(WPISY, {}, DZIS)).toBeNull();
    expect(problemOf(wpis("a", { changed: "2020-01-01" }), {}, DZIS)).toBeNull();
  });
});

describe("readouts", () => {
  const skrot = (d: PasswordsData, w: Record<string, Check>, issue: Issue | null = null) =>
    readouts(d, w, issue).map((r) => `${r.k}: ${r.v}${r.u && ` ${r.u}`} | ${r.d}${r.dEnd ?? ""} | ${r.sub}`);

  it("sześć liczb z makiety", () => {
    expect(skrot(dane(), WYNIKI, "weak")).toEqual([
      "Wynik: 59 / 100 | wymaga uwagi | sprawdzane lokalnie",
      "Słabe: 1 wpis | Spotify | filtr włączony · klik czyści",
      "Powtórzone: 2 wpisy | Moodle, Netflix | klik: pokaż w tabeli",
      "Stare: 4 wpisy | Moodle, Netflix +2 | klik: pokaż w tabeli",
      "Bez 2FA: 5 wpisów | Moodle, Netflix +3 | klik: pokaż w tabeli",
      "Wpisy: 10 w sejfie | 3 kategorie | 4 z notatką",
    ]);
    expect(readouts(dane(), WYNIKI, null).map((r) => r.issue)).toEqual([null, "weak", "reuse", "old", "notfa", null]);
  });

  it("bez kompletu wyników analizy pokazuje „—” zamiast dobrych liczb", () => {
    const niepelne = Object.fromEntries(Object.entries(WYNIKI).slice(1));
    for (const w of [{}, niepelne]) expect(readouts(dane(), w, null).map((r) => r.v)).toEqual(["—", "—", "—", "—", "5", "10"]);
  });

  it("pusty sejf: wynik „—”, reszta zera", () => {
    expect(readouts(dane({ entries: [] }), {}, null).map((r) => r.v)).toEqual(["—", "0", "0", "0", "0", "0"]);
  });
});

describe("kategorie", () => {
  it("nieznana albo pusta: domyślna, potem „Prywatne”, potem pierwsza", () => {
    expect(effectiveCategory("Praca", KATEGORIE, "Studia")).toBe("Praca");
    expect(effectiveCategory("nie ma", KATEGORIE, "Studia")).toBe("Studia");
    expect(effectiveCategory(null, KATEGORIE, "nie ma")).toBe("Prywatne");
    expect(effectiveCategory(null, [{ id: "1", name: "Praca" }, { id: "2", name: " PRYWATNE " }])).toBe("2");
    expect(effectiveCategory(null, KATEGORIE.slice(0, 2))).toBe("Praca");
  });

  it("zakładki tylko z wpisami; od piątej reszta, a wybrana wchodzi na czwarte miejsce", () => {
    const categories = ["a", "b", "pusta", "c", "d", "e", "f"].map((id) => ({ id, name: id }));
    const entries = ["a", "a", "b", "c", "d", "e", "f"].map((c, i) => wpis(String(i), { categoryId: c }));
    const nazwy = (wybrana: string | null) => {
      const t = categoryTabs(dane({ categories, entries }), wybrana);
      return [t.top, t.rest].map((l) => l.map((c) => c.id + c.n).join(" "));
    };
    expect(nazwy(null)).toEqual(["a2 b1 c1 d1", "e1 f1"]);
    expect(nazwy("b")).toEqual(["a2 b1 c1 d1", "e1 f1"]);
    expect(nazwy("f")).toEqual(["a2 b1 c1 f1", "d1 e1"]);
    expect(nazwy("pusta")).toEqual(["a2 b1 c1 d1", "e1 f1"]);
  });

  it("nowy wpis: otwarta zakładka, potem ostatnio dodana, potem domyślna", () => {
    expect(newEntryCategory(dane({ lastAddedCategoryId: "Praca" }), "Studia")).toBe("Studia");
    expect(newEntryCategory(dane({ lastAddedCategoryId: "Praca" }), null)).toBe("Praca");
    expect(newEntryCategory(dane({ lastAddedCategoryId: "usunięta" }), "usunięta")).toBe("Prywatne");
  });
});

describe("filterEntries", () => {
  const szukaj = (f: Partial<Parameters<typeof filterEntries>[3]>) =>
    filterEntries(WPISY, WYNIKI, DZIS, { tab: null, issue: null, q: "", ...f }).map((e) => e.service);

  it("szuka po serwisie i loginie bez wielkości liter, alfabetycznie", () => {
    expect(szukaj({ q: " GITHUB " })).toEqual(["GitHub"]);
    expect(szukaj({ q: "S1234" })).toEqual(["Moodle", "USOS"]);
    expect(szukaj({})).toHaveLength(10);
    const zolw = [{ ...WPISY[0], id: "z", service: "Żółw łódzki" }];
    expect(filterEntries(zolw, {}, DZIS, { tab: null, issue: null, q: "zolw lodzki" })).toHaveLength(1);
  });

  it("zakładka, problem i szukanie działają razem", () => {
    expect(szukaj({ tab: "Prywatne", issue: "old" })).toEqual(["Netflix", "Spotify"]);
    expect(szukaj({ tab: "Prywatne", issue: "old", q: "spot" })).toEqual(["Spotify"]);
  });

  it("zakładka bez wpisów znaczy „Wszystkie”", () => expect(szukaj({ tab: "usunięta" })).toHaveLength(10));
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

it("initials jak w makiecie, także z polskimi znakami", () => {
  expect(["GitHub", "OVH", "x-kom", "Łódź", "X", "—"].map(initials)).toEqual(["Gi", "Ov", "Xk", "Łó", "X", "?"]);
});
