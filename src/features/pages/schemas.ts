// Walidacja danych stron (lustro reguł z migracji 20261120120000_pages.sql).
import { z } from "zod";
import { idSchema } from "@/features/calendar/schemas";
import { FIELD_ROLES, NUMBER_FORMATS, OPTION_ROLES } from "./fields";
import { IMPORT_ZA_DUZO, ZA_DUZO_WIERSZY } from "./messages";
import { bodyBytes, MAX_BLOCKS, MAX_BLOCK_TEXT, MAX_BODY_BYTES } from "./page-model";
import { PAGE_TEMPLATE_KEYS } from "./templates";

export { idSchema };

export const pageTitleSchema = z
  .string()
  .max(200, "Tytuł może mieć maksymalnie 200 znaków.");

// '' (brak ikony → domyślna tabela) albo `lucide:<nazwa>`; regex jak w constraincie `pages_icon_format`
export const pageIconSchema = z
  .string()
  .trim()
  .max(64, "Ikona jest zbyt długa.")
  .regex(/^(lucide:[a-z0-9]+(-[a-z0-9]+)*)?$/, "Ikona ma nieprawidłowy format.");

export const fieldNameSchema = z
  .string()
  .trim()
  .min(1, "Podaj nazwę pola.")
  .max(60, "Nazwa pola może mieć maksymalnie 60 znaków.");

export const fieldTypeSchema = z.enum([
  "text",
  "number",
  "checkbox",
  "url",
  "select",
  "status",
  "date",
  "rating",
  "secret",
  "recurring",
  "renewal",
]);

export const fieldConfigSchema = z.object({
  options: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        label: z.string().max(60),
        color: z.string().max(16),
        role: z.enum(OPTION_ROLES).optional(),
      }),
    )
    .max(100)
    .optional(),
  number_format: z.enum(NUMBER_FORMATS).optional(),
  show: z.enum(["num", "bar", "ring"]).optional(),
  color: z.number().int().min(0).max(4).optional(),
  max: z.number().positive().optional(),
  sum: z.enum(["none", "sum", "avg"]).optional(),
  role: z.enum(FIELD_ROLES).optional(),
  show_in_calendar: z.boolean().optional(),
  empty_label: z.string().max(60).optional(),
  // Id opcji wstawianej do nowego wiersza (Select / Status)
  default_option: z.string().min(1).max(64).optional(),
  // Kwota cykliczna / Data odnowienia (Subscriptions)
  default_cycle: z.enum(["month", "year"]).optional(),
  cycle: z.enum(["month", "year"]).optional(),
  cycle_field_id: z.string().min(1).max(64).optional(),
  active_field_id: z.string().min(1).max(64).optional(),
  // Checkbox: nowy wiersz zaznaczony
  default_checked: z.boolean().optional(),
  // Stała kolumna strony systemowej Subskrypcji (ustawia baza; strażnik nie pozwala jej zdjąć)
  system: z.boolean().optional(),
});

const sortKey = z.object({ field_id: z.string().min(1), dir: z.enum(["asc", "desc"]) });

const filterCond = z.object({
  field_id: z.string().min(1),
  op: z.enum([
    "checked",
    "unchecked",
    "in",
    "gte",
    "lte",
    "contains",
    "not_contains",
    "equals",
    "before",
    "after",
    "empty",
    "not_empty",
    "within_days",
    "this_year",
    "not_in",
    "not_equals",
  ]),
  value: z.unknown().optional(),
});

const unit = z.tuple([z.string(), z.string(), z.string()]);

const columnSummary = z.object({
  kind: z.string().min(1),
  option_id: z.string().optional(),
  unit: unit.optional(),
  where: z.object({ field_id: z.string(), option_id: z.string() }).optional(),
});

const pinnedCard = z.object({
  label: z.string().max(80),
  field_id: z.string().min(1),
  aggregation: z.enum([
    "count_option",
    "count_option_of_total",
    "count_option_in_year",
    "avg",
    "nearest_date",
    "count_distinct",
    "sum_month",
    "sum_year",
    "next_renewal",
  ]),
  option_id: z.string().optional(),
  date_field_id: z.string().optional(),
  title_field_id: z.string().optional(),
  done_option_id: z.string().optional(),
  unit: unit.optional(),
  width: z.number().int().min(180).max(4000).optional(),
});

const tableView = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(40),
  filters: z.array(filterCond).max(50),
  sort: z.array(sortKey).max(10),
  group_by: z.string().min(1).max(64).nullable(),
  layout: z.enum(["table", "board"]),
  hidden_field_ids: z.array(z.string().max(64)).max(200),
});

export const tableSettingsPatchSchema = z.object({
  sort: z.array(sortKey).max(10).optional(),
  filters: z.array(filterCond).max(50).optional(),
  hidden_field_ids: z.array(z.string().max(64)).max(200).optional(),
  column_summaries: z.record(z.string(), columnSummary).optional(),
  pinned_cards: z.array(pinnedCard).max(20).optional(),
  column_widths: z.record(z.string(), z.number().int().min(72).max(4000)).optional(),
  views: z.array(tableView).max(20).optional(),
  active_view_id: z.string().min(1).max(64).nullable().optional(),
  group_by: z.string().min(1).max(64).nullable().optional(),
  layout: z.enum(["table", "board", "cards"]).optional(),
  all_view: z.object({ sort: z.array(sortKey).max(10), hidden_field_ids: z.array(z.string().max(64)).max(200) }).nullable().optional(),
  // Roczny cel modułu (Książki: „Przeczytane w roku / cel”)
  year_goal: z.number().int().min(1).max(1000).optional(),
  // Zwinięte grupy: do 50 kluczy (widoki i „all”), do 200 wpisów w kluczu
  collapsed_groups: z
    .record(z.string().max(64), z.array(z.string().max(64)).max(200))
    .refine((o) => Object.keys(o).length <= 50)
    .optional(),
});

export const rowValuesSchema = z.record(z.string(), z.unknown());

// Akcje na wielu wierszach: od 1 do 500 id
export const rowIdsSchema = z.array(idSchema).min(1, ZA_DUZO_WIERSZY).max(500, ZA_DUZO_WIERSZY);

// Import CSV: do 5000 wierszy, nowe pola bez typu Sekret, nowe opcje wyboru (klucz = id pola albo „new:<indeks>”)
export const importRowsSchema = z.array(rowValuesSchema).max(5000, IMPORT_ZA_DUZO);
export const importNewFieldsSchema = z
  .array(z.object({ name: fieldNameSchema, type: fieldTypeSchema.exclude(["secret"]) }))
  .max(100);
// Kolor opcji: pusty („Bez koloru”) albo hex jak w PALETA; id jak w istniejących opcjach (niepusty tekst do 64 znaków)
export const importOptionsSchema = z.record(
  z.string().max(64),
  z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        label: z.string().min(1).max(60),
        color: z.string().max(16).regex(/^(#[0-9a-fA-F]{3,8})?$/, "Kolor ma nieprawidłowy format."),
      }),
    )
    .max(100),
);

// ---------- Strony użytkownika ----------

export const pageColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Kolor ma nieprawidłowy format.");
export const pagePatchSchema = z.object({
  title: pageTitleSchema.trim().optional(),
  description: z.string().trim().max(300, "Opis może mieć maksymalnie 300 znaków.").optional(),
  color: pageColorSchema.optional(),
  icon: pageIconSchema.optional(),
});

const PAGE_FIELD_TYPES = ["text", "url", "select", "status", "number", "date", "checkbox", "rating"] as const;

// Opcja dodawana z komórki
export const columnOptionSchema = z.object({ id: z.string().min(1).max(64), label: z.string().trim().min(1).max(60), color: z.string().max(16) });

// ColumnDraft z page-model: kolumna z okienka „Nowa kolumna” i „Edycja kolumny”
export const columnDraftSchema = z.object({
  name: fieldNameSchema,
  // Kolumna z dawnej tabeli (Kwota cykliczna, Data odnowienia) przed zmianą musi dostać zwykły typ
  type: z.enum(PAGE_FIELD_TYPES, "Wybierz typ kolumny z listy."),
  options: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        label: z.string().trim().min(1, "Wpisz nazwę każdej opcji.").max(60, "Nazwa opcji może mieć maksymalnie 60 znaków."),
        color: z.string().max(16),
        role: z.enum(OPTION_ROLES).optional(),
        match: z.string().max(60).optional(),
      }),
    )
    .max(100, "Kolumna może mieć najwyżej 100 opcji."),
  format: z.enum(NUMBER_FORMATS),
  show: z.enum(["num", "bar", "ring"]),
  color: z.number().int().min(0).max(4),
  max: z.string().max(40),
  sum: z.enum(["none", "sum", "avg"]),
  calendar: z.boolean(),
  known: z.array(z.string().max(64)).max(200).optional(),
});

const pozycja = z.number().int().min(0).max(10_000_000);
const kolumna = { id: idSchema, name: fieldNameSchema, type: z.enum(PAGE_FIELD_TYPES), config: fieldConfigSchema, position: pozycja };

// Stan kolumny sprzed zmiany: oddała go akcja serwera, a wraca przy „Cofnij”
export const columnUndoSchema = z.object({
  // Także Kwota cykliczna i Data odnowienia z dawnych stron: cofa się ich usunięcie i zmianę typu
  field: z.object({ ...kolumna, type: fieldTypeSchema.exclude(["secret"]) }),
  values: z.record(idSchema, z.union([z.string(), z.number(), z.boolean(), z.null(), z.object({ amount: z.number(), cycle: z.enum(["month", "year"]) })])),
  settings: z.record(z.string(), z.unknown()).nullable(),
});

export const imagePathSchema = z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(png|jpg|webp|gif)$/, "Nieprawidłowa ścieżka zdjęcia.");
// Treść wiersza (r. 20). Baza liczy 300 KB w swoim, trochę dłuższym zapisie JSON, stąd zapas.
export const rowBodySchema = z
  .array(
    z.object({
      id: z.string().min(1).max(64),
      t: z.enum(["text", "h", "todo", "img", "link"]),
      v: z.string().max(MAX_BLOCK_TEXT, "Jeden blok może mieć najwyżej 5000 znaków."),
      on: z.boolean().optional(),
      path: imagePathSchema.optional(),
      title: z.string().max(200).optional(),
    }),
  )
  .max(MAX_BLOCKS, "Wiersz może mieć najwyżej 200 bloków.")
  .refine((b) => bodyBytes(b) <= MAX_BODY_BYTES, "Treść wiersza jest za długa.");

export const newRowSchema = z.object({ id: idSchema, parentId: idSchema.nullable(), values: rowValuesSchema });
export const rowCopiesSchema = z
  .array(z.object({ from: idSchema, id: idSchema, parentId: idSchema.nullable(), position: pozycja, title: z.string().optional() }))
  .min(1)
  .max(5000);
// Wartości w kolejności `columns`: klucz przy każdej komórce przekroczyłby limit akcji przy dużym pliku
export const importSchema = z.object({
  fields: z.array(z.object(kolumna)).max(100),
  options: importOptionsSchema,
  columns: z.array(idSchema).max(200),
  rows: z
    .array(z.object({ id: idSchema, parentId: idSchema.nullable(), position: pozycja, cells: z.array(z.unknown()).max(200) }))
    .min(1)
    .max(5000, IMPORT_ZA_DUZO),
});

export const linksSchema = z.array(z.string().trim().min(1).max(2000, "Adres jest za długi.")).max(100, "Naraz wkleisz najwyżej 100 linków.");
const nowaStrona = { title: pageTitleSchema.trim(), color: pageColorSchema };
// Dane okna „Nowa strona”; csv to wynik parseCsv, links to wynik splitLinks
export const newPageSchema = z.discriminatedUnion("start", [
  z.object({ start: z.literal("tpl"), ...nowaStrona, template: z.enum(PAGE_TEMPLATE_KEYS) }),
  z.object({ start: z.literal("blank"), ...nowaStrona }),
  z.object({
    start: z.literal("csv"),
    ...nowaStrona,
    csv: z.object({
      header: z.array(z.string()).min(1, "Plik jest pusty.").max(100, "Plik ma za dużo kolumn. Maksymalnie 100."),
      rows: z.array(z.array(z.string())).max(5000, IMPORT_ZA_DUZO),
    }),
  }),
  z.object({ start: z.literal("paste"), ...nowaStrona, links: linksSchema.min(1, "Wklej co najmniej jeden poprawny link.") }),
]);
export type NewPageInput = z.infer<typeof newPageSchema>;
