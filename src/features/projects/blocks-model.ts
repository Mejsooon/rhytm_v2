import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { firstPlanDay, planHits, type BusySlot } from "@/features/learn/course-model";
import { formatClockTime } from "@/lib/time/timezones";
import { DAYS as DAY_ABBREVIATIONS, dm, type SeriesPlan } from "./model";

const DAYS = ["", "pn", "wt", "śr", "czw", "pt", "sob", "niedz"];
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const clock = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, "24");
export const duration = (min: number) => [min >= 60 && `${Math.floor(min / 60)} h`, min % 60 > 0 && `${min % 60} min`].filter(Boolean).join(" ");
const daysText = (days: number[]) => {
  const dayList = [...days].sort((a, b) => a - b).map((d) => DAYS[d]);
  return [dayList.slice(0, -1).join(", "), dayList.at(-1)].filter(Boolean).join(" i ");
};

// Added to the message when there is a `notice`: the due date has passed or is too close
export const NO_ROOM = " · do terminu nie ma już miejsca na stałe bloki";
export const seriesLabel = (plan: SeriesPlan) => `${daysText(plan.days)}, ${clock(plan.startMin)}`;

export const blockLabel = (b: { date: IsoDate; startMin: number; endMin: number }, today: IsoDate) =>
  `${b.date === today ? "dziś " : `${DAY_ABBREVIATIONS[weekdayOf(b.date)]} ${dm(b.date)} · `}${clock(b.startMin)}–${clock(b.endMin)}`;

export const seriesLength = (planHours: number, days: number) => Math.max(15, Math.round((planHours * 60) / Math.max(1, days) / 15) * 15);

export const seriesValid = (plan: SeriesPlan, planHours: number) => ({
  days: plan.days.length > 0,
  time: plan.startMin >= 0 && plan.startMin + seriesLength(planHours, plan.days.length) <= 1440,
});

// Today counts only when the hour is still ahead
export const firstSeriesDay = (plan: SeriesPlan, from: IsoDate | null, today: IsoDate, nowMin: number) =>
  from !== null && from > today ? firstPlanDay({ ...plan, durationMin: 0 }, from, -1) : firstPlanDay({ ...plan, durationMin: 0 }, today, nowMin);

// As many days as it takes to keep a block at 2 h or less, and the first hour free in all of them: working days first,
// then the whole week
export function suggestSeries(planHours: number, busy: BusySlot[], today: IsoDate): SeriesPlan {
  const n = Math.min(7, Math.ceil(planHours / 2));
  const durationMin = seriesLength(planHours, n);
  const spread = (dayList: number[]) => Array.from({ length: n }, (_, i) => dayList[n === 1 ? 0 : Math.round((i * (dayList.length - 1)) / (n - 1))]);
  const week = [1, 2, 3, 4, 5, 6, 7];
  const evening = [19, 20, 18, 17, 16, 8];
  let best = { freeDays: -1, startMin: 480 };
  for (const [dayList, hours] of [
    [week.slice(0, 5), evening],
    [week, evening],
    [week, [21]],
  ]) {
    for (const startMin of hours.map((h) => h * 60)) {
      // With a big plan an evening block would go past midnight
      if (startMin + durationMin > 1440) continue;
      const taken = planHits({ days: dayList, startMin, durationMin }, busy, today).map((h) => h.day);
      const free = dayList.filter((d) => !taken.includes(d));
      if (free.length >= n) return { days: spread(free), startMin };
      if (free.length > best.freeDays) best = { freeDays: free.length, startMin };
    }
  }
  return { days: spread(week), startMin: best.startMin };
}

// active: the project is "W toku", so the series starts right away; otherwise after the project starts. busy: null =
// the calendar is unknown. durationMin: the block length from the calendar, when it differs from the plan
export function seriesText(
  plan: SeriesPlan,
  planHours: number,
  o: { active: boolean; from: IsoDate | null; due: IsoDate | null; today: IsoDate; nowMin: number; busy: BusySlot[] | null; durationMin?: number },
): { sum: string; when: string; warn: string } {
  const n = plan.days.length;
  const durationMin = o.durationMin ?? seriesLength(planHours, n);
  if (n === 0 || plan.startMin + durationMin > 1440) return { sum: "", when: "", warn: "" };
  const total = n * durationMin;
  const difference = total < planHours * 60 ? ` z ${planHours} h planu` : total > planHours * 60 ? ` (plan ${planHours} h)` : "";
  const first = firstSeriesDay(plan, o.from, o.today, o.nowMin);
  const clashes = planHits({ ...plan, durationMin }, o.busy ?? [], first);
  return {
    sum: `${capitalize(daysText(plan.days))}, ${clock(plan.startMin)}–${clock(plan.startMin + durationMin)} · ${n} × ${duration(durationMin)} = ${duration(total)}${difference}`,
    when: `Co tydzień od ${o.active ? dm(first) : "startu projektu"}${o.due ? ` do ${dm(o.due)}` : ""}${!o.busy || clashes.length > 0 ? "" : " · termin wolny"}`,
    warn:
      clashes.length > 0
        ? `${clashes.map((h) => `${capitalize(DAYS[h.day])} ${clock(plan.startMin)} zajmuje „${h.title}”.`).join(" ")} Możesz zapisać mimo to.`
        : "",
  };
}

export function freeSlots(busy: BusySlot[], today: IsoDate, due: IsoDate, n: number): { date: IsoDate; startMin: number }[] {
  const slots: { date: IsoDate; startMin: number }[] = [];
  for (let date = addDays(today, 1); date <= due && slots.length < Math.min(n, 14); date = addDays(date, 1)) {
    const yesterday = addDays(date, -1);
    const nearby = busy.filter((b) => b.day === date || b.day === yesterday);
    const freeStart = [17, 16, 18, 10, 12, 14, 8, 20, 19].find(
      (h) => planHits({ days: [weekdayOf(date)], startMin: h * 60, durationMin: 120 }, nearby, date).length === 0,
    );
    if (freeStart !== undefined) slots.push({ date, startMin: freeStart * 60 });
  }
  return slots;
}
