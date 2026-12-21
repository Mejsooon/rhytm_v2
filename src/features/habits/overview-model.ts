import type { IsoDate } from "@/components/controls/calendar-math";
import type { Kpi } from "@/components/kpi-row";
import { addDays } from "@/features/calendar/view-range";
import { formatClockTime } from "@/lib/time/timezones";
import {
  activeVersion,
  archivedSince,
  currentStreak,
  dayStats,
  heatmapWeeks,
  isPlanned,
  scheduleOn,
  startOfWeek,
  weekProgress,
  type Checks,
  type Habit,
} from "./model";
import { sleepMinutes, sleepStats, sleepSummary, type HabitRange, type SleepLog } from "./sleep";
import { formatDuration, goalLabel, shortDate, streakUnit } from "./text";

export type AxisHabit = { habit: Habit; done: boolean; min: number | null; late: boolean; lane: number; end: boolean };

type WeekStart = "mon" | "sun";
type Clock = "24" | "12";

function toMin(t: string | null): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(t ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function clockText(min: number, clock: Clock): string {
  return formatClockTime(Math.floor(min / 60), min % 60, clock);
}

export function inText(min: number): string {
  return `${min >= 60 ? `${Math.floor(min / 60)} h ` : ""}${min % 60 ? `${min % 60} min` : ""}`.trim();
}

const dayMonth = (d: IsoDate) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;

// The next unchecked habit with a time; without one, `noTime` says whether the remaining ones have any time at all
function nextHabit(due: Pick<AxisHabit, "habit" | "done" | "min">[], nowMin: number, clock: Clock) {
  const remaining = due.filter((h) => !h.done);
  const next = remaining.filter((h) => h.min !== null && h.min >= nowMin).sort((a, b) => a.min! - b.min!)[0];
  return {
    next: next && {
      name: next.habit.name,
      at: clockText(next.min!, clock),
      wait: next.min! > nowMin ? `za ${inText(next.min! - nowMin)}` : "teraz",
    },
    noTime: remaining.every((h) => h.min === null),
  };
}

// For a weekly streak: the first day of its first week
function streakStart(habit: Habit, checks: Checks, today: IsoDate, weekStart: WeekStart, value: number, unit: "days" | "weeks"): IsoDate {
  const checked = checks.get(habit.id) ?? new Set<IsoDate>();
  const earliest = habit.schedules[0]?.validFrom ?? today;
  let count = 0;
  if (unit === "days") {
    for (let d = today; d >= earliest; d = addDays(d, -1)) {
      if (isPlanned(habit, d) && checked.has(d) && ++count === value) return d;
    }
    return today;
  }
  for (let start = startOfWeek(today, weekStart); addDays(start, 6) >= earliest; start = addDays(start, -7)) {
    const end = addDays(start, 6) > today ? today : addDays(start, 6);
    const v = scheduleOn(habit, end) ?? scheduleOn(habit, start);
    if (v?.type !== "times_per_week") continue;
    let checkCount = 0;
    for (let d = start; d <= end; d = addDays(d, 1)) if (checked.has(d)) checkCount++;
    if (checkCount >= (v.timesPerWeek ?? 0) && ++count === value) return start;
  }
  return today;
}

// The four tiles of the screen, in the order of the design
export function habitReadouts(i: {
  habits: Habit[];
  checks: Checks;
  sleepLogs: SleepLog[];
  today: IsoDate;
  nowMin: number;
  weekStart: WeekStart;
  clock: Clock;
  range: HabitRange;
  goalMin: number;
}): Kpi[] {
  const { habits, checks, sleepLogs, today, nowMin, weekStart, clock, range, goalMin } = i;
  const active = habits.filter((h) => archivedSince(h, today) === null);

  // The same habits as on the day axis, with X per week until the goal is met
  const dueHabits = active.filter((h) => dueToday(h, checks, today, weekStart));
  const isChecked = (h: Habit) => checks.get(h.id)?.has(today) ?? false;
  const due = { done: dueHabits.filter(isChecked).length, planned: dueHabits.length };
  const { next, noTime } = nextHabit(
    dueHabits.map((habit) => ({ habit, done: isChecked(habit), min: toMin(habit.remindAt) })),
    nowMin,
    clock,
  );
  const todayRows: [string, string][] = [["Odhaczone dziś", `${due.done} z ${due.planned}`]];
  let todayText = "";
  let todayTip = "";
  if (next) {
    todayText = `następny o ${next.at}`;
    todayRows.push(["Następny", next.name], ["Godzina", `${next.at} · ${next.wait}`]);
  } else {
    const isComplete = due.done === due.planned;
    todayText = isComplete ? "komplet na dziś" : noTime ? "pozostałe bez godziny" : "pora pozostałych już minęła";
    todayTip = isComplete ? "Wszystko odhaczone." : noTime ? "Pozostałe nawyki nie mają godziny." : "Na dziś nie ma już kolejnej godziny.";
  }
  const readToday: Kpi =
    due.planned === 0
      ? { name: "Nawyki na dziś", value: "—", text: "dziś nic nie jest zaplanowane" }
      : { name: "Nawyki na dziś", value: `${due.done} z ${due.planned}`, text: todayText, tip: { rows: todayRows, note: todayTip } };

  // This week keeps the dayStats rule (X per week counts only once checked)
  const todayStats = dayStats(habits, checks, today, today);

  const firstDay = startOfWeek(today, weekStart);
  let done = 0;
  let planned = 0;
  let prevDone = 0;
  let prevPlanned = 0;
  for (let d = firstDay; d <= today; d = addDays(d, 1)) {
    const s = dayStats(habits, checks, d, today);
    const p = dayStats(habits, checks, addDays(d, -7), today);
    done += s.done;
    planned += s.planned;
    prevDone += p.done;
    prevPlanned += p.planned;
  }
  const weekPct = planned === 0 ? null : Math.round((done / planned) * 100);
  const prevPct = prevPlanned === 0 ? null : Math.round((prevDone / prevPlanned) * 100);
  const dayLabel = weekStart === "mon" ? "pn" : "nd";
  let weekTri: Kpi["tri"];
  if (weekPct !== null && prevPct !== null) {
    const diff = weekPct - prevPct;
    // an incomplete day lowers the result, so a drop shows only after checking the whole plan for today
    if (diff >= 0 || todayStats.done === todayStats.planned) {
      weekTri = {
        dir: diff > 0 ? "up" : diff < 0 ? "dn" : "eq",
        h: diff === 0 ? "Tyle samo co w poprzednim tygodniu" : `${diff > 0 ? "+" : "−"}${Math.abs(diff)} pkt ${diff > 0 ? "więcej" : "mniej"} niż w poprzednim tygodniu`,
        d: `Od ${dayLabel} do dziś ${weekPct}% odhaczonych nawyków, w tych samych dniach poprzedniego tygodnia ${prevPct}%.`,
      };
    }
  }
  const readWeek: Kpi = {
    name: "Wykonanie w tym tygodniu",
    value: weekPct === null ? "—" : `${weekPct}%`,
    text: weekStart === "mon" ? "od poniedziałku do dziś" : "od niedzieli do dziś",
    tri: weekTri,
    tip: {
      rows: [[`Od ${dayLabel} do dziś`, weekPct === null ? "—" : `${weekPct}%`], ["Poprzedni tydzień", prevPct === null ? "—" : `${prevPct}%`]],
      note: "Odsetek odhaczonych nawyków; poprzedni tydzień w tych samych dniach.",
    },
  };

  // A week counts as 7 days
  let longest: { habit: Habit; value: number; unit: "days" | "weeks" } | null = null;
  for (const h of active) {
    const s = currentStreak(h, checks, today, weekStart);
    const streakDays = s.unit === "weeks" ? s.value * 7 : s.value;
    if (s.value > 0 && (longest === null || streakDays > (longest.unit === "weeks" ? longest.value * 7 : longest.value))) longest = { habit: h, ...s };
  }
  let readStreak: Kpi = { name: "Najdłuższa seria", value: "—", text: "po pierwszym odhaczeniu" };
  if (longest) {
    const since = dayMonth(streakStart(longest.habit, checks, today, weekStart, longest.value, longest.unit));
    const type = activeVersion(longest.habit, today)?.type;
    readStreak = {
      name: "Najdłuższa seria",
      value: `${longest.value} ${streakUnit(type, longest.value)}`,
      text: `${longest.habit.name}, od ${since}`,
      tip: {
        rows: [["Nawyk", longest.habit.name], [type === "times_per_week" ? "Tygodni z rzędu" : type === "weekdays" ? "Razy z rzędu" : "Dni z rzędu", String(longest.value)], ["Od", since]],
        note: "To najdłuższa trwająca seria.",
      },
    };
  }

  // The chosen range against as many nights before it
  const sleep = sleepSummary(sleepLogs, today, range, goalMin);
  const previousAvg = sleepStats(sleepLogs, addDays(today, -range), range, goalMin).avg;
  let sleepTri: Kpi["tri"];
  if (sleep.avg !== null && previousAvg !== null) {
    const diff = sleep.avg - previousAvg;
    // Under 5 minutes is the same sleep
    const same = Math.abs(diff) < 5;
    sleepTri = {
      dir: same ? "eq" : diff > 0 ? "up" : "dn",
      h: same ? "Tyle samo co w poprzednim okresie" : `${diff > 0 ? "+" : "−"}${Math.abs(diff)} min ${diff > 0 ? "więcej" : "mniej"} niż w poprzednim okresie`,
      d: `Średnio ${formatDuration(sleep.avg)} h z ostatnich ${sleep.nights} nocy, w poprzednim okresie ${formatDuration(previousAvg)} h.`,
    };
  }
  const readSleep: Kpi =
    sleep.avg === null
      ? { name: "Średni sen", value: "—", text: sleepLogs.length === 0 ? "zapisz pierwszą noc" : `brak wpisów z ostatnich ${range} nocy` }
      : {
          name: "Średni sen",
          value: `${formatDuration(sleep.avg)} h`,
          text: `ostatnie ${range} nocy, cel ${goalLabel(goalMin)}`,
          tri: sleepTri,
          tip: {
            rows: [
              ["Średnio", `${formatDuration(sleep.avg)} h`],
              ["Nocy z wpisem", String(sleep.nights)],
              ["Cel", goalLabel(goalMin)],
              ...(sleepTri
                ? [["Vs poprzedni okres", sleepTri.dir === "eq" ? "tyle samo" : `${Math.abs(sleep.avg - previousAvg!)} min ${sleep.avg > previousAvg! ? "więcej" : "mniej"}`] as [string, string]]
                : []),
            ],
          },
        };

  return [readToday, readWeek, readStreak, readSleep];
}

// Planned today, and X per week when the week goal is unmet or it is checked today
export function dueToday(habit: Habit, checks: Checks, today: IsoDate, weekStart: WeekStart): boolean {
  const v = scheduleOn(habit, today);
  if (v === null) return false;
  if (v.type !== "times_per_week") return isPlanned(habit, today);
  if (checks.get(habit.id)?.has(today)) return true;
  const p = weekProgress(habit, checks, today, weekStart);
  return p !== null && p.done < p.target;
}

// The day axis from 22:00 yesterday (−120) to 24:00 (1440): habits with a time on lanes, sleep and bedtime
export function dayAxis(i: {
  habits: Habit[];
  checks: Checks;
  sleep: SleepLog | null;
  bedtime: string;
  today: IsoDate;
  nowMin: number;
  weekStart: WeekStart;
}): { allDay: AxisHabit[]; timed: AxisHabit[]; sleepFrom: number | null; sleepTo: number | null; planFrom: number } {
  const { habits, checks, sleep, bedtime, today, nowMin, weekStart } = i;
  const dueHabits = habits.filter((h) => dueToday(h, checks, today, weekStart));
  const isChecked = (h: Habit) => checks.get(h.id)?.has(today) ?? false;

  const allDay: AxisHabit[] = dueHabits
    .filter((h) => toMin(h.remindAt) === null)
    .map((habit) => ({ habit, done: isChecked(habit), min: null, late: false, lane: 0, end: false }));

  // habits closer than 150 min take consecutive lanes; `end` from 62% of the axis width
  let lane = 0;
  let previousMin = -9999;
  const timed: AxisHabit[] = dueHabits
    .filter((h) => toMin(h.remindAt) !== null)
    .sort((a, b) => toMin(a.remindAt)! - toMin(b.remindAt)!)
    .map((habit) => {
      const min = toMin(habit.remindAt)!;
      lane = min - previousMin < 150 ? lane + 1 : 0;
      previousMin = min;
      const done = isChecked(habit);
      return { habit, done, min, late: !done && min < nowMin, lane, end: ((min + 120) / 1560) * 100 > 62 };
    });

  // falling asleep after noon counts as yesterday (−1440)
  const duration = sleep ? sleepMinutes(sleep.sleptAt, sleep.wokeAt) : null;
  let sleepFrom: number | null = null;
  let sleepTo: number | null = null;
  if (sleep && duration !== null) {
    const sleptMin = toMin(sleep.sleptAt)!;
    const start = sleptMin >= 720 ? sleptMin - 1440 : sleptMin;
    sleepFrom = Math.max(start, -120);
    sleepTo = start + duration;
  }

  const bedtimeMin = toMin(bedtime) ?? 1410;
  const planFrom = Math.min(bedtimeMin < 720 ? bedtimeMin + 1440 : bedtimeMin, 1440);
  return { allDay, timed, sleepFrom, sleepTo, planFrom };
}

// level: saturation 0–4, null = no plan or the future
export type HistoryDay = { date: IsoDate; level: number | null; text: string };

// All habits (the average daily share of checked ones) or one (checked planned days; X per week against the expected X
// per 7 days)
export function habitHistory(i: {
  habits: Habit[];
  habit: Habit | null;
  checks: Checks;
  today: IsoDate;
  weekStart: WeekStart;
}): { percent: number | null; weeks: HistoryDay[][] } {
  const { habit, checks, today } = i;
  let doneSum = 0;
  let expected = 0;
  const weeks = heatmapWeeks(habit ? [habit] : i.habits, checks, 26, today, i.weekStart).map((week) =>
    week.map((c): HistoryDay => {
      const dateText = shortDate(c.date);
      if (c.date > today) return { date: c.date, level: null, text: `${dateText}: jeszcze przed nami` };
      if (habit) {
        const v = scheduleOn(habit, c.date);
        const weight = v?.type === "times_per_week" ? (v.timesPerWeek ?? 0) / 7 : isPlanned(habit, c.date) ? 1 : 0;
        const done = checks.get(habit.id)?.has(c.date) ?? false;
        expected += weight;
        if (done && weight > 0) doneSum++;
        return { date: c.date, level: done ? 4 : weight > 0 ? 0 : null, text: `${dateText}: ${done ? "zrobione" : weight > 0 ? "niezrobione" : "nie w planie"}` };
      }
      if (c.percent === null) return { date: c.date, level: null, text: `${dateText}: nie w planie` };
      doneSum += c.done / c.planned;
      expected++;
      // The darkest only for all done, the lightest only for zero
      const level = c.done === 0 ? 0 : c.done === c.planned ? 4 : Math.min(3, Math.max(1, Math.round(c.percent / 25)));
      return { date: c.date, level, text: `${dateText}: ${c.done} z ${c.planned} ${c.planned === 1 ? "nawyku" : "nawyków"}` };
    }),
  );
  return { percent: expected === 0 ? null : Math.min(100, Math.round((doneSum / expected) * 100)), weeks };
}
