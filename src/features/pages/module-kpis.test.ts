import { describe, expect, it } from "vitest";

import { moduleKpis } from "./module-kpis";
import { stronaTestowa } from "./table/test-page";
import type { PageField } from "./fields";

const DZIS = "2026-11-17";

function tabela(key: "books" | "projects" | "websites", wiersze: Record<string, unknown>[]) {
  const b = stronaTestowa(key, "T", wiersze).blocks[0];
  return { fields: b.fields, rows: b.rows };
}

// Książki z makiety NWBooks: 2 czytane, 2 do przeczytania, 7 przeczytanych (6 w 2026), oceny 5,4,4,5,3,4,4
const KSIAZKI = [
  { Tytuł: "Atomic Habits", Status: "Czytam" },
  { Tytuł: "Hacking", Status: "Czytam" },
  { Tytuł: "Handbook", Status: "Chcę przeczytać" },
  { Tytuł: "Clean Code", Status: "Chcę przeczytać" },
  { Tytuł: "Psychologia pieniędzy", Status: "Przeczytane", Ocena: 5, Przeczytana: "2026-11-02" },
  { Tytuł: "Deep Work", Status: "Przeczytane", Ocena: 4, Przeczytana: "2026-10-12" },
  { Tytuł: "Zero to One", Status: "Przeczytane", Ocena: 4, Przeczytana: "2026-08-28" },
  { Tytuł: "Diuna", Status: "Przeczytane", Ocena: 5, Przeczytana: "2026-06-15" },
  { Tytuł: "Pragmatic", Status: "Przeczytane", Ocena: 3, Przeczytana: "2026-04-20" },
  { Tytuł: "Ostatnie życzenie", Status: "Przeczytane", Ocena: 4, Przeczytana: "2026-02-03" },
  { Tytuł: "Sapiens", Status: "Przeczytane", Ocena: 4, Przeczytana: "2025-12-11" },
];

describe("moduleKpis", () => {
  it("Książki: przeczytane w roku z celem, czytam, średnia, do przeczytania", () => {
    const { fields, rows } = tabela("books", KSIAZKI);
    expect(moduleKpis("books", fields, rows, DZIS)).toEqual([
      { label: "Przeczytane w 2026", value: "6", unit: "/ 12", delta: "cel roczny 50%", tone: "eq", bar: 50 },
      { label: "Czytam teraz", value: "2", delta: "w trakcie", tone: "eq" },
      { label: "Średnia ocena", value: "4,1", unit: "/ 5", delta: "7 ocen", tone: "eq" },
      { label: "Do przeczytania", value: "2", delta: "na liście", tone: "eq" },
    ]);
  });

  it("Książki: własny cel, cel osiągnięty i brak ocen", () => {
    const { fields, rows } = tabela("books", KSIAZKI.slice(4, 6).map((w) => ({ ...w, Ocena: undefined })));
    const [przeczytane, , srednia] = moduleKpis("books", fields, rows, DZIS, { yearGoal: 2 });
    expect(przeczytane).toMatchObject({ value: "2", unit: "/ 2", delta: "cel roczny 100%", tone: "up", bar: 100 });
    expect(srednia).toMatchObject({ value: "—", delta: "0 ocen" });
  });

  it("Książki: cel 0 nie daje paska ani NaN, a cel przekroczony ma pasek 200", () => {
    const { fields, rows } = tabela("books", KSIAZKI.slice(4, 6));
    expect(moduleKpis("books", fields, rows, DZIS, { yearGoal: 0 })[0]).not.toHaveProperty("bar");
    expect(moduleKpis("books", fields, rows, DZIS, { yearGoal: 1 })[0]).toMatchObject({ tone: "up", bar: 200 });
  });

  it("Książki: usunięte pole Status nie wywraca kafelków", () => {
    const { fields, rows } = tabela("books", KSIAZKI);
    const bezStatusu = fields.filter((f) => f.name !== "Status");
    const k = moduleKpis("books", bezStatusu, rows, DZIS);
    expect(k.map((x) => x.value)).toEqual(["0", "0", "4,1", "0"]);
  });

  it("Projekty: w toku, zrobione, po terminie, najbliższy termin", () => {
    const { fields, rows } = tabela("projects", [
      { Nazwa: "Portfolio", Status: "W toku", Termin: "2026-11-22" },
      { Nazwa: "Praca dyplomowa", Status: "W toku", Termin: "2026-11-10" },
      { Nazwa: "Sklep", Status: "Do zrobienia" },
      { Nazwa: "Blog", Status: "Zrobione", Termin: "2026-10-01" },
    ]);
    expect(moduleKpis("projects", fields, rows, DZIS)).toEqual([
      { label: "W toku", value: "2", unit: "z 4", delta: "aktywne", tone: "lime" },
      { label: "Zrobione", value: "1", delta: "25% wszystkich", tone: "up" },
      { label: "Po terminie", value: "1", delta: "do nadrobienia", tone: "dn" },
      { label: "Najbliższy termin", value: "za 5 dni", delta: "Portfolio", tone: "eq" },
    ]);
  });

  it("Projekty: bez terminów", () => {
    const { fields, rows } = tabela("projects", [{ Nazwa: "Sklep", Status: "Do zrobienia" }]);
    const k = moduleKpis("projects", fields, rows, DZIS);
    expect(k[2]).toMatchObject({ value: "0", delta: "wszystko na czas", tone: "up" });
    expect(k[3]).toMatchObject({ value: "—", delta: "brak terminów" });
  });

  it("Strony WWW: na żywo, w budowie, wyceny, klienci bez „ja”", () => {
    const { fields, rows } = tabela("websites", [
      { Nazwa: "Portfolio", Status: "Na żywo", Klient: "ja" },
      { Nazwa: "Kawiarnia", Status: "Na żywo", Klient: "Kawa Sp." },
      { Nazwa: "Sklep", Status: "W budowie", Klient: "kawa sp." },
      { Nazwa: "Gabinet", Status: "Wycena", Klient: "Dr Nowak" },
    ]);
    expect(moduleKpis("websites", fields, rows, DZIS)).toEqual([
      { label: "Na żywo", value: "2", unit: "z 4", delta: "50%", tone: "up" },
      { label: "W budowie", value: "1", delta: "w trakcie", tone: "lime" },
      { label: "Wyceny", value: "1", delta: "czeka na decyzję", tone: "eq" },
      { label: "Klienci", value: "2", delta: "unikalni", tone: "eq" },
    ]);
  });

  it("Hasła: słabe, powtórzone i kondycja z odszyfrowanych haseł", () => {
    const fields: PageField[] = [
      { id: "s", name: "Serwis", type: "text", config: {}, position: 0, isTitle: true },
      { id: "h", name: "Hasło", type: "secret", config: {}, position: 1, isTitle: false },
      { id: "n", name: "Notatka", type: "secret", config: {}, position: 2, isTitle: false },
    ];
    // Szyfrogram o poprawnym kształcie: iv 12 bajtów, ct co najmniej 16
    const sekret = { v: 1, g: 1, iv: btoa("x".repeat(12)), ct: btoa("y".repeat(16)) };
    const rows = [
      { id: "1", values: { s: "A", h: sekret, n: sekret }, position: 0, deletedAt: null },
      { id: "2", values: { s: "B", h: sekret }, position: 1, deletedAt: null },
      { id: "3", values: { s: "C", h: sekret }, position: 2, deletedAt: null },
      { id: "4", values: { s: "D", h: sekret }, position: 3, deletedAt: "2026-11-01T00:00:00Z" },
    ];
    const plain = ["Dlugie-haslo-123", "krotkie1", "Dlugie-haslo-123"];
    expect(moduleKpis("passwords", fields, rows, DZIS, { plain })).toEqual([
      { label: "Hasła", value: "3", delta: "4 zaszyfrowane pola", tone: "eq" },
      { label: "Kondycja sejfu", value: "0%", delta: "słaba", tone: "dn" },
      { label: "Słabe hasła", value: "1", delta: "do zmiany", tone: "dn" },
      { label: "Powtórzone", value: "2", delta: "to samo hasło w kilku miejscach", tone: "dn" },
    ]);
    expect(moduleKpis("passwords", fields, rows, DZIS)).toEqual([]);
  });

  it("inne moduły i tabele bez szablonu: brak kafelków", () => {
    const { fields, rows } = tabela("books", KSIAZKI);
    expect(moduleKpis(null, fields, rows, DZIS)).toEqual([]);
    expect(moduleKpis("subscriptions", fields, rows, DZIS)).toEqual([]);
  });
});
