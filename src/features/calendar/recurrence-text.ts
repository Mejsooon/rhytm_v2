// Sentences taken word for word from the BlockDialog.dc.html and Calendar.dc.html mockups
import {
  formatDatePl,
  type IsoDate,
} from "@/components/controls/calendar-math";
import type { Recurrence } from "./occurrences";
import { weekdayOf } from "./view-range";

const TASKS_NOTE = "Każde powtórzenie ma własną, pustą listę zadań.";

// The form after "w/we" (index 1 = Mon … 7 = Sun)
const ON_WEEKDAY = [
  "",
  "w poniedziałki",
  "we wtorki",
  "w środy",
  "w czwartki",
  "w piątki",
  "w soboty",
  "w niedziele",
];
const WEEKDAYS_SHORT = ["", "pn", "wt", "śr", "cz", "pt", "sb", "nd"];

export function describeRecurrence(
  r: Recurrence | null,
  start: IsoDate,
): string {
  if (!r) return `Jednorazowy blok. ${TASKS_NOTE}`;

  const untilText = r.until ? `do ${formatDatePl(r.until)}` : "bez końca";

  if (r.freq === "daily") return `Każdego dnia, ${untilText}. ${TASKS_NOTE}`;
  if (r.freq === "weekdays") return `Pon–pt, ${untilText}. ${TASKS_NOTE}`;

  if (r.freq === "weekly") {
    return `Co tydzień ${ON_WEEKDAY[weekdayOf(start)]}, ${untilText}. ${TASKS_NOTE}`;
  }

  if (r.freq !== "custom") return `Jednorazowy blok. ${TASKS_NOTE}`;

  // The mockup has no sentence for custom days, so they are listed
  const weekdays = [...(r.byWeekday ?? [])]
    .filter((n) => n >= 1 && n <= 7)
    .sort((a, b) => a - b)
    .map((n) => WEEKDAYS_SHORT[n])
    .join(", ");
  // No days picked: no list, to avoid "w dni: ,"
  if (weekdays === "") return `Co tydzień, ${untilText}. ${TASKS_NOTE}`;
  return `Co tydzień w dni: ${weekdays}, ${untilText}. ${TASKS_NOTE}`;
}

export function repeatsText(r: Recurrence): string {
  if (r.freq === "daily") return "codziennie";
  if (r.freq === "weekdays") return "w dni robocze";
  if (r.freq === "weekly") return "co tydzień";
  return "w wybrane dni";
}

export function recurrenceBadge(r: Recurrence): string {
  if (r.freq === "daily") return "↻ codziennie";
  if (r.freq === "weekdays") return "↻ dni robocze";
  if (r.freq === "weekly") return "↻ co tydzień";
  return "↻ własne";
}
