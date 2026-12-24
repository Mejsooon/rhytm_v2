// What the habit screens show, counted on the phone with the web's models
import type { IsoDate } from "@/components/controls/calendar-math";
import { WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import {
  activeVersion,
  archivedSince,
  canCheck,
  type Checks,
  currentStreak,
  dayStats,
  type Habit,
  isMinutes,
  isPlanned,
  linkOn,
  recordStreak,
  scheduleOn,
  type ScheduleVersion,
  startOfWeek,
  successCounts,
  successRate,
  totalChecks,
} from "@/features/habits/model";
import type { PhoneHabits } from "@/features/phone/contract";
import { isUnlimited, LIMIT_INFO } from "@/features/plan/limits";
import { plPlural } from "@/features/sport/model";
import { dm, hoursText, localClock } from "@/features/travel/model";

import { type Clock, clockText, decimal, joined, weekdayLower } from "~/screens/today/words";

export type LoadedHabits = Omit<PhoneHabits, "checks"> & { checks: Checks };
export type Habits = ReturnType<typeof readHabits>;

export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const byTime = (a: Habit, b: Habit) => (a.remindAt ? minutesOf(a.remindAt) : 9999) - (b.remindAt ? minutesOf(b.remindAt) : 9999);

export function readHabits(data: LoadedHabits, now: Date) {
  const { today, nowMin } = localClock(data.profile.timezone, now);
  const active = data.habits.filter((habit) => archivedSince(habit, today) === null).sort(byTime);
  return {
    today,
    nowMin,
    active,
    archived: data.habits
      .map((habit) => ({ habit, since: archivedSince(habit, today) }))
      .filter((item): item is { habit: Habit; since: IsoDate } => item.since !== null)
      .sort((a, b) => (a.since < b.since ? 1 : -1)),
    isFull: data.plan !== null && !isUnlimited(data.plan) && active.length >= LIMIT_INFO.habits.limit,
  };
}

export const isDone = (data: LoadedHabits, habit: Habit, day: IsoDate) => data.checks.get(habit.id)?.has(day) ?? false;
export const savedAmount = (data: LoadedHabits, habit: Habit, day: IsoDate) => data.progress.find((row) => row.habitId === habit.id && row.date === day)?.qty ?? null;

export type Amount = { qty: number; goal: number; unit: string };
// null: nothing is counted that day. A checked day without an amount is the whole goal.
export function amountOn(data: LoadedHabits, habit: Habit, day: IsoDate, today: IsoDate): Amount | null {
  if (!habit.goalQty || !habit.goalUnit || !canCheck(habit, day, today)) return null;
  return { qty: savedAmount(data, habit, day) ?? (isDone(data, habit, day) ? habit.goalQty : 0), goal: habit.goalQty, unit: habit.goalUnit };
}
export const amountText = ({ qty, goal, unit }: Amount) => `${decimal(qty)} z ${decimal(goal)} ${unit}`;

// How a day is saved after the user typed an amount. Minutes above the goal are kept, they also count as reading.
export function stateFor(habit: Habit, qty: number): { done: boolean; amount: number | null } {
  const done = qty >= (habit.goalQty ?? 0);
  if (done) return { done, amount: isMinutes(habit.goalUnit ?? null) ? qty : null };
  return { done, amount: qty > 0 ? qty : null };
}

export type DayRow = { habit: Habit; isDone: boolean; amount: Amount | null; detail: string };
// One of the last days: what was to be done, and what was out of the plan
export function readDay(data: LoadedHabits, { today, nowMin }: Pick<Habits, "today" | "nowMin">, day: IsoDate) {
  const { clock, weekStart } = data.profile;
  const { habits, checks } = data;
  const isToday = day === today;
  const sorted = [...habits].sort(byTime);
  const due = sorted.filter((habit) => canCheck(habit, day, today) || isDone(data, habit, day));
  const rows = due.map((habit): DayRow => {
    const done = isDone(data, habit, day);
    return { habit, isDone: done, amount: amountOn(data, habit, day, today), detail: isToday ? joined(!done && habit.remindAt && `dziś o ${clockText(minutesOf(habit.remindAt), clock)}`, streakText(habit, checks, today, weekStart)) : done ? "zrobione" : "niezrobione" };
  });
  const off = sorted.filter((habit) => !due.includes(habit) && scheduleOn(habit, day) !== null && archivedSince(habit, day) === null);
  const { done, planned } = dayStats(habits, checks, day, today);
  // X per week may be done any day, so it does not keep the day open
  const left = rows.filter((row) => !row.isDone && isPlanned(row.habit, day));
  return {
    rows,
    done,
    planned,
    lead: leadText(isToday, left.map(({ habit }) => habit), planned, nowMin, clock),
    off: off.map((habit) => ({ habit, detail: isToday ? nextText(habit, today, clock) : scheduleText(scheduleOn(habit, day)!) })),
  };
}

function leadText(isToday: boolean, left: Habit[], planned: number, nowMin: number, clock: Clock): string {
  if (!isToday) return left.length > 0 ? "Możesz jeszcze odhaczyć zaległe" : planned > 0 ? "Komplet" : "Nic nie było w planie";
  if (left.length === 0) return planned > 0 ? "Komplet na dziś" : "Dziś nic nie ma w planie";
  const next = left.find((habit) => habit.remindAt && minutesOf(habit.remindAt) >= nowMin);
  if (next) {
    const wait = minutesOf(next.remindAt!) - nowMin;
    return `Następny o ${clockText(minutesOf(next.remindAt!), clock)}, ${wait === 0 ? "teraz" : `za ${hoursText(wait)}`}`;
  }
  return left.every((habit) => !habit.remindAt) ? "Pozostałe nie mają godziny" : "Pora pozostałych już minęła";
}

// "12 dni", "3 razy", "2 tygodnie"
export function countText(habit: Habit, value: number, today: IsoDate): string {
  const type = activeVersion(habit, today)?.type;
  if (type === "times_per_week") return plPlural(value, "tydzień", "tygodnie", "tygodni");
  return type === "weekdays" ? plPlural(value, "raz", "razy", "razy") : plPlural(value, "dzień", "dni", "dni");
}

function streakText(habit: Habit, checks: Checks, today: IsoDate, weekStart: "mon" | "sun"): string {
  const { value } = currentStreak(habit, checks, today, weekStart);
  return value > 0 ? `${countText(habit, value, today)} z rzędu` : "seria zacznie się od odhaczenia";
}

// "codziennie", "pn, śr, pt", "3 razy w tygodniu"
export function scheduleText({ type, weekdays, timesPerWeek }: Pick<ScheduleVersion, "type" | "weekdays" | "timesPerWeek">): string {
  if (type === "paused") return "w archiwum";
  if (type === "daily") return "codziennie";
  if (type === "times_per_week") return `${plPlural(timesPerWeek ?? 0, "raz", "razy", "razy")} w tygodniu`;
  return [...weekdays].sort((a, b) => a - b).map((day) => WEEKDAYS_SHORT[day]).join(", ");
}

// The next day after today on which it is planned
function nextDay(habit: Habit, today: IsoDate): IsoDate {
  for (let day = addDays(today, 1); day <= addDays(today, 8); day = addDays(day, 1)) if (isPlanned(habit, day)) return day;
  return addDays(today, 1);
}
function nearText(day: IsoDate, today: IsoDate): string {
  if (day === addDays(today, 1)) return "jutro";
  return `${weekdayOf(day) === 2 ? "we" : "w"} ${WEEKDAYS_SHORT[weekdayOf(day)]}`;
}
const nextText = (habit: Habit, today: IsoDate, clock: Clock) => `następny raz ${nearText(nextDay(habit, today), today)}${habit.remindAt ? ` o ${clockText(minutesOf(habit.remindAt), clock)}` : ""}`;

const percent = (done: number, planned: number) => (planned === 0 ? null : Math.round((done / planned) * 100));

// "Ostatnie 30 dni"
export function readStats(data: LoadedHabits, { today, active }: Pick<Habits, "today" | "active">) {
  const { weekStart } = data.profile;
  const { habits, checks } = data;
  const share = (from: IsoDate, to: IsoDate) => {
    let done = 0;
    let planned = 0;
    for (let day = from; day <= to; day = addDays(day, 1)) {
      const stats = dayStats(habits, checks, day, today);
      done += stats.done;
      planned += stats.planned;
    }
    return percent(done, planned);
  };
  const monday = startOfWeek(today, weekStart);
  const week = share(monday, today);
  const before = share(addDays(monday, -7), addDays(today, -7));
  const difference = week !== null && before !== null ? week - before : null;
  const { done, planned } = dayStats(habits, checks, today, today);
  // Today is not over yet, so a worse week says something only once everything is checked
  const isFair = difference !== null && (difference >= 0 || done === planned);
  const streaks = active
    .map((habit) => ({ habit, streak: currentStreak(habit, checks, today, weekStart) }))
    .filter(({ streak }) => streak.value > 0)
    .sort((a, b) => daysOf(b.streak) - daysOf(a.streak));
  const best = streaks[0];
  return {
    week: week === null ? "–" : `${week}%`,
    weekNote: isFair ? differenceText(difference, "tydzień temu") : `od ${weekStart === "mon" ? "poniedziałku" : "niedzieli"} do dziś`,
    streak: best ? countText(best.habit, best.streak.value, today) : "–",
    streakNote: best?.habit.name ?? "po pierwszym odhaczeniu",
    rates: active.map((habit) => ({ habit, rate: successRate(habit, checks, today, 30) })).sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1)),
  };
}
const daysOf = ({ value, unit }: { value: number; unit: "days" | "weeks" }) => (unit === "weeks" ? value * 7 : value);
const differenceText = (points: number, than: string) => (points === 0 ? `tyle co ${than}` : `${Math.abs(points)} pkt ${points > 0 ? "więcej" : "mniej"} niż ${than}`);

export type StatsRange = "7" | "30" | "all";
const rangeText = (from: IsoDate, to: IsoDate) => (from === to ? dm(to) : from.slice(0, 7) === to.slice(0, 7) ? `${from.slice(8)}–${dm(to)}` : `${dm(from)}–${dm(to)}`);
export const firstDayOf = (habit: Habit, today: IsoDate) => habit.schedules[0]?.validFrom ?? today;

// The four numbers in the details
export function readNumbers(data: LoadedHabits, habit: Habit, range: StatsRange, today: IsoDate) {
  const { checks } = data;
  const { weekStart } = data.profile;
  const start = firstDayOf(habit, today);
  const since = start === today ? "od dziś" : `od ${dm(start)}`;
  const current = currentStreak(habit, checks, today, weekStart);
  const record = recordStreak(habit, checks, today, weekStart);
  const days = range === "all" ? null : (Number(range) as 7 | 30);
  const rate = successRate(habit, checks, today, days ?? "all");
  const counts = days && successCounts(habit, checks, today, days);
  const before = days && successCounts(habit, checks, addDays(today, -days), days);
  // As on the web: only a whole earlier period, and no drop while today can still be checked off
  const isWhole = days !== null && start <= addDays(today, 1 - 2 * days);
  const isOpen = isPlanned(habit, today) && !isDone(data, habit, today);
  const beforeRate = before && isWhole ? Math.min(100, Math.round((before.done / before.expected) * 100)) : null;
  const expected = counts ? Math.round(counts.expected) : 0;
  const isWeekly = activeVersion(habit, today)?.type === "times_per_week";
  const expectedText = isWeekly ? plPlural(expected, "odhaczenia", "odhaczeń", "odhaczeń") : plPlural(expected, "dnia", "dni", "dni");
  const total = totalChecks(habit.id, checks);
  return [
    { label: "Obecna seria", value: countText(habit, current.value, today), note: "z rzędu" },
    { label: "Skuteczność", value: rate === null ? "–" : `${rate}%`, note: days === null ? since : counts ? joined(`z ${expectedText} z planu`, rate !== null && beforeRate !== null && (rate >= beforeRate || !isOpen) && differenceText(rate - beforeRate, "wcześniej")) : "nic nie było w planie" },
    { label: "Odhaczone", value: plPlural(total, "raz", "razy", "razy"), note: since },
    { label: "Najdłuższa seria", value: countText(habit, record.value, today), note: record.value === 0 ? "po pierwszym odhaczeniu" : record.value === current.value ? "trwa teraz" : rangeText(record.from, record.to) },
  ];
}

export type DayStatus = "zrobione" | "niezrobione" | "poza planem" | "przed Tobą";
export function statusOn(data: LoadedHabits, habit: Habit, day: IsoDate, today: IsoDate): DayStatus {
  if (isDone(data, habit, day)) return "zrobione";
  if (day > today) return scheduleOn(habit, day)?.type === "times_per_week" || isPlanned(habit, day) ? "przed Tobą" : "poza planem";
  return canCheck(habit, day, today) ? "niezrobione" : "poza planem";
}

// "Harmonogram": when it comes next, then its versions from the newest
export function readPlan(data: LoadedHabits, habit: Habit, today: IsoDate) {
  const { clock } = data.profile;
  const weekly = scheduleOn(habit, today)?.type === "times_per_week";
  const isOpen = !isDone(data, habit, today) && canCheck(habit, today, today);
  const next = isOpen ? today : weekly ? addDays(today, 1) : nextDay(habit, today);
  const block = data.series.find(({ id }) => id === linkOn(habit, next)?.blockId);
  return [
    {
      title: `Następny raz ${isOpen ? "dziś" : nearText(next, today)}`,
      detail: joined(block ? `w bloku ${block.title}, ${clockText(block.startMin, clock)}` : "osobno na liście", habit.remindAt && `przypomnienie\u00a0${clockText(minutesOf(habit.remindAt), clock)}`),
    },
    ...habit.schedules
      .map((version, i) => {
        const following = habit.schedules[i + 1];
        const text = scheduleText(version);
        return {
          title: text.charAt(0).toUpperCase() + text.slice(1),
          detail: following ? `${dm(version.validFrom)}–${dm(addDays(following.validFrom, -1))}` : version.validFrom === today ? "od dziś" : `od ${dm(version.validFrom)}`,
        };
      })
      .reverse(),
  ];
}

// "Dziś", "Wczoraj", "Poniedziałek"
export function dayName(day: IsoDate, today: IsoDate): string {
  if (day === today) return "Dziś";
  if (day === addDays(today, -1)) return "Wczoraj";
  if (day === addDays(today, 1)) return "Jutro";
  const name = weekdayLower(day);
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export const checksText = (n: number) => plPlural(n, "odhaczenie", "odhaczenia", "odhaczeń");
