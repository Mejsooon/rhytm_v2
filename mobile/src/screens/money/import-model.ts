import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { dayMonth, formatAmount, formatMoney, type MoneyData } from "@/features/money/model";
import { type Columns, decodeStatement, type ImportRow, type KnownTx, matchRows, MAX_ROWS, parseStatementDate, readStatement, type SkippedRow, type Statement, toImportRows } from "@/features/money/statement";
import { renewalsBetween, subscriptionFields } from "@/features/money/subscriptions";
import { CSV_MAX_BYTES, type CsvMapping, csvToValues, parseCsv, parseNumber, suggestMapping } from "@/features/pages/csv";
import { rowsLabel } from "@/features/pages/rows-label";
import { plPlural } from "@/features/sport/model";

import type { PickedFile } from "~/utils/pick-file";

import { signed } from "./model";
import { otherId } from "./setup-model";

export { rowsLabel };

// ---- A bank statement

type Match = ReturnType<typeof matchRows>[number];
// "cat:<id>" is an expense and "account:<id>" a transfer
type Target = string;
const INCOME = "income";
const OTHER_INCOME = "other";
export type RowPick = { isOn: boolean; target: Target };
export type StatementDraft = {
  step: 1 | 2 | 3;
  error: string;
  file: { name: string; statement: Statement } | null;
  columns: Columns;
  accountId: string;
  // The day the sheet was opened: midnight must not move the rows under the marks
  today: IsoDate;
  matches: Match[];
  picks: RowPick[];
  // One per preview: the same save sent twice adds nothing twice
  importId: string;
};
export const statementDraft = (d: MoneyData): StatementDraft => ({ step: 1, error: "", file: null, columns: { date: -1, description: -1, amount: -1 }, accountId: d.defaultAccountId, today: d.today, matches: [], picks: [], importId: "" });

const readFile = async (file: PickedFile): Promise<string | null> => (file.size > CSV_MAX_BYTES ? null : decodeStatement(await file.read()));
const TOO_BIG = "Plik jest większy niż 1 MB.";

export async function loadStatement(file: PickedFile): Promise<Partial<StatementDraft>> {
  const text = await readFile(file);
  if (text === null) return { error: TOO_BIG };
  const statement = readStatement(text);
  if (!statement) return { error: "Potrzebny jest wiersz nagłówka z datą i jedną kolumną kwoty. Układ plików tego banku może nie być obsługiwany." };
  if (statement.rows.length === 0) return { error: "W pliku nie ma żadnych transakcji." };
  if (statement.rows.length > MAX_ROWS) return { error: "Plik ma więcej niż 2 000 wierszy. Pobierz wyciąg za krótszy okres." };
  return { step: 2, error: "", file: { name: file.name, statement }, columns: statement.guess };
}

export type ReadStatement = { rows: ImportRow[]; skipped: SkippedRow[] };
export const readRows = ({ file, columns, today }: Pick<StatementDraft, "file" | "columns" | "today">, currency: string): ReadStatement => (file ? toImportRows(file.statement, columns, today, currency) : { rows: [], skipped: [] });

// Without the empty columns at the end: some banks close each row with a semicolon
export const columnOptions = ({ header, rows }: Statement) =>
  header.flatMap((text, i) => {
    const name = text.trim().replace(/^#/, "");
    return name !== "" || rows.some((row) => (row[i] ?? "").trim() !== "") ? [{ value: i, label: name || `Kolumna ${i + 1}` }] : [];
  });

export type SampleRow = { title: string; date: string; amount: string };
// The first rows as they will be saved, or what stands in the chosen columns when none of them can be
export function sampleOf({ rows }: ReadStatement, statement: Statement, { date, description, amount }: Columns): SampleRow[] {
  if (rows.length > 0) return rows.slice(0, 3).map((row) => ({ title: row.description, date: `${dayMonth(row.date)}.${row.date.slice(0, 4)}`, amount: formatAmount(row.amount) }));
  const cell = (row: string[], i: number) => (row[i] ?? "").trim() || "brak";
  return statement.rows.slice(0, 3).map((row) => ({ title: cell(row, description), date: cell(row, date), amount: cell(row, amount) }));
}
export const noRowsText = ({ skipped }: ReadStatement) => `Żaden wiersz nie pasuje (${[...new Set(skipped.map(({ reason }) => reason))].slice(0, 3).join(", ")}). Wybierz inne kolumny albo plik.`;
export const skippedText = ({ skipped }: ReadStatement) => (skipped.length === 0 ? null : `${plPlural(skipped.length, "wiersz odpadnie", "wiersze odpadną", "wierszy odpadnie")}. Powody zobaczysz w podglądzie.`);

export function rangeOf(rows: ImportRow[]): [IsoDate, IsoDate] {
  const days = rows.map(({ date }) => date).sort();
  return [days[0], days[days.length - 1]];
}

export function preview(rows: ImportRow[], known: KnownTx[], { accountId, today }: StatementDraft, d: MoneyData): { matches: Match[]; picks: RowPick[] } {
  // A row is from today at the latest, and a match is looked for within 3 days of it
  const upcoming = renewalsBetween(d.subs.subs, addDays(today, 1), addDays(today, 3)).map(({ date, sub }) => ({ date, amount: sub.price ?? 0 }));
  const matches = matchRows(rows, known, accountId, upcoming);
  return {
    matches,
    picks: matches.map(({ state, categoryId }, i) => ({
      isOn: state === "new",
      target: rows[i].amount > 0 ? INCOME : `cat:${d.categories.some(({ id }) => id === categoryId) ? categoryId : otherId(d)}`,
    })),
  };
}

export function targetOptions(isIncome: boolean, accountId: string, d: MoneyData): { value: Target; label: string }[] {
  const own = isIncome
    ? [
        { value: INCOME, label: "Przychód" },
        { value: OTHER_INCOME, label: "Inne" },
      ]
    : d.categories.map(({ id, name }) => ({ value: `cat:${id}`, label: name }));
  const transfers = d.accounts.filter(({ id, archived }) => !archived && id !== accountId).map(({ id, name }) => ({ value: `account:${id}`, label: `Przelew ${isIncome ? "←" : "→"} ${name}` }));
  return [...own, ...transfers];
}

const shortDay = (date: IsoDate, today: IsoDate) => `${dayMonth(date)}${date.slice(0, 4) === today.slice(0, 4) ? "" : `.${date.slice(0, 4)}`}`;

export function rowText(row: ImportRow, { state, otherAccountId, similarTo, renewalDate }: Match, d: MoneyData, today: IsoDate): { day: string; reason: string | null; value: string } {
  const account = d.accounts.find(({ id }) => id === otherAccountId)?.name;
  const reasons: Record<Match["state"], string | null> = {
    new: null,
    duplicate: "już zapisana wcześniej",
    renewal: `już jest jako odnowienie${account ? ` z konta „${account}”` : ""}`,
    transfer: `już jest jako przelew${account ? ` ${row.amount < 0 ? "na" : "z"} „${account}”` : ""}`,
    similar: similarTo ? `podobna do wpisu „${similarTo}”` : "podobna do wpisu bez opisu",
    upcoming: `zapisze się jako odnowienie${renewalDate ? ` ${dayMonth(renewalDate)}` : ""}`,
  };
  return { day: shortDay(row.date, today), reason: reasons[state], value: signed(row.amount, d.currency) };
}

export const skippedRowText = ({ date, description, amount, reason }: SkippedRow, today: IsoDate, currency: string) => {
  const day = parseStatementDate(date);
  const number = parseNumber(amount.replace("−", "-"));
  // "inna waluta (CZK)"
  const foreign = /\((\w+)\)$/.exec(reason)?.[1];
  return { title: description || "Bez opisu", detail: [day ? shortDay(day, today) : date, reason].filter(Boolean).join(", "), value: number === null ? amount : formatMoney(Math.round(number * 100), foreign ?? currency) };
};

export function summary(rows: ImportRow[], { picks, accountId }: StatementDraft, d: MoneyData): { on: number; lines: { label: string; value: string }[] } {
  const chosen = rows.filter((_, i) => picks[i]?.isOn);
  const account = d.accounts.find(({ id }) => id === accountId);
  const start = account?.startDate ?? null;
  // Rows up to the day the balance starts from are already in it
  const balance = !account || start === null || account.balanceToday === null ? null : chosen.reduce((sum, { date, amount }) => (date > start ? sum + amount : sum), account.balanceToday);
  return {
    on: chosen.length,
    lines: [
      { label: "Zaznaczone", value: `${chosen.length} z ${rows.length}` },
      { label: "Suma zaznaczonych", value: signed(chosen.reduce((sum, { amount }) => sum + amount, 0), d.currency) },
      { label: "Saldo po imporcie", value: balance === null ? "bez salda" : formatMoney(balance, d.currency) },
    ],
  };
}

export const chosenRows = (rows: ImportRow[], picks: RowPick[]) =>
  rows.flatMap((row, i) => {
    const { isOn, target } = picks[i];
    if (!isOn) return [];
    const idAfter = (kind: string) => (target.startsWith(kind) ? target.slice(kind.length) : null);
    return [{ ...row, categoryId: idAfter("cat:"), transferAccountId: idAfter("account:"), incomeOther: target === OTHER_INCOME }];
  });
export const savedText = (n: number) => plPlural(n, "transakcję", "transakcje", "transakcji");
export type ChosenRow = ReturnType<typeof chosenRows>[number];

// ---- Subscriptions

export type SubsDraft = {
  step: 1 | 2 | 3;
  error: string;
  file: { name: string; header: string[]; rows: string[][] } | null;
  mapping: CsvMapping;
  skipsKnown: boolean;
  done: { rowIds: string[]; options: Record<string, string[]>; count: number; skipped: number; unused: string[] } | null;
};
export const SUBS_DRAFT: SubsDraft = { step: 1, error: "", file: null, mapping: [], skipsKnown: true, done: null };
const MAX_SUBS = 5000;

export async function loadSubsFile(file: PickedFile, d: MoneyData): Promise<Partial<SubsDraft>> {
  const text = await readFile(file);
  if (text === null) return { error: TOO_BIG };
  const { header, rows } = parseCsv(text);
  if (rows.length === 0) return { error: "Plik nie ma wierszy z danymi." };
  if (rows.length > MAX_SUBS) return { error: "Plik ma więcej niż 5 000 wierszy." };
  const mapping = suggestMapping(header, d.subs.fields).map(({ column, target }) => ({ column, target: target.kind === "new" ? { kind: "skip" as const } : target }));
  return { step: 2, error: "", file: { name: file.name, header, rows }, mapping };
}

export const SKIP = "";
export function fieldOptions(d: MoneyData): { value: string; label: string }[] {
  const { titleField, amountField, renewalField, categoryField, activeField } = subscriptionFields(d.subs.fields);
  const known = new Map([
    [titleField?.id, "Nazwa"],
    [amountField?.id, "Kwota i okres"],
    [renewalField?.id, "Odnowienie"],
    [categoryField?.id, "Rodzaj"],
    [activeField?.id, "Aktywna"],
  ]);
  // Columns the user added to the table keep their own names and stand after these
  const place = (id: string) => (known.has(id) ? [...known.keys()].indexOf(id) : known.size);
  return [
    ...d.subs.fields
      .filter(({ type }) => type !== "secret")
      .sort((a, b) => place(a.id) - place(b.id))
      .map(({ id, name }) => ({ value: id, label: known.get(id) ?? name })),
    { value: SKIP, label: "Nie importuj" },
  ];
}
const fieldOf = ({ target }: CsvMapping[number]) => (target.kind === "field" ? target.field_id : SKIP);

export const columnName = (header: string[], i: number) => header[i]?.trim() || `Kolumna ${i + 1}`;
export const columnsOf = ({ file, mapping }: SubsDraft) =>
  mapping.map((one) => {
    const example = file?.rows.map((row) => (row[one.column] ?? "").trim()).find((text) => text !== "");
    return { column: one.column, name: columnName(file?.header ?? [], one.column), example: example ? `np. ${example}` : "pusta", field: fieldOf(one) };
  });

// A field reads one column, so another one that had it is left out
export const mapColumn = (mapping: CsvMapping, column: number, field: string): CsvMapping =>
  mapping.map((one) => {
    if (one.column === column) return { column, target: field === SKIP ? { kind: "skip" } : { kind: "field", field_id: field } };
    return field !== SKIP && fieldOf(one) === field ? { column: one.column, target: { kind: "skip" } } : one;
  });

export function readSubs({ file, mapping, skipsKnown }: Pick<SubsDraft, "file" | "mapping" | "skipsKnown">, d: MoneyData, newId: () => string) {
  const title = subscriptionFields(d.subs.fields).titleField?.id;
  const hasName = title !== undefined && mapping.some((one) => fieldOf(one) === title);
  const { rows, newOptions } = csvToValues(file?.rows ?? [], mapping, d.subs.fields, newId);
  const key = (name: string) => name.trim().toLowerCase();
  const names = new Set(d.subs.subs.map(({ name }) => key(name)));
  const isKnown = (row: Record<string, unknown>) => hasName && typeof row[title] === "string" && names.has(key(row[title]));
  const fresh = rows.filter((row) => !isKnown(row));
  const toSave = skipsKnown ? fresh : rows;
  const known = rows.length - fresh.length;
  return {
    hasName,
    toSave,
    newOptions,
    skipped: rows.length - toSave.length,
    note: !hasName ? "wybierz najpierw kolumnę z nazwą" : skipsKnown ? `już są: ${known}` : "powtórki dodadzą się drugi raz",
    unused: mapping.filter((one) => fieldOf(one) === SKIP).map(({ column }) => columnName(file?.header ?? [], column)),
  };
}
export type ReadSubs = ReturnType<typeof readSubs>;

export const columnsLabel = (n: number) => plPlural(n, "kolumna", "kolumny", "kolumn");
export const doneText = ({ skipped, unused }: { skipped: number; unused: string[] }) =>
  [skipped > 0 && `${plPlural(skipped, "pominięty jako duplikat", "pominięte jako duplikaty", "pominiętych jako duplikaty")}.`, unused.length > 0 && `Nie zaimportowano: ${unused.map((name) => `„${name}”`).join(", ")}.`].filter(Boolean).join(" ");
