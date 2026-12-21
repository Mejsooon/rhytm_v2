import { optionColor, PALETTE } from "./fields";
import type { FieldConfig, FieldType, OptionRole } from "./fields";
import type { SortKey, StoredTableSettings } from "./table-model";

export const TEMPLATE_KEYS = ["books", "projects", "websites", "subscriptions", "sites", "plugins", "films", "shop", "people", "ideas"] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

// Exactly the jsonb shape that create_page(p_title, p_icon, p_template_key, p_blocks) takes
export type CreatePageBlock = {
  id: string;
  type: "table";
  content: Record<string, unknown>;
  fields: { id: string; name: string; type: FieldType; config: FieldConfig; is_title: boolean }[];
  rows: { id?: string; parent_id?: string | null; values: Record<string, unknown> }[];
};

// A template option has a fixed key; buildTemplateBlocks gives the real id
type TemplateOption = { key: string; label: string; color: string; role?: OptionRole };

export type TemplateField = {
  key: string;
  name: string;
  type: FieldType;
  is_title?: boolean;
  // default_option is the key of a template option, and cycle_field_id and active_field_id are keys of template fields;
  // buildTemplateBlocks turns them into real ids
  config?: Omit<FieldConfig, "options"> & { options?: TemplateOption[] };
};

export type TemplateConfig = {
  name: string;
  icon: string;
  color?: string;
  desc: string;
  // Field key → px
  widths?: Record<string, number>;
  fields: TemplateField[];
  sort?: { field: string; dir: "asc" | "desc" }[];
};

const BLUE = PALETTE[0];
const GREEN = PALETTE[1];
const ORANGE = PALETTE[3];
const GRAY = PALETTE[7];

const templateOptions = (type: "select" | "status", items: [key: string, label: string, role?: OptionRole][]): TemplateOption[] =>
  items.map(([key, label, role], i) => ({ key, label, color: optionColor(type, i), ...(role && { role }) }));
const nameField = (name: string): TemplateField => ({ key: "name", name, type: "text", is_title: true, config: { empty_label: "Bez nazwy" } });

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
            { key: "reading", label: "Czytam", color: BLUE },
            { key: "read", label: "Przeczytane", color: GREEN },
            { key: "want", label: "Chcę przeczytać", color: GRAY },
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
            { key: "wip", label: "W toku", color: BLUE },
            { key: "todo", label: "Do zrobienia", color: GRAY },
            { key: "paused", label: "Wstrzymane", color: ORANGE },
            { key: "done", label: "Zrobione", color: GREEN },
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
            { key: "study", label: "Studia", color: GRAY },
            { key: "own", label: "Własne", color: GRAY },
            { key: "client", label: "Klient", color: GRAY },
            { key: "job", label: "Praca", color: GRAY },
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
            { key: "live", label: "Na żywo", color: GREEN },
            { key: "building", label: "W budowie", color: BLUE },
            { key: "quote", label: "Wycena", color: GRAY },
            { key: "paused", label: "Wstrzymana", color: ORANGE },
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
            { key: "framer", label: "Framer", color: GRAY },
            { key: "next", label: "Next.js", color: GRAY },
            { key: "vercel", label: "Vercel", color: GRAY },
            { key: "netlify", label: "Netlify", color: GRAY },
            { key: "wordpress", label: "WordPress", color: GRAY },
            { key: "other", label: "Inny", color: GRAY },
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
    widths: { name: 156, cat: 164, note: 182, rate: 108, cost: 148 },
    fields: [
      nameField("Nazwa"),
      { key: "url", name: "Adres", type: "url" },
      {
        key: "cat",
        name: "Kategoria",
        type: "select",
        config: { options: templateOptions("select", [["sec", "Bezpieczeństwo"], ["design", "Design"], ["tools", "Narzędzia"], ["learn", "Nauka"]]) },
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
      nameField("Nazwa"),
      { key: "repo", name: "Repozytorium", type: "url" },
      {
        key: "st",
        name: "Status",
        type: "status",
        config: { options: templateOptions("status", [["use", "Używam"], ["check", "Do sprawdzenia"], ["drop", "Porzucone"]]), default_option: "check" },
      },
      {
        key: "cat",
        name: "Do czego",
        type: "select",
        config: { options: templateOptions("select", [["flow", "Workflow"], ["front", "Frontend"], ["sec", "Bezpieczeństwo"], ["data", "Dane"], ["design", "Design"]]) },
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
    widths: { name: 220, typ: 93, sez: 100, odc: 115, plat: 130, rate: 104, add: 104 },
    fields: [
      nameField("Tytuł"),
      { key: "typ", name: "Typ", type: "select", config: { role: "kind", options: templateOptions("select", [["film", "Film"], ["series", "Serial", "series"]]) } },
      {
        key: "st",
        name: "Status",
        type: "status",
        config: {
          role: "status",
          options: templateOptions("status", [["watch", "Oglądam", "watching"], ["want", "Do obejrzenia"], ["done", "Obejrzane"], ["drop", "Porzucone"]]),
          default_option: "want",
        },
      },
      { key: "sez", name: "Sezon", type: "number", config: { role: "season" } },
      { key: "odc", name: "Odcinek", type: "number", config: { role: "episode" } },
      {
        key: "plat",
        name: "Platforma",
        type: "select",
        config: { options: templateOptions("select", [["netflix", "Netflix"], ["hbo", "HBO Max"], ["apple", "Apple TV+"], ["disney", "Disney+"], ["kino", "Kino"]]) },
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
      nameField("Rzecz"),
      { key: "shop", name: "Sklep", type: "select", config: { options: templateOptions("select", [["bie", "Biedronka"], ["lidl", "Lidl"], ["online", "Online"]]) } },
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
      nameField("Osoba"),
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
      nameField("Pomysł"),
      { key: "st", name: "Status", type: "status", config: { options: templateOptions("status", [["new", "Nowy"], ["check", "Sprawdzam"], ["no", "Odpada"]]), default_option: "new" } },
      { key: "rate", name: "Potencjał", type: "rating" },
      { key: "note", name: "Notatka", type: "text" },
    ],
  },
};

// Names from profiles.pending_pages (onboarding) → template. Leftover "Books" and "Projects" stay in the queue and
// create nothing: they have their own modules.
export const PENDING_TO_TEMPLATE: Record<string, TemplateKey> = {
  Subscriptions: "subscriptions",
  Websites: "sites",
};

export function buildTemplateBlocks(key: TemplateKey, newId: () => string): CreatePageBlock[] {
  const tpl = TEMPLATES[key];

  // Pass 1: ids of all fields (the renewal field points to the active field that comes after it)
  const fieldIds: Record<string, string> = {};
  for (const f of tpl.fields) fieldIds[f.key] = newId();

  // Pass 2: configs with options and references to other fields turned into ids
  const optionIds: Record<string, string> = {};
  const fields: CreatePageBlock["fields"] = tpl.fields.map((f) => {
    const { options, default_option, cycle_field_id, active_field_id, ...rest } = f.config ?? {};
    const config: FieldConfig = { ...rest };
    if (options) {
      config.options = options.map((o) => {
        const id = newId();
        optionIds[`${f.key}.${o.key}`] = id;
        return { id, label: o.label, color: o.color, ...(o.role && { role: o.role }) };
      });
    }
    if (default_option !== undefined) config.default_option = optionIds[`${f.key}.${default_option}`];
    if (cycle_field_id !== undefined) config.cycle_field_id = fieldIds[cycle_field_id];
    if (active_field_id !== undefined) config.active_field_id = fieldIds[active_field_id];
    return { id: fieldIds[f.key], name: f.name, type: f.type, config, is_title: f.is_title === true };
  });

  const sort: SortKey[] = (tpl.sort ?? []).map((s) => ({ field_id: fieldIds[s.field], dir: s.dir }));
  const settings: StoredTableSettings = {
    sort,
    filters: [],
    hidden_field_ids: [],
    column_summaries: {},
    pinned_cards: [],
    column_widths: Object.fromEntries(Object.entries(tpl.widths ?? {}).map(([k, px]) => [fieldIds[k], px])),
  };

  return [{ id: newId(), type: "table", content: { name: tpl.name, settings }, fields, rows: [] }];
}

