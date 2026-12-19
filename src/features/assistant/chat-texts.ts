import type { IsoDate } from "@/components/controls/calendar-math";
import { WEEKDAYS } from "@/features/calendar/pl";
import { weekdayOf } from "@/features/calendar/view-range";
import { localClock } from "@/features/travel/model";
import { formatClockTime } from "@/lib/time/timezones";
import type { ChatClock } from "./conversation-groups";
import { SOURCES, type SourceKey } from "./sources";

const ON_DAY = ["", "w poniedziałek", "we wtorek", "w środę", "w czwartek", "w piątek", "w sobotę", "w niedzielę"];
const FROM_DAY = ["", "poniedziałku", "wtorku", "środy", "czwartku", "piątku", "soboty", "niedzieli"];
const dayMonth = (date: IsoDate) => `${Number(date.slice(8, 10))}.${date.slice(5, 7)}`;

// "we wtorek 1.12"
export const onDay = (date: IsoDate) => `${ON_DAY[weekdayOf(date)]} ${dayMonth(date)}`;
// "od wtorku 1.12"
export const fromDay = (date: IsoDate) => `od ${FROM_DAY[weekdayOf(date)]} ${dayMonth(date)}`;

export const localDate = (createdAt: string, timezone: string) => localClock(timezone, new Date(createdAt)).today;

// "Dziś, 16:20" or "Piątek 13.11, 21:30"
export function dayTitle(createdAt: string, { timezone, today, clock }: ChatClock): string {
  const { today: date, nowMin } = localClock(timezone, new Date(createdAt));
  const year = date.slice(0, 4) === today.slice(0, 4) ? "" : `.${date.slice(0, 4)}`;
  return `${date >= today ? "Dziś" : `${WEEKDAYS[weekdayOf(date)]} ${dayMonth(date)}${year}`}, ${formatClockTime(Math.floor(nowMin / 60), nowMin % 60, clock)}`;
}

// sources: the pinned ones; the others are picked on the server
export function readingText(sources: readonly SourceKey[], deep: boolean, canPick: boolean): string {
  if (deep) return "Porównuję dane z całego miesiąca…";
  if (sources.length === 0 && canPick) return "Dobieram dane…";
  const names = sources.map((key) => (key === "learn" ? "Naukę" : SOURCES[key].short));
  const last = names.pop() ?? "rozmowę";
  return `Czytam ${names.length ? `${names.join(", ")} i ` : ""}${last}…`;
}
