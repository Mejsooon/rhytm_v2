import {
  Calendar,
  CaseSensitive,
  CircleDot,
  Contrast,
  Hash,
  KeyRound,
  Link,
  SquareCheck,
  Star,
  type LucideIcon,
} from "lucide-react";

import { isSecretValue, type SecretValue } from "@/features/vault/crypto";

export type FieldType =
  | "text"
  | "number"
  | "checkbox"
  | "url"
  | "select"
  | "status"
  | "date"
  | "rating"
  | "secret"
  | "recurring"
  | "renewal";

export type Cycle = "month" | "year";

// The amount in zloty and the cycle it is paid in
export type RecurringValue = { amount: number; cycle: Cycle };

// A fixed role of options and columns from the films template (and "Dodano"): next episode and end of season rely on
// it, so renaming breaks nothing
export const OPTION_ROLES = ["series", "watching"] as const;
export type OptionRole = (typeof OPTION_ROLES)[number];
export const FIELD_ROLES = ["kind", "status", "season", "episode", "added"] as const;
export type FieldRole = (typeof FIELD_ROLES)[number];

export type FieldOption = { id: string; label: string; color: string; role?: OptionRole };

export const NUMBER_FORMATS = ["plain", "percent", "pln", "eur", "usd"] as const;
export type NumberFormat = (typeof NUMBER_FORMATS)[number];

export type FieldConfig = {
  options?: FieldOption[];
  number_format?: NumberFormat;
  // color is an index into NUMBER_COLORS (page-model)
  show?: "num" | "bar" | "ring";
  color?: number;
  // A full bar; missing = the largest in the column (percentages: 100)
  max?: number;
  // Below the column; missing = a sum for amounts, nothing for the rest
  sum?: "none" | "sum" | "avg";
  role?: FieldRole;
  show_in_calendar?: boolean;
  empty_label?: string;
  // A fixed column of the system Subscriptions page: its type cannot change and it cannot be deleted
  system?: boolean;
  // Id of the option a new row gets (select / Status)
  default_option?: string;
  // Recurring amount: the cycle of a new amount (a month by default)
  default_cycle?: Cycle;
  // Renewal date: the recurring amount field the row cycle comes from
  cycle_field_id?: string;
  // Renewal date: its own cycle when cycle_field_id is missing or wrong
  cycle?: Cycle;
  // Renewal date: the checkbox field that says the row is active; missing = always active
  active_field_id?: string;
  // Checkbox: a new row starts checked (set by the template)
  default_checked?: boolean;
};

export type PageField = {
  id: string;
  name: string;
  type: FieldType;
  config: FieldConfig;
  position: number;
  isTitle: boolean;
};

// Secret is a ciphertext {v, g, iv, ct}; the server and the table never see plain text
export type CellValue = string | number | boolean | SecretValue | RecurringValue | null;

// Icon is the lucide icon of the web designs; icon is the old sign kept for the phone
export const FIELD_TYPE_META: Record<
  FieldType,
  { icon: string; Icon: LucideIcon; label: string }
> = {
  text: { icon: "Aa", Icon: CaseSensitive, label: "Tekst" },
  number: { icon: "#", Icon: Hash, label: "Liczba" },
  checkbox: { icon: "✓", Icon: SquareCheck, label: "Checkbox" },
  url: { icon: "↗", Icon: Link, label: "URL" },
  select: { icon: "◉", Icon: CircleDot, label: "Select" },
  status: { icon: "◐", Icon: Contrast, label: "Status" },
  date: { icon: "▦", Icon: Calendar, label: "Data" },
  rating: { icon: "★", Icon: Star, label: "Ocena" },
  secret: { icon: "🔑", Icon: KeyRound, label: "Sekret" },
  recurring: { icon: "↻zł", Icon: Hash, label: "Kwota cykliczna" },
  renewal: { icon: "↻", Icon: Calendar, label: "Data odnowienia" },
};

export const PALETTE = [
  "#0070f3",
  "#15803d",
  "#7c3aed",
  "#c2410c",
  "#b91c1c",
  "#0e7490",
  "#a16207",
  "#525252",
];

// [background, text, dot]; the database stores the dot color
export const OPTION_TONES: readonly (readonly [string, string, string])[] = [
  ["#ecf5ee", "#2f5239", "#3f7350"],
  ["#fdf4d7", "#7a5a06", "#d4a20c"],
  ["#f4f4f5", "#52525b", "#a1a1aa"],
  ["#eef2fd", "#2643a8", "#2643a8"],
  ["#f4effb", "#5b3b8c", "#7c5cb8"],
  ["#fff1e8", "#9a3412", "#e07b39"],
  ["#e6f4f7", "#0e7490", "#0e7490"],
  ["#fdecec", "#b42318", "#dc2626"],
];

export function optionColor(type: "select" | "status", index: number): string {
  const tone = type === "status" ? (index < 3 ? index : [7, 3, 4, 5, 6][(index - 3) % 5]) : [3, 4, 5, 6, 0, 1][index % 6];
  return OPTION_TONES[tone][2];
}

function daysSinceEpoch(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const t = Date.UTC(year, month - 1, day);
  const d = new Date(t);
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return Math.round(t / 86_400_000);
}

function toNumber(s: string): number | null {
  const t = s.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function isRecurringValue(raw: unknown): raw is RecurringValue {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return false;
  const o = raw as Record<string, unknown>;
  return (
    typeof o.amount === "number" &&
    Number.isFinite(o.amount) &&
    (o.cycle === "month" || o.cycle === "year")
  );
}

export function formatMoney(n: number): string {
  // NaN and infinity are not amounts: show zero instead of "NaN,undefined"
  if (!Number.isFinite(n)) return "0,00";
  const [whole, fraction] = Math.abs(n).toFixed(2).split(".");
  const thousands = whole.replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  // A minus only when something other than zero remains after rounding to a cent (no "-0,00")
  const negative = n < 0 && (whole !== "0" || fraction !== "00");
  return `${negative ? "-" : ""}${thousands},${fraction}`;
}

// The k-th occurrence counted from the anchor (k ≥ 0), never from the previous one; the day is cut to the month length
export function addCycle(anchor: string, cycle: Cycle, k: number): string {
  if (daysSinceEpoch(anchor) === null) return anchor;
  const [y, m, d] = anchor.split("-").map(Number);
  const totalMonths = y * 12 + (m - 1) + k * (cycle === "month" ? 1 : 12);
  const year = Math.floor(totalMonths / 12);
  const month = totalMonths % 12;
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(d, daysInMonth);
  return `${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// The anchor when it is today or later, otherwise the nearest k ≥ 1 due today or later
export function nextRenewal(anchor: string, cycle: Cycle, today: string): string {
  if (daysSinceEpoch(anchor) === null || daysSinceEpoch(today) === null) return anchor;
  if (anchor >= today) return anchor;
  const step = cycle === "month" ? 1 : 12;
  const [anchorYear, anchorMonth] = anchor.split("-").map(Number);
  const [todayYear, todayMonth] = today.split("-").map(Number);
  // An estimate from the difference in months, then moved to the first date due today or later
  let k = Math.max(1, Math.floor((todayYear * 12 + todayMonth - (anchorYear * 12 + anchorMonth)) / step) - 1);
  // The estimate is at most two cycles early; without the limit the text comparison would not end past the year 9999
  for (const limit = k + 2; k < limit && addCycle(anchor, cycle, k) < today; ) k += 1;
  return addCycle(anchor, cycle, k);
}

export function renewalDates(anchor: string, cycle: Cycle, from: string, to: string): string[] {
  if (daysSinceEpoch(anchor) === null || anchor > to || from > to) return [];
  const step = cycle === "month" ? 1 : 12;
  const [anchorYear, anchorMonth] = anchor.split("-").map(Number);
  const [fromYear, fromMonth] = from.split("-").map(Number);
  let k = anchor < from ? Math.max(0, Math.floor((fromYear * 12 + fromMonth - (anchorYear * 12 + anchorMonth)) / step) - 1) : 0;
  const dates: string[] = [];
  for (let d = addCycle(anchor, cycle, k); d <= to && k < 10_000; d = addCycle(anchor, cycle, ++k)) {
    if (d >= from) dates.push(d);
  }
  return dates;
}

// The cycle of a row for a renewal date field: the value from cycle_field_id, then default_cycle of that field, then
// its own cycle. A reference to a missing field or to one that is not a recurring amount counts as no reference
export function rowCycle(
  renewal: PageField,
  fields: PageField[],
  values: Record<string, unknown>,
): Cycle {
  const id = renewal.config.cycle_field_id;
  const amountField = id ? fields.find((f) => f.id === id && f.type === "recurring") : undefined;
  if (amountField) {
    const v = normalizeValue(amountField, values[amountField.id]);
    return isRecurringValue(v) ? v.cycle : (amountField.config.default_cycle ?? "month");
  }
  return renewal.config.cycle ?? "month";
}

// active_field_id points to a checkbox and the value is true; no reference, or one to a field of another type, means
// always active
export function rowActive(
  renewal: PageField,
  fields: PageField[],
  values: Record<string, unknown>,
): boolean {
  const id = renewal.config.active_field_id;
  const field = id ? fields.find((f) => f.id === id && f.type === "checkbox") : undefined;
  return field ? values[field.id] === true : true;
}

// Returns a value of the right type or null and guesses nothing (checkbox only from a boolean)
export function normalizeValue(field: PageField, raw: unknown): CellValue {
  switch (field.type) {
    case "text":
    case "url": {
      if (typeof raw !== "string") return null;
      const t = raw.trim();
      return t === "" ? null : field.type === "url" ? t : raw;
    }
    case "number": {
      if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
      if (typeof raw === "string") return toNumber(raw);
      return null;
    }
    case "checkbox":
      return typeof raw === "boolean" ? raw : null;
    case "rating": {
      const n =
        typeof raw === "number" ? raw : typeof raw === "string" ? toNumber(raw) : null;
      return n !== null && Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
    }
    case "date":
    case "renewal":
      return typeof raw === "string" && daysSinceEpoch(raw) !== null ? raw : null;
    case "recurring": {
      // An {amount, cycle} object, or a bare number or text ("43,5") with the default cycle of the field
      let amount: number | null = null;
      let cycle: Cycle = field.config.default_cycle ?? "month";
      if (isRecurringValue(raw)) {
        amount = raw.amount;
        cycle = raw.cycle;
      } else if (typeof raw === "number") amount = Number.isFinite(raw) ? raw : null;
      else if (typeof raw === "string") amount = toNumber(raw);
      if (amount === null || amount < 0 || amount > 1_000_000_000) return null;
      return { amount: Math.round(amount * 100) / 100, cycle };
    }
    case "secret":
      // A new object with four keys only: nothing extra (such as plain text) reaches the database
      return isSecretValue(raw) ? { v: 1, g: raw.g, iv: raw.iv, ct: raw.ct } : null;
    case "select":
    case "status": {
      if (typeof raw !== "string") return null;
      const options = field.config.options ?? [];
      return options.some((o) => o.id === raw) ? raw : null;
    }
  }
}
