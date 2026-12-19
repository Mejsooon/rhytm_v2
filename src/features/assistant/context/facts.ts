import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { formatDuration, goalLabel } from "@/features/habits/text";
import { shortDay } from "@/features/sport/week-model";
import { sourceLabel, type SourceKey } from "../sources";

export type Fact = { id: string; text: string };
export type SourceContext = { source: SourceKey; label: string; count: string; facts: Fact[] };

// maxChars: the share of one source in the whole context, when it is below the limit of the source
export type Budget = { deep: boolean; maxChars?: number };

const LETTERS: Record<SourceKey, string> = { calendar: "K", projects: "P", sport: "S", sleep: "N", habits: "H", money: "M", learn: "L", travel: "T", food: "F" };
const LIMITS = { normal: { facts: 24, chars: 4500 }, deep: { facts: 40, chars: 7000 } };
const skippedText = (n: number) => `Dalszych faktów nie ma tu dla długości: ${n}. Liczby podane wyżej są pełne.`;

export const numbered = (letter: string, texts: string[]): Fact[] => texts.map((text, i) => ({ id: `${letter}${i + 1}`, text }));

// texts: summaries first, rows after, because the end is cut. The model has to know that something is missing.
export function sourceContext(source: SourceKey, { today, deep, maxChars = Infinity }: Budget & { today: IsoDate }, count: string, texts: string[]): SourceContext {
  const limit = LIMITS[deep ? "deep" : "normal"];
  const all = texts.map((t) => t.replace(/\u00a0/g, " "));
  const fits = (list: string[]) => list.length <= limit.facts && list.reduce((a, t) => a + t.length, 0) <= Math.min(limit.chars, maxChars);
  let kept = all;
  for (let n = all.length - 1; n >= 0 && !fits(kept); n--) kept = [...all.slice(0, n), skippedText(all.length - n)];
  return { source, label: sourceLabel(source, today, deep), count, facts: numbered(LETTERS[source], kept) };
}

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
export const periodDays = (deep: boolean) => (deep ? 30 : 14);
