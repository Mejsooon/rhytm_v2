// Amounts in cents.
import type { IsoDate } from "@/components/controls/calendar-math";
import { parseCsv } from "@/features/pages/csv";
import { parseAmount, CURRENCY_SYMBOLS, type Tx } from "./model";

export const MAX_ROWS = 2000;
// As in the database (numeric(12,2)) and in schemas.ts
const MAX_CENTS = 999_999_999;

// Column indexes; -1 = not in the file (description only)
export type Columns = { date: number; description: number; amount: number };
export type Statement = { header: string[]; rows: string[][]; guess: Columns };
// amount is signed
export type ImportRow = { date: IsoDate; description: string; amount: number; key: string };
export type SkippedRow = { date: string; description: string; amount: string; reason: string };
export type ImportState = "new" | "duplicate" | "renewal" | "transfer" | "similar" | "upcoming";
export type KnownTx = {
  kind: Tx["kind"];
  date: IsoDate;
  amount: number;
  description: string;
  accountId: string;
  toAccountId: string | null;
  renewal: boolean;
  importKey: string | null;
  categoryId: string | null;
  deleted: boolean;
};

// Banks save files in UTF-8 or Windows-1250; text in Windows-1250 is not valid UTF-8
export function decodeStatement(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1250").decode(bytes);
  }
}

// The header is the first row with at least 3 fields, a date name and an amount name; the description above it drops
// out. null = no table recognized.
export function readStatement(text: string): Statement | null {
  const lines = text.split(/\r\n|\n|\r/);
  for (let i = 0; i < lines.length; i++) {
    // The separator is counted from the header alone, because the description above the table may have commas
    const names = parseCsv(lines[i]).header.map((n) => n.trim().toLowerCase());
    if (names.length < 3) continue;
    const firstMatch = (...patterns: RegExp[]) => patterns.map((pattern) => names.findIndex((n) => pattern.test(n))).find((n) => n >= 0) ?? -1;
    const guess = {
      // Revolut: declined and pending payments have no completion date, so they drop out on their own
      date: firstMatch(/completed date|data (zrealizowania|zakończenia)/, /data (operacji|transakcji)/, /\b(data|date)\b/),
      description: firstMatch(/opis|description/, /tytuł/, /kontrahent|odbiorc/),
      // The balance is never the amount; the amount in the account's currency goes before the one in the purchase
      // currency
      amount: firstMatch(/^(?!.*(saldo|balance)).*\bkwota\b.*rachunku/, /^(?!.*(saldo|balance)).*\b(kwota|amount)\b/),
    };
    if (guess.date < 0 || guess.amount < 0) continue;
    const { header, rows } = parseCsv(lines.slice(i).join("\n"));
    return { header, rows: rows.filter((row) => row.some((cell) => cell.trim() !== "")), guess };
  }
  return null;
}

// YYYY-MM-DD or DD.MM.YYYY (also with - and /), with or without a time; null = no such date or one before 2000
export function parseStatementDate(s: string): IsoDate | null {
  const t = s.trim().replace(/[ T]\d{1,2}:\d{2}.*$/, "");
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  const pl = /^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})$/.exec(t);
  if (!iso && !pl) return null;
  const date = iso ? t : `${pl?.[3]}-${pl?.[2].padStart(2, "0")}-${pl?.[1].padStart(2, "0")}`;
  const d = new Date(`${date}T00:00:00Z`);
  return date >= "2000-01-01" && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date ? date : null;
}

const collapseSpaces = (text: string) => text.trim().replace(/\s+/g, " ");

export const descriptionKey = (text: string) => collapseSpaces(text).toLowerCase();
// Original bank data: they identify a duplicate even when the transaction already has another description
export const rowKey = (date: IsoDate, amount: number, description: string) => `${date}|${amount}|${descriptionKey(description)}`;

// "−1 234,56", "-12,50 PLN", "1.234,56", "1,234.56", "12,50-", "(12,50)", "12,50 WN". null = unreadable: an unknown
// note or contradictory signs
function readAmount(text: string): { cents: number | null; currencies: string[] } {
  const m = /^(\D*?)(\d(?:[\d\s.,]*\d)?)(\D*)$/.exec(text);
  if (!m) return { cents: null, currencies: [] };
  const currencies: string[] = [];
  let [minus, plus, unknown] = [false, false, m[1].includes("(") !== m[3].includes(")")];
  for (const [token] of `${m[1]} ${m[3]}`.matchAll(/[+\-−–()]|[^\s+\-−–()]+/g)) {
    if (/^([\-−–()]|wn|dt)$/i.test(token)) minus = true;
    else if (/^(\+|ma|cr)$/i.test(token)) plus = true;
    else if (/^[a-z]{3}$/i.test(token) || Object.values(CURRENCY_SYMBOLS).includes(token.toLowerCase())) currencies.push(token);
    else unknown = true;
  }
  // Of two separators the first one splits thousands
  const digits = m[2].lastIndexOf(".") < m[2].lastIndexOf(",") ? m[2].replace(/\.(?=.*,)/g, "") : m[2].replace(/,(?=.*\.)/g, "");
  const cents = unknown || (minus && plus) ? null : parseAmount(digits);
  return { cents: cents !== null && minus ? 0 - cents : cents, currencies };
}

// currency is the symbol from the profile
export function toImportRows(s: Statement, columns: Columns, today: IsoDate, currency: string): { rows: ImportRow[]; skipped: SkippedRow[] } {
  // The currency usually stands right after the amount
  const currencyColumns = s.header.flatMap((n, i) => (/^#?(waluta|currency)\b/i.test(n.trim()) ? [i] : []));
  const currencyColumn = currencyColumns.find((i) => i > columns.amount) ?? currencyColumns[0] ?? -1;
  // Revolut: the fee apart from the amount, and the payment's state. In other banks' files "Stan" means something else,
  // such as the balance
  const feeColumn = s.header.findIndex((n) => /^(fee|opłata)$/i.test(n.trim()));
  const revolut = feeColumn >= 0 || s.header.some((n) => /^(started date|data rozpoczęcia)$/i.test(n.trim()));
  const stateColumn = revolut ? s.header.findIndex((n) => /^(state|stan)$/i.test(n.trim())) : -1;

  const rows: ImportRow[] = [];
  const skipped: SkippedRow[] = [];
  for (const row of s.rows) {
    const [dateText, text, amountText] = [columns.date, columns.description, columns.amount].map((i) => collapseSpaces(row[i] ?? ""));
    const date = parseStatementDate(dateText);
    const { cents: fileCents, currencies: inlineCurrencies } = readAmount(amountText);
    const feeText = collapseSpaces(row[feeColumn] ?? "");
    const fee = feeText === "" ? 0 : readAmount(feeText).cents;
    const cents = fileCents === null || fee === null ? null : fileCents - fee;
    const foreignCurrency = [(row[currencyColumn] ?? "").trim(), ...inlineCurrencies].find((x) => x !== "" && (CURRENCY_SYMBOLS[x.toUpperCase()] ?? x.toLowerCase()) !== currency);

    const reason =
      stateColumn >= 0 && !/^(completed|zakończono|zrealizowana)$/i.test((row[stateColumn] ?? "").trim()) ? "niezakończona"
      : dateText === "" ? "brak daty"
      : date === null ? "nieczytelna data"
      : date > today ? "data w przyszłości"
      : amountText === "" ? "brak kwoty"
      : fileCents !== null && fee === null ? "nieczytelna opłata"
      : cents === null || Math.abs(cents) > MAX_CENTS ? "nieczytelna kwota"
      : cents === 0 ? "kwota 0"
      : foreignCurrency !== undefined ? `inna waluta (${foreignCurrency})`
      : null;
    if (reason !== null || date === null || cents === null) {
      skipped.push({ date: dateText, description: text, amount: amountText, reason: reason ?? "" });
      continue;
    }
    // A transaction's description has up to 200 characters; an emoji cut in half drops out whole
    const description = text.slice(0, 200).replace(/[\uD800-\uDBFF]$/, "").trim() || "Bez opisu";
    rows.push({ date, description, amount: cents, key: rowKey(date, cents, description) });
  }
  return { rows, skipped };
}

// One known entry uses up one row, so two identical coffees from one day both go in. otherAccountId: the renewal's
// account when it differs, or the transfer's second account. similarTo: the description of the manual entry the row
// resembles. upcoming: renewals yet to be saved, renewalDate: the due date of the one the row is. categoryId: the
// category of the latest expense with the same description, null = "Inne" or income.
export function matchRows(
  rows: ImportRow[],
  known: KnownTx[],
  accountId: string,
  upcoming: { date: IsoDate; amount: number }[] = [],
): { state: ImportState; otherAccountId?: string; similarTo?: string; renewalDate?: IsoDate; categoryId: string | null }[] {
  // Duplicates: imported ones by bank data (deleted ones too), manual ones by date, amount and description
  const saved = new Map<string, KnownTx[]>();
  const manualEntries = new Set<KnownTx>();
  const categories = new Map<string, { date: IsoDate; categoryId: string }>();
  for (const k of known) {
    const manual = k.accountId === accountId && k.importKey === null && !k.renewal && !k.deleted && (k.kind === "expense" || k.kind === "income");
    if (k.importKey !== null ? k.accountId === accountId || k.toAccountId === accountId : manual) {
      const key = k.importKey ?? rowKey(k.date, k.kind === "expense" ? -k.amount : k.amount, k.description);
      const entries = saved.get(key) ?? [];
      // An imported entry is used up first, a manual one may still resemble another row
      if (manual) entries.push(k);
      else entries.unshift(k);
      saved.set(key, entries);
      if (manual) manualEntries.add(k);
    }
    if (k.kind === "expense" && k.categoryId !== null && !k.deleted) {
      for (const description of [descriptionKey(k.description), k.importKey?.split("|").slice(2).join("|")]) {
        if (description !== undefined && k.date > (categories.get(description)?.date ?? "")) categories.set(description, { date: k.date, categoryId: k.categoryId });
      }
    }
  }
  const result: ReturnType<typeof matchRows> = rows.map((r) => {
    const entry = saved.get(r.key)?.shift();
    if (entry) manualEntries.delete(entry);
    return {
      state: entry ? "duplicate" : "new",
      categoryId: r.amount < 0 ? (categories.get(descriptionKey(r.description))?.categoryId ?? null) : null,
    };
  });

  // The same amount, within 3 days, each entry uses up one nearest row. First renewals from any account and transfers
  // with this account on either side, then manual entries, and last the renewals that do not exist yet
  const candidates: { date: IsoDate; amount: number; priority: number; result: Omit<(typeof result)[number], "categoryId"> }[] = [];
  for (const k of known) {
    if (k.deleted || !(k.kind === "transfer" || (k.kind === "expense" && k.renewal))) continue;
    const amount = k.kind === "expense" || k.accountId === accountId ? -k.amount : k.toAccountId === accountId ? k.amount : null;
    // A transfer loaded from this account's statement already has its row
    if (amount === null || (k.importKey !== null && Number(k.importKey.split("|")[1]) === amount)) continue;
    const otherId = k.accountId === accountId ? k.toAccountId : k.accountId;
    candidates.push({ date: k.date, amount, priority: 0, result: { state: k.kind === "transfer" ? "transfer" : "renewal", ...(otherId !== null && { otherAccountId: otherId }) } });
  }
  for (const k of manualEntries) {
    candidates.push({ date: k.date, amount: k.kind === "expense" ? -k.amount : k.amount, priority: 1, result: { state: "similar", similarTo: k.description } });
  }
  for (const o of upcoming) candidates.push({ date: o.date, amount: -o.amount, priority: 2, result: { state: "upcoming", renewalDate: o.date } });

  const pairs = candidates.flatMap((s) =>
    rows.flatMap((r, i) => {
      if (r.amount !== s.amount || result[i].state !== "new") return [];
      const days = Math.abs(Date.parse(r.date) - Date.parse(s.date)) / 86_400_000;
      return days <= 3 ? [{ i, s, days }] : [];
    }),
  );
  const used = new Set<(typeof candidates)[number]>();
  for (const { i, s } of pairs.sort((a, b) => a.s.priority - b.s.priority || a.days - b.days)) {
    if (used.has(s) || result[i].state !== "new") continue;
    used.add(s);
    result[i] = { ...s.result, categoryId: result[i].categoryId };
  }
  return result;
}
