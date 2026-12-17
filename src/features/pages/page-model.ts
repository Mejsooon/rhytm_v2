// Reguły baz danych w Stronach (docs/superpowers/specs/2026-12-15-strony-design.md; r. N to numery stamtąd, a D N
// z 2026-12-16-strony-dokument-design.md): wartości, podwiersze,
// filtry, widoki, kolumny, import i tablica. Czyste funkcje bez bazy i ekranu; używa ich też serwer.
import { csvToValues, dataZTekstu, liczbaZTekstu, toCsv, type CsvMapping } from "./csv";
import { FIELD_TYPE_META, formatMoney, isRecurringValue, normalizeValue, optionColor, PAL } from "./fields";
import type { CellValue, FieldConfig, FieldOption, FieldType, NumberFormat, OptionRole, PageField } from "./fields";
import { parseIcon } from "./icons";
import { rowsForm, rowsLabel } from "./rows-label";
import type { FilterCond, Grouping, PageRow, SortKey, StoredSettings, TableSettings, TableView, ViewLayout, ViewState } from "./table-model";
import { bezOgonkow } from "./table-model";

// Ekrany biorą typy stąd
export type { CellValue, CsvMapping, FieldConfig, FieldOption, FilterCond, Grouping, NumberFormat, PageField, PageRow, SortKey, StoredSettings, TableSettings, TableView, ViewLayout, ViewState };
export { optionColor, rowsLabel };

const NBSP = " ";
// Kolory paska i pierścienia; config.color to numer na tej liście
export const NUMBER_COLORS: { color: string; name: string }[] = [
  { color: "#3f7350", name: "Zielony" },
  { color: "#2643a8", name: "Niebieski" },
  { color: "#d0682a", name: "Pomarańczowy" },
  { color: "#7c5cb8", name: "Fioletowy" },
  { color: "#71717a", name: "Szary" },
];
// label: napis na przycisku formatu, unit: dopisek po liczbie
export const NUMBER_FORMAT_META: Record<NumberFormat, { label: string; unit: string }> = {
  plain: { label: "Liczba", unit: "" },
  percent: { label: "%", unit: "%" },
  pln: { label: "zł", unit: `${NBSP}zł` },
  eur: { label: "€", unit: `${NBSP}€` },
  usd: { label: "$", unit: `${NBSP}$` },
};

// Osiem typów kolumn Stron (r. 6) w kolejności z makiety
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

// ---------- Wiersze i podwiersze ----------

type RowIndex = { tops: PageRow[]; kids: Map<string, PageRow[]>; max: WeakMap<PageField, number> };
// Pamięć na czas życia listy wierszy: komórki pytają o podwiersze i największą wartość setki razy na render
const indeksy = new WeakMap<readonly PageRow[], RowIndex>();
function indexOf(rows: readonly PageRow[]): RowIndex {
  const gotowy = indeksy.get(rows);
  if (gotowy) return gotowy;
  const indeks: RowIndex = { tops: [], kids: new Map(), max: new WeakMap() };
  for (const r of [...rows].sort(byPosition)) {
    if (r.deletedAt !== null) continue;
    if (r.parentId === null) indeks.tops.push(r);
    else {
      const obok = indeks.kids.get(r.parentId);
      if (obok) obok.push(r);
      else indeks.kids.set(r.parentId, [r]);
    }
  }
  indeksy.set(rows, indeks);
  return indeks;
}
const BEZ_PODWIERSZY: PageRow[] = [];

// Wiersze główne po kolei
export const topRows = (rows: PageRow[]): PageRow[] => indexOf(rows).tops;
// Podwiersze wiersza po kolei
export const childrenOf = (rowId: string, rows: PageRow[]): PageRow[] => indexOf(rows).kids.get(rowId) ?? BEZ_PODWIERSZY;

export const titleField = (fields: PageField[]): PageField | undefined => fields.find((f) => f.isTitle);
export function rowTitle(row: PageRow, fields: PageField[]): string {
  const t = titleField(fields);
  const v = t ? row.values[t.id] : null;
  return typeof v === "string" && v.trim() ? v : (t?.config.empty_label ?? "Bez nazwy");
}

// Liczba (poza %) wiersza z podwierszami to ich suma, tylko do odczytu (r. 15)
export const isSummed = (row: PageRow, field: PageField, rows: PageRow[]): boolean =>
  field.type === "number" && numberFormat(field) !== "percent" && childrenOf(row.id, rows).length > 0;

// Wartość na ekranie: suma podwierszy (pusta, gdy żaden nie ma liczby) albo własna
export function cellValue(row: PageRow, field: PageField, rows: PageRow[]): CellValue {
  if (!isSummed(row, field, rows)) return normalizeValue(field, row.values[field.id]);
  const liczby = childrenOf(row.id, rows).map((k) => normalizeValue(field, k.values[field.id])).filter((v) => typeof v === "number");
  return liczby.length ? liczby.reduce((s, n) => s + n, 0) : null;
}

// Zaznaczenie wiersza nadrzędnego obejmuje jego podwiersze (r. 26): w zbiorze jest wtedy samo id nadrzędnego
export const isRowSelected = (row: PageRow, selected: ReadonlySet<string>): boolean => selected.has(row.id) || (row.parentId !== null && selected.has(row.parentId));
// Zaznaczenie po kliknięciu pola przy wierszu
export function toggleRow(row: PageRow, selected: ReadonlySet<string>, rows: PageRow[]): Set<string> {
  const nowe = new Set(selected);
  if (row.parentId !== null && nowe.delete(row.parentId)) {
    for (const k of childrenOf(row.parentId, rows)) if (k.id !== row.id) nowe.add(k.id);
    return nowe;
  }
  if (!nowe.delete(row.id)) nowe.add(row.id);
  for (const k of childrenOf(row.id, rows)) nowe.delete(k.id);
  return nowe;
}

// ---------- Liczby, daty i adresy na ekranie ----------

const tysiace = (calkowite: string) => calkowite.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);

// „21 400 zł”, „45%”, „1 234,5”: najwyżej 2 miejsca, tysiące z twardą spacją
export function formatNumber(n: number, format: NumberFormat = "plain"): string {
  const [calkowite, ulamek] = String(Math.round(n * 100) / 100).split(".");
  return tysiace(calkowite) + (ulamek ? `,${ulamek}` : "") + NUMBER_FORMAT_META[format].unit;
}

// Tekst komórki: pusta to „—”, kwota 0 to „za darmo”, data dd.mm.rrrr, opcja swoją nazwą, adres bez „https://”
export function cellText(value: CellValue, field: PageField): string {
  if (value === null || value === "") return "—";
  if (field.type === "number") return value === 0 && isMoney(field) ? "za darmo" : formatNumber(value as number, numberFormat(field));
  if (field.type === "checkbox") return value === true ? "Tak" : "Nie";
  if (field.type === "url") return String(value).replace(/^https?:\/\//i, "").replace(/^www\./i, "");
  return plainText(value, field);
}

// Tekst do pola edycji (liczba bez zaokrąglania i bez jednostki); pusta wartość to „”
export function editText(value: CellValue, field: PageField): string {
  if (value === null || field.type !== "number") return plainText(value, field);
  const [calkowite, ulamek] = String(value).split(".");
  return tysiace(calkowite) + (ulamek ? `,${ulamek}` : "");
}

function plainText(value: CellValue, field: PageField): string {
  if (value === null) return "";
  if (field.type === "date" || field.type === "renewal") return String(value).split("-").reverse().join(".");
  if (isRecurringValue(value)) return `${formatMoney(value.amount)} zł / ${value.cycle === "month" ? "mies." : "rok"}`;
  if (isPill(field.type)) return field.config.options?.find((o) => o.id === value)?.label ?? "";
  if (field.type === "checkbox") return value === true ? "Tak" : "";
  return typeof value === "number" ? String(value).replace(".", ",") : String(value);
}

const LICZBA = /^-?\d[\d\s]*([.,]\d+)?\s*(zł|%|€|\$)?$/i;
function toNumber(x: unknown): number | null {
  if (typeof x === "number") return Number.isFinite(x) ? x : null;
  const s = typeof x === "string" ? x.trim() : "";
  return LICZBA.test(s) ? Number.parseFloat(s.replace(/[^\d.,-]/g, "").replace(",", ".")) : null;
}
// „17.11.2026” albo „2026-11-17” → „2026-11-17”; data, której nie ma w kalendarzu, to null
function toIso(x: unknown): string | null {
  if (typeof x !== "string") return null;
  const s = x.trim();
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : /^\d{2}\.\d{2}\.\d{4}$/.test(s) ? s.split(".").reverse().join("-") : null;
  const d = iso ? new Date(`${iso}T00:00:00Z`) : null;
  return d && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

export type ParsedCell = { ok: true; value: CellValue } | { ok: false; message: string };
// Tekst wpisany w komórkę Tekst, Link, Liczba albo Data → wartość do zapisu albo komunikat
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
  // Kwotę cykliczną i Datę odnowienia mają tylko kolumny z dawnych tabel; nowych nie da się dodać (r. 6)
  if (field.type === "recurring") {
    const [kwota, cykl] = s.split("/");
    const amount = toNumber(kwota);
    if (amount === null || amount < 0) return { ok: false, message: "Kwotę wpisz np. jako 43 zł / mies." };
    return { ok: true, value: { amount, cycle: /rok/i.test(cykl ?? "") ? "year" : cykl ? "month" : (field.config.default_cycle ?? "month") } };
  }
  return { ok: true, value: s };
}

// Pasek albo pierścień komórki; null = zwykła liczba albo pusta komórka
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

// Pełne wypełnienie, gdy użytkownik nie podał swojego: 100 dla procentów, inaczej największa w wierszach głównych (r. 8)
export function columnMax(field: PageField, rows: PageRow[]): number {
  if (numberFormat(field) === "percent") return 100;
  const { tops, max } = indexOf(rows);
  const znana = max.get(field);
  if (znana !== undefined) return znana;
  const m = tops.reduce((a, r) => Math.max(a, Number(cellValue(r, field, rows)) || 0), 0);
  max.set(field, m);
  return m;
}

// Kolory plakietki opcji; opcje dawnych modułów mają kolory spoza PAL i zachowują swój
export function optionTone(color: string): { background: string; text: string; dot: string } {
  const pal = PAL.find((p) => p[2] === color) ?? (color === "" || color === "#525252" ? PAL[2] : undefined);
  return pal ? { background: pal[0], text: pal[1], dot: pal[2] } : { background: `${color}14`, text: color, dot: color };
}

const ADRES = /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i;
// Czy tekst wygląda na adres strony („To nie wygląda na adres strony.”)
export const isLink = (text: string): boolean => ADRES.test(text.trim());
// Ostrzej, dla wartości z tabeli i pliku: końcówka z liter, więc „12.50” to nie adres
const adresZKoncowka = (text: string) => isLink(text) && /\.[a-z]{2,}$/i.test(linkDomain(text));
// Adres do href; null dla pustego i wszystkiego poza http i https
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
// „https://www.ikea.com/pl” → „ikea.com”
export const linkDomain = (text: string): string => text.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").split(/[/?#]/)[0];
// Nazwa wiersza z samego adresu: „roadmap.sh” → „Roadmap”
export function linkName(text: string): string {
  const s = linkDomain(text).split(".")[0];
  return s.charAt(0).toUpperCase() + s.slice(1);
}
const KAFLE = ["#18181b", "#2643a8", "#0e7490", "#5b3b8c", "#9a3412", "#2f5239", "#b42318"];
// Litera i kolor kafla zamiast ikony strony
export function favicon(text: string): { letter: string; color: string } {
  const d = linkDomain(text);
  let h = 0;
  for (const z of d) h = (h * 31 + z.charCodeAt(0)) >>> 0;
  return { letter: (d[0] ?? "?").toUpperCase(), color: KAFLE[h % KAFLE.length] };
}

// ---------- Nowy wiersz ----------

// Wartości nowego wiersza bez nazwy (r. 14): opcja domyślna, inaczej pierwsza opcja Statusu; „Dodano” z szablonu = dziś
export function newRowValues(fields: PageField[], today: string): Record<string, CellValue> {
  const values: Record<string, CellValue> = {};
  for (const f of fields) {
    const opcje = f.config.options ?? [];
    if (f.isTitle) continue;
    if (isPill(f.type)) {
      const o = opcje.find((x) => x.id === f.config.default_option) ?? (f.type === "status" ? opcje[0] : undefined);
      if (o) values[f.id] = o.id;
    } else if (f.type === "date" && f.config.role === "added") values[f.id] = today;
    else if (f.type === "checkbox" && f.config.default_checked) values[f.id] = true;
  }
  return values;
}

// Wartości, dzięki którym nowy wiersz pasuje do widoku (D 18): pierwsza opcja z każdego warunku „to”
export function valuesFromFilters(filters: FilterCond[], fields: PageField[]): Record<string, CellValue> {
  return Object.fromEntries(readyFilters(filters, fields).flatMap((c) => (c.op === "in" && Array.isArray(c.value) && typeof c.value[0] === "string" ? [[c.field_id, c.value[0]]] : [])));
}

// ---------- Filtry ----------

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
// Warunki z dawnych widoków, których nie ma już na liście do wyboru
const DAWNE: { op: FilterCond["op"]; label: string; kind: FilterKind }[] = [
  { op: "not_equals", label: "inne niż", kind: "text" },
  { op: "this_year", label: "w tym roku", kind: "date" },
];

// Rodzaj pola wartości w filtrze
export function filterKind(field: PageField): FilterKind {
  if (isPill(field.type)) return "pill";
  if (field.type === "number" || field.type === "rating") return "num";
  return field.type === "date" ? "date" : field.type === "checkbox" ? "check" : "text";
}
// Porównania do wyboru; `current` dokłada dawne, jeśli warunek go używa
export function operators(field: PageField, current?: FilterCond["op"]): { op: FilterCond["op"]; label: string }[] {
  const kind = filterKind(field);
  return [...OPERATORS[kind], ...DAWNE.filter((d) => d.op === current && d.kind === kind)];
}
// Porównanie bez wartości do wpisania
export const needsNoValue = (op: FilterCond["op"]): boolean => ["empty", "not_empty", "checked", "unchecked", "this_year"].includes(op);
// Nowy warunek dla kolumny, jeszcze bez wartości
export function newCond(field: PageField): FilterCond {
  return { field_id: field.id, op: OPERATORS[filterKind(field)][0].op, value: filterKind(field) === "pill" ? [] : "" };
}

// Wartość warunku po sprawdzeniu; undefined = warunek jest niedokończony. Liczba i data mogą być jeszcze tekstem z pola.
function condValue(cond: FilterCond, field: PageField): string | number | string[] | null | undefined {
  if (!operators(field, cond.op).some((o) => o.op === cond.op)) return undefined;
  if (needsNoValue(cond.op)) return null;
  const kind = filterKind(field);
  if (kind === "pill") {
    const wybrane = Array.isArray(cond.value) ? (cond.value as unknown[]) : [];
    const ids = (field.config.options ?? []).filter((o) => wybrane.includes(o.id)).map((o) => o.id);
    return ids.length ? ids : undefined;
  }
  if (kind === "num" || cond.op === "within_days") return toNumber(cond.value) ?? undefined;
  if (kind === "date") return toIso(cond.value) ?? undefined;
  return typeof cond.value === "string" && cond.value.trim() ? cond.value.trim() : undefined;
}

// Czy warunek już filtruje. Niedokończony nic nie zmienia i znika po zamknięciu okienka.
export function isReady(cond: FilterCond, fields: PageField[]): boolean {
  const f = fields.find((x) => x.id === cond.field_id);
  return !!f && condValue(cond, f) !== undefined;
}
// Same dokończone warunki, z wartością gotową do zapisu
export function readyFilters(filters: FilterCond[], fields: PageField[]): FilterCond[] {
  return filters.flatMap((c) => {
    const f = fields.find((x) => x.id === c.field_id);
    const value = f && condValue(c, f);
    if (value === undefined) return [];
    return [value === null ? { field_id: c.field_id, op: c.op } : { field_id: c.field_id, op: c.op, value }];
  });
}
// Komunikat pod wpisaną, ale błędną wartością warunku; null = w porządku albo jeszcze pusto
export function condError(cond: FilterCond, field: PageField): string | null {
  if (filterKind(field) === "pill" || needsNoValue(cond.op) || !String(cond.value ?? "").trim() || condValue(cond, field) !== undefined) return null;
  return filterKind(field) === "date" && cond.op !== "within_days" ? "Datę wpisz jako dd.mm.rrrr." : "Wpisz liczbę.";
}

// Czy wiersz spełnia wszystkie dokończone warunki
export function rowMatches(row: PageRow, filters: FilterCond[], fields: PageField[], rows: PageRow[], today: string): boolean {
  return filters.every((c) => {
    const f = fields.find((x) => x.id === c.field_id);
    const w = f && condValue(c, f);
    if (!f || w === undefined) return true;
    const v = cellValue(row, f, rows);
    const tekst = typeof v === "string" ? v.toLowerCase() : "";
    const liczba = typeof v === "number" ? v : null;
    switch (c.op) {
      case "contains":
        return tekst.includes(String(w).toLowerCase());
      case "not_contains":
        return !tekst.includes(String(w).toLowerCase());
      case "not_equals":
        return v !== null && !sameText(tekst, String(w));
      case "empty":
        return v === null;
      case "not_empty":
        return v !== null;
      case "in":
        return (w as string[]).includes(v as string);
      case "not_in":
        return !(w as string[]).includes(v as string);
      case "gte":
        return liczba !== null && liczba >= (w as number);
      case "lte":
        return liczba !== null && liczba <= (w as number);
      case "equals":
        return liczba === w;
      case "before":
        return v !== null && tekst < (w as string);
      case "after":
        return v !== null && tekst >= (w as string);
      case "within_days":
        return v !== null && tekst >= today && tekst <= plusDays(today, w as number);
      case "this_year":
        return tekst.slice(0, 4) === today.slice(0, 4);
      case "checked":
        return v === true;
      case "unchecked":
        return v !== true;
    }
  });
}
function plusDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  // Więcej niż 1000 lat to po prostu „zawsze”, a rok musi mieć 4 cyfry
  d.setUTCDate(d.getUTCDate() + Math.max(-365_000, Math.min(365_000, Math.trunc(n))));
  return d.toISOString().slice(0, 10);
}

// Napis na plakietce filtra: „Status: Zbieram”, „Cena co najmniej 2 000 zł”; null = niedokończony
export function filterChip(cond: FilterCond, fields: PageField[]): string | null {
  const f = fields.find((x) => x.id === cond.field_id);
  const w = f && condValue(cond, f);
  if (!f || w === undefined) return null;
  if (cond.op === "within_days") return `${f.name} w ciągu ${w} dni`;
  const opis = operators(f, cond.op).find((o) => o.op === cond.op)!.label;
  if (w === null) return `${f.name} ${opis}`;
  const wartosc = Array.isArray(w) ? w.map((id) => plainText(id, f)).join(", ") : f.type === "number" ? formatNumber(w as number, numberFormat(f)) : plainText(w, f);
  return cond.op === "in" ? `${f.name}: ${wartosc}` : `${f.name} ${opis} ${wartosc}`;
}

// ---------- Widoczne wiersze ----------

export type TreeNode = {
  row: PageRow;
  // Podwiersze widoczne po rozwinięciu i liczone pod kolumną: wszystkie albo same pasujące do filtra
  children: PageRow[];
  open: boolean;
};
export type PageTree = {
  // Widoczne wiersze główne po kolei
  nodes: TreeNode[];
  // Liczba wszystkich wierszy głównych strony
  total: number;
  // Id wierszy widocznych w tabeli po kolei, z rozwiniętymi podwierszami
  order: string[];
  // Działa szukanie albo filtr
  narrowed: boolean;
  // Id wierszy i podwierszy, które same pasują (bez nagłówków nad pasującym podwierszem); null = wszystkie
  matching: ReadonlySet<string> | null;
  // Wszystkie wiersze strony (do sum i pasków)
  rows: PageRow[];
};
export type TreeOptions = { query: string; filters: FilterCond[]; sort: SortKey[]; expanded: ReadonlySet<string>; today: string };

// Wiersze do pokazania (r. 17, 24). `fields`: wszystkie kolumny, także ukryte, bo filtr i szukanie działają też po nich.
export function visibleTree(fields: PageField[], rows: PageRow[], { query, filters, sort, expanded, today }: TreeOptions): PageTree {
  const q = bezOgonkow(query.trim());
  const aktywne = filters.filter((c) => isReady(c, fields));
  const znaleziony = (r: PageRow) =>
    !q ||
    fields.some((f) => {
      const v = cellValue(r, f, rows);
      if (bezOgonkow(plainText(v, f)).includes(q)) return true;
      // Liczba także tak, jak ją widać: „9 800 zł”
      return typeof v === "number" && bezOgonkow(cellText(v, f).replaceAll(NBSP, " ")).includes(q);
    });
  const pasuje = (r: PageRow) => znaleziony(r) && rowMatches(r, aktywne, fields, rows, today);

  const tops = topRows(rows);
  const nodes: TreeNode[] = [];
  for (const row of tops) {
    const kids = childrenOf(row.id, rows);
    const sam = pasuje(row);
    if (!sam && !kids.some(pasuje)) continue;
    const tylkoPasujace = aktywne.length > 0 && !sam;
    nodes.push({
      row,
      children: tylkoPasujace ? kids.filter(pasuje) : kids,
      open: expanded.has(row.id) || tylkoPasujace || (!!q && kids.some(znaleziony)),
    });
  }

  const klucze = sort.flatMap((k) => {
    const field = fields.find((f) => f.id === k.field_id);
    return field ? [{ field, dir: k.dir === "asc" ? 1 : -1 }] : [];
  });
  if (klucze.length) {
    nodes.sort((a, b) => {
      for (const { field, dir } of klucze) {
        const va = sortValue(a.row, field, rows);
        const vb = sortValue(b.row, field, rows);
        // Puste zawsze na końcu (r. 17)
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
  const narrowed = !!q || aktywne.length > 0;
  return {
    nodes,
    matching: narrowed ? new Set(nodes.flatMap((n) => [n.row, ...n.children].filter(pasuje).map((r) => r.id))) : null,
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

// Napisy sortowania w okienku kolumny: [rosnąco, malejąco]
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

// „Pod kolumną”: kwoty domyślnie sumą, procenty nigdy sumą (r. 8)
export function footerKind(config: FieldConfig): "none" | "sum" | "avg" {
  const format = config.number_format ?? "plain";
  const sum = config.sum ?? (isCurrency(format) ? "sum" : "none");
  return format === "percent" && sum === "sum" ? "none" : sum;
}

// Suma albo średnia pod swoją kolumną, po kolei dla podanych kolumn; null = nic pod nią nie stoi
export function columnSums(fields: PageField[], nodes: TreeNode[], rows: PageRow[]): ({ label: string; text: string } | null)[] {
  return fields.map((f) => {
    const kind = f.type === "number" ? footerKind(f.config) : "none";
    if (kind === "none") return null;
    // Najmniejsze pozycje, żeby podwiersze nie weszły dwa razy
    const liczby = nodes
      .flatMap((n) => (isSummed(n.row, f, rows) ? n.children : [n.row]))
      .map((r) => normalizeValue(f, r.values[f.id]))
      .filter((v): v is number => typeof v === "number");
    const suma = liczby.reduce((a, x) => a + x, 0);
    const format = numberFormat(f);
    if (kind === "sum") return { label: "suma", text: formatNumber(suma, format) };
    return { label: "średnia", text: liczby.length ? formatNumber(Math.round((suma / liczby.length) * 10) / 10, format) : "—" };
  });
}

// ---------- Ustawienia i widoki ----------

const lista = <T>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);
const obiekt = <T extends object>(x: unknown): T => (x && typeof x === "object" && !Array.isArray(x) ? x : {}) as T;

// Nazwy układów: zakładki, „+” i ustawienia widoku
export const VIEW_NAMES: Record<ViewLayout, string> = { table: "Tabela", board: "Tablica", cards: "Karty", list: "Lista", calendar: "Kalendarz" };
export const LAYOUTS = Object.keys(VIEW_NAMES) as ViewLayout[];

const czyWidok = (x: unknown): x is TableView => !!x && typeof x === "object" && typeof (x as TableView).id === "string";
const stanWidoku = (v: ViewState): ViewState => ({ layout: v.layout, filters: v.filters, sort: v.sort, hidden_field_ids: v.hidden_field_ids, group_by: v.group_by, date_field: v.date_field, hide_title: v.hide_title, grouping: v.grouping });

// Ustawienia bazy: brakujące klucze domyślne, bez śladów po usuniętych kolumnach. Dawny zapis (D 16): „Wszystkie” staje się
// pierwszym widokiem, a zapisane widoki następnymi; otwarty widok bierze to, co było na ekranie.
export function readSettings(raw: unknown, fields: PageField[]): TableSettings {
  const s = obiekt<Record<string, unknown>>(raw);
  const jest = (id: string) => fields.some((f) => f.id === id);
  const kolumna = (id: unknown) => (typeof id === "string" && jest(id) ? id : null);
  const klucze = (x: unknown) => lista<unknown>(x).filter((k) => typeof k === "string");
  const grupy = (x: unknown): Grouping | null => {
    const g = obiekt<Partial<Grouping>>(x);
    const pole = fields.find((f) => f.id === g.field_id);
    if (!pole || !canGroup(pole)) return null;
    return { field_id: pole.id, dir: g.dir === "desc" ? "desc" : "asc", order: klucze(g.order), hidden: klucze(g.hidden), collapsed: klucze(g.collapsed), hide_empty: g.hide_empty !== false };
  };
  const stan = (x: unknown, layout: unknown): ViewState => {
    const v = obiekt<Partial<ViewState>>(x);
    return {
      layout: LAYOUTS.includes(layout as ViewLayout) ? (layout as ViewLayout) : "table",
      filters: lista<FilterCond>(v.filters).filter((c) => jest(c.field_id)),
      sort: lista<SortKey>(v.sort).filter((k) => jest(k.field_id)),
      hidden_field_ids: lista<string>(v.hidden_field_ids).filter((id) => fields.some((f) => f.id === id && !f.isTitle)),
      group_by: kolumna(v.group_by),
      date_field: kolumna(v.date_field),
      hide_title: v.hide_title === true,
      grouping: grupy(v.grouping),
    };
  };
  const zapisane = lista<unknown>(s.views).filter(czyWidok);
  let views: TableView[];
  if (s.version === 2) views = zapisane.map((v) => ({ id: v.id, name: v.name, icon: parseIcon(v.icon) ? v.icon : "", ...stan(v, v.layout) }));
  else {
    const otwarty = zapisane.find((v) => v.id === s.active_view_id);
    const naEkranie = { filters: s.filters, sort: s.sort, hidden_field_ids: s.hidden_field_ids };
    // Najdawniejszy zapis nie miał all_view: filters i sort należały wtedy do „Wszystkich” także przy otwartym widoku
    const wszystkie = otwarty && s.all_view ? { filters: [], ...obiekt<object>(s.all_view) } : naEkranie;
    const pierwszy = { id: "all", name: "", icon: "", ...stan(wszystkie, s.layout) };
    views = [{ ...pierwszy, name: VIEW_NAMES[pierwszy.layout] }];
    for (const v of zapisane) views.push({ id: v.id, name: uniqueViewName(v.name, views), icon: "", ...stan(otwarty === v && s.all_view ? naEkranie : v, "table") });
  }
  if (!views.length) views = [{ id: "all", name: VIEW_NAMES.table, icon: "", ...stan({}, "table") }];
  const otwarty = views.find((v) => v.id === s.active_view_id) ?? views[0];
  return {
    ...stanWidoku(otwarty),
    views,
    active_view_id: otwarty.id,
    column_widths: Object.fromEntries(Object.entries(obiekt<Record<string, number>>(s.column_widths)).filter(([id]) => jest(id))),
  };
}

// Jedyna droga zmiany ustawień: klucze widoku trafiają do otwartego widoku, a `views` i `active_view_id` otwierają inny
export function applySettings(settings: TableSettings, patch: Partial<TableSettings>): TableSettings {
  const { views = settings.views, active_view_id = settings.active_view_id, column_widths = settings.column_widths, ...widoku } = patch;
  const otwarty = views.find((v) => v.id === active_view_id) ?? views[0];
  const nowy = { ...otwarty, ...widoku };
  return { ...stanWidoku(nowy), views: views.map((v) => (v === otwarty ? nowy : v)), active_view_id: nowy.id, column_widths };
}
export const storedSettings = ({ views, active_view_id, column_widths }: TableSettings): StoredSettings => ({ version: 2, views, active_view_id, column_widths });
// Ta sama zmiana we wszystkich widokach, np. po usunięciu kolumny
export function mapViews(settings: TableSettings, zmiana: (v: TableView) => TableView): TableSettings {
  return applySettings(settings, { views: settings.views.map(zmiana) });
}

// Liczba wierszy głównych pasujących do warunków (bez szukania), też gdy pasuje tylko podwiersz
export function viewHits(filters: FilterCond[], fields: PageField[], rows: PageRow[], today: string): number {
  return topRows(rows).filter((r) => [r, ...childrenOf(r.id, rows)].some((x) => rowMatches(x, filters, fields, rows, today))).length;
}

// Grupować można po ośmiu typach kolumn Stron; sekret i kolumny z dawnych tabel odpadają
export const canGroup = (field: PageField): boolean => COLUMN_TYPES.some((t) => t.type === field.type);
// „Ukryj puste grupy” zostaje przy zmianie kolumny
export const newGrouping = (fieldId: string, old?: Grouping | null): Grouping => ({ field_id: fieldId, dir: "asc", order: [], hidden: [], collapsed: [], hide_empty: old?.hide_empty ?? true });

export const MAX_VIEWS = 30;
export function uniqueViewName(name: string, views: Pick<TableView, "name">[]): string {
  let nazwa = name;
  for (let i = 2; views.some((v) => sameText(v.name, nazwa)); i++) nazwa = `${name} ${i}`;
  return nazwa;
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

// Zmiany widoków zwracają to, co trzeba podać do store.setSettings
export function addView(settings: TableSettings, layout: ViewLayout): Partial<TableSettings> {
  const v = newView(layout, settings.views);
  return { views: [...settings.views, v], active_view_id: v.id };
}
export function duplicateView(settings: TableSettings, id: string): Partial<TableSettings> {
  const i = settings.views.findIndex((v) => v.id === id);
  const kopia = { ...settings.views[i], id: crypto.randomUUID(), name: uniqueViewName(settings.views[i].name, settings.views) };
  return { views: settings.views.toSpliced(i + 1, 0, kopia), active_view_id: kopia.id };
}
// Pusta nazwa zostawia starą
export function renameView(settings: TableSettings, id: string, name: string): Partial<TableSettings> {
  const nazwa = name.trim().slice(0, 40);
  return nazwa ? { views: settings.views.map((v) => (v.id === id ? { ...v, name: nazwa } : v)) } : {};
}
export const setViewIcon = (settings: TableSettings, id: string, icon: string): Partial<TableSettings> => ({
  views: settings.views.map((v) => (v.id === id ? { ...v, icon } : v)),
});
// Ostatni widok zostaje
export function removeView(settings: TableSettings, id: string): Partial<TableSettings> {
  const views = settings.views.filter((v) => v.id !== id);
  if (!views.length) return {};
  return { views, active_view_id: settings.active_view_id === id ? views[0].id : settings.active_view_id };
}
// Inny układ tego samego widoku; nazwa nadana od układu zmienia się razem z nim
export function changeLayout(settings: TableSettings, layout: ViewLayout): Partial<TableSettings> {
  const reszta = settings.views.filter((v) => v.id !== settings.active_view_id);
  const obecna = settings.views.find((v) => v.id === settings.active_view_id)!.name;
  const odUkladu = LAYOUTS.some((l) => sameText(VIEW_NAMES[l], obecna.replace(/ \d+$/, "")));
  const views = settings.views.map((v) => (v.id === settings.active_view_id ? { ...v, layout, name: odUkladu && v.layout !== layout ? uniqueViewName(VIEW_NAMES[layout], reszta) : v.name } : v));
  return { views };
}
// Kolumna, której widok potrzebuje, a baza jej nie ma (D 17); null = niczego nie brakuje
export function neededColumn(layout: ViewLayout, fields: PageField[]): ColumnDraft | null {
  const typ = layout === "board" && !boardField(fields) ? "status" : layout === "calendar" && !dateField(fields) ? "date" : null;
  if (!typ) return null;
  let name = typ === "status" ? "Status" : "Data";
  for (let i = 2; fields.some((f) => sameText(f.name, name)); i++) name = `${typ === "status" ? "Status" : "Data"} ${i}`;
  return draftWithType({ ...emptyDraft(), name }, typ, null, []);
}

// ---------- Kolumny ----------

export const linkField = (fields: PageField[]): PageField | undefined => fields.find((f) => f.type === "url");
// Kolumna Tablicy: wybrana w widoku, inaczej Status przed Wyborem (r. 27)
export const boardField = (fields: PageField[], view?: Pick<ViewState, "group_by">): PageField | undefined =>
  fields.find((f) => f.id === view?.group_by && isPill(f.type)) ?? fields.find((f) => f.type === "status") ?? fields.find((f) => f.type === "select");
// Kolumna Kalendarza: wybrana w widoku, inaczej ta z „Pokaż w Kalendarzu”, inaczej pierwsza Data
export const dateField = (fields: PageField[], view?: Pick<ViewState, "date_field">): PageField | undefined =>
  fields.find((f) => f.id === view?.date_field && f.type === "date") ?? fields.find((f) => f.type === "date" && f.config.show_in_calendar === true) ?? fields.find((f) => f.type === "date");
// Widok, który da się pokazać: po usunięciu potrzebnej kolumny Tablica i Kalendarz wracają do Tabeli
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

// Kolejność id wszystkich kolumn po przeniesieniu jednej na miejsce `to` wśród widocznych; ukryte zostają na swoich miejscach
export function movedOrder(fields: PageField[], settings: TableSettings, id: string, to: number): string[] {
  const widoczne = visibleFields(fields, settings).map((f) => f.id);
  const nowe = widoczne.filter((x) => x !== id);
  nowe.splice(Math.max(0, Math.min(to, nowe.length)), 0, id);
  let i = 0;
  return fields.map((f) => (widoczne.includes(f.id) ? nowe[i++] : f.id));
}

// match: wartość w tekście, z której powstała opcja przy zmianie typu na Wybór albo Status
export type DraftOption = FieldOption & { match?: string };
// Kolumna w okienku „Nowa kolumna” i „Edycja kolumny”
export type ColumnDraft = {
  name: string;
  type: PageFieldType;
  options: DraftOption[];
  format: NumberFormat;
  show: "num" | "bar" | "ring";
  color: number;
  // Tekst z pola „Pełne wypełnienie to”; "" = największa w kolumnie
  max: string;
  sum: "none" | "sum" | "avg";
  calendar: boolean;
  // Id opcji z chwili otwarcia okienka: serwer odrzuci zapis, gdy w bazie doszły inne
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

// Trzy domyślne statusy mają kolory od znaczenia, nie od miejsca: zielony tylko dla „Gotowe”
const KOLOR_STATUSU: Record<string, number> = { "do zrobienia": 2, "w trakcie": 1, gotowe: 0 };
const makeOptions = (nazwy: string[], type: "select" | "status"): DraftOption[] =>
  nazwy.map((label, i) => ({ id: crypto.randomUUID(), label, color: (type === "status" && PAL[KOLOR_STATUSU[label.toLowerCase()]]?.[2]) || optionColor(type, i) }));
// Opcje z listy po przecinku, bez powtórzeń
export function optionsFromText(text: string, type: "select" | "status"): DraftOption[] {
  const nazwy = text.split(",").map((x) => x.trim()).filter(Boolean);
  return makeOptions(nazwy.filter((n, i) => nazwy.findIndex((x) => sameText(x, n)) === i), type);
}
// Pusta opcja na koniec listy w okienku
export function withNewOption(draft: ColumnDraft): ColumnDraft {
  return { ...draft, options: [...draft.options, { id: crypto.randomUUID(), label: "", color: optionColor(draft.type === "status" ? "status" : "select", draft.options.length) }] };
}

// Zmiana typu w okienku. Wybór i Status biorą opcje z wartości kolumny; `field` null = nowa kolumna.
export function draftWithType(draft: ColumnDraft, type: PageFieldType, field: PageField | null, rows: PageRow[]): ColumnDraft {
  const d = { ...draft, type };
  if (type !== "select" && type !== "status") return d;
  if (!field) return { ...d, options: draft.options.length ? draft.options : optionsFromText(NEW_OPTIONS_TEXT[type], type) };
  if (isPill(field.type)) return { ...d, options: field.config.options ?? [] };
  const teksty = new Map<string, string>();
  for (const r of rows) {
    const v = normalizeValue(field, r.values[field.id]);
    const t = plainText(v, field).trim().slice(0, 60);
    if (isFilled(v) && t && !teksty.has(t.toLowerCase())) teksty.set(t.toLowerCase(), t);
  }
  if (!teksty.size) return { ...d, options: makeOptions(type === "status" ? ["Do zrobienia", "W trakcie", "Gotowe"] : ["Opcja 1", "Opcja 2"], type) };
  return { ...d, options: makeOptions([...teksty.values()], type).map((o) => ({ ...o, match: o.label })) };
}
// Zmiana formatu liczby: kwota zaczyna się sumować, procenty przestają
export function draftWithFormat(draft: ColumnDraft, format: NumberFormat): ColumnDraft {
  const sum = format === "percent" && draft.sum === "sum" ? "none" : isCurrency(format) && draft.sum === "none" ? "sum" : draft.sum;
  return { ...draft, format, sum };
}

export const MAX_OPTIONS = 100;
// Komunikaty przy polach okienka; pusty obiekt = można zapisać
export function draftErrors(draft: ColumnDraft, fields: PageField[], fieldId: string | null = null): { name?: string; options?: string; max?: string } {
  const bledy: { name?: string; options?: string; max?: string } = {};
  if (!draft.name.trim()) bledy.name = "Wpisz nazwę kolumny.";
  else if (fields.some((f) => f.id !== fieldId && sameText(f.name, draft.name))) bledy.name = "Taka kolumna już jest.";
  if (isPill(draft.type)) {
    const nazwy = draft.options.map((o) => o.label.trim().toLowerCase());
    if (!nazwy.length) bledy.options = "Dodaj co najmniej jedną opcję.";
    else if (nazwy.some((n) => !n)) bledy.options = "Wpisz nazwę każdej opcji.";
    else if (new Set(nazwy).size < nazwy.length) bledy.options = "Dwie opcje mają tę samą nazwę.";
    else if (nazwy.length > MAX_OPTIONS) bledy.options = `Kolumna może mieć najwyżej ${MAX_OPTIONS} opcji.`;
  }
  if (draft.type === "number" && draft.show !== "num" && draft.max !== "" && !((toNumber(draft.max) ?? 0) > 0)) bledy.max = "Wpisz liczbę większą od zera.";
  return bledy;
}

// Ustawienia pola z okienka; `stare` zachowuje rolę z szablonu, wartości domyślne i napis pustej nazwy
export function draftConfig(draft: ColumnDraft, stare: PageField | null): FieldConfig {
  const tenSam = stare && (stare.type === draft.type || (isPill(stare.type) && isPill(draft.type))) ? stare.config : null;
  const c: FieldConfig = {};
  if (stare?.config.empty_label !== undefined) c.empty_label = stare.config.empty_label;
  if (tenSam?.role) c.role = tenSam.role;
  if (tenSam?.default_checked !== undefined) c.default_checked = tenSam.default_checked;
  if (isPill(draft.type)) {
    c.options = draft.options.map(({ id, label, color, role }) => ({ id, label: label.trim(), color, ...(role && { role }) }));
    if (c.options.some((o) => o.id === tenSam?.default_option)) c.default_option = tenSam!.default_option;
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
// Nowa kolumna z okienka
export const fieldFromDraft = (draft: ColumnDraft, id: string, position: number): PageField => ({
  id,
  name: draft.name.trim(),
  type: draft.type,
  config: draftConfig(draft, null),
  position,
  isTitle: false,
});
// „Zapisz” pojawia się dopiero po zmianie
export function draftChanged(draft: ColumnDraft, field: PageField): boolean {
  const start = draftOf(field);
  if (draft.name !== field.name || draft.type !== field.type) return true;
  if (draft.type === "number" && draft.max !== start.max) return true;
  return JSON.stringify(draftConfig(draft, field)) !== JSON.stringify(draftConfig(start, field));
}

// Odznaczony Checkbox to puste pole: nie ma czego przenosić
const isFilled = (v: CellValue) => v !== null && v !== false;

// Kolumna i wartości po zapisie okienka. `values` ma tylko wiersze, które się zmieniają (null = pole będzie puste);
// `lost` z `full` wypełnionych pól nie pasuje do nowego typu. Podaj też podwiersze.
export function planColumnChange(
  field: PageField,
  draft: ColumnDraft,
  rows: Pick<PageRow, "id" | "values">[],
): { field: PageField; values: Record<string, CellValue>; lost: number; full: number } {
  const values: Record<string, CellValue> = {};
  let lost = 0;
  let full = 0;
  // Kolumna nazwy zmienia tylko nazwę (r. 11)
  if (field.isTitle) return { field: { ...field, name: draft.name.trim() }, values, lost, full };
  const nowe: PageField = { ...field, name: draft.name.trim(), type: draft.type, config: draftConfig(draft, field) };
  for (const r of rows) {
    const v = normalizeValue(field, r.values[field.id]);
    if (!isFilled(v)) {
      // Pod nowym typem nie zostaje ani false, ani wartość, której stary typ nie rozumiał
      if (nowe.type !== field.type && r.values[field.id] !== undefined) values[r.id] = null;
      continue;
    }
    full += 1;
    const w = converted(v, field, draft);
    if (w === undefined) lost += 1;
    if (w !== v) values[r.id] = w ?? null;
  }
  return { field: nowe, values, lost, full };
}
// undefined = wartość nie pasuje do nowego typu
function converted(v: CellValue, field: PageField, draft: ColumnDraft): CellValue | undefined {
  const { type } = draft;
  const tekst = plainText(v, field).trim();
  if (isPill(type)) {
    if (isPill(field.type)) return draft.options.some((o) => o.id === v) ? v : undefined;
    return draft.options.find((o) => sameText(o.match ?? o.label, tekst.slice(0, 60)))?.id;
  }
  if (type === field.type) return v;
  const n = field.type === "checkbox" ? 1 : isRecurringValue(v) ? v.amount : toNumber(tekst);
  switch (type) {
    case "text":
      return tekst;
    case "url":
      return adresZKoncowka(tekst) ? tekst : undefined;
    case "date":
      return toIso(tekst) ?? undefined;
    case "checkbox":
      if (/^(tak|true)$/i.test(tekst)) return true;
      if (/^(nie|false)$/i.test(tekst)) return false;
      return n === null ? undefined : n > 0;
    case "rating":
      // Ocena 0 to brak oceny, nie strata
      return n === null || n < 0 || n > 5 ? undefined : Math.round(n) || null;
    default:
      return n ?? undefined;
  }
}

// Ostrzeżenie w okienku przed zapisem; "" = nic nie przepadnie
export function changeWarning(field: PageField, draft: ColumnDraft, rows: PageRow[]): string {
  const { lost, full } = planColumnChange(field, draft, rows);
  if (!lost) return "";
  if (draft.type !== field.type) return `Nie pasuje do nowego typu: ${lost} z ${full}. Te pola będą puste.`;
  return `Usunięta opcja była w ${lost} ${lost === 1 ? "wierszu. To pole będzie puste." : "wierszach. Te pola będą puste."}`;
}

// Ustawienia tabeli po zmianie typu kolumny: jej sortowanie i warunki przestają pasować; null = bez zmian
export function settingsAfterChange(settings: TableSettings, old: PageField, next: PageField): TableSettings | null {
  if (old.type === next.type) return null;
  const tenSam = filterKind(old) === filterKind(next);
  return mapViews(settings, (v) => ({
    ...v,
    sort: v.sort.filter((k) => k.field_id !== old.id),
    filters: tenSam ? v.filters : v.filters.filter((c) => c.field_id !== old.id),
    // Grupy innego typu mają inne klucze
    grouping: v.grouping?.field_id === old.id ? newGrouping(old.id, v.grouping) : v.grouping,
  }));
}

// ---------- CSV ----------

export const PARENT_HEADER = "Wiersz nadrzędny";
export type Csv = { header: string[]; rows: string[][] };
// Numer kolumny „Wiersz nadrzędny” z naszego eksportu; -1 = nie ma. W dopasowaniu kolumn jej nie pokazuj.
export const parentColumn = (header: string[]): number => header.findIndex((h) => h.trim() === PARENT_HEADER);

// Plik CSV strony: wiersz główny, pod nim jego podwiersze z nazwą nadrzędnego w dodatkowej kolumnie (r. 25). ids null = cała tabela.
export function exportCsv(title: string, fields: PageField[], rows: PageRow[], ids: readonly string[] | null): { name: string; text: string; count: number } {
  const wybrane = ids && new Set(ids);
  const nadrzedny: PageField = { id: "nadrzedny", name: PARENT_HEADER, type: "text", config: {}, position: fields.length, isTitle: false };
  const poKolei = topRows(rows)
    .flatMap((r) => [{ r, rodzic: null as string | null }, ...childrenOf(r.id, rows).map((k) => ({ r: k, rodzic: rowTitle(r, fields) }))])
    .filter(({ r }) => !wybrane || wybrane.has(r.id));
  const text = toCsv(
    poKolei.some((x) => x.rodzic !== null) ? [...fields, nadrzedny] : fields,
    poKolei.map(({ r, rodzic }) => ({ ...r, values: { ...Object.fromEntries(fields.map((f) => [f.id, cellValue(r, f, rows)])), nadrzedny: rodzic } })),
  );
  const name = bezOgonkow(title.trim() || "Bez tytułu").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "strona";
  return { name: `${name}.csv`, text, count: poKolei.length };
}

export type DetectedColumn = { name: string; type: PageFieldType; format?: NumberFormat; title: boolean; parent: boolean };
// Kolumny i typy przy zakładaniu strony z pliku (r. 4). Kolumna nazwy to ta z nagłówkiem „Nazwa”, a bez niej pierwsza.
export function detectColumns({ header, rows }: Csv): DetectedColumn[] {
  const rodzic = parentColumn(header);
  const nazwa = header.findIndex((h) => /^(nazwa|tytuł|name|title)$/i.test(h.trim()));
  const tytul = nazwa >= 0 ? nazwa : rodzic === 0 ? 1 : 0;
  const zajete: string[] = [];
  return header.map((h, i) => {
    const name = freeName(h.trim().slice(0, 56) || `Kolumna ${i + 1}`, zajete);
    zajete.push(name);
    const v = rows.map((r) => (r[i] ?? "").trim()).filter(Boolean);
    const kazda = (rx: RegExp) => v.every((x) => rx.test(x));
    const typ = (): Pick<DetectedColumn, "type" | "format"> => {
      if (i === tytul || i === rodzic || !v.length) return { type: "text" };
      if (kazda(/^[1-5]$/) && /ocena/i.test(h)) return { type: "rating" };
      if (v.every((x) => toIso(dataZTekstu(x)) !== null)) return { type: "date" };
      // Zero na początku i bardzo długie numery to kody, a nie liczby
      if (v.every((x) => liczbaZTekstu(x) !== null && !/^0\d|\d{16}/.test(x))) {
        const format = kazda(/(zł|pln)$/i) ? "pln" : kazda(/%$/) ? "percent" : kazda(/(€|eur)$/i) ? "eur" : kazda(/(\$|usd)$/i) ? "usd" : "plain";
        return { type: "number", format };
      }
      if (kazda(/^(tak|nie|true|false|yes|no|prawda|fałsz|x|✓)$/i)) return { type: "checkbox" };
      if (v.every(adresZKoncowka)) return { type: "url" };
      const rozne = new Set(v.map((x) => x.toLowerCase())).size;
      return { type: rozne <= 12 && rozne < v.length && v.every((x) => x.length <= 60) ? "select" : "text" };
    };
    return { name, title: i === tytul, parent: i === rodzic, ...typ() };
  });
}
// „Uwagi”, „Uwagi 2”, „Uwagi 3”…
function freeName(name: string, zajete: string[]): string {
  let n = name;
  for (let i = 2; zajete.some((z) => sameText(z, n)); i++) n = `${name} ${i}`;
  return n;
}

export type ImportPlan = {
  // Pierwszy błąd dopasowania; wtedy nie ma czego dodać
  error: string | null;
  // Nazwy z pliku, które są już w tabeli
  duplicates: string[];
  newFields: PageField[];
  // Nowe opcje istniejących kolumn (id pola → opcje)
  newOptions: Record<string, FieldOption[]>;
  rows: { id: string; parentId: string | null; position: number; values: Record<string, CellValue> }[];
};

// Które wiersze pliku dojdą i gdzie. parent: numer wiersza z pliku, id wiersza z tabeli albo null (wiersz główny).
type ImportOrder = { error: string | null; duplicates: string[]; map: CsvMapping; order: { i: number; parent: number | string | null }[] };
function importOrder(csv: Csv, mapping: CsvMapping, fields: PageField[], rows: PageRow[], skip: boolean): ImportOrder {
  const pusty = { duplicates: [], map: [], order: [] };
  const kolumnaRodzica = parentColumn(csv.header);
  const map = mapping.filter((m) => m.column !== kolumnaRodzica && m.target.kind !== "skip");
  const cele = map.flatMap((m) => (m.target.kind === "field" ? [m.target.field_id] : []));
  const dwaRazy = cele.find((id, i) => cele.indexOf(id) !== i);
  if (dwaRazy) return { ...pusty, error: `Kolumna „${fields.find((f) => f.id === dwaRazy)?.name ?? ""}” jest wybrana dwa razy.` };
  const tytul = titleField(fields);
  const kolumnaNazwy = map.find((m) => m.target.kind === "field" && m.target.field_id === tytul?.id);
  if (!tytul || !kolumnaNazwy) return { ...pusty, error: `Wskaż, która kolumna pliku to „${tytul?.name ?? "Nazwa"}”.` };

  const komorka = (i: number, kolumna: number) => (csv.rows[i][kolumna] ?? "").trim().toLowerCase();
  const nazwaPliku = (i: number) => komorka(i, kolumnaNazwy.column);
  const rodzicPliku = (i: number) => (kolumnaRodzica >= 0 ? komorka(i, kolumnaRodzica) : "");
  const glowneStrony = new Map([...topRows(rows)].reverse().map((r) => [rowTitle(r, fields).trim().toLowerCase(), r.id]));
  const numery = csv.rows.map((_, i) => i).filter((i) => csv.rows[i].some((k) => k.trim() !== ""));
  // Rodzic z pliku, a gdy go tam nie ma, wiersz z tabeli; bez obu wiersz zostaje główny
  const glownePliku = new Set(numery.filter((i) => !rodzicPliku(i)).map(nazwaPliku));
  const podwiersz = (i: number) => rodzicPliku(i) !== "" && (glownePliku.has(rodzicPliku(i)) || glowneStrony.has(rodzicPliku(i)));

  const order: ImportOrder["order"] = [];
  const duplicates: string[] = [];
  const gdzie = new Map<string, number | string>();
  for (const i of numery.filter((x) => !podwiersz(x))) {
    const n = nazwaPliku(i);
    const obecny = n ? glowneStrony.get(n) : undefined;
    if (obecny) duplicates.push(csv.rows[i][kolumnaNazwy.column].trim());
    const pominiety = skip && obecny;
    if (!pominiety) order.push({ i, parent: null });
    if (!gdzie.has(n)) gdzie.set(n, pominiety || i);
  }
  for (const i of numery.filter(podwiersz)) {
    const parent = gdzie.get(rodzicPliku(i)) ?? glowneStrony.get(rodzicPliku(i))!;
    if (skip && typeof parent === "string" && childrenOf(parent, rows).some((k) => sameText(rowTitle(k, fields), nazwaPliku(i)))) continue;
    order.push({ i, parent });
  }
  return { error: null, duplicates, map, order };
}

// Podgląd importu w oknie: błąd dopasowania, powtórzone nazwy, liczba wierszy, które dojdą, i ostrzeżenia (numer kolumny pliku → tekst). Nie nadaje id.
export function importPreview(
  csv: Csv,
  mapping: CsvMapping,
  fields: PageField[],
  rows: PageRow[],
  skip: boolean,
): { error: string | null; duplicates: string[]; count: number; warnings: Record<number, string> } {
  const { error, duplicates, map, order } = importOrder(csv, mapping, fields, rows, skip);
  const pliku = order.map((o) => csv.rows[o.i]);
  const wartosci = csvToValues(pliku, map, fields).rows;
  const warnings: Record<number, string> = {};
  for (const { column, target } of map) {
    if (target.kind !== "field") continue;
    const pelne = wartosci.filter((_, i) => (pliku[i][column] ?? "").trim() !== "");
    const zle = pelne.filter((w) => w[target.field_id] === null).length;
    if (zle) warnings[column] = `Nie pasuje do typu kolumny: ${zle} z ${pelne.length}. ${zle === 1 ? "To pole będzie puste." : "Te pola będą puste."}`;
  }
  return { error, duplicates, count: order.length, warnings };
}

// Co doda import (r. 25). skip = „Pomiń wiersze, które już są”.
// Każde wywołanie nadaje nowe id, więc do store.importRows daj plan policzony raz, przy kliknięciu.
export function importPlan(csv: Csv, mapping: CsvMapping, fields: PageField[], rows: PageRow[], skip: boolean): ImportPlan {
  const { error, duplicates, map, order } = importOrder(csv, mapping, fields, rows, skip);
  const tytul = titleField(fields);
  if (error || !tytul) return { error, duplicates: [], newFields: [], newOptions: {}, rows: [] };

  const przeczytane = csvToValues(csv.rows, map, fields);
  // Nowe kolumny dostają id już tutaj, więc wiersze od razu do nich pasują
  const newFields: PageField[] = [];
  const idKlucza: Record<string, string> = {};
  let pozycjaPola = Math.max(-1, ...fields.map((f) => f.position));
  for (const m of map) {
    if (m.target.kind !== "new") continue;
    const klucz = `new:${newFields.length}`;
    const { type } = m.target;
    idKlucza[klucz] = crypto.randomUUID();
    newFields.push({
      id: idKlucza[klucz],
      name: freeName(m.target.name.slice(0, 56), [...fields, ...newFields].map((f) => f.name)),
      type,
      config: isPill(type) ? { options: recolored(przeczytane.newOptions[klucz] ?? [], type, 0) } : {},
      position: ++pozycjaPola,
      isTitle: false,
    });
  }
  const newOptions: Record<string, FieldOption[]> = {};
  for (const f of fields) {
    const nowe = przeczytane.newOptions[f.id];
    if (nowe?.length) newOptions[f.id] = recolored(nowe, f.type, f.config.options?.length ?? 0);
  }

  const ids = new Map<number, string>();
  const od = rows.reduce((m, r) => Math.max(m, r.position), -1) + 1;
  const wynik = order.map(({ i, parent }, n): ImportPlan["rows"][number] => {
    const id = crypto.randomUUID();
    ids.set(i, id);
    const values: Record<string, CellValue> = {};
    for (const [k, v] of Object.entries(przeczytane.rows[i])) if (v !== null && v !== undefined) values[idKlucza[k] ?? k] = v as CellValue;
    values[tytul.id] ??= tytul.config.empty_label ?? "Bez nazwy";
    // Wiersz główny stoi w `order` przed swoimi podwierszami, więc ma już id
    return { id, parentId: typeof parent === "number" ? ids.get(parent)! : parent, position: od + n, values };
  });
  return { error: null, duplicates, newFields, newOptions, rows: wynik };
}
const recolored = (opcje: FieldOption[], type: FieldType, od: number): FieldOption[] =>
  opcje.map((o, i) => ({ ...o, color: optionColor(type === "status" ? "status" : "select", od + i) }));

// Pola i wiersze nowej strony z pliku CSV (r. 4)
export function pageFromCsv(csv: Csv): { fields: PageField[]; rows: ImportPlan["rows"] } {
  const kolumny = detectColumns(csv);
  const tytul: PageField = {
    id: crypto.randomUUID(),
    name: kolumny.find((k) => k.title)?.name ?? "Nazwa",
    type: "text",
    config: { empty_label: "Bez nazwy" },
    position: 0,
    isTitle: true,
  };
  const mapping: CsvMapping = kolumny.map((k, column) => ({
    column,
    target: k.title ? { kind: "field", field_id: tytul.id } : k.parent ? { kind: "skip" } : { kind: "new", name: k.name, type: k.type },
  }));
  const plan = importPlan(csv, mapping, [tytul], [], false);
  const nowe = kolumny.filter((k) => !k.title && !k.parent);
  return {
    fields: [tytul, ...plan.newFields.map((f, i) => (f.type === "number" ? { ...f, config: { number_format: nowe[i].format } } : f))],
    rows: plan.rows,
  };
}

// ---------- Filmy i seriale ----------

const rola = (fields: PageField[], role: NonNullable<FieldConfig["role"]>) => fields.find((f) => f.config.role === role);
const maRole = (row: PageRow, field: PageField | undefined, role: OptionRole) =>
  !!field?.config.options?.some((o) => o.role === role && o.id === row.values[field.id]);
// Serial, który oglądam (r. 18)
export const watching = (row: PageRow, fields: PageField[]): boolean => maRole(row, rola(fields, "kind"), "series") && maRole(row, rola(fields, "status"), "watching");

export type EpisodeChange = { values: Record<string, number>; toast: string };
// „+1 odcinek”; null = przycisku nie ma
export function nextEpisode(row: PageRow, fields: PageField[]): EpisodeChange | null {
  const odcinek = rola(fields, "episode");
  if (odcinek?.type !== "number" || !watching(row, fields)) return null;
  const n = (toNumber(row.values[odcinek.id]) ?? 0) + 1;
  const sezon = rola(fields, "season");
  return { values: { [odcinek.id]: n }, toast: `${rowTitle(row, fields)} · sezon ${(sezon && toNumber(row.values[sezon.id])) || 1}, odcinek ${n}` };
}
// „Koniec sezonu”; null = przycisku nie ma
export function endSeason(row: PageRow, fields: PageField[]): EpisodeChange | null {
  const odcinek = rola(fields, "episode");
  const sezon = rola(fields, "season");
  if (odcinek?.type !== "number" || sezon?.type !== "number" || !watching(row, fields)) return null;
  const s = (toNumber(row.values[sezon.id]) || 1) + 1;
  return { values: { [sezon.id]: s, [odcinek.id]: 1 }, toast: `${rowTitle(row, fields)} · koniec sezonu, teraz sezon ${s}, odcinek 1` };
}

// ---------- Karty i Tablica ----------

// id "" = wiersze bez opcji
export type BoardLane = { id: string; label: string; option: FieldOption | null; rows: PageRow[] };
// Kolumny Tablicy w kolejności opcji; na końcu „Bez statusu” albo „Bez wyboru”, gdy są takie wiersze (r. 27)
export function boardLanes(pole: PageField, tree: PageTree): BoardLane[] {
  const lanes: BoardLane[] = (pole.config.options ?? []).map((o) => ({ id: o.id, label: o.label, option: o, rows: [] }));
  const bez: BoardLane = { id: "", label: pole.type === "status" ? "Bez statusu" : "Bez wyboru", option: null, rows: [] };
  for (const { row } of tree.nodes) (lanes.find((l) => l.id === row.values[pole.id]) ?? bez).rows.push(row);
  return bez.rows.length ? [...lanes, bez] : lanes;
}

// Właściwość pod nazwą na Karcie, Liście i Tablicy: plakietka opcji albo sam tekst
export type RowProp = { id: string; text: string; option: FieldOption | null };
// Widoczne kolumny bez nazwy i bez pustych. `skip`: kolumna, po której grupuje Tablica.
export function rowProps(row: PageRow, fields: PageField[], settings: TableSettings, rows: PageRow[], skip?: string): RowProp[] {
  return visibleFields(fields, settings).flatMap((f): RowProp[] => {
    if (f.isTitle || f.id === skip) return [];
    const v = cellValue(row, f, rows);
    if (v === null || v === false || v === 0) return [];
    if (isPill(f.type)) {
      const option = f.config.options?.find((o) => o.id === v);
      return option ? [{ id: f.id, text: option.label, option }] : [];
    }
    const sama = isMoney(f) || numberFormat(f) === "percent";
    const text = f.type === "rating" ? "★".repeat(Number(v)) : f.type === "checkbox" ? `✓ ${f.name}` : f.type === "number" && !sama ? `${f.name} ${cellText(v, f)}` : cellText(v, f);
    return text ? [{ id: f.id, text, option: null }] : [];
  });
}

// Miesiąc widoku Kalendarz. `month` = „RRRR-MM”; tygodnie od poniedziałku, razem z dniami sąsiednich miesięcy.
export type CalendarDay = { iso: string; day: number; outside: boolean; weekend: boolean; rows: PageRow[] };
export function calendarDays(month: string, field: PageField, tree: PageTree): { days: CalendarDay[]; undated: number } {
  const wszystkie = tree.nodes.flatMap((n) => [n.row, ...n.children]).filter((r) => tree.matching?.has(r.id) ?? true);
  const wgDnia = new Map<string, PageRow[]>();
  let undated = 0;
  for (const r of wszystkie) {
    const v = normalizeValue(field, r.values[field.id]);
    if (typeof v !== "string") undated += 1;
    else wgDnia.set(v, [...(wgDnia.get(v) ?? []), r]);
  }
  const [y, m] = month.split("-").map(Number);
  const przed = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const ile = Math.ceil((przed + new Date(Date.UTC(y, m, 0)).getUTCDate()) / 7) * 7;
  const days = Array.from({ length: ile }, (_, i): CalendarDay => {
    const d = new Date(Date.UTC(y, m - 1, 1 - przed + i));
    const iso = d.toISOString().slice(0, 10);
    return { iso, day: d.getUTCDate(), outside: d.getUTCMonth() !== m - 1, weekend: i % 7 > 4, rows: wgDnia.get(iso) ?? [] };
  });
  return { days, undated };
}

// ---------- Napisy ----------

// „1 podwiersz”, „3 podwiersze”, „5 podwierszy”
export const childrenLabel = (n: number): string => `${n} ${{ one: "podwiersz", few: "podwiersze", many: "podwierszy" }[rowsForm(n)]}`;
