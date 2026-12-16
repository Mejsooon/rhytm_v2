// Bazy danych z makiet CMPage* do testów i podglądu. Id są czytelne: pole „price”, opcja „st-zbieram”, wiersz „a1”.
import { rowDoc, type DocBlock } from "./doc-model";
import type { FieldType } from "./fields";
import type { LoadedDatabase, LoadedPage } from "./load-page";
import { newView, optionColor, type FieldConfig, type PageField, type PageRow, type TableView } from "./page-model";
import { TEMPLATES } from "./templates";

export const DZIS = "2026-11-17";

// [id, nazwa, typ, opcje (etykiety), reszta ustawień]
type Kolumna = [id: string, name: string, type: FieldType, options?: string[] | null, config?: FieldConfig];
type Wiersz = { id?: string; up?: string; body?: DocBlock[] } & Record<string, unknown>;

// Id opcji w danych testowych: „st-do-sprawdzenia”
export const optionId = (fieldId: string, label: string): string => `${fieldId}-${label.toLowerCase().replace(/\s+/g, "-")}`;

const pole = ([id, name, type, options, config]: Kolumna, position: number): PageField => ({
  id,
  name,
  type,
  config: {
    ...(position === 0 && { empty_label: "Bez nazwy" }),
    ...(options && { options: options.map((label, i) => ({ id: optionId(id, label), label, color: optionColor(type === "status" ? "status" : "select", i) })) }),
    ...config,
  },
  position,
  isTitle: position === 0,
});

const widok = (id: string, layout: TableView["layout"], zmiany: Partial<TableView> = {}): TableView => ({ ...newView(layout), id, ...zmiany });

function baza(id: string, title: string, fields: PageField[], wiersze: Wiersz[], views: TableView[], column_widths: Record<string, number> = {}): LoadedDatabase {
  const rows = wiersze.map(({ id: rowId, up, body, ...reszta }, position): PageRow => ({
    id: rowId ?? `r${position}`,
    values: Object.fromEntries(
      Object.entries(reszta)
        .filter(([, v]) => v !== "")
        .map(([k, v]) => {
          const opcja = fields.find((f) => f.id === k)?.config.options?.find((o) => o.label === v);
          return [k, opcja ? opcja.id : v];
        }),
    ),
    position,
    deletedAt: null,
    parentId: up ?? null,
    body: body ?? [],
    bodyVersion: 0,
    icon: "",
  }));
  return { id, title, fresh: false, settings: { version: 2, views, active_view_id: views[0].id, column_widths }, fields, rows };
}

// Strona z podanymi bazami, po jednym bloku na każdą
export const strona = (...databases: LoadedDatabase[]): LoadedPage => ({
  page: { id: "strona", title: "Zakupy", icon: "emoji:🛒", color: "#71717a", favorite: false, cover: null, narrow: false, parent: null, rowId: null },
  doc: databases.map((d) => ({ id: `blok-${d.id}`, type: "database", props: { ref: d.id, from: "" } })),
  version: 0,
  databases,
  subpages: [],
  today: DZIS,
});

// Pola szablonu z kluczami jako id
function polaSzablonu(key: "sites" | "plugins" | "films"): PageField[] {
  return TEMPLATES[key].fields.map((f, position) => {
    const { options, default_option, ...config } = f.config ?? {};
    const id = (klucz: string) => optionId(f.key, options!.find((o) => o.key === klucz)!.label);
    return {
      id: f.key,
      name: f.name,
      type: f.type,
      config: {
        ...config,
        ...(options && { options: options.map(({ key: klucz, ...o }) => ({ ...o, id: id(klucz) })) }),
        ...(default_option && { default_option: id(default_option) }),
      },
      position,
      isTitle: position === 0,
    };
  });
}

const KOLUMNY_ZAKUPOW: Kolumna[] = [
  ["name", "Rzecz", "text"],
  ["desc", "Opis", "text"],
  ["st", "Status", "status", ["Kupione", "Zbieram", "Pomysł"]],
  ["price", "Cena", "number", null, { number_format: "pln", show: "bar", color: 0 }],
  ["saved", "Zebrane", "number", null, { number_format: "percent", show: "ring", color: 1 }],
];
const ZAKUPY: Wiersz[] = [
  { id: "a", name: "Remont mieszkania", desc: "Do końca wakacji", st: "Zbieram", saved: 45 },
  {
    id: "a1",
    up: "a",
    name: "Kuchnia",
    desc: "Meble, blat i sprzęt",
    st: "Zbieram",
    price: 9800,
    saved: 60,
    // Zapis sprzed 16.12
    body: rowDoc([
      { id: "k1", t: "text", v: "Zabudowa na jedną ścianę, zielone fronty i drewniany blat. Pomiar dopiero po położeniu podłogi." },
      { id: "k2", t: "img", v: "Szkic układu szafek", path: "u1/kuchnia.png" },
      { id: "k3", t: "h", v: "Do ustalenia" },
      { id: "k4", t: "todo", v: "Wymiary ściany i wysokość okna", on: true },
      { id: "k5", t: "todo", v: "Piekarnik: do zabudowy czy wolnostojący" },
      { id: "k6", t: "todo", v: "Wycena blatu u stolarza" },
      { id: "k7", t: "link", v: "ikea.com/pl/pl/planners", title: "Planery IKEA" },
    ]),
  },
  { id: "a2", up: "a", name: "Łazienka", desc: "Płytki i prysznic", st: "Zbieram", price: 6400, saved: 35 },
  { id: "a3", up: "a", name: "Podłogi", desc: "Panele, 42 m²", st: "Kupione", price: 3900, saved: 100 },
  { id: "a4", up: "a", name: "Oświetlenie", st: "Pomysł", price: 1300, saved: 0 },
  { id: "b", name: "Stanowisko do pracy", desc: "Biuro w sypialni", st: "Zbieram", saved: 70 },
  { id: "b1", up: "b", name: "Monitor 27″", st: "Kupione", price: 2400, saved: 100 },
  { id: "b2", up: "b", name: "Krzesło", st: "Zbieram", price: 1650, saved: 40 },
  { id: "b3", up: "b", name: "Biurko z regulacją", st: "Pomysł", price: 1900, saved: 0 },
  { id: "c", name: "Aparat", desc: "Używany, z jednym obiektywem", st: "Pomysł", price: 4800, saved: 10 },
  { id: "d", name: "Rower gravel", st: "Zbieram", price: 6900, saved: 25 },
  { id: "e", name: "Zegarek do biegania", desc: "Z mapami", st: "Kupione", price: 1450, saved: 100 },
];
const ZBIERAM = { filters: [{ field_id: "st", op: "in" as const, value: ["st-zbieram"] }], sort: [{ field_id: "price", dir: "desc" as const }] };

// CMPageRows, ViewSet, Filter, Views, Bulk, Import, Number. Na makiecie wiersz „a” jest rozwinięty.
export const zakupy = (): LoadedDatabase =>
  baza("zakupy", "Na co zbieram", KOLUMNY_ZAKUPOW.map(pole), ZAKUPY, [widok("v0", "table"), widok("v1", "board"), widok("v2", "list", { name: "Zbieram", hidden_field_ids: ["desc"], ...ZBIERAM })], { name: 274, desc: 248 });

// CMPageWide, Cal
export const zakupySzerokie = (): LoadedDatabase => {
  const dodatki: Record<string, Record<string, unknown>> = {
    a: { term: "2027-08-31", prio: 5 },
    a1: { term: "2027-06-15", prio: 5, shop: "ikea.com" },
    a2: { term: "2027-06-30", prio: 4, shop: "castorama.pl" },
    a3: { term: "2026-11-10", prio: 4, shop: "leroymerlin.pl" },
    b: { term: "2027-01-31", prio: 3 },
    b2: { term: "2026-11-20", prio: 3 },
    c: { prio: 2, shop: "fotoforma.pl" },
    d: { term: "2027-04-01", prio: 3 },
  };
  const kolumny: Kolumna[] = [...KOLUMNY_ZAKUPOW, ["term", "Termin", "date", null, { show_in_calendar: true }], ["prio", "Ważność", "rating"], ["shop", "Sklep", "url"]];
  return baza("zakupy-szerokie", "Na co zbieram", kolumny.map(pole), ZAKUPY.map((w) => ({ ...w, ...dodatki[w.id!] })), [widok("v0", "table"), widok("v1", "calendar")], { name: 274, desc: 248 });
};

// CMPage, Board, Column, ColumnEdit
export const pluginy = (): LoadedDatabase =>
  baza("pluginy", "Pluginy", polaSzablonu("plugins"), [
    { name: "Superpowers", repo: "github.com/obra/superpowers", st: "Używam", cat: "Workflow", add: "2026-11-02", rate: 5 },
    { name: "Frontend Design", repo: "github.com/anthropics/skills", st: "Używam", cat: "Frontend", add: "2026-11-05", rate: 4 },
    { name: "Security Review", repo: "github.com/anthropics/claude-code", st: "Do sprawdzenia", cat: "Bezpieczeństwo", add: "2026-11-12" },
    { name: "Context7", repo: "context7.com", st: "Używam", cat: "Dane", add: "2026-10-20", rate: 4 },
    { name: "Playwright MCP", repo: "github.com/microsoft/playwright-mcp", st: "Do sprawdzenia", cat: "Frontend", add: "2026-11-14" },
    { name: "Figma MCP", repo: "figma.com", st: "Używam", cat: "Design", add: "2026-10-28", rate: 3 },
    { name: "Task Master", repo: "github.com/eyaltoledano/claude-task-master", st: "Porzucone", cat: "Workflow", add: "2026-10-01", rate: 2 },
  ], [widok("v0", "table"), widok("v1", "board")], TEMPLATES.plugins.widths);

// CMPageCards. Koszt 0 jest w tych wierszach zapisany („za darmo”), a nie pusty.
export const stronyInternetowe = (): LoadedDatabase => {
  const dane = baza("strony", "Narzędzia i serwisy", polaSzablonu("sites"), [
    { name: "TryHackMe", url: "tryhackme.com", cat: "Bezpieczeństwo", rate: 5, note: "Pokoje do ścieżki Jr Penetration Tester." },
    { name: "Mobbin", url: "mobbin.com", cat: "Design", rate: 4, note: "Wzorce ekranów z prawdziwych aplikacji." },
    { name: "Excalidraw", url: "excalidraw.com", cat: "Narzędzia", rate: 5, note: "Szkice i diagramy do notatek." },
    { name: "shadcn/ui", url: "ui.shadcn.com", cat: "Design", rate: 5, note: "Komponenty do Rhytm." },
    { name: "Hack The Box", url: "hackthebox.com", cat: "Bezpieczeństwo", rate: 4, note: "Maszyny po skończeniu TryHackMe." },
    { name: "Framer", url: "framer.com", cat: "Narzędzia", rate: 4, cost: 60, note: "Strony dla klientów." },
    { name: "roadmap.sh", url: "roadmap.sh", cat: "Nauka", rate: 4, note: "Ścieżki nauki backendu i cyberbezpieczeństwa." },
    { name: "LeetCode", url: "leetcode.com", cat: "Nauka", rate: 3 },
  ], [widok("v0", "cards", { hidden_field_ids: ["cost"] }), widok("v1", "table")], TEMPLATES.sites.widths);
  for (const r of dane.rows) r.values.cost ??= 0;
  return dane;
};

// CMPageFilms
export const filmy = (): LoadedDatabase =>
  baza("filmy", "Do oglądania", polaSzablonu("films"), [
    { name: "The Last of Us", typ: "Serial", st: "Oglądam", sez: 2, odc: 4, plat: "HBO Max", rate: 5, add: "2026-11-03" },
    { name: "Severance", typ: "Serial", st: "Oglądam", sez: 1, odc: 7, plat: "Apple TV+", rate: 5, add: "2026-10-20" },
    { name: "Diuna: Część druga", typ: "Film", st: "Obejrzane", plat: "HBO Max", rate: 5, add: "2026-03-14" },
    { name: "Shōgun", typ: "Serial", st: "Do obejrzenia", plat: "Disney+", add: "2026-11-28" },
    { name: "Oppenheimer", typ: "Film", st: "Obejrzane", plat: "Netflix", rate: 4, add: "2026-02-02" },
    { name: "Dark", typ: "Serial", st: "Porzucone", sez: 2, odc: 3, plat: "Netflix", rate: 3, add: "2025-06-12" },
    { name: "Perfect Days", typ: "Film", st: "Do obejrzenia", plat: "Kino", add: "2026-12-05" },
  ], [widok("v0", "table"), widok("v1", "board"), widok("v2", "list", { name: "Do obejrzenia", filters: [{ field_id: "st", op: "in", value: ["st-do-obejrzenia"] }] })], TEMPLATES.films.widths);

// CMPageEmpty
export const pusta = (): LoadedDatabase => ({ ...baza("pusta", "", [["name", "Nazwa", "text"] as Kolumna].map(pole), [], [widok("v0", "table")]), fresh: true });
