// What is chosen on the card "Uzupełnij" before it is saved, for the web and the phone
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { sleepMinutes } from "@/features/habits/sleep";
import { hhmm, parseHour } from "@/features/sport/model";
import { shortDay } from "@/features/sport/week-model";
import type { BlockDecision, FilledRow, GapKind } from "./fill";
import type { SourceKey } from "../sources";

// The icon and the colour
export const GAP_SOURCES: Record<GapKind, SourceKey> = { due: "projects", blocks: "calendar", habits: "habits", nights: "sleep" };

export type Night = { sleptAt: string; wokeAt: string };
// By the row; hours as they were typed
export type Draft = Record<number, string | true | Night>;

export const NO_NIGHT: Night = { sleptAt: "", wokeAt: "" };
export const DECISION_LABELS: [BlockDecision, string][] = [["done", "Zrobione"], ["partial", "Częściowo"], ["missed", "Niezrobione"]];

// null = not complete yet
export function nightOf({ sleptAt, wokeAt }: Night) {
  const [slept, woke] = [parseHour(sleptAt), parseHour(wokeAt)];
  if (slept === null || woke === null || slept === woke) return null;
  const night = { sleptAt: hhmm(slept), wokeAt: hhmm(woke) };
  return { ...night, minutes: sleepMinutes(night.sleptAt, night.wokeAt)! };
}

// values: what "Zapisz" sends; isBroken: a night with only a part of its hours, which must not be dropped silently
export function readDraft(draft: Draft): { values: FilledRow[]; isBroken: boolean } {
  const rows = Object.entries(draft).map(([row, value]) => ({ row: Number(row), value: typeof value === "object" ? nightOf(value) : value }));
  return {
    isBroken: rows.some((r) => r.value === null),
    values: rows.flatMap(({ row, value }): FilledRow[] => (value === null ? [] : [{ row, value: typeof value === "object" ? { sleptAt: value.sleptAt, wokeAt: value.wokeAt } : (value as BlockDecision) }])),
  };
}

export function withValue(draft: Draft, row: number, value: Draft[number] | null): Draft {
  const next = { ...draft };
  if (value === null) delete next[row];
  else next[row] = value;
  return next;
}

export const fillDay = (date: IsoDate, today: IsoDate) => (date === today ? "dziś" : date === addDays(today, -1) ? "wczoraj" : shortDay(date));
// A card can be older than today
export const firstDay = (min: IsoDate | undefined, today: IsoDate) => (min && min > today ? min : today);
