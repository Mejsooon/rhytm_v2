import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, viewRange } from "@/features/calendar/view-range";
import { formatDuration, goalLabel } from "@/features/habits/text";
import { shortDay } from "@/features/sport/week-model";
import type { SourceKey } from "../sources";

export type Fact = { id: string; text: string };
export type SourceContext = { source: SourceKey; count: string; facts: Fact[] };

export const LETTERS: Record<SourceKey, string> = { calendar: "K", projects: "P", sport: "S", sleep: "N", habits: "H", money: "M", learn: "L", travel: "T", food: "F" };
// Without the dates the model takes the seven days from tomorrow for the next week
export function aheadLine(today: IsoDate, weekStart: "mon" | "sun"): string {
  const { from, to } = viewRange("tydzien", addDays(today, 7), weekStart);
  return `Jutro jest ${addDays(today, 1)}. Następny (przyszły) tydzień to dni od ${from} do ${to}.`;
}
const LIMIT = { facts: 24, chars: 4500 };
const skippedText = (n: number) => `Dalszych faktów nie ma tu dla długości: ${n}. Liczby podane wyżej są pełne.`;

const numbered = (letter: string, texts: string[]): Fact[] => texts.map((text, i) => ({ id: `${letter}${i + 1}`, text }));

// texts: summaries first, rows after, because the end is cut. The model has to know that something is missing.
export function sourceContext(source: SourceKey, count: string, texts: string[]): SourceContext {
  const all = texts.map((t) => t.replace(/\u00a0/g, " "));
  const fits = (list: string[]) => list.length <= LIMIT.facts && list.reduce((a, t) => a + t.length, 0) <= LIMIT.chars;
  let kept = all;
  for (let n = all.length - 1; n >= 0 && !fits(kept); n--) kept = [...all.slice(0, n), skippedText(all.length - n)];
  return { source, count, facts: numbered(LETTERS[source], kept) };
}

export const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

// Names and descriptions from a bank statement can hold an account number, which never leaves the app. Anything can stand
// between its digits, so the text is made one line first. A day before an hour is not such a number.
export const hideAccounts = (text: string) =>
  text.replace(/[[\]<>]/g, "").replace(/[\p{C}\p{Z}\s]+/gu, " ").replace(/(?!\d{4}-\d{2}-\d{2}\b)\d(?:[ \p{Pd}]?\d){9,}/gu, "…");

// Text typed by the user: one line, without the characters that mark facts and tags
export function clean(text: string, max = 80): string {
  const line = text.replace(/[[\]<>]/g, "").replace(/[\p{C}\p{Z}\s]+/gu, " ").trim();
  const letters = [...line];
  return (letters.length > max ? `${letters.slice(0, max - 1).join("")}…` : line) || "bez nazwy";
}

// One fact must not take the whole limit
export const listed = (items: string[], max: number, separator = ", ") =>
  items.length > max ? `${items.slice(0, max).join(separator)}${separator}oraz kolejne: ${items.length - max}` : items.join(separator);

// 425 → "7:05"
export const time = formatDuration;
// 1440 → "24:00", 1500 → "1:00" of the next day
export const endTime = (min: number) => time(min > 1440 ? min % 1440 : min);
// 425 → "7:05 h", 480 → "8 h"
export const hours = (min: number) => goalLabel(Math.round(min));
export const percent = (part: number, all: number) => Math.round((part / all) * 100);
// "17 z 21 (81%)"
export const share = (part: number, all: number) => `${part} z ${all} (${percent(part, all)}%)`;
// "1.11"
export const day = (date: IsoDate) => shortDay(date).split(" ")[1];
// "dziś (wt. 17.11)", "czw. 19.11"
export const namedDay = (date: IsoDate, today: IsoDate) => (date === today ? `dziś (${shortDay(date)})` : date === addDays(today, 1) ? `jutro (${shortDay(date)})` : shortDay(date));
// Partial blocks count as done, as on Today
export const WITH_PARTIAL = "(razem z częściowymi)";
export const PERIOD_DAYS = 14;
