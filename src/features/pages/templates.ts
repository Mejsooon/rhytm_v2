// Szablony modułów (tabele) i dane wstawiane do RPC create_page.
// Pola, opcje i kolory pochodzą z makiet Books / Projects / Websites.
import { optionColor, PALETA } from "./fields";
import type { FieldConfig, FieldType, OptionRole, PageField } from "./fields";
import type { ColumnSummary, FilterCond, SortKey, StoredTableSettings, TableView } from "./table-model";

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

// Widok szablonu: filtry po kluczach pól; option to klucze opcji (op in / not_in), value to liczba dni albo tekst.
// W nazwie {year} zamienia się na bieżący rok
export type TemplateView = {
  name: string;
  filters: { field: string; op: FilterCond["op"]; value?: unknown; option?: string[] }[];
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
  // Tekst przycisku „Nowy …” i odmiana rzeczownika do licznika wierszy (1 / 2–4 / 5+)
  newLabel: string;
  noun: [string, string, string];
  // Gotowe widoki (zakładki) i grupowanie „Wszystkich”: pole grupy, pole tablicy, zwinięte grupy (klucze opcji)
  views: TemplateView[];
  group: string | null;
  board: string | null;
  collapsed: string[];
  fields: TemplateField[];
  // Opcja Statusu, która znaczy „zrobione” (jej terminy nie są pilne)
  doneOption?: { field: string; option: string };
  sort: { field: string; dir: "asc" | "desc" }[];
  // Opis pod tabelą po liczbie wierszy (S2Table, `foot`): licznik opcji z odmianą albo suma miesięczna Kwoty
  footer: { field: string; kind: "count_option" | "sum_month"; option?: string; unit?: [string, string, string] } | null;
  // Podsumowanie w nagłówku grupy (S2Table, `gsum`): średnia ocena z etykietą, suma miesięczna albo najbliższy
  // termin (skip: klucz opcji pola grupy, której grupa nie ma podsumowania, np. „Zrobione”)
  groupSummary: { field: string; kind: "avg" | "sum_month" | "nearest"; label?: string; skip?: string } | null;
  // Stopki kolumn po kluczu pola; option wskazuje klucz opcji tego pola
  summaries: Record<string, { kind: ColumnSummary["kind"]; option?: string; unit?: [string, string, string]; where?: { field: string; option: string } }>;
};

// Kolory plakietek z makiet na paletę 8 kolorów kategorii; neutralny szary zostaje #525252
const NIEBIESKI = PALETA[0];
const ZIELONY = PALETA[1];
const POMARANCZ = PALETA[3];
const SZARY = PALETA[7];

// Szablony Stron z makiety CMPageNew. Widoki, stopki i grupy dotyczą tylko dawnych modułów.
const STRONA = {
  newLabel: "Nowy wiersz",
  noun: ["wiersz", "wiersze", "wierszy"] as [string, string, string],
  views: [],
  group: null,
  board: null,
  collapsed: [],
  sort: [],
  footer: null,
  groupSummary: null,
  summaries: {},
};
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
    newLabel: "Dodaj książkę",
    noun: ["książka", "książki", "książek"],
    views: [
      { name: "Czytam", filters: [{ field: "status", op: "in", option: ["reading"] }] },
      { name: "Do przeczytania", filters: [{ field: "status", op: "in", option: ["want"] }] },
      {
        name: "Przeczytane w {year}",
        filters: [
          { field: "status", op: "in", option: ["read"] },
          { field: "date", op: "this_year" },
        ],
      },
    ],
    group: "status",
    board: "status",
    collapsed: [],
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
    footer: { field: "status", kind: "count_option", option: "reading", unit: ["w trakcie", "w trakcie", "w trakcie"] },
    groupSummary: { field: "rating", kind: "avg", label: "śr. ocena" },
    summaries: {
      status: { kind: "count_option", option: "read", unit: ["przeczytana", "przeczytane", "przeczytanych"] },
      rating: { kind: "avg" },
      date: {
        kind: "count_in_year",
        unit: ["w tym roku", "w tym roku", "w tym roku"],
        where: { field: "status", option: "read" },
      },
    },
  },
  projects: {
    name: "Projekty",
    icon: "lucide:rocket",
    desc: "Projekty na studia, własne i dla klientów.",
    newLabel: "Dodaj projekt",
    noun: ["projekt", "projekty", "projektów"],
    views: [
      { name: "W toku", filters: [{ field: "status", op: "in", option: ["wip"] }] },
      { name: "Archiwum", filters: [{ field: "status", op: "in", option: ["done"] }] },
    ],
    group: "status",
    board: "status",
    collapsed: ["done"],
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
    doneOption: { field: "status", option: "done" },
    sort: [{ field: "due", dir: "asc" }],
    footer: { field: "status", kind: "count_option", option: "wip", unit: ["w toku", "w toku", "w toku"] },
    groupSummary: { field: "due", kind: "nearest", label: "najbliższy termin", skip: "done" },
    summaries: {
      status: { kind: "count_option", option: "wip", unit: ["w toku", "w toku", "w toku"] },
      due: { kind: "filled", unit: ["termin", "terminy", "terminów"] },
      repo: { kind: "filled", unit: ["link", "linki", "linków"] },
    },
  },
  websites: {
    name: "Strony WWW",
    icon: "lucide:globe",
    desc: "Strony, które zbudowałeś albo budujesz dla klientów.",
    newLabel: "Dodaj stronę",
    noun: ["strona", "strony", "stron"],
    views: [
      { name: "Na żywo", filters: [{ field: "status", op: "in", option: ["live"] }] },
      { name: "W budowie", filters: [{ field: "status", op: "in", option: ["building"] }] },
      { name: "Dla klientów", filters: [{ field: "client", op: "not_equals", value: "ja" }] },
    ],
    group: "status",
    board: "status",
    collapsed: [],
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
    sort: [],
    footer: { field: "status", kind: "count_option", option: "live", unit: ["na żywo", "na żywo", "na żywo"] },
    groupSummary: null,
    summaries: {
      url: { kind: "filled", unit: ["link", "linki", "linków"] },
      status: { kind: "count_option", option: "live", unit: ["na żywo", "na żywo", "na żywo"] },
    },
  },
  subscriptions: {
    name: "Subskrypcje",
    icon: "lucide:wallet",
    desc: "Stałe płatności i odnowienia. Przypomnienie dzień wcześniej.",
    newLabel: "Dodaj subskrypcję",
    noun: ["subskrypcja", "subskrypcje", "subskrypcji"],
    views: [
      { name: "Aktywne", filters: [{ field: "active", op: "checked" }] },
      {
        name: "Odnowienie w 14 dni",
        filters: [
          { field: "active", op: "checked" },
          { field: "renewal", op: "within_days", value: 14 },
        ],
      },
      { name: "Wstrzymane", filters: [{ field: "active", op: "unchecked" }] },
    ],
    group: "cat",
    board: "cat",
    collapsed: [],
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
    footer: { field: "price", kind: "sum_month" },
    groupSummary: { field: "price", kind: "sum_month" },
    summaries: {
      name: { kind: "count", unit: ["subskrypcja", "subskrypcje", "subskrypcji"] },
      price: { kind: "sum_month" },
      renewal: { kind: "in_calendar" },
    },
  },
  sites: {
    ...STRONA,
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
    ...STRONA,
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
    ...STRONA,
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
    ...STRONA,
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
    ...STRONA,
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
    ...STRONA,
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

// Stare angielskie tytuły stron z szablonów (przed polonizacją); migracja zmienia tylko strony z takim tytułem
export const LEGACY_TEMPLATE_TITLES: Record<"books" | "projects" | "websites" | "subscriptions", string> = {
  books: "Books",
  projects: "Projects",
  websites: "Websites",
  subscriptions: "Subscriptions",
};

// Gotowe widoki, grupowanie i zwinięte grupy „Wszystkich” z prawdziwymi id pól i opcji tabeli.
// Pola i opcje wskazuje nazwa i etykieta (id nadaje baza); widok, którego pole lub opcja zniknęły, jest pomijany.
// year trafia do nazwy „Przeczytane w {year}”
export function templateDefaults(
  key: TemplateKey,
  fields: PageField[],
  year: number = new Date().getFullYear(),
): { views: TableView[]; group_by: string | null; collapsed_groups: Record<string, string[]> } {
  const views: TableView[] = [];
  let groupBy: string | null = null;
  let zwiniete: string[] = [];

  const tpl = TEMPLATES[key];
  const polaSzablonu: Record<string, PageField | undefined> = {};
  for (const f of tpl.fields) polaSzablonu[f.key] = fields.find((p) => p.name === f.name && p.type === f.type);

  for (const w of tpl.views) {
    const filters: FilterCond[] = [];
    let komplet = true;
    for (const c of w.filters) {
      const pole = polaSzablonu[c.field];
      if (!pole) {
        komplet = false;
        break;
      }
      const cond: FilterCond = { field_id: pole.id, op: c.op };
      if (c.option) {
        const etykiety = (tpl.fields.find((f) => f.key === c.field)?.config?.options ?? [])
          .filter((o) => c.option!.includes(o.key))
          .map((o) => o.label);
        const ids = (pole.config.options ?? []).filter((o) => etykiety.includes(o.label)).map((o) => o.id);
        if (ids.length !== c.option.length) {
          komplet = false;
          break;
        }
        cond.value = ids;
      } else if (c.value !== undefined) {
        cond.value = c.value;
      }
      filters.push(cond);
    }
    if (!komplet) continue;
    views.push({
      id: crypto.randomUUID(),
      name: w.name.replace("{year}", String(year)),
      filters,
      sort: [],
      group_by: null,
      layout: "table",
      hidden_field_ids: [],
    });
  }

  const poleGrupy = tpl.group === null ? undefined : polaSzablonu[tpl.group];
  if (poleGrupy) {
    groupBy = poleGrupy.id;
    const etykiety = (tpl.fields.find((f) => f.key === tpl.group)?.config?.options ?? [])
      .filter((o) => tpl.collapsed.includes(o.key))
      .map((o) => o.label);
    zwiniete = (poleGrupy.config.options ?? []).filter((o) => etykiety.includes(o.label)).map((o) => o.id);
  }
  return { views, group_by: groupBy, collapsed_groups: zwiniete.length > 0 ? { all: zwiniete } : {} };
}

// Opis pod tabelą i podsumowanie grupy szablonu z prawdziwymi id pól i opcji (pole po nazwie i typie, opcja po
// etykiecie — jak w templateDefaults). Brak szablonu, brakujące pole albo opcja → null (ogólne podsumowanie)
export function templateSummaries(
  key: TemplateKey | null,
  fields: PageField[],
): {
  footer: { field_id: string; summary: ColumnSummary } | null;
  group: { field_id: string; kind: "avg" | "sum_month" | "nearest"; label?: string; skip_option_id?: string } | null;
} {
  if (key === null) return { footer: null, group: null };
  const tpl = TEMPLATES[key];
  // Pole szablonu po kluczu i id opcji po kluczu (przez etykietę z szablonu)
  const pole = (k: string) => {
    const t = tpl.fields.find((f) => f.key === k);
    return t ? fields.find((p) => p.name === t.name && p.type === t.type) : undefined;
  };
  const opcja = (k: string, klucz: string) => {
    const etykieta = tpl.fields.find((f) => f.key === k)?.config?.options?.find((o) => o.key === klucz)?.label;
    return (pole(k)?.config.options ?? []).find((o) => o.label === etykieta)?.id;
  };

  let footer: { field_id: string; summary: ColumnSummary } | null = null;
  const st = tpl.footer;
  const poleStopki = st ? pole(st.field) : undefined;
  if (st && poleStopki) {
    const summary: ColumnSummary = { kind: st.kind };
    const idOpcji = st.option !== undefined ? opcja(st.field, st.option) : undefined;
    if (st.option === undefined || idOpcji !== undefined) {
      if (idOpcji !== undefined) summary.option_id = idOpcji;
      if (st.unit) summary.unit = st.unit;
      footer = { field_id: poleStopki.id, summary };
    }
  }

  let group: { field_id: string; kind: "avg" | "sum_month" | "nearest"; label?: string; skip_option_id?: string } | null = null;
  const gr = tpl.groupSummary;
  const poleGrupy = gr ? pole(gr.field) : undefined;
  if (gr && poleGrupy) {
    group = { field_id: poleGrupy.id, kind: gr.kind };
    if (gr.label) group.label = gr.label;
    const pomin = gr.skip !== undefined && tpl.group !== null ? opcja(tpl.group, gr.skip) : undefined;
    if (pomin !== undefined) group.skip_option_id = pomin;
  }
  return { footer, group };
}

// Same widoki szablonu (kontrakt z planu)
export function templateViews(key: TemplateKey, fields: PageField[], year?: number): TableView[] {
  return templateDefaults(key, fields, year).views;
}

// Nazwy z profiles.pending_pages (onboarding) -> szablon. Zaległe „Books” i „Projects” zostają w kolejce i niczego nie zakładają: mają własne moduły.
export const PENDING_TO_TEMPLATE: Record<string, TemplateKey> = {
  Subscriptions: "subscriptions",
  Websites: "sites",
};

// Blok tabeli z szablonu: pola z nowymi id, a ustawienia (sort, karty, podsumowania) wskazują te id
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

  const sort: SortKey[] = tpl.sort.map((s) => ({ field_id: idPola[s.field], dir: s.dir }));
  const column_summaries: Record<string, ColumnSummary> = {};
  for (const [k, sm] of Object.entries(tpl.summaries)) {
    const wpis: ColumnSummary = { kind: sm.kind };
    if (sm.option) wpis.option_id = idOpcji[`${k}.${sm.option}`];
    if (sm.unit) wpis.unit = sm.unit;
    if (sm.where) {
      wpis.where = { field_id: idPola[sm.where.field], option_id: idOpcji[`${sm.where.field}.${sm.where.option}`] };
    }
    column_summaries[idPola[k]] = wpis;
  }
  const settings: StoredTableSettings = {
    sort,
    filters: [],
    hidden_field_ids: [],
    column_summaries,
    pinned_cards: [],
    column_widths: Object.fromEntries(Object.entries(tpl.widths ?? {}).map(([k, px]) => [idPola[k], px])),
  };

  // Sama tabela: opis szablonu stoi pod tytułem strony (S2Table), nie w bloku tekstu
  return [{ id: newId(), type: "table", content: { name: tpl.name, settings }, fields, rows: [] }];
}

