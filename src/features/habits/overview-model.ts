import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { rowsForm } from "@/features/pages/rows-label";
import { plPlural } from "@/features/sport/model";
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
  successRate30,
  weekProgress,
  type Checks,
  type Habit,
} from "./model";
import { nightDates, nightLog, sleepMinutes, sleepStats, sleepSummary, type HabitRange, type SleepLog } from "./sleep";
import { formatDuration, goalLabel, shortDate, streakUnit } from "./text";

export type HabitReadout = {
  k: string;
  v: string;
  u: string;
  note: string;
  sub: string;
  // The end of the caption that a long habit name does not cut (" · 30 dni")
  subEnd?: string;
  bar?: number;
  tri?: { dir: "up" | "dn" | "eq"; h: string; d: string };
  tip: { rows: { k: string; v: string }[]; note: string };
};
export type AxisHabit = { habit: Habit; done: boolean; min: number | null; late: boolean; lane: number; end: boolean };

type WeekStart = "mon" | "sun";
type Clock = "24" | "12";

// The weakest habit counts from this many planned days
const MIN_PLAN_DAYS = 7;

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

// The order is fixed by the design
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
}): HabitReadout[] {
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
  const remaining = due.planned - due.done;
  const todayRows = [{ k: "Odhaczone dziś", v: `${due.done} z ${due.planned}` }];
  let todayNote = "";
  let todayTip = "";
  if (next) {
    todayNote = `następny o ${next.at}`;
    todayRows.push({ k: "Następny", v: next.name }, { k: "Godzina", v: `${next.at} · ${next.wait}` });
  } else if (due.planned > 0) {
    todayNote = remaining === 0 ? "komplet" : noTime ? "bez godziny" : "pora minęła";
    todayTip = remaining === 0 ? "Wszystko odhaczone." : noTime ? "Pozostałe nawyki nie mają godziny." : "Na dziś nie ma już kolejnej godziny.";
  }
  const readToday: HabitReadout =
    due.planned === 0
      ? { k: "Dziś", v: "—", u: "nawyków", note: "", sub: "", tip: { rows: [], note: "Nic nie jest dziś zaplanowane." } }
      : { k: "Dziś", v: `${due.done}/${due.planned}`, u: "nawyków", bar: Math.round((due.done / due.planned) * 100), note: todayNote, sub: "", tip: { rows: todayRows, note: todayTip } };

  // This week keeps the dayStats rule (X per week counts only once checked)
  const todayStats = dayStats(habits, checks, today, today);

  let weakest: { habit: Habit; rate: number } | null = null;
  for (const h of active) {
    let plannedDays = 0;
    for (let n = 0; n < 30; n++) {
      const d = addDays(today, -n);
      if (scheduleOn(h, d)?.type === "times_per_week" || isPlanned(h, d)) plannedDays++;
    }
    const rate = successRate30(h, checks, today);
    if (rate === null || plannedDays < MIN_PLAN_DAYS) continue;
    if (weakest === null || rate < weakest.rate) weakest = { habit: h, rate };
  }
  const readWeakest: HabitReadout = weakest
    ? {
        k: "Najsłabszy nawyk",
        v: String(weakest.rate),
        u: "%",
        note: "",
        sub: weakest.habit.name,
        subEnd: " · 30 dni",
        tip: { rows: [{ k: "Nawyk", v: weakest.habit.name }, { k: "Dni z planu", v: `${weakest.rate}%` }, { k: "Okres", v: "ostatnie 30 dni" }], note: "" },
      }
    : { k: "Najsłabszy nawyk", v: "—", u: "", note: "", sub: "pojawi się po pierwszym tygodniu", tip: { rows: [], note: "Potrzeba nawyku z co najmniej 7 dniami z planu." } };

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
  let weekTri: HabitReadout["tri"];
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
  const readWeek: HabitReadout = {
    k: "Ten tydzień",
    v: weekPct === null ? "—" : String(weekPct),
    u: weekPct === null ? "" : "%",
    note: "",
    sub: `od ${dayLabel} do dziś`,
    tri: weekTri,
    tip: {
      rows: [{ k: `Od ${dayLabel} do dziś`, v: weekPct === null ? "—" : `${weekPct}%` }, { k: "Poprzedni tydzień", v: prevPct === null ? "—" : `${prevPct}%` }],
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
  let readStreak: HabitReadout = { k: "Najdłuższa seria", v: "—", u: "", note: "", sub: "pojawi się po pierwszym odhaczeniu", tip: { rows: [], note: "Brak trwającej serii." } };
  if (longest) {
    const since = dayMonth(streakStart(longest.habit, checks, today, weekStart, longest.value, longest.unit));
    const type = activeVersion(longest.habit, today)?.type;
    readStreak = {
      k: "Najdłuższa seria",
      v: String(longest.value),
      u: streakUnit(type, longest.value),
      note: "",
      sub: longest.habit.name,
      subEnd: ` · od ${since}`,
      tip: { rows: [{ k: "Nawyk", v: longest.habit.name }, { k: type === "times_per_week" ? "Tygodni z rzędu" : type === "weekdays" ? "Razy z rzędu" : "Dni z rzędu", v: String(longest.value) }, { k: "Od", v: since }], note: "To najdłuższa trwająca seria." },
    };
  }

  // The chosen range against as many nights before it
  const sleep = sleepSummary(sleepLogs, today, range, goalMin);
  const previousAvg = sleepStats(sleepLogs, addDays(today, -range), range, goalMin).avg;
  let sleepTri: HabitReadout["tri"];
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
  const sleepRows =
    sleep.avg === null
      ? []
      : [{ k: "Średnio", v: `${formatDuration(sleep.avg)} h` }, { k: "Nocy", v: String(sleep.nights) }, { k: "Cel", v: goalLabel(goalMin) }].concat(
          sleepTri ? [{ k: "Vs poprzedni okres", v: sleepTri.dir === "eq" ? "tyle samo" : `${Math.abs(sleep.avg - previousAvg!)} min ${sleep.avg > previousAvg! ? "więcej" : "mniej"}` }] : [],
        );
  const readSleep: HabitReadout = {
    k: "Sen, średnio",
    v: sleep.avg === null ? "—" : formatDuration(sleep.avg),
    u: sleep.avg === null ? "" : "h",
    note: "",
    sub: sleep.avg === null ? "zapisz pierwszą noc" : `ostatnie ${range} nocy`,
    subEnd: sleep.avg === null ? undefined : ` · cel ${goalLabel(goalMin)}`,
    tri: sleepTri,
    tip: { rows: sleepRows, note: sleep.avg === null ? "Brak wpisów w tym okresie." : "" },
  };

  // Only an entry with today's wake-up date
  const night = nightLog(sleepLogs, today);
  const nightMin = night ? sleepMinutes(night.sleptAt, night.wokeAt) : null;
  let readNight: HabitReadout = { k: "Ostatnia noc", v: "—", u: "", note: "", sub: "zapisz dzisiejszą noc", tip: { rows: [], note: "Brak wpisu z dzisiaj." } };
  if (night && nightMin !== null) {
    const missing = goalMin - nightMin;
    const note = missing <= 0 ? "cel osiągnięty" : `−${inText(missing)} do celu`;
    readNight = {
      k: "Ostatnia noc",
      v: formatDuration(nightMin),
      u: "h",
      note,
      sub: `${clockText(toMin(night.sleptAt)!, clock)}–${clockText(toMin(night.wokeAt)!, clock)}`,
      tip: {
        rows: [
          { k: "Noc", v: nightDates(today) },
          { k: "Zaśnięcie", v: clockText(toMin(night.sleptAt)!, clock) },
          { k: "Pobudka", v: clockText(toMin(night.wokeAt)!, clock) },
          { k: `Cel ${goalLabel(goalMin)}`, v: missing <= 0 ? "osiągnięty" : `zabrakło ${inText(missing)}` },
        ],
        note: "",
      },
    };
  }

  return [readToday, readWeakest, readWeek, readStreak, readSleep, readNight];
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

export function dayLead(i: { due: AxisHabit[]; nowMin: number; clock: Clock; bedtime: string }): { left: string; next: string } {
  const remaining = i.due.filter((h) => !h.done);
  if (i.due.length === 0) return { left: "Dziś nic nie jest zaplanowane", next: "" };
  if (remaining.length === 0)
    return { left: "Komplet na dziś", next: `wszystko odhaczone — zostaje tylko sen o ${clockText(toMin(i.bedtime) ?? 0, i.clock)}` };
  const form = rowsForm(remaining.length);
  const left = `${form === "one" ? "Został" : form === "few" ? "Zostały" : "Zostało"} ${plPlural(remaining.length, "nawyk", "nawyki", "nawyków")} na dziś`;
  const { next, noTime } = nextHabit(i.due, i.nowMin, i.clock);
  if (next) return { left, next: `następny: ${next.name} o ${next.at} · ${next.wait}` };
  return { left, next: noTime ? "pozostałe nawyki nie mają godziny" : "na dziś nie ma już kolejnej godziny" };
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
