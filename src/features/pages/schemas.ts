// Mirrors the rules of the migration 20261120120000_pages.sql.
import { z } from "zod";
import { idSchema } from "@/features/calendar/schemas";
import { FIELD_ROLES, NUMBER_FORMATS, OPTION_ROLES } from "./fields";
import { IMPORT_TOO_LARGE, TOO_MANY_ROWS } from "./messages";
import { BLOCK_TYPES, docBytes, eachBlock, IMG, MAX_DOC_BLOCKS, MAX_PAGE_BYTES, MAX_ROW_BYTES, type DocBlock } from "./doc-model";
import { ICON_FORMAT } from "./icons";
import { LAYOUTS, MAX_VIEWS } from "./page-model";

export { idSchema };

export const pageTitleSchema = z
  .string()
  .max(200, "Tytuł może mieć maksymalnie 200 znaków.");

// The regex is the same as in the `pages_icon_format` constraint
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
  default_option: z.string().min(1).max(64).optional(),
  default_cycle: z.enum(["month", "year"]).optional(),
  cycle: z.enum(["month", "year"]).optional(),
  cycle_field_id: z.string().min(1).max(64).optional(),
  active_field_id: z.string().min(1).max(64).optional(),
  default_checked: z.boolean().optional(),
  // Set by the database; a guard does not allow removing it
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

// There may be as many groups as rows (by link domain, for example)
const groupKeys = z.array(z.string().max(500)).max(5000);
const tableView = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(60),
  // A tab opened before the deployment sends views without `icon`, `hide_title` and `grouping`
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

export const storedSettingsSchema = z.object({
  version: z.literal(2),
  views: z.array(tableView).min(1).max(MAX_VIEWS, `Baza może mieć najwyżej ${MAX_VIEWS} widoków.`),
  active_view_id: z.string().min(1).max(64),
  column_widths: z.record(z.string().max(64), z.number().int().min(72).max(4000)),
});

export const rowValuesSchema = z.record(z.string(), z.unknown());

export const rowIdsSchema = z.array(idSchema).min(1, TOO_MANY_ROWS).max(500, TOO_MANY_ROWS);

// Up to 5000 rows, new fields without Secret, new select options (key = field id or "new:<index>")
export const importRowsSchema = z.array(rowValuesSchema).max(5000, IMPORT_TOO_LARGE);
export const importNewFieldsSchema = z
  .array(z.object({ name: fieldNameSchema, type: fieldTypeSchema.exclude(["secret"]) }))
  .max(100);
// An option color is empty ("Bez koloru") or a hex as in PALETTE; an id is like in existing options (non-empty text up
// to 64 characters)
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


const PAGE_FIELD_TYPES = ["text", "url", "select", "status", "number", "date", "checkbox", "rating"] as const;

export const columnOptionSchema = z.object({ id: z.string().min(1).max(64), label: z.string().trim().min(1).max(60), color: z.string().max(16) });

export const columnDraftSchema = z.object({
  name: fieldNameSchema,
  // A column from an old table (recurring amount, renewal date) has to get a regular type before a change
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

const position = z.number().int().min(0).max(10_000_000);
const columnShape = { id: idSchema, name: fieldNameSchema, type: z.enum(PAGE_FIELD_TYPES), config: fieldConfigSchema, position };

// The column before a change: the server action returned it, and undo sends it back
export const columnUndoSchema = z.object({
  // Also recurring amounts and renewal dates from old pages: their deletion and type change can be undone
  field: z.object({ ...columnShape, type: fieldTypeSchema.exclude(["secret"]) }),
  values: z.record(idSchema, z.union([z.string(), z.number(), z.boolean(), z.null(), z.object({ amount: z.number(), cycle: z.enum(["month", "year"]) })])),
  settings: z.record(z.string(), z.unknown()).nullable(),
});

export const imagePathSchema = z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(png|jpg|webp|gif)$/, "Nieprawidłowa ścieżka zdjęcia.");
// The editor takes care of the block structure and cleans whatever it does not know; here the types, limits and refs
// used by the rest of the app matter
const blockSchema: z.ZodType<DocBlock> = z.lazy(() =>
  z.object({
    id: z.string().min(1).max(64),
    type: z.enum(BLOCK_TYPES),
    // undefined: this is how the editor keeps props without a value; they disappear in JSON
    props: z.record(z.string(), z.union([z.string().max(5000), z.number(), z.boolean(), z.undefined()])).optional(),
    content: z.unknown().optional(),
    children: z.array(blockSchema).optional(),
  }),
);
const documentSchema = (maxBytes: number, message: string) =>
  z
    .array(blockSchema)
    .max(MAX_DOC_BLOCKS, `Najwięcej zmieści się ${MAX_DOC_BLOCKS} bloków.`)
    .refine((d) => docBytes(d) <= maxBytes, message)
    .refine((d) => {
      for (const { type, props } of eachBlock(d)) {
        if (type === "image" && props?.url && !(String(props.url).startsWith(IMG) && imagePathSchema.safeParse(String(props.url).slice(IMG.length)).success)) return false;
        if ((type === "database" || type === "page") && props?.ref && !idSchema.safeParse(props.ref).success) return false;
      }
      return true;
    }, "Treść ma nieprawidłowy format.");
export const pageBodySchema = documentSchema(MAX_PAGE_BYTES, "Strona jest za długa. Przenieś część treści na podstronę.");
export const rowBodySchema = documentSchema(MAX_ROW_BYTES, "Treść wiersza jest za długa. Przenieś część na stronę.");
export const refsSchema = z.array(idSchema).max(MAX_DOC_BLOCKS);

export const newRowSchema = z.object({ id: idSchema, parentId: idSchema.nullable(), values: rowValuesSchema });
const upToMax = (x: object) => Object.keys(x).length <= 500;
export const rowMoveSchema = z.object({
  positions: z.record(idSchema, z.number().int().min(0).max(2_000_000_000)),
  parents: z.record(idSchema, idSchema.nullable()).refine(upToMax),
  values: z.record(idSchema, rowValuesSchema).refine(upToMax),
  settings: storedSettingsSchema.nullable(),
});
export const rowCopiesSchema = z
  .array(z.object({ from: idSchema, id: idSchema, parentId: idSchema.nullable(), position, title: z.string().optional() }))
  .min(1)
  .max(5000);
// Values in the order of `columns`: a key at every cell would exceed the action limit for a large file
export const importSchema = z.object({
  fields: z.array(z.object(columnShape)).max(100),
  options: importOptionsSchema,
  columns: z.array(idSchema).max(200),
  rows: z
    .array(z.object({ id: idSchema, parentId: idSchema.nullable(), position, cells: z.array(z.unknown()).max(200) }))
    .min(1)
    .max(5000, IMPORT_TOO_LARGE),
});

export const linksSchema = z.array(z.string().trim().min(1).max(2000, "Adres jest za długi.")).max(100, "Naraz wkleisz najwyżej 100 linków.");

export const pagePatchSchema = z.object({
  title: pageTitleSchema.trim().optional(),
  icon: pageIconSchema.optional(),
  cover: z.number().int().min(1).max(5).nullable().optional(),
  narrow: z.boolean().optional(),
});
export const databasePatchSchema = z.object({ title: pageTitleSchema.trim().optional(), fresh: z.boolean().optional() });
export const databaseStartSchema = z.object({
  title: pageTitleSchema.trim(),
  settings: storedSettingsSchema,
  fields: z.array(z.object({ ...columnShape, isTitle: z.boolean() })).min(1).max(100),
  columns: importSchema.shape.columns,
  rows: z.array(importSchema.shape.rows.element).max(5000, IMPORT_TOO_LARGE),
});
