// Walidacja danych stron (lustro reguł z migracji 20261120120000_pages.sql).
import { z } from "zod";
import { idSchema } from "@/features/calendar/schemas";
import { FIELD_ROLES, NUMBER_FORMATS, OPTION_ROLES } from "./fields";
import { IMPORT_ZA_DUZO, ZA_DUZO_WIERSZY } from "./messages";
import { BLOCK_TYPES, docBytes, eachBlock, IMG, MAX_DOC_BLOCKS, MAX_PAGE_BYTES, MAX_ROW_BYTES, type DocBlock } from "./doc-model";
import { ICON_FORMAT } from "./icons";
import { LAYOUTS, MAX_VIEWS } from "./page-model";

export { idSchema };

export const pageTitleSchema = z
  .string()
  .max(200, "Tytuł może mieć maksymalnie 200 znaków.");

// Zapis z icons.ts; regex jak w constraincie `pages_icon_format`
export const pageIconSchema = z.string().max(100).regex(ICON_FORMAT, "Ikona ma nieprawidłowy format.");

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

// Grup bywa tyle, ile wierszy (np. po domenie linku)
const groupKeys = z.array(z.string().max(500)).max(5000);
const tableView = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(60),
  // Karta otwarta przed wdrożeniem wysyła widoki bez `icon`, `hide_title` i `grouping`
  icon: pageIconSchema.default(""),
  layout: z.enum(LAYOUTS),
  filters: z.array(filterCond).max(50),
  sort: z.array(sortKey).max(10),
  hidden_field_ids: z.array(z.string().max(64)).max(200),
  group_by: z.string().min(1).max(64).nullable(),
  date_field: z.string().min(1).max(64).nullable(),
  hide_title: z.boolean().default(false),
  grouping: z
    .object({ field_id: z.string().min(1).max(64), dir: z.enum(["asc", "desc"]), order: groupKeys, hidden: groupKeys, collapsed: groupKeys, hide_empty: z.boolean() })
    .nullable()
    .default(null),
});

// StoredSettings z table-model
export const storedSettingsSchema = z.object({
  version: z.literal(2),
  views: z.array(tableView).min(1).max(MAX_VIEWS, `Baza może mieć najwyżej ${MAX_VIEWS} widoków.`),
  active_view_id: z.string().min(1).max(64),
  column_widths: z.record(z.string().max(64), z.number().int().min(72).max(4000)),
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
// Dokument strony i treść wiersza. Budowy bloków pilnuje edytor, który i tak czyści to, czego nie zna; tu liczą się typy,
// granice i odnośniki, z których korzysta reszta aplikacji.
const blok: z.ZodType<DocBlock> = z.lazy(() =>
  z.object({
    id: z.string().min(1).max(64),
    type: z.enum(BLOCK_TYPES),
    // undefined: edytor trzyma tak props bez wartości; w JSON-ie znikają
    props: z.record(z.string(), z.union([z.string().max(5000), z.number(), z.boolean(), z.undefined()])).optional(),
    content: z.unknown().optional(),
    children: z.array(blok).optional(),
  }),
);
const dokument = (bajty: number, zaDlugi: string) =>
  z
    .array(blok)
    .max(MAX_DOC_BLOCKS, `Najwięcej zmieści się ${MAX_DOC_BLOCKS} bloków.`)
    .refine((d) => docBytes(d) <= bajty, zaDlugi)
    .refine((d) => {
      for (const { type, props } of eachBlock(d)) {
        if (type === "image" && props?.url && !(String(props.url).startsWith(IMG) && imagePathSchema.safeParse(String(props.url).slice(IMG.length)).success)) return false;
        if ((type === "database" || type === "page") && props?.ref && !idSchema.safeParse(props.ref).success) return false;
      }
      return true;
    }, "Treść ma nieprawidłowy format.");
export const pageBodySchema = dokument(MAX_PAGE_BYTES, "Strona jest za długa. Przenieś część treści na podstronę.");
export const rowBodySchema = dokument(MAX_ROW_BYTES, "Treść wiersza jest za długa. Przenieś część na stronę.");
export const refsSchema = z.array(idSchema).max(MAX_DOC_BLOCKS);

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

export const pagePatchSchema = z.object({
  title: pageTitleSchema.trim().optional(),
  icon: pageIconSchema.optional(),
  cover: z.number().int().min(1).max(5).nullable().optional(),
  narrow: z.boolean().optional(),
});
export const databasePatchSchema = z.object({ title: pageTitleSchema.trim().optional(), fresh: z.boolean().optional() });
// Kolumny i wiersze, które zastępują pustą bazę (szablon albo CSV)
export const databaseStartSchema = z.object({
  title: pageTitleSchema.trim(),
  settings: storedSettingsSchema,
  fields: z.array(z.object({ ...kolumna, isTitle: z.boolean() })).min(1).max(100),
  columns: importSchema.shape.columns,
  rows: z.array(importSchema.shape.rows.element).max(5000, IMPORT_ZA_DUZO),
});
