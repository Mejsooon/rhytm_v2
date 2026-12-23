// Plain YYYY-MM-DD strings, with day arithmetic on UTC Dates (no time zones, so no DST shifts). The view names are
// address values (`?widok=`).
import {
  buildMonthGrid,
  type IsoDate,
} from "@/components/controls/calendar-math";

export type CalendarView = "dzien" | "tydzien" | "miesiac";

// The days the app works with. Dates are compared as text, so a day loop that passes the year 9999 would not end
// ("10000-01-01" < "9999-12-31"); loops over days from the database or a request stay inside this window.
export const FIRST_DAY: IsoDate = "2000-01-01";
export const LAST_DAY: IsoDate = "2099-12-31";
export const clampDay = (date: IsoDate): IsoDate => (date < FIRST_DAY ? FIRST_DAY : date > LAST_DAY ? LAST_DAY : date);

const twoDigits = (n: number) => String(n).padStart(2, "0");

export function addDays(date: IsoDate, n: number): IsoDate {
  const [y, m, d] = date.split("-").map(Number);
  const result = new Date(Date.UTC(y, m - 1, d + n));
  return `${result.getUTCFullYear()}-${twoDigits(result.getUTCMonth() + 1)}-${twoDigits(result.getUTCDate())}`;
}

// 1 = Monday … 7 = Sunday
export function weekdayOf(date: IsoDate): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7;
}

export function viewRange(
  view: CalendarView,
  date: IsoDate,
  weekStart: "mon" | "sun",
): { from: IsoDate; to: IsoDate; days: IsoDate[] } {
  if (view === "dzien") {
    return { from: date, to: date, days: [date] };
  }

  if (view === "tydzien") {
    const weekday = weekdayOf(date); // 1 = Mon … 7 = Sun
    const daysBack = weekStart === "mon" ? weekday - 1 : weekday % 7;
    const from = addDays(date, -daysBack);
    const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
    return { from, to: days[6], days };
  }

  const [y, m] = date.split("-").map(Number);
  const days = buildMonthGrid(y, m - 1, weekStart).map((c) => c.date);
  return { from: days[0], to: days[days.length - 1], days };
}

// Anything invalid in the address (`?widok=...&data=...`) becomes a safe value
export function parseCalendarParams(
  sp: { widok?: string; data?: string },
  today: IsoDate,
): { view: CalendarView; date: IsoDate } {
  const view: CalendarView =
    sp.widok === "dzien" || sp.widok === "tydzien" || sp.widok === "miesiac"
      ? sp.widok
      : "tydzien";

  let date = today;
  if (sp.data && /^\d{4}-\d{2}-\d{2}$/.test(sp.data)) {
    const [y, m, d] = sp.data.split("-").map(Number);
    const parsed = new Date(Date.UTC(y, m - 1, d));
    // Date.UTC turns 2026-02-30 into March, so compare with the input
    if (
      parsed.getUTCFullYear() === y &&
      parsed.getUTCMonth() === m - 1 &&
      parsed.getUTCDate() === d &&
      clampDay(sp.data) === sp.data
    ) {
      date = sp.data;
    }
  }
  return { view, date };
}

// The day of the month is limited to the length of the new month
export function shiftDate(
  view: CalendarView,
  date: IsoDate,
  dir: -1 | 1,
): IsoDate {
  if (view === "dzien") return addDays(date, dir);
  if (view === "tydzien") return addDays(date, 7 * dir);

  const [y, m, d] = date.split("-").map(Number);
  const newMonthLength = new Date(Date.UTC(y, m - 1 + dir + 1, 0)).getUTCDate();
  const moved = new Date(Date.UTC(y, m - 1 + dir, Math.min(d, newMonthLength)));
  return `${moved.getUTCFullYear()}-${twoDigits(moved.getUTCMonth() + 1)}-${twoDigits(moved.getUTCDate())}`;
}

// ISO 8601 (the week with the first Thursday of the year is week 1)
export function isoWeekNumber(date: IsoDate): number {
  const [y, m, d] = date.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  const weekday = day.getUTCDay() || 7; // Mon = 1 … Sun = 7
  day.setUTCDate(day.getUTCDate() + 4 - weekday); // the Thursday of this week
  const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
  return Math.ceil(((day.getTime() - yearStart) / 86400000 + 1) / 7);
}
