// Szablony modułów (tabele) i dane wstawiane do RPC create_page.
// Pola, opcje i kolory pochodzą z makiet Books / Projects / Websites.
import { optionColor, PALETA } from "./fields";
import type { FieldConfig, FieldType, OptionRole } from "./fields";
import type { SortKey, StoredTableSettings } from "./table-model";

export const TEMPLATE_KEYS = ["books", "projects", "websites", "subscriptions", "sites", "plugins", "films", "shop", "people", "ideas"] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

// Dokładnie kształt jsonb, który przyjmuje create_page(p_title, p_icon, p_template_key, p_blocks)
export type CreatePageBlock = {
  id: string;
  type: "table";
  content: Record<string, unknown>;
  fields: { id: string; name: string; type: FieldType; config: FieldConfig; is_title: boolean }[];
  rows: { id?: string; parent_id?: string | null; values: Record<string, unknown> }[];
};

// Opcja szablonu ma stały klucz; prawdziwe id nadaje buildTemplateBlocks
type TemplateOption = { key: string; label: string; color: string; role?: OptionRole };

export type TemplateField = {
  key: string;
  name: string;
  type: FieldType;
  is_title?: boolean;
  // default_option to klucz opcji szablonu, a cycle_field_id i active_field_id to klucze pól szablonu;
  // buildTemplateBlocks zamienia je na prawdziwe id
  config?: Omit<FieldConfig, "options"> & { options?: TemplateOption[] };
};

export type TemplateConfig = {
  name: string;
  icon: string;
  // Kolor kafla strony (tylko szablony Stron)
  color?: string;
  // Opis pod tytułem strony (S2Table); w szablonach Stron opis kafla w oknie „Nowa strona”
  desc: string;
  // Szerokości kolumn z makiety (klucz pola → px)
  widths?: Record<string, number>;
  fields: TemplateField[];
  sort?: { field: string; dir: "asc" | "desc" }[];
};

// Kolory plakietek z makiet na paletę 8 kolorów kategorii; neutralny szary zostaje #525252
const NIEBIESKI = PALETA[0];
const ZIELONY = PALETA[1];
const POMARANCZ = PALETA[3];
const SZARY = PALETA[7];

// Szablony Stron z makiety CMPageNew
const opcje = (type: "select" | "status", lista: [key: string, label: string, role?: OptionRole][]): TemplateOption[] =>
  lista.map(([key, label, role], i) => ({ key, label, color: optionColor(type, i), ...(role && { role }) }));
const nazwa = (name: string): TemplateField => ({ key: "name", name, type: "text", is_title: true, config: { empty_label: "Bez nazwy" } });

// Kolejność kafli w oknie „Nowa strona”
export const PAGE_TEMPLATE_KEYS = ["sites", "plugins", "films", "shop", "people", "ideas"] as const;
export type PageTemplateKey = (typeof PAGE_TEMPLATE_KEYS)[number];

export const TEMPLATES: Record<TemplateKey, TemplateConfig> = {
  books: {
    name: "Książki",
    icon: "lucide:book-open",
    desc: "Twoje książki: czytane, przeczytane i na później.",
    fields: [
      { key: "title", name: "Tytuł", type: "text", is_title: true, config: { empty_label: "Bez tytułu" } },
      { key: "author", name: "Autor", type: "text" },
      {
        key: "status",
        name: "Status",
        type: "status",
        config: {
          options: [
            { key: "reading", label: "Czytam", color: NIEBIESKI },
            { key: "read", label: "Przeczytane", color: ZIELONY },
            { key: "want", label: "Chcę przeczytać", color: SZARY },
          ],
          default_option: "want",
        },
      },
      { key: "progress", name: "Postęp", type: "number", config: { number_format: "percent" } },
      { key: "rating", name: "Ocena", type: "rating" },
      { key: "date", name: "Przeczytana", type: "date" },
    ],
    sort: [
      { field: "status", dir: "asc" },
      { field: "date", dir: "desc" },
    ],
  },
  projects: {
    name: "Projekty",
    icon: "lucide:rocket",
    desc: "Projekty na studia, własne i dla klientów.",
    fields: [
      { key: "name", name: "Nazwa", type: "text", is_title: true, config: { empty_label: "Bez nazwy" } },
      {
        key: "status",
        name: "Status",
        type: "status",
        config: {
          options: [
            { key: "wip", label: "W toku", color: NIEBIESKI },
            { key: "todo", label: "Do zrobienia", color: SZARY },
            { key: "paused", label: "Wstrzymane", color: POMARANCZ },
            { key: "done", label: "Zrobione", color: ZIELONY },
          ],
          default_option: "todo",
        },
      },
      {
        key: "area",
        name: "Obszar",
        type: "select",
        config: {
          options: [
            { key: "study", label: "Studia", color: SZARY },
            { key: "own", label: "Własne", color: SZARY },
            { key: "client", label: "Klient", color: SZARY },
            { key: "job", label: "Praca", color: SZARY },
          ],
          default_option: "own",
        },
      },
      { key: "due", name: "Termin", type: "date", config: { show_in_calendar: true } },
      { key: "repo", name: "Repo", type: "url" },
    ],
    sort: [{ field: "due", dir: "asc" }],
  },
  websites: {
    name: "Strony WWW",
    icon: "lucide:globe",
    desc: "Strony, które zbudowałeś albo budujesz dla klientów.",
    fields: [
      { key: "name", name: "Nazwa", type: "text", is_title: true, config: { empty_label: "Bez nazwy" } },
      { key: "url", name: "URL", type: "url" },
      { key: "client", name: "Klient", type: "text" },
      {
        key: "status",
        name: "Status",
        type: "status",
        config: {
          options: [
            { key: "live", label: "Na żywo", color: ZIELONY },
            { key: "building", label: "W budowie", color: NIEBIESKI },
            { key: "quote", label: "Wycena", color: SZARY },
            { key: "paused", label: "Wstrzymana", color: POMARANCZ },
          ],
          default_option: "quote",
        },
      },
      {
        key: "host",
        name: "Hosting",
        type: "select",
        config: {
          options: [
            { key: "framer", label: "Framer", color: SZARY },
            { key: "next", label: "Next.js", color: SZARY },
            { key: "vercel", label: "Vercel", color: SZARY },
            { key: "netlify", label: "Netlify", color: SZARY },
            { key: "wordpress", label: "WordPress", color: SZARY },
            { key: "other", label: "Inny", color: SZARY },
          ],
          default_option: "framer",
        },
      },
    ],
  },
  subscriptions: {
    name: "Subskrypcje",
    icon: "lucide:wallet",
    desc: "Stałe płatności i odnowienia. Przypomnienie dzień wcześniej.",
    fields: [
      { key: "name", name: "Nazwa", type: "text", is_title: true, config: { empty_label: "Bez nazwy" } },
      { key: "price", name: "Kwota cykliczna", type: "recurring", config: { default_cycle: "month" } },
      {
        key: "renewal",
        name: "Data odnowienia",
        type: "renewal",
        config: { cycle_field_id: "price", active_field_id: "active", show_in_calendar: true },
      },
      {
        key: "cat",
        name: "Kategoria",
        type: "select",
        config: {
          options: [
            { key: "fun", label: "Rozrywka", color: "" },
            { key: "cloud", label: "Chmura", color: "" },
            { key: "health", label: "Zdrowie", color: "" },
            { key: "work", label: "Praca", color: "" },
            { key: "sport", label: "Sport", color: "" },
            { key: "learn", label: "Nauka", color: "" },
            { key: "other", label: "Inne", color: "" },
          ],
          default_option: "other",
        },
      },
      { key: "active", name: "Aktywna", type: "checkbox", config: { default_checked: true } },
    ],
    sort: [{ field: "renewal", dir: "asc" }],
  },
  sites: {
    name: "Strony internetowe",
    icon: "lucide:globe",
    color: "#0e7490",
    desc: "Nazwa, adres, kategoria, ocena, koszt",
    widths: { name: 156, note: 182, rate: 108 },
    fields: [
      nazwa("Nazwa"),
      { key: "url", name: "Adres", type: "url" },
      {
        key: "cat",
        name: "Kategoria",
        type: "select",
        config: { options: opcje("select", [["sec", "Bezpieczeństwo"], ["design", "Design"], ["tools", "Narzędzia"], ["learn", "Nauka"]]) },
      },
      { key: "rate", name: "Ocena", type: "rating" },
      { key: "cost", name: "Koszt / mies.", type: "number", config: { number_format: "pln" } },
      { key: "note", name: "Notatka", type: "text" },
    ],
  },
  plugins: {
    name: "Pluginy Claude Code",
    icon: "lucide:package",
    color: "#5b3b8c",
    desc: "Nazwa, repozytorium, status, do czego, data",
    widths: { name: 197, st: 160, cat: 161, add: 104, rate: 108 },
    fields: [
      nazwa("Nazwa"),
      { key: "repo", name: "Repozytorium", type: "url" },
      {
        key: "st",
        name: "Status",
        type: "status",
        config: { options: opcje("status", [["use", "Używam"], ["check", "Do sprawdzenia"], ["drop", "Porzucone"]]), default_option: "check" },
      },
      {
        key: "cat",
        name: "Do czego",
        type: "select",
        config: { options: opcje("select", [["flow", "Workflow"], ["front", "Frontend"], ["sec", "Bezpieczeństwo"], ["data", "Dane"], ["design", "Design"]]) },
      },
      { key: "add", name: "Dodano", type: "date", config: { role: "added" } },
      { key: "rate", name: "Ocena", type: "rating" },
    ],
  },
  films: {
    name: "Filmy i seriale",
    icon: "lucide:clapperboard",
    color: "#9a3412",
    desc: "Tytuł, typ, status, sezon, odcinek, platforma",
    widths: { name: 146, typ: 90, sez: 83, odc: 104, plat: 120, rate: 104, add: 100 },
    fields: [
      nazwa("Tytuł"),
      { key: "typ", name: "Typ", type: "select", config: { role: "kind", options: opcje("select", [["film", "Film"], ["series", "Serial", "series"]]) } },
      {
        key: "st",
        name: "Status",
        type: "status",
        config: {
          role: "status",
          options: opcje("status", [["watch", "Oglądam", "watching"], ["want", "Do obejrzenia"], ["done", "Obejrzane"], ["drop", "Porzucone"]]),
          default_option: "want",
        },
      },
      { key: "sez", name: "Sezon", type: "number", config: { role: "season" } },
      { key: "odc", name: "Odcinek", type: "number", config: { role: "episode" } },
      {
        key: "plat",
        name: "Platforma",
        type: "select",
        config: { options: opcje("select", [["netflix", "Netflix"], ["hbo", "HBO Max"], ["apple", "Apple TV+"], ["disney", "Disney+"], ["kino", "Kino"]]) },
      },
      { key: "rate", name: "Ocena", type: "rating" },
      { key: "add", name: "Dodano", type: "date", config: { role: "added" } },
    ],
  },
  shop: {
    name: "Lista zakupów",
    icon: "lucide:shopping-cart",
    color: "#2f5239",
    desc: "Rzecz, sklep, kwota, kupione",
    fields: [
      nazwa("Rzecz"),
      { key: "shop", name: "Sklep", type: "select", config: { options: opcje("select", [["bie", "Biedronka"], ["lidl", "Lidl"], ["online", "Online"]]) } },
      { key: "price", name: "Kwota", type: "number", config: { number_format: "pln" } },
      { key: "done", name: "Kupione", type: "checkbox" },
    ],
  },
  people: {
    name: "Kontakty",
    icon: "lucide:users",
    color: "#9a3412",
    desc: "Osoba, link, firma, ostatni kontakt",
    fields: [
      nazwa("Osoba"),
      { key: "in", name: "LinkedIn", type: "url" },
      { key: "co", name: "Firma", type: "text" },
      { key: "last", name: "Ostatni kontakt", type: "date" },
    ],
  },
  ideas: {
    name: "Pomysły",
    icon: "lucide:lightbulb",
    color: "#8a6a08",
    desc: "Pomysł, status, ocena, notatka",
    fields: [
      nazwa("Pomysł"),
      { key: "st", name: "Status", type: "status", config: { options: opcje("status", [["new", "Nowy"], ["check", "Sprawdzam"], ["no", "Odpada"]]), default_option: "new" } },
      { key: "rate", name: "Potencjał", type: "rating" },
      { key: "note", name: "Notatka", type: "text" },
    ],
  },
};

// Nazwy z profiles.pending_pages (onboarding) -> szablon. Zaległe „Books” i „Projects” zostają w kolejce i niczego nie zakładają: mają własne moduły.
export const PENDING_TO_TEMPLATE: Record<string, TemplateKey> = {
  Subscriptions: "subscriptions",
  Websites: "sites",
};

// Blok tabeli z szablonu: pola z nowymi id, a ustawienia (sort, szerokości) wskazują te id
export function buildTemplateBlocks(key: TemplateKey, newId: () => string): CreatePageBlock[] {
  const tpl = TEMPLATES[key];

  // Przejście 1: id wszystkich pól (pole „renewal” wskazuje „active”, które stoi za nim)
  const idPola: Record<string, string> = {};
  for (const f of tpl.fields) idPola[f.key] = newId();

  // Przejście 2: configi z opcjami i odwołaniami do innych pól zamienionymi na id
  const idOpcji: Record<string, string> = {};
  const fields: CreatePageBlock["fields"] = tpl.fields.map((f) => {
    const { options, default_option, cycle_field_id, active_field_id, ...reszta } = f.config ?? {};
    const config: FieldConfig = { ...reszta };
    if (options) {
      config.options = options.map((o) => {
        const id = newId();
        idOpcji[`${f.key}.${o.key}`] = id;
        return { id, label: o.label, color: o.color, ...(o.role && { role: o.role }) };
      });
    }
    if (default_option !== undefined) config.default_option = idOpcji[`${f.key}.${default_option}`];
    if (cycle_field_id !== undefined) config.cycle_field_id = idPola[cycle_field_id];
    if (active_field_id !== undefined) config.active_field_id = idPola[active_field_id];
    return { id: idPola[f.key], name: f.name, type: f.type, config, is_title: f.is_title === true };
  });

  const sort: SortKey[] = (tpl.sort ?? []).map((s) => ({ field_id: idPola[s.field], dir: s.dir }));
  const settings: StoredTableSettings = {
    sort,
    filters: [],
    hidden_field_ids: [],
    column_summaries: {},
    pinned_cards: [],
    column_widths: Object.fromEntries(Object.entries(tpl.widths ?? {}).map(([k, px]) => [idPola[k], px])),
  };

  // Sama tabela: opis szablonu stoi pod tytułem strony (S2Table), nie w bloku tekstu
  return [{ id: newId(), type: "table", content: { name: tpl.name, settings }, fields, rows: [] }];
}

