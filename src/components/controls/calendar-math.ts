// Plain-number calendar: no `Date` in the browser's time zone, Date.UTC only for weekdays.

export type IsoDate = string; // 'YYYY-MM-DD'

export const MONTHS = [
  "styczeń",
  "luty",
  "marzec",
  "kwiecień",
  "maj",
  "czerwiec",
  "lipiec",
  "sierpień",
  "wrzesień",
  "październik",
  "listopad",
  "grudzień",
];

const twoDigits = (n: number) => String(n).padStart(2, "0");

// Always 42 cells (6 weeks); days of the neighboring months have inMonth = false
export function buildMonthGrid(
  year: number,
  month0: number,
  weekStart: "mon" | "sun",
): { date: IsoDate; inMonth: boolean }[] {
  // 0 = Sunday
  const weekday = new Date(Date.UTC(year, month0, 1)).getUTCDay();
  const offset =
    weekStart === "mon" ? (weekday + 6) % 7 : weekday;

  const cells: { date: IsoDate; inMonth: boolean }[] = [];
  for (let i = 0; i < 42; i++) {
    // Date.UTC normalizes days out of range, negative ones too
    const d = new Date(Date.UTC(year, month0, 1 - offset + i));
    cells.push({
      date: `${d.getUTCFullYear()}-${twoDigits(d.getUTCMonth() + 1)}-${twoDigits(d.getUTCDate())}`,
      inMonth: d.getUTCMonth() === ((month0 % 12) + 12) % 12,
    });
  }
  return cells;
}

// '2026-11-16' -> '16.11.2026'
export function formatDatePl(d: IsoDate): string {
  const [y, m, day] = d.split("-");
  return `${day}.${m}.${y}`;
}

export function monthTitlePl(year: number, month0: number): string {
  return `${MONTHS[month0]} ${year}`;
}

// 'en-CA' gives the YYYY-MM-DD format
export function todayIso(timeZone?: string, now: Date = new Date()): IsoDate {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
