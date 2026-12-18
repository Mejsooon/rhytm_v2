// The start date has to belong to the series: for weekdays and custom it moves to the first day that does (for example
// Saturday → Monday)
import type { IsoDate } from "@/components/controls/calendar-math";
import type { Recurrence } from "./occurrences";
import { addDays, weekdayOf } from "./view-range";

export function normalizeSeriesStart(
  date: IsoDate,
  recurrence: Recurrence | null,
): IsoDate {
  if (recurrence === null) return date;
  if (recurrence.freq !== "weekdays" && recurrence.freq !== "custom") {
    return date;
  }

  // At most 7 days ahead are enough to hit a day of the series
  let day = date;
  for (let i = 0; i < 7; i++) {
    const weekday = weekdayOf(day);
    const matches =
      recurrence.freq === "weekdays"
        ? weekday <= 5
        : (recurrence.byWeekday ?? []).includes(weekday);
    if (matches) return day;
    day = addDays(day, 1);
  }
  return date; // custom without days; the zod validation does not let it through anyway
}
