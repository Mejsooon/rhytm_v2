// Database rules of Pages: values, children, filters, views, columns, import and board. Pure functions without a
// database or screen; the server uses them too.
import { csvToValues, parseDate, parseNumber, toCsv, type CsvMapping } from "./csv";
import { FIELD_TYPE_META } from "./field-type-meta";
import { formatMoney, isRecurringValue, normalizeValue, optionColor, OPTION_TONES } from "./fields";
import type { CellValue, FieldConfig, FieldOption, FieldType, NumberFormat, OptionRole, PageField } from "./fields";
import { parseIcon } from "./icons";
import { rowsForm, rowsLabel } from "./rows-label";
import type { FilterCond, Grouping, PageRow, SortKey, StoredSettings, TableSettings, TableView, ViewLayout, ViewState } from "./table-model";
import { foldText } from "./table-model";

export type { CellValue, CsvMapping, FieldConfig, FieldOption, FilterCond, Grouping, NumberFormat, PageField, PageRow, SortKey, StoredSettings, TableSettings, TableView, ViewLayout, ViewState };
export { optionColor, rowsLabel };

const NBSP = " ";
// config.color is an index on this list
export const NUMBER_COLORS: { color: string; name: string }[] = [
  { color: "#3f7350", name: "Zielony" },
  { color: "#2643a8", name: "Niebieski" },
  { color: "#d0682a", name: "Pomarańczowy" },
  { color: "#7c5cb8", name: "Fioletowy" },
  { color: "#71717a", name: "Szary" },
];
// label: text on the format button, unit: suffix after the number
export const NUMBER_FORMAT_META: Record<NumberFormat, { label: string; unit: string }> = {
  plain: { label: "Liczba", unit: "" },
  percent: { label: "%", unit: "%" },
  pln: { label: "zł", unit: `${NBSP}zł` },
  eur: { label: "€", unit: `${NBSP}€` },
  usd: { label: "$", unit: `${NBSP}$` },
};

export type PageFieldType = Exclude<FieldType, "secret" | "recurring" | "renewal">;
export const COLUMN_TYPES: { type: PageFieldType; label: string; desc: string; hint: string }[] = [
  { type: "text", label: "Tekst", desc: "Dowolny tekst, notatka", hint: "Zwykła kolumna tekstowa." },
  { type: "url", label: "Link", desc: "Adres z ikoną strony", hint: "Adres z ikoną strony, na kartach także jako okładka." },
  { type: "select", label: "Wybór", desc: "Jedna z kilku kategorii", hint: "Tablica może grupować po tej kolumnie." },
  { type: "status", label: "Status", desc: "Etap: np. do sprawdzenia", hint: "Tablica może grupować po tej kolumnie." },
  { type: "number", label: "Liczba", desc: "Ilość, procent albo kwota", hint: "Kwoty sumują się pod kolumną. Liczbę pokażesz też jako pasek albo pierścień." },
  { type: "date", label: "Data", desc: "Dzień, np. termin", hint: "" },
  { type: "checkbox", label: "Checkbox", desc: "Tak / nie, zrobione", hint: "Pole do odhaczania." },
  { type: "rating", label: "Ocena", desc: "Od 1 do 5", hint: "Pięć kwadratów, klik ustawia ocenę." },
];
export const typeLabel = (type: FieldType): string => COLUMN_TYPES.find((t) => t.type === type)?.label ?? FIELD_TYPE_META[type].label;

const isPill = (type: FieldType) => type === "select" || type === "status";
const isCurrency = (format: NumberFormat) => format === "pln" || format === "eur" || format === "usd";
const numberFormat = (field: PageField): NumberFormat => field.config.number_format ?? "plain";
const isMoney = (field: PageField) => field.type === "number" && isCurrency(numberFormat(field));
const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const byPosition = (a: PageRow, b: PageRow): number => a.position - b.position || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);


type RowIndex = { tops: PageRow[]; kids: Map<string, PageRow[]>; max: WeakMap<PageField, number> };
// Kept as long as the row list lives: cells ask for children and the largest value hundreds of times per render
const indexes = new WeakMap<readonly PageRow[], RowIndex>();
function indexOf(rows: readonly PageRow[]): RowIndex {
  const cached = indexes.get(rows);
  if (cached) return cached;
  const index: RowIndex = { tops: [], kids: new Map(), max: new WeakMap() };
  for (const r of [...rows].sort(byPosition)) {
    if (r.deletedAt !== null) continue;
    if (r.parentId === null) index.tops.push(r);
    else {
      const siblings = index.kids.get(r.parentId);
      if (siblings) siblings.push(r);
      else index.kids.set(r.parentId, [r]);
    }
  }
  indexes.set(rows, index);
  return index;
}
const NO_CHILDREN: PageRow[] = [];

export const topRows = (rows: PageRow[]): PageRow[] => indexOf(rows).tops;
export const childrenOf = (rowId: string, rows: PageRow[]): PageRow[] => indexOf(rows).kids.get(rowId) ?? NO_CHILDREN;

export const titleField = (fields: PageField[]): PageField | undefined => fields.find((f) => f.isTitle);
export function rowTitle(row: PageRow, fields: PageField[]): string {
  const t = titleField(fields);
  const v = t ? row.values[t.id] : null;
  return typeof v === "string" && v.trim() ? v : (t?.config.empty_label ?? "Bez nazwy");
}

// A number (other than %) of a row with children is their sum, read-only
export const isSummed = (row: PageRow, field: PageField, rows: PageRow[]): boolean =>
  field.type === "number" && numberFormat(field) !== "percent" && childrenOf(row.id, rows).length > 0;

// The sum of the children (empty when none has a number) or the row's own value
export function cellValue(row: PageRow, field: PageField, rows: PageRow[]): CellValue {
  if (!isSummed(row, field, rows)) return normalizeValue(field, row.values[field.id]);
  const numbers = childrenOf(row.id, rows).map((child) => normalizeValue(field, child.values[field.id])).filter((v) => typeof v === "number");
  return numbers.length ? numbers.reduce((s, n) => s + n, 0) : null;
}

// Selecting a parent covers its children: the set then holds only the parent id
export const isRowSelected = (row: PageRow, selected: ReadonlySet<string>): boolean => selected.has(row.id) || (row.parentId !== null && selected.has(row.parentId));
export function toggleRow(row: PageRow, selected: ReadonlySet<string>, rows: PageRow[]): Set<string> {
  const next = new Set(selected);
  if (row.parentId !== null && next.delete(row.parentId)) {
    for (const child of childrenOf(row.parentId, rows)) if (child.id !== row.id) next.add(child.id);
    return next;
  }
  if (!next.delete(row.id)) next.add(row.id);
  for (const child of childrenOf(row.id, rows)) next.delete(child.id);
  return next;
}


const groupThousands = (whole: string) => whole.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);

// "21 400 zł", "45%", "1 234,5": at most 2 places, thousands with a hard space
export function formatNumber(n: number, format: NumberFormat = "plain"): string {
  const [whole, fraction] = String(Math.round(n * 100) / 100).split(".");
  return groupThousands(whole) + (fraction ? `,${fraction}` : "") + NUMBER_FORMAT_META[format].unit;
}

// Empty is "—", an amount of 0 is "za darmo", a date is dd.mm.yyyy, an option is its name, an address has no "https://"
export function cellText(value: CellValue, field: PageField): string {
  if (value === null || value === "") return "—";
  if (field.type === "number") return value === 0 && isMoney(field) ? "za darmo" : formatNumber(value as number, numberFormat(field));
  if (field.type === "checkbox") return value === true ? "Tak" : "Nie";
  if (field.type === "url") return String(value).replace(/^https?:\/\//i, "").replace(/^www\./i, "");
  return plainText(value, field);
}

// Text for the edit field (a number without rounding or unit); an empty value is ""
export function editText(value: CellValue, field: PageField): string {
  if (value === null || field.type !== "number") return plainText(value, field);
  const [whole, fraction] = String(value).split(".");
  return groupThousands(whole) + (fraction ? `,${fraction}` : "");
}

function plainText(value: CellValue, field: PageField): string {
  if (value === null) return "";
  if (field.type === "date" || field.type === "renewal") return String(value).split("-").reverse().join(".");
  if (isRecurringValue(value)) return `${formatMoney(value.amount)} zł / ${value.cycle === "month" ? "mies." : "rok"}`;
  if (isPill(field.type)) return field.config.options?.find((o) => o.id === value)?.label ?? "";
  if (field.type === "checkbox") return value === true ? "Tak" : "";
  return typeof value === "number" ? String(value).replace(".", ",") : String(value);
}

const NUMBER = /^-?\d[\d\s]*([.,]\d+)?\s*(zł|%|€|\$)?$/i;
// The pattern takes quadratic time on a long run of spaces
const MAX_NUMBER_CHARS = 40;
function toNumber(x: unknown): number | null {
  if (typeof x === "number") return Number.isFinite(x) ? x : null;
  const s = typeof x === "string" ? x.trim() : "";
  return s.length <= MAX_NUMBER_CHARS && NUMBER.test(s) ? Number.parseFloat(s.replace(/[^\d.,-]/g, "").replace(",", ".")) : null;
}
// "17.11.2026" or "2026-11-17" → "2026-11-17"; a date not in the calendar is null
function toIso(x: unknown): string | null {
  if (typeof x !== "string") return null;
  const s = x.trim();
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : /^\d{2}\.\d{2}\.\d{4}$/.test(s) ? s.split(".").reverse().join("-") : null;
  const d = iso ? new Date(`${iso}T00:00:00Z`) : null;
  return d && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

export type ParsedCell = { ok: true; value: CellValue } | { ok: false; message: string };
// Text typed into a text, link, number or date cell → a value to save or a message
export function parseCell(field: PageField, text: string): ParsedCell {
  const s = text.trim();
  if (!s) return { ok: true, value: null };
  if (field.type === "number") {
    const n = toNumber(s);
    return n === null ? { ok: false, message: "To pole przyjmuje tylko liczby." } : { ok: true, value: n };
  }
  if (field.type === "date" || field.type === "renewal") {
    const d = toIso(s);
    return d === null ? { ok: false, message: "Datę wpisz jako dd.mm.rrrr." } : { ok: true, value: d };
  }
  // Only columns from old tables have a recurring amount or renewal date; new ones cannot be added
  if (field.type === "recurring") {
    const [amountText, cycle] = s.split("/");
    const amount = toNumber(amountText);
    if (amount === null || amount < 0) return { ok: false, message: "Kwotę wpisz np. jako 43 zł / mies." };
    return { ok: true, value: { amount, cycle: /rok/i.test(cycle ?? "") ? "year" : cycle ? "month" : (field.config.default_cycle ?? "month") } };
  }
  return { ok: true, value: s };
}

// null = a plain number or an empty cell
export function meter(value: CellValue, field: PageField, rows: PageRow[]): { show: "bar" | "ring"; percent: number; color: string; label: string } | null {
  const show = field.config.show ?? "num";
  if (field.type !== "number" || show === "num" || typeof value !== "number") return null;
  const max = field.config.max ?? columnMax(field, rows);
  const percent = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return {
    show,
    percent,
    color: (NUMBER_COLORS[field.config.color ?? 0] ?? NUMBER_COLORS[0]).color,
    label: `${Math.round(percent)}% z ${formatNumber(max, numberFormat(field))}`,
  };
}

// A full bar when the user set none: 100 for percentages, otherwise the largest in top-level rows
export function columnMax(field: PageField, rows: PageRow[]): number {
  if (numberFormat(field) === "percent") return 100;
  const { tops, max } = indexOf(rows);
  const known = max.get(field);
  if (known !== undefined) return known;
  const m = tops.reduce((a, r) => Math.max(a, Number(cellValue(r, field, rows)) || 0), 0);
  max.set(field, m);
  return m;
}

// Options of old modules have colors outside OPTION_TONES and keep their own
export function optionTone(color: string): { background: string; text: string; dot: string } {
  const tone = OPTION_TONES.find((p) => p[2] === color) ?? (color === "" || color === "#525252" ? OPTION_TONES[2] : undefined);
  return tone ? { background: tone[0], text: tone[1], dot: tone[2] } : { background: `${color}14`, text: color, dot: color };
}

const ADDRESS = /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i;
export const isLink = (text: string): boolean => ADDRESS.test(text.trim());
// Stricter, for values from a table or file: the suffix must be letters, so "12.50" is not an address
const isStrictLink = (text: string) => isLink(text) && /\.[a-z]{2,}$/i.test(linkDomain(text));
// null for an empty address and anything other than http and https
export function linkHref(text: string): string | null {
  const s = text.trim();
  if (!s) return null;
  try {
    const url = new URL(/^(https?:\/\/|[a-z][a-z\d+-]*:(?!\d))/i.test(s) ? s : `https://${s}`);
    return /^https?:$/.test(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
export const linkDomain = (text: string): string => text.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").split(/[/?#]/)[0];
// A row name from the address alone: "roadmap.sh" → "Roadmap"
export function linkName(text: string): string {
  const s = linkDomain(text).split(".")[0];
  return s.charAt(0).toUpperCase() + s.slice(1);
}
const TILE_COLORS = ["#18181b", "#2643a8", "#0e7490", "#5b3b8c", "#9a3412", "#2f5239", "#b42318"];
export function favicon(text: string): { letter: string; color: string } {
  const d = linkDomain(text);
  let h = 0;
  for (const char of d) h = (h * 31 + char.charCodeAt(0)) >>> 0;
  return { letter: (d[0] ?? "?").toUpperCase(), color: TILE_COLORS[h % TILE_COLORS.length] };
}


// Values of a new row without a name: the default option, otherwise the first Status option; "Dodano" from the template
// = today
export function newRowValues(fields: PageField[], today: string): Record<string, CellValue> {
  const values: Record<string, CellValue> = {};
  for (const f of fields) {
    const options = f.config.options ?? [];
    if (f.isTitle) continue;
    if (isPill(f.type)) {
      const o = options.find((x) => x.id === f.config.default_option) ?? (f.type === "status" ? options[0] : undefined);
      if (o) values[f.id] = o.id;
    } else if (f.type === "date" && f.config.role === "added") values[f.id] = today;
    else if (f.type === "checkbox" && f.config.default_checked) values[f.id] = true;
  }
  return values;
}

// Values that make a new row fit the view: the first option of every "is" condition
export function valuesFromFilters(filters: FilterCond[], fields: PageField[]): Record<string, CellValue> {
  return Object.fromEntries(readyFilters(filters, fields).flatMap((c) => (c.op === "in" && Array.isArray(c.value) && typeof c.value[0] === "string" ? [[c.field_id, c.value[0]]] : [])));
}


const OPERATORS: Record<"text" | "pill" | "num" | "date" | "check", { op: FilterCond["op"]; label: string }[]> = {
  text: [
    { op: "contains", label: "zawiera" },
    { op: "not_contains", label: "nie zawiera" },
    { op: "empty", label: "jest puste" },
    { op: "not_empty", label: "jest wypełnione" },
  ],
  pill: [
    { op: "in", label: "to" },
    { op: "not_in", label: "to nie" },
    { op: "empty", label: "jest puste" },
  ],
  num: [
    { op: "gte", label: "co najmniej" },
    { op: "lte", label: "najwyżej" },
    { op: "equals", label: "równe" },
    { op: "empty", label: "jest puste" },
  ],
  date: [
    { op: "before", label: "przed" },
    { op: "after", label: "od" },
    { op: "within_days", label: "w ciągu … dni" },
    { op: "empty", label: "jest puste" },
  ],
  check: [
    { op: "checked", label: "zaznaczone" },
    { op: "unchecked", label: "niezaznaczone" },
  ],
};
export type FilterKind = keyof typeof OPERATORS;
// Conditions from old views that are no longer offered
const LEGACY_OPERATORS: { op: FilterCond["op"]; label: string; kind: FilterKind }[] = [
  { op: "not_equals", label: "inne niż", kind: "text" },
  { op: "this_year", label: "w tym roku", kind: "date" },
];

export function filterKind(field: PageField): FilterKind {
  if (isPill(field.type)) return "pill";
  if (field.type === "number" || field.type === "rating") return "num";
  return field.type === "date" ? "date" : field.type === "checkbox" ? "check" : "text";
}
// `current` adds an old comparison when the condition uses it
export function operators(field: PageField, current?: FilterCond["op"]): { op: FilterCond["op"]; label: string }[] {
  const kind = filterKind(field);
  return [...OPERATORS[kind], ...LEGACY_OPERATORS.filter((d) => d.op === current && d.kind === kind)];
}
export const needsNoValue = (op: FilterCond["op"]): boolean => ["empty", "not_empty", "checked", "unchecked", "this_year"].includes(op);
export function newCond(field: PageField): FilterCond {
  return { field_id: field.id, op: OPERATORS[filterKind(field)][0].op, value: filterKind(field) === "pill" ? [] : "" };
}

// undefined = the condition is unfinished. A number and a date may still be text from the field.
function condValue(cond: FilterCond, field: PageField): string | number | string[] | null | undefined {
  if (!operators(field, cond.op).some((o) => o.op === cond.op)) return undefined;
  if (needsNoValue(cond.op)) return null;
  const kind = filterKind(field);
  if (kind === "pill") {
    const chosen = Array.isArray(cond.value) ? (cond.value as unknown[]) : [];
    const ids = (field.config.options ?? []).filter((o) => chosen.includes(o.id)).map((o) => o.id);
    return ids.length ? ids : undefined;
  }
  if (kind === "num" || cond.op === "within_days") return toNumber(cond.value) ?? undefined;
  if (kind === "date") return toIso(cond.value) ?? undefined;
  return typeof cond.value === "string" && cond.value.trim() ? cond.value.trim() : undefined;
}

// An unfinished condition changes nothing and disappears when the popover closes
export function isReady(cond: FilterCond, fields: PageField[]): boolean {
  const f = fields.find((x) => x.id === cond.field_id);
  return !!f && condValue(cond, f) !== undefined;
}
// Finished conditions only, with values ready to save
export function readyFilters(filters: FilterCond[], fields: PageField[]): FilterCond[] {
  return filters.flatMap((c) => {
    const f = fields.find((x) => x.id === c.field_id);
    const value = f && condValue(c, f);
    if (value === undefined) return [];
    return [value === null ? { field_id: c.field_id, op: c.op } : { field_id: c.field_id, op: c.op, value }];
  });
}
// The message below a typed but wrong condition value; null = fine or still empty
export function condError(cond: FilterCond, field: PageField): string | null {
  if (filterKind(field) === "pill" || needsNoValue(cond.op) || !String(cond.value ?? "").trim() || condValue(cond, field) !== undefined) return null;
  return filterKind(field) === "date" && cond.op !== "within_days" ? "Datę wpisz jako dd.mm.rrrr." : "Wpisz liczbę.";
}

export function rowMatches(row: PageRow, filters: FilterCond[], fields: PageField[], rows: PageRow[], today: string): boolean {
  return filters.every((c) => {
    const f = fields.find((x) => x.id === c.field_id);
    const wanted = f && condValue(c, f);
    if (!f || wanted === undefined) return true;
    const v = cellValue(row, f, rows);
    const text = typeof v === "string" ? v.toLowerCase() : "";
    const numeric = typeof v === "number" ? v : null;
    switch (c.op) {
      case "contains":
        return text.includes(String(wanted).toLowerCase());
      case "not_contains":
        return !text.includes(String(wanted).toLowerCase());
      case "not_equals":
        return v !== null && !sameText(text, String(wanted));
      case "empty":
        return v === null;
      case "not_empty":
        return v !== null;
      case "in":
        return (wanted as string[]).includes(v as string);
      case "not_in":
        return !(wanted as string[]).includes(v as string);
      case "gte":
        return numeric !== null && numeric >= (wanted as number);
      case "lte":
        return numeric !== null && numeric <= (wanted as number);
      case "equals":
        return numeric === wanted;
      case "before":
        return v !== null && text < (wanted as string);
      case "after":
        return v !== null && text >= (wanted as string);
      case "within_days":
        return v !== null && text >= today && text <= plusDays(today, wanted as number);
      case "this_year":
        return text.slice(0, 4) === today.slice(0, 4);
      case "checked":
        return v === true;
      case "unchecked":
        return v !== true;
    }
  });
}
function plusDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  // More than 1000 years simply means always, and a year must have 4 digits
  d.setUTCDate(d.getUTCDate() + Math.max(-365_000, Math.min(365_000, Math.trunc(n))));
  return d.toISOString().slice(0, 10);
}

// Text on the filter chip: "Status: Zbieram", "Cena co najmniej 2 000 zł"; null = unfinished
export function filterChip(cond: FilterCond, fields: PageField[]): string | null {
  const f = fields.find((x) => x.id === cond.field_id);
  const wanted = f && condValue(cond, f);
  if (!f || wanted === undefined) return null;
  if (cond.op === "within_days") return `${f.name} w ciągu ${wanted} dni`;
  const operatorLabel = operators(f, cond.op).find((o) => o.op === cond.op)!.label;
  if (wanted === null) return `${f.name} ${operatorLabel}`;
  const shown = Array.isArray(wanted) ? wanted.map((id) => plainText(id, f)).join(", ") : f.type === "number" ? formatNumber(wanted as number, numberFormat(f)) : plainText(wanted, f);
  return cond.op === "in" ? `${f.name}: ${shown}` : `${f.name} ${operatorLabel} ${shown}`;
}


export type TreeNode = {
  row: PageRow;
  // Children visible when open and counted below the column: all of them, or only those matching the filter
  children: PageRow[];
  open: boolean;
};
export type PageTree = {
  nodes: TreeNode[];
  // The number of all top-level rows of the page
  total: number;
  // Ids of the rows visible in the table in order, open children included
  order: string[];
  // A search or filter is active
  narrowed: boolean;
  // Ids of rows and children that match themselves (without parents shown above a matching child); null = all
  matching: ReadonlySet<string> | null;
  // All rows of the page (for sums and bars)
  rows: PageRow[];
};
export type TreeOptions = { query: string; filters: FilterCond[]; sort: SortKey[]; expanded: ReadonlySet<string>; today: string };

// `fields`: all columns, hidden ones included, because the filter and search use them too
export function visibleTree(fields: PageField[], rows: PageRow[], { query, filters, sort, expanded, today }: TreeOptions): PageTree {
  const q = foldText(query.trim());
  const active = filters.filter((c) => isReady(c, fields));
  const matchesQuery = (r: PageRow) =>
    !q ||
    fields.some((f) => {
      const v = cellValue(r, f, rows);
      if (foldText(plainText(v, f)).includes(q)) return true;
      // A number also as it is shown: "9 800 zł"
      return typeof v === "number" && foldText(cellText(v, f).replaceAll(NBSP, " ")).includes(q);
    });
  const matches = (r: PageRow) => matchesQuery(r) && rowMatches(r, active, fields, rows, today);

  const tops = topRows(rows);
  const nodes: TreeNode[] = [];
  for (const row of tops) {
    const kids = childrenOf(row.id, rows);
    const selfMatches = matches(row);
    if (!selfMatches && !kids.some(matches)) continue;
    const onlyMatching = active.length > 0 && !selfMatches;
    nodes.push({
      row,
      children: onlyMatching ? kids.filter(matches) : kids,
      open: expanded.has(row.id) || onlyMatching || (!!q && kids.some(matchesQuery)),
    });
  }

  const sortKeys = sort.flatMap((k) => {
    const field = fields.find((f) => f.id === k.field_id);
    return field ? [{ field, dir: k.dir === "asc" ? 1 : -1 }] : [];
  });
  if (sortKeys.length) {
    nodes.sort((a, b) => {
      for (const { field, dir } of sortKeys) {
        const va = sortValue(a.row, field, rows);
        const vb = sortValue(b.row, field, rows);
        // Empty ones are always last
        if (va === null || vb === null) {
          if (va === vb) continue;
          return va === null ? 1 : -1;
        }
        const c = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "pl");
        if (c) return c * dir;
      }
      return byPosition(a.row, b.row);
    });
  }
  const narrowed = !!q || active.length > 0;
  return {
    nodes,
    matching: narrowed ? new Set(nodes.flatMap((n) => [n.row, ...n.children].filter(matches).map((r) => r.id))) : null,
    total: tops.length,
    order: nodes.flatMap((n) => [n.row.id, ...(n.open ? n.children.map((k) => k.id) : [])]),
    narrowed,
    rows,
  };
}
function sortValue(row: PageRow, field: PageField, rows: PageRow[]): number | string | null {
  const v = cellValue(row, field, rows);
  if (field.type === "checkbox") return v === true ? 1 : 0;
  if (v === null) return null;
  if (isRecurringValue(v)) return v.cycle === "month" ? v.amount : v.amount / 12;
  return isPill(field.type) ? (field.config.options ?? []).findIndex((o) => o.id === v) : (v as number | string);
}

// Sort labels in the column popover: [ascending, descending]
export function sortLabels(field: PageField): [string, string] {
  switch (field.type) {
    case "text":
    case "url":
      return ["Sortuj A → Z", "Sortuj Z → A"];
    case "date":
      return ["Sortuj od najstarszych", "Sortuj od najnowszych"];
    case "select":
    case "status":
      return ["Sortuj według opcji", "Sortuj według opcji, od końca"];
    case "checkbox":
      return ["Sortuj: najpierw niezaznaczone", "Sortuj: najpierw zaznaczone"];
    default:
      return ["Sortuj od najmniejszych", "Sortuj od największych"];
  }
}

// Amounts are summed by default, percentages never
export function footerKind(config: FieldConfig): "none" | "sum" | "avg" {
  const format = config.number_format ?? "plain";
  const sum = config.sum ?? (isCurrency(format) ? "sum" : "none");
  return format === "percent" && sum === "sum" ? "none" : sum;
}

// A sum or average below each of the given columns; null = nothing stands below it
export function columnSums(fields: PageField[], nodes: TreeNode[], rows: PageRow[]): ({ label: string; text: string } | null)[] {
  return fields.map((f) => {
    const kind = f.type === "number" ? footerKind(f.config) : "none";
    if (kind === "none") return null;
    // The smallest items, so that children are not counted twice
    const numbers = nodes
      .flatMap((n) => (isSummed(n.row, f, rows) ? n.children : [n.row]))
      .map((r) => normalizeValue(f, r.values[f.id]))
      .filter((v): v is number => typeof v === "number");
    const sum = numbers.reduce((a, x) => a + x, 0);
    const format = numberFormat(f);
    if (kind === "sum") return { label: "suma", text: formatNumber(sum, format) };
    return { label: "średnia", text: numbers.length ? formatNumber(Math.round((sum / numbers.length) * 10) / 10, format) : "—" };
  });
}


const asArray = <T>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);
const asObject = <T extends object>(x: unknown): T => (x && typeof x === "object" && !Array.isArray(x) ? x : {}) as T;

export const VIEW_NAMES: Record<ViewLayout, string> = { table: "Tabela", board: "Tablica", cards: "Karty", list: "Lista", calendar: "Kalendarz" };
export const LAYOUTS = Object.keys(VIEW_NAMES) as ViewLayout[];

const isView = (x: unknown): x is TableView => !!x && typeof x === "object" && typeof (x as TableView).id === "string";
const viewStateOf = (v: ViewState): ViewState => ({ layout: v.layout, filters: v.filters, sort: v.sort, hidden_field_ids: v.hidden_field_ids, group_by: v.group_by, date_field: v.date_field, hide_title: v.hide_title, grouping: v.grouping });

// Missing keys get defaults, and deleted columns leave no trace. Old format: "Wszystkie" becomes the first view and the
// saved views come next; the open view takes what was on screen.
export function readSettings(raw: unknown, fields: PageField[]): TableSettings {
  const s = asObject<Record<string, unknown>>(raw);
  const exists = (id: string) => fields.some((f) => f.id === id);
  const fieldOrNull = (id: unknown) => (typeof id === "string" && exists(id) ? id : null);
  const stringList = (x: unknown) => asArray<unknown>(x).filter((k) => typeof k === "string");
  const readGrouping = (x: unknown): Grouping | null => {
    const g = asObject<Partial<Grouping>>(x);
    const field = fields.find((f) => f.id === g.field_id);
    if (!field || !canGroup(field)) return null;
    return { field_id: field.id, dir: g.dir === "desc" ? "desc" : "asc", order: stringList(g.order), hidden: stringList(g.hidden), collapsed: stringList(g.collapsed), hide_empty: g.hide_empty !== false };
  };
  const readState = (x: unknown, layout: unknown): ViewState => {
    const v = asObject<Partial<ViewState>>(x);
    return {
      layout: LAYOUTS.includes(layout as ViewLayout) ? (layout as ViewLayout) : "table",
      filters: asArray<FilterCond>(v.filters).filter((c) => exists(c.field_id)),
      sort: asArray<SortKey>(v.sort).filter((k) => exists(k.field_id)),
      hidden_field_ids: asArray<string>(v.hidden_field_ids).filter((id) => fields.some((f) => f.id === id && !f.isTitle)),
      group_by: fieldOrNull(v.group_by),
      date_field: fieldOrNull(v.date_field),
      hide_title: v.hide_title === true,
      grouping: readGrouping(v.grouping),
    };
  };
  const savedViews = asArray<unknown>(s.views).filter(isView);
  let views: TableView[];
  if (s.version === 2) views = savedViews.map((v) => ({ id: v.id, name: v.name, icon: parseIcon(v.icon) ? v.icon : "", ...readState(v, v.layout) }));
  else {
    const savedOpen = savedViews.find((v) => v.id === s.active_view_id);
    const onScreen = { filters: s.filters, sort: s.sort, hidden_field_ids: s.hidden_field_ids };
    // The oldest format had no all_view: filters and sort then belonged to "Wszystkie" even with a view open
    const allView = savedOpen && s.all_view ? { filters: [], ...asObject<object>(s.all_view) } : onScreen;
    const firstView = { id: "all", name: "", icon: "", ...readState(allView, s.layout) };
    views = [{ ...firstView, name: VIEW_NAMES[firstView.layout] }];
    for (const v of savedViews) views.push({ id: v.id, name: uniqueViewName(v.name, views), icon: "", ...readState(savedOpen === v && s.all_view ? onScreen : v, "table") });
  }
  if (!views.length) views = [{ id: "all", name: VIEW_NAMES.table, icon: "", ...readState({}, "table") }];
  const openView = views.find((v) => v.id === s.active_view_id) ?? views[0];
  return {
    ...viewStateOf(openView),
    views,
    active_view_id: openView.id,
    column_widths: Object.fromEntries(Object.entries(asObject<Record<string, number>>(s.column_widths)).filter(([id]) => exists(id))),
  };
}

// The only way to change settings: view keys go to the open view, while `views` and `active_view_id` open another one
export function applySettings(settings: TableSettings, patch: Partial<TableSettings>): TableSettings {
  const { views = settings.views, active_view_id = settings.active_view_id, column_widths = settings.column_widths, ...viewPatch } = patch;
  const openView = views.find((v) => v.id === active_view_id) ?? views[0];
  const next = { ...openView, ...viewPatch };
  return { ...viewStateOf(next), views: views.map((v) => (v === openView ? next : v)), active_view_id: next.id, column_widths };
}
export const storedSettings = ({ views, active_view_id, column_widths }: TableSettings): StoredSettings => ({ version: 2, views, active_view_id, column_widths });
// The same change in every view, for example after a column is deleted
export function mapViews(settings: TableSettings, patch: (v: TableView) => TableView): TableSettings {
  return applySettings(settings, { views: settings.views.map(patch) });
}

// Top-level rows matching the conditions (without search), also when only a child matches
export function viewHits(filters: FilterCond[], fields: PageField[], rows: PageRow[], today: string): number {
  return topRows(rows).filter((r) => [r, ...childrenOf(r.id, rows)].some((x) => rowMatches(x, filters, fields, rows, today))).length;
}

// Grouping works on the eight column types of Pages; secrets and columns from old tables are out
export const canGroup = (field: PageField): boolean => COLUMN_TYPES.some((t) => t.type === field.type);
// Hiding empty groups survives a change of the column
export const newGrouping = (fieldId: string, old?: Grouping | null): Grouping => ({ field_id: fieldId, dir: "asc", order: [], hidden: [], collapsed: [], hide_empty: old?.hide_empty ?? true });

export const MAX_VIEWS = 30;
export function uniqueViewName(name: string, views: Pick<TableView, "name">[]): string {
  let candidate = name;
  for (let i = 2; views.some((v) => sameText(v.name, candidate)); i++) candidate = `${name} ${i}`;
  return candidate;
}
export const newView = (layout: ViewLayout, views: TableView[] = []): TableView => ({
  id: crypto.randomUUID(),
  name: uniqueViewName(VIEW_NAMES[layout], views),
  icon: "",
  layout,
  filters: [],
  sort: [],
  hidden_field_ids: [],
  group_by: null,
  date_field: null,
  hide_title: false,
  grouping: null,
});

// View changes return what store.setSettings takes
export function addView(settings: TableSettings, layout: ViewLayout): Partial<TableSettings> {
  const v = newView(layout, settings.views);
  return { views: [...settings.views, v], active_view_id: v.id };
}
export function duplicateView(settings: TableSettings, id: string): Partial<TableSettings> {
  const i = settings.views.findIndex((v) => v.id === id);
  const copy = { ...settings.views[i], id: crypto.randomUUID(), name: uniqueViewName(settings.views[i].name, settings.views) };
  return { views: settings.views.toSpliced(i + 1, 0, copy), active_view_id: copy.id };
}
// An empty name keeps the old one
export function renameView(settings: TableSettings, id: string, name: string): Partial<TableSettings> {
  const trimmed = name.trim().slice(0, 40);
  return trimmed ? { views: settings.views.map((v) => (v.id === id ? { ...v, name: trimmed } : v)) } : {};
}
export const setViewIcon = (settings: TableSettings, id: string, icon: string): Partial<TableSettings> => ({
  views: settings.views.map((v) => (v.id === id ? { ...v, icon } : v)),
});
// The last view stays
export function removeView(settings: TableSettings, id: string): Partial<TableSettings> {
  const views = settings.views.filter((v) => v.id !== id);
  if (!views.length) return {};
  return { views, active_view_id: settings.active_view_id === id ? views[0].id : settings.active_view_id };
}
// Another layout of the same view; a name taken from the layout changes with it
export function changeLayout(settings: TableSettings, layout: ViewLayout): Partial<TableSettings> {
  const rest = settings.views.filter((v) => v.id !== settings.active_view_id);
  const current = settings.views.find((v) => v.id === settings.active_view_id)!.name;
  const namedAfterLayout = LAYOUTS.some((l) => sameText(VIEW_NAMES[l], current.replace(/ \d+$/, "")));
  const views = settings.views.map((v) => (v.id === settings.active_view_id ? { ...v, layout, name: namedAfterLayout && v.layout !== layout ? uniqueViewName(VIEW_NAMES[layout], rest) : v.name } : v));
  return { views };
}
// The column the view needs and the database lacks; null = nothing is missing
export function neededColumn(layout: ViewLayout, fields: PageField[]): ColumnDraft | null {
  const missingType = layout === "board" && !boardField(fields) ? "status" : layout === "calendar" && !dateField(fields) ? "date" : null;
  if (!missingType) return null;
  let name = missingType === "status" ? "Status" : "Data";
  for (let i = 2; fields.some((f) => sameText(f.name, name)); i++) name = `${missingType === "status" ? "Status" : "Data"} ${i}`;
  return draftWithType({ ...emptyDraft(), name }, missingType, null, []);
}


export const linkField = (fields: PageField[]): PageField | undefined => fields.find((f) => f.type === "url");
// The board column: chosen in the view, otherwise Status before a select
export const boardField = (fields: PageField[], view?: Pick<ViewState, "group_by">): PageField | undefined =>
  fields.find((f) => f.id === view?.group_by && isPill(f.type)) ?? fields.find((f) => f.type === "status") ?? fields.find((f) => f.type === "select");
// The calendar column: chosen in the view, otherwise the one shown in the Calendar, otherwise the first date
export const dateField = (fields: PageField[], view?: Pick<ViewState, "date_field">): PageField | undefined =>
  fields.find((f) => f.id === view?.date_field && f.type === "date") ?? fields.find((f) => f.type === "date" && f.config.show_in_calendar === true) ?? fields.find((f) => f.type === "date");
// The view that can be shown: after the needed column is deleted, the board and calendar return to the table
export function activeLayout(settings: TableSettings, fields: PageField[]): ViewLayout {
  const { layout } = settings;
  return (layout === "board" && !boardField(fields, settings)) || (layout === "calendar" && !dateField(fields, settings)) ? "table" : layout;
}

export const MIN_WIDTH = 72;
export const MAX_WIDTH = 640;
const WIDTHS: Partial<Record<FieldType, number>> = { text: 240, url: 250, select: 160, status: 150, date: 116, checkbox: 100, rating: 120 };
export function defaultWidth(field: PageField): number {
  if (field.type !== "number") return WIDTHS[field.type] ?? 160;
  if (field.config.show === "bar") return 180;
  if (field.config.show === "ring") return isMoney(field) ? 150 : 128;
  return isMoney(field) ? 124 : 104;
}
export const columnWidth = (field: PageField, settings: TableSettings): number => settings.column_widths[field.id] ?? defaultWidth(field);
export const visibleFields = (fields: PageField[], settings: TableSettings): PageField[] => fields.filter((f) => f.isTitle || !settings.hidden_field_ids.includes(f.id));

// The order of all column ids after moving one to place `to` among the visible ones; hidden ones keep their places
export function movedOrder(fields: PageField[], settings: TableSettings, id: string, to: number): string[] {
  const visible = visibleFields(fields, settings).map((f) => f.id);
  const others = visible.filter((x) => x !== id);
  others.splice(Math.max(0, Math.min(to, others.length)), 0, id);
  let i = 0;
  return fields.map((f) => (visible.includes(f.id) ? others[i++] : f.id));
}

// match: the text value an option came from when the type changed to select or Status
export type DraftOption = FieldOption & { match?: string };
export type ColumnDraft = {
  name: string;
  type: PageFieldType;
  options: DraftOption[];
  format: NumberFormat;
  show: "num" | "bar" | "ring";
  color: number;
  // "" = the largest in the column
  max: string;
  sum: "none" | "sum" | "avg";
  calendar: boolean;
  // Option ids from when the popover opened: the server rejects the save when the database has gained others
  known?: string[];
};
export const NEW_OPTIONS_TEXT = { status: "Do zrobienia, W trakcie, Gotowe", select: "Praca, Nauka, Dom" };

export const emptyDraft = (): ColumnDraft => ({ name: "", type: "text", options: [], format: "plain", show: "num", color: 0, max: "", sum: "none", calendar: false });
export function draftOf(field: PageField): ColumnDraft {
  const c = field.config;
  return {
    name: field.name,
    type: field.type as PageFieldType,
    options: c.options ?? [],
    format: c.number_format ?? "plain",
    show: c.show ?? "num",
    color: c.color ?? 0,
    max: c.max === undefined ? "" : String(c.max).replace(".", ","),
    sum: footerKind(c),
    calendar: c.show_in_calendar === true,
    known: (c.options ?? []).map((o) => o.id),
  };
}

// The three default statuses get colors by meaning, not by place: green only for "Gotowe"
const STATUS_TONES: Record<string, number> = { "do zrobienia": 2, "w trakcie": 1, gotowe: 0 };
const makeOptions = (names: string[], type: "select" | "status"): DraftOption[] =>
  names.map((label, i) => ({ id: crypto.randomUUID(), label, color: (type === "status" && OPTION_TONES[STATUS_TONES[label.toLowerCase()]]?.[2]) || optionColor(type, i) }));
// A comma-separated list without repeats
export function optionsFromText(text: string, type: "select" | "status"): DraftOption[] {
  const names = text.split(",").map((x) => x.trim()).filter(Boolean);
  return makeOptions(names.filter((n, i) => names.findIndex((x) => sameText(x, n)) === i), type);
}
export function withNewOption(draft: ColumnDraft): ColumnDraft {
  return { ...draft, options: [...draft.options, { id: crypto.randomUUID(), label: "", color: optionColor(draft.type === "status" ? "status" : "select", draft.options.length) }] };
}

// A select and Status take their options from the column values; `field` null = a new column
export function draftWithType(draft: ColumnDraft, type: PageFieldType, field: PageField | null, rows: PageRow[]): ColumnDraft {
  const d = { ...draft, type };
  if (type !== "select" && type !== "status") return d;
  if (!field) return { ...d, options: draft.options.length ? draft.options : optionsFromText(NEW_OPTIONS_TEXT[type], type) };
  if (isPill(field.type)) return { ...d, options: field.config.options ?? [] };
  const texts = new Map<string, string>();
  for (const r of rows) {
    const v = normalizeValue(field, r.values[field.id]);
    const t = plainText(v, field).trim().slice(0, 60);
    if (isFilled(v) && t && !texts.has(t.toLowerCase())) texts.set(t.toLowerCase(), t);
  }
  if (!texts.size) return { ...d, options: makeOptions(type === "status" ? ["Do zrobienia", "W trakcie", "Gotowe"] : ["Opcja 1", "Opcja 2"], type) };
  return { ...d, options: makeOptions([...texts.values()], type).map((o) => ({ ...o, match: o.label })) };
}
// An amount starts being summed, percentages stop
export function draftWithFormat(draft: ColumnDraft, format: NumberFormat): ColumnDraft {
  const sum = format === "percent" && draft.sum === "sum" ? "none" : isCurrency(format) && draft.sum === "none" ? "sum" : draft.sum;
  return { ...draft, format, sum };
}

export const MAX_OPTIONS = 100;
// An empty object = it can be saved
export function draftErrors(draft: ColumnDraft, fields: PageField[], fieldId: string | null = null): { name?: string; options?: string; max?: string } {
  const errors: { name?: string; options?: string; max?: string } = {};
  if (!draft.name.trim()) errors.name = "Wpisz nazwę kolumny.";
  else if (fields.some((f) => f.id !== fieldId && sameText(f.name, draft.name))) errors.name = "Taka kolumna już jest.";
  if (isPill(draft.type)) {
    const labels = draft.options.map((o) => o.label.trim().toLowerCase());
    if (!labels.length) errors.options = "Dodaj co najmniej jedną opcję.";
    else if (labels.some((n) => !n)) errors.options = "Wpisz nazwę każdej opcji.";
    else if (new Set(labels).size < labels.length) errors.options = "Dwie opcje mają tę samą nazwę.";
    else if (labels.length > MAX_OPTIONS) errors.options = `Kolumna może mieć najwyżej ${MAX_OPTIONS} opcji.`;
  }
  if (draft.type === "number" && draft.show !== "num" && draft.max !== "" && !((toNumber(draft.max) ?? 0) > 0)) errors.max = "Wpisz liczbę większą od zera.";
  return errors;
}

// `oldField` keeps the template role, the defaults and the text of an empty name
export function draftConfig(draft: ColumnDraft, oldField: PageField | null): FieldConfig {
  const keptConfig = oldField && (oldField.type === draft.type || (isPill(oldField.type) && isPill(draft.type))) ? oldField.config : null;
  const c: FieldConfig = {};
  if (oldField?.config.empty_label !== undefined) c.empty_label = oldField.config.empty_label;
  if (keptConfig?.role) c.role = keptConfig.role;
  if (keptConfig?.default_checked !== undefined) c.default_checked = keptConfig.default_checked;
  if (isPill(draft.type)) {
    c.options = draft.options.map(({ id, label, color, role }) => ({ id, label: label.trim(), color, ...(role && { role }) }));
    if (c.options.some((o) => o.id === keptConfig?.default_option)) c.default_option = keptConfig!.default_option;
  }
  if (draft.type === "number") {
    c.number_format = draft.format;
    c.show = draft.show;
    c.color = draft.color;
    const max = toNumber(draft.max) ?? 0;
    if (max > 0) c.max = max;
    c.sum = draft.sum;
  }
  if (draft.type === "date" && draft.calendar) c.show_in_calendar = true;
  return c;
}
export const fieldFromDraft = (draft: ColumnDraft, id: string, position: number): PageField => ({
  id,
  name: draft.name.trim(),
  type: draft.type,
  config: draftConfig(draft, null),
  position,
  isTitle: false,
});
// Saving is offered only after a change
export function draftChanged(draft: ColumnDraft, field: PageField): boolean {
  const start = draftOf(field);
  if (draft.name !== field.name || draft.type !== field.type) return true;
  if (draft.type === "number" && draft.max !== start.max) return true;
  return JSON.stringify(draftConfig(draft, field)) !== JSON.stringify(draftConfig(start, field));
}

// A cleared checkbox is an empty field: there is nothing to carry over
const isFilled = (v: CellValue) => v !== null && v !== false;

// The column and values after the popover is saved. `values` holds only the rows that change (null = the field will be
// empty); `lost` of the `full` filled fields do not fit the new type. Pass children too.
export function planColumnChange(
  field: PageField,
  draft: ColumnDraft,
  rows: Pick<PageRow, "id" | "values">[],
): { field: PageField; values: Record<string, CellValue>; lost: number; full: number } {
  const values: Record<string, CellValue> = {};
  let lost = 0;
  let full = 0;
  // The name column changes only its name
  if (field.isTitle) return { field: { ...field, name: draft.name.trim() }, values, lost, full };
  const next: PageField = { ...field, name: draft.name.trim(), type: draft.type, config: draftConfig(draft, field) };
  for (const r of rows) {
    const v = normalizeValue(field, r.values[field.id]);
    if (!isFilled(v)) {
      // Under the new type neither false nor a value the old type did not understand may stay
      if (next.type !== field.type && r.values[field.id] !== undefined) values[r.id] = null;
      continue;
    }
    full += 1;
    const result = converted(v, field, draft);
    if (result === undefined) lost += 1;
    if (result !== v) values[r.id] = result ?? null;
  }
  return { field: next, values, lost, full };
}
// undefined = the value does not fit the new type
function converted(v: CellValue, field: PageField, draft: ColumnDraft): CellValue | undefined {
  const { type } = draft;
  const text = plainText(v, field).trim();
  if (isPill(type)) {
    if (isPill(field.type)) return draft.options.some((o) => o.id === v) ? v : undefined;
    return draft.options.find((o) => sameText(o.match ?? o.label, text.slice(0, 60)))?.id;
  }
  if (type === field.type) return v;
  const n = field.type === "checkbox" ? 1 : isRecurringValue(v) ? v.amount : toNumber(text);
  switch (type) {
    case "text":
      return text;
    case "url":
      return isStrictLink(text) ? text : undefined;
    case "date":
      return toIso(text) ?? undefined;
    case "checkbox":
      if (/^(tak|true)$/i.test(text)) return true;
      if (/^(nie|false)$/i.test(text)) return false;
      return n === null ? undefined : n > 0;
    case "rating":
      // A rating of 0 is no rating, not a loss
      return n === null || n < 0 || n > 5 ? undefined : Math.round(n) || null;
    default:
      return n ?? undefined;
  }
}

// The warning before saving; "" = nothing will be lost
export function changeWarning(field: PageField, draft: ColumnDraft, rows: PageRow[]): string {
  const { lost, full } = planColumnChange(field, draft, rows);
  if (!lost) return "";
  if (draft.type !== field.type) return `Nie pasuje do nowego typu: ${lost} z ${full}. Te pola będą puste.`;
  return `Usunięta opcja była w ${lost} ${lost === 1 ? "wierszu. To pole będzie puste." : "wierszach. Te pola będą puste."}`;
}

// Table settings after a column type change: its sorting and conditions no longer fit; null = no change
export function settingsAfterChange(settings: TableSettings, old: PageField, next: PageField): TableSettings | null {
  if (old.type === next.type) return null;
  const sameKind = filterKind(old) === filterKind(next);
  return mapViews(settings, (v) => ({
    ...v,
    sort: v.sort.filter((k) => k.field_id !== old.id),
    filters: sameKind ? v.filters : v.filters.filter((c) => c.field_id !== old.id),
    // Groups of another type have other keys
    grouping: v.grouping?.field_id === old.id ? newGrouping(old.id, v.grouping) : v.grouping,
  }));
}


export const PARENT_HEADER = "Wiersz nadrzędny";
export type Csv = { header: string[]; rows: string[][] };
// The index of the "Wiersz nadrzędny" column of our export; -1 = none. Do not show it when matching columns.
export const parentColumn = (header: string[]): number => header.findIndex((h) => h.trim() === PARENT_HEADER);

// A top-level row, then its children with the parent name in an extra column. ids null = the whole table.
export function exportCsv(title: string, fields: PageField[], rows: PageRow[], ids: readonly string[] | null): { name: string; text: string; count: number } {
  const chosen = ids && new Set(ids);
  const parentField: PageField = { id: "parent", name: PARENT_HEADER, type: "text", config: {}, position: fields.length, isTitle: false };
  const inOrder = topRows(rows)
    .flatMap((r) => [{ r, parent: null as string | null }, ...childrenOf(r.id, rows).map((child) => ({ r: child, parent: rowTitle(r, fields) }))])
    .filter(({ r }) => !chosen || chosen.has(r.id));
  const text = toCsv(
    inOrder.some((x) => x.parent !== null) ? [...fields, parentField] : fields,
    inOrder.map(({ r, parent }) => ({ ...r, values: { ...Object.fromEntries(fields.map((f) => [f.id, cellValue(r, f, rows)])), parent } })),
  );
  const name = foldText(title.trim() || "Bez tytułu").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "strona";
  return { name: `${name}.csv`, text, count: inOrder.length };
}

export type DetectedColumn = { name: string; type: PageFieldType; format?: NumberFormat; title: boolean; parent: boolean };
// Columns and types when creating a page from a file. The name column is the one with the "Nazwa" header, otherwise the
// first.
export function detectColumns({ header, rows }: Csv): DetectedColumn[] {
  const parentIndex = parentColumn(header);
  const nameIndex = header.findIndex((h) => /^(nazwa|tytuł|name|title)$/i.test(h.trim()));
  const titleIndex = nameIndex >= 0 ? nameIndex : parentIndex === 0 ? 1 : 0;
  const taken: string[] = [];
  return header.map((h, i) => {
    const name = freeName(h.trim().slice(0, 56) || `Kolumna ${i + 1}`, taken);
    taken.push(name);
    const v = rows.map((r) => (r[i] ?? "").trim()).filter(Boolean);
    const all = (rx: RegExp) => v.every((x) => rx.test(x));
    const detectType = (): Pick<DetectedColumn, "type" | "format"> => {
      if (i === titleIndex || i === parentIndex || !v.length) return { type: "text" };
      if (all(/^[1-5]$/) && /ocena/i.test(h)) return { type: "rating" };
      if (v.every((x) => toIso(parseDate(x)) !== null)) return { type: "date" };
      // A leading zero and very long numbers are codes, not numbers
      if (v.every((x) => parseNumber(x) !== null && !/^0\d|\d{16}/.test(x))) {
        const format = all(/(zł|pln)$/i) ? "pln" : all(/%$/) ? "percent" : all(/(€|eur)$/i) ? "eur" : all(/(\$|usd)$/i) ? "usd" : "plain";
        return { type: "number", format };
      }
      if (all(/^(tak|nie|true|false|yes|no|prawda|fałsz|x|✓)$/i)) return { type: "checkbox" };
      if (v.every(isStrictLink)) return { type: "url" };
      const distinct = new Set(v.map((x) => x.toLowerCase())).size;
      return { type: distinct <= 12 && distinct < v.length && v.every((x) => x.length <= 60) ? "select" : "text" };
    };
    return { name, title: i === titleIndex, parent: i === parentIndex, ...detectType() };
  });
}
function freeName(name: string, taken: string[]): string {
  let n = name;
  for (let i = 2; taken.some((other) => sameText(other, n)); i++) n = `${name} ${i}`;
  return n;
}

export type ImportPlan = {
  // The first matching error; nothing can be added then
  error: string | null;
  // Names from the file that are already in the table
  duplicates: string[];
  newFields: PageField[];
  // New options of existing columns (field id → options)
  newOptions: Record<string, FieldOption[]>;
  rows: { id: string; parentId: string | null; position: number; values: Record<string, CellValue> }[];
};

// Which file rows are added and where. parent: the index of a file row, the id of a table row or null (top level).
type ImportOrder = { error: string | null; duplicates: string[]; map: CsvMapping; order: { i: number; parent: number | string | null }[] };
function importOrder(csv: Csv, mapping: CsvMapping, fields: PageField[], rows: PageRow[], skip: boolean): ImportOrder {
  const empty = { duplicates: [], map: [], order: [] };
  const parentIndex = parentColumn(csv.header);
  const map = mapping.filter((m) => m.column !== parentIndex && m.target.kind !== "skip");
  const targets = map.flatMap((m) => (m.target.kind === "field" ? [m.target.field_id] : []));
  const duplicated = targets.find((id, i) => targets.indexOf(id) !== i);
  if (duplicated) return { ...empty, error: `Kolumna „${fields.find((f) => f.id === duplicated)?.name ?? ""}” jest wybrana dwa razy.` };
  const title = titleField(fields);
  const nameColumn = map.find((m) => m.target.kind === "field" && m.target.field_id === title?.id);
  if (!title || !nameColumn) return { ...empty, error: `Wskaż, która kolumna pliku to „${title?.name ?? "Nazwa"}”.` };

  const cell = (i: number, column: number) => (csv.rows[i][column] ?? "").trim().toLowerCase();
  const nameAt = (i: number) => cell(i, nameColumn.column);
  const parentAt = (i: number) => (parentIndex >= 0 ? cell(i, parentIndex) : "");
  const existingTop = new Map([...topRows(rows)].reverse().map((r) => [rowTitle(r, fields).trim().toLowerCase(), r.id]));
  const indexes = csv.rows.map((_, i) => i).filter((i) => csv.rows[i].some((cell) => cell.trim() !== ""));
  // The parent from the file, or from the table when the file has none; without either the row stays at the top level
  const topInFile = new Set(indexes.filter((i) => !parentAt(i)).map(nameAt));
  const isChild = (i: number) => parentAt(i) !== "" && (topInFile.has(parentAt(i)) || existingTop.has(parentAt(i)));

  const order: ImportOrder["order"] = [];
  const duplicates: string[] = [];
  const placedRows = new Map<string, number | string>();
  for (const i of indexes.filter((x) => !isChild(x))) {
    const n = nameAt(i);
    const existing = n ? existingTop.get(n) : undefined;
    if (existing) duplicates.push(csv.rows[i][nameColumn.column].trim());
    const skipped = skip && existing;
    if (!skipped) order.push({ i, parent: null });
    if (!placedRows.has(n)) placedRows.set(n, skipped || i);
  }
  for (const i of indexes.filter(isChild)) {
    const parent = placedRows.get(parentAt(i)) ?? existingTop.get(parentAt(i))!;
    if (skip && typeof parent === "string" && childrenOf(parent, rows).some((child) => sameText(rowTitle(child, fields), nameAt(i)))) continue;
    order.push({ i, parent });
  }
  return { error: null, duplicates, map, order };
}

// Import preview: a matching error, repeated names, the number of rows to add, and warnings (file column index → text).
// Assigns no ids.
export function importPreview(
  csv: Csv,
  mapping: CsvMapping,
  fields: PageField[],
  rows: PageRow[],
  skip: boolean,
): { error: string | null; duplicates: string[]; count: number; warnings: Record<number, string> } {
  const { error, duplicates, map, order } = importOrder(csv, mapping, fields, rows, skip);
  const fileRows = order.map((o) => csv.rows[o.i]);
  const values = csvToValues(fileRows, map, fields).rows;
  const warnings: Record<number, string> = {};
  for (const { column, target } of map) {
    if (target.kind !== "field") continue;
    const filled = values.filter((_, i) => (fileRows[i][column] ?? "").trim() !== "");
    const failed = filled.filter((values) => values[target.field_id] === null).length;
    if (failed) warnings[column] = `Nie pasuje do typu kolumny: ${failed} z ${filled.length}. ${failed === 1 ? "To pole będzie puste." : "Te pola będą puste."}`;
  }
  return { error, duplicates, count: order.length, warnings };
}

// What the import adds. skip = leave out rows that are already there. Every call assigns new ids, so give
// store.importRows a plan computed once, on click.
export function importPlan(csv: Csv, mapping: CsvMapping, fields: PageField[], rows: PageRow[], skip: boolean): ImportPlan {
  const { error, duplicates, map, order } = importOrder(csv, mapping, fields, rows, skip);
  const title = titleField(fields);
  if (error || !title) return { error, duplicates: [], newFields: [], newOptions: {}, rows: [] };

  const converted = csvToValues(csv.rows, map, fields);
  // New columns get their ids here, so the rows fit them at once
  const newFields: PageField[] = [];
  const idByKey: Record<string, string> = {};
  let fieldPosition = Math.max(-1, ...fields.map((f) => f.position));
  for (const m of map) {
    if (m.target.kind !== "new") continue;
    const key = `new:${newFields.length}`;
    const { type } = m.target;
    idByKey[key] = crypto.randomUUID();
    newFields.push({
      id: idByKey[key],
      name: freeName(m.target.name.slice(0, 56), [...fields, ...newFields].map((f) => f.name)),
      type,
      config: isPill(type) ? { options: recolored(converted.newOptions[key] ?? [], type, 0) } : {},
      position: ++fieldPosition,
      isTitle: false,
    });
  }
  const newOptions: Record<string, FieldOption[]> = {};
  for (const f of fields) {
    const added = converted.newOptions[f.id];
    if (added?.length) newOptions[f.id] = recolored(added, f.type, f.config.options?.length ?? 0);
  }

  const ids = new Map<number, string>();
  const firstPosition = rows.reduce((m, r) => Math.max(m, r.position), -1) + 1;
  const result = order.map(({ i, parent }, n): ImportPlan["rows"][number] => {
    const id = crypto.randomUUID();
    ids.set(i, id);
    const values: Record<string, CellValue> = {};
    for (const [k, v] of Object.entries(converted.rows[i])) if (v !== null && v !== undefined) values[idByKey[k] ?? k] = v as CellValue;
    values[title.id] ??= title.config.empty_label ?? "Bez nazwy";
    // A top-level row stands in `order` before its children, so it already has an id
    return { id, parentId: typeof parent === "number" ? ids.get(parent)! : parent, position: firstPosition + n, values };
  });
  return { error: null, duplicates, newFields, newOptions, rows: result };
}
const recolored = (options: FieldOption[], type: FieldType, startIndex: number): FieldOption[] =>
  options.map((o, i) => ({ ...o, color: optionColor(type === "status" ? "status" : "select", startIndex + i) }));

export function pageFromCsv(csv: Csv): { fields: PageField[]; rows: ImportPlan["rows"] } {
  const columns = detectColumns(csv);
  const title: PageField = {
    id: crypto.randomUUID(),
    name: columns.find((c) => c.title)?.name ?? "Nazwa",
    type: "text",
    config: { empty_label: "Bez nazwy" },
    position: 0,
    isTitle: true,
  };
  const mapping: CsvMapping = columns.map((c, column) => ({
    column,
    target: c.title ? { kind: "field", field_id: title.id } : c.parent ? { kind: "skip" } : { kind: "new", name: c.name, type: c.type },
  }));
  const plan = importPlan(csv, mapping, [title], [], false);
  const newColumns = columns.filter((c) => !c.title && !c.parent);
  return {
    fields: [title, ...plan.newFields.map((f, i) => (f.type === "number" ? { ...f, config: { number_format: newColumns[i].format } } : f))],
    rows: plan.rows,
  };
}


const fieldWithRole = (fields: PageField[], role: NonNullable<FieldConfig["role"]>) => fields.find((f) => f.config.role === role);
const hasRole = (row: PageRow, field: PageField | undefined, role: OptionRole) =>
  !!field?.config.options?.some((o) => o.role === role && o.id === row.values[field.id]);
export const watching = (row: PageRow, fields: PageField[]): boolean => hasRole(row, fieldWithRole(fields, "kind"), "series") && hasRole(row, fieldWithRole(fields, "status"), "watching");

export type EpisodeChange = { values: Record<string, number>; toast: string };
// null = no button
export function nextEpisode(row: PageRow, fields: PageField[]): EpisodeChange | null {
  const episode = fieldWithRole(fields, "episode");
  if (episode?.type !== "number" || !watching(row, fields)) return null;
  const n = (toNumber(row.values[episode.id]) ?? 0) + 1;
  const season = fieldWithRole(fields, "season");
  return { values: { [episode.id]: n }, toast: `${rowTitle(row, fields)} · sezon ${(season && toNumber(row.values[season.id])) || 1}, odcinek ${n}` };
}
// null = no button
export function endSeason(row: PageRow, fields: PageField[]): EpisodeChange | null {
  const episode = fieldWithRole(fields, "episode");
  const season = fieldWithRole(fields, "season");
  if (episode?.type !== "number" || season?.type !== "number" || !watching(row, fields)) return null;
  const s = (toNumber(row.values[season.id]) || 1) + 1;
  return { values: { [season.id]: s, [episode.id]: 1 }, toast: `${rowTitle(row, fields)} · koniec sezonu, teraz sezon ${s}, odcinek 1` };
}


// id "" = rows without an option
export type BoardLane = { id: string; label: string; option: FieldOption | null; rows: PageRow[] };
// Board columns in option order; "Bez statusu" or "Bez wyboru" goes last when there are such rows
export function boardLanes(column: PageField, tree: PageTree): BoardLane[] {
  const lanes: BoardLane[] = (column.config.options ?? []).map((o) => ({ id: o.id, label: o.label, option: o, rows: [] }));
  const unassigned: BoardLane = { id: "", label: column.type === "status" ? "Bez statusu" : "Bez wyboru", option: null, rows: [] };
  for (const { row } of tree.nodes) (lanes.find((l) => l.id === row.values[column.id]) ?? unassigned).rows.push(row);
  return unassigned.rows.length ? [...lanes, unassigned] : lanes;
}

export type RowProp = { id: string; text: string; option: FieldOption | null };
// Visible columns without the name and empty ones. `skip`: the column the board groups by.
export function rowProps(row: PageRow, fields: PageField[], settings: TableSettings, rows: PageRow[], skip?: string): RowProp[] {
  return visibleFields(fields, settings).flatMap((f): RowProp[] => {
    if (f.isTitle || f.id === skip) return [];
    const v = cellValue(row, f, rows);
    if (v === null || v === false || v === 0) return [];
    if (isPill(f.type)) {
      const option = f.config.options?.find((o) => o.id === v);
      return option ? [{ id: f.id, text: option.label, option }] : [];
    }
    const bare = isMoney(f) || numberFormat(f) === "percent";
    const text = f.type === "rating" ? "★".repeat(Number(v)) : f.type === "checkbox" ? `✓ ${f.name}` : f.type === "number" && !bare ? `${f.name} ${cellText(v, f)}` : cellText(v, f);
    return text ? [{ id: f.id, text, option: null }] : [];
  });
}

// `month` = "YYYY-MM"; weeks start on Monday and include days of the neighboring months.
export type CalendarDay = { iso: string; day: number; outside: boolean; weekend: boolean; rows: PageRow[] };
export function calendarDays(month: string, field: PageField, tree: PageTree): { days: CalendarDay[]; undated: number } {
  const matchingRows = tree.nodes.flatMap((n) => [n.row, ...n.children]).filter((r) => tree.matching?.has(r.id) ?? true);
  const byDay = new Map<string, PageRow[]>();
  let undated = 0;
  for (const r of matchingRows) {
    const v = normalizeValue(field, r.values[field.id]);
    if (typeof v !== "string") undated += 1;
    else byDay.set(v, [...(byDay.get(v) ?? []), r]);
  }
  const [y, m] = month.split("-").map(Number);
  const leadingDays = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const dayCount = Math.ceil((leadingDays + new Date(Date.UTC(y, m, 0)).getUTCDate()) / 7) * 7;
  const days = Array.from({ length: dayCount }, (_, i): CalendarDay => {
    const d = new Date(Date.UTC(y, m - 1, 1 - leadingDays + i));
    const iso = d.toISOString().slice(0, 10);
    return { iso, day: d.getUTCDate(), outside: d.getUTCMonth() !== m - 1, weekend: i % 7 > 4, rows: byDay.get(iso) ?? [] };
  });
  return { days, undated };
}


export const childrenLabel = (n: number): string => `${n} ${{ one: "podwiersz", few: "podwiersze", many: "podwierszy" }[rowsForm(n)]}`;
