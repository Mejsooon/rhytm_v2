import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { isPlanned, type Checks, type Habit } from "@/features/habits/model";
import { bedtimeOffset, sleepMinutes, type SleepLog } from "@/features/habits/sleep";
import type { SportItem } from "@/features/sport/model";
import type { TodayBlock } from "@/features/today/status-model";
import { nightsText } from "@/features/travel/list-model";
import { isDecided, isDone } from "./calendar";
import { hours, numbered, percent, time, WITH_PARTIAL, type Fact } from "./facts";

// null = the source is not included
export type LinkInput = {
  today: IsoDate;
  days: number;
  blocks: TodayBlock[] | null;
  sport: SportItem[] | null;
  sleep: SleepLog[] | null;
  habits: { habits: Habit[]; checks: Checks } | null;
};

const MIN_DAYS = 3;
const average = (n: number[]) => n.reduce((a, b) => a + b, 0) / n.length;

// [matching, the others]; null when a group is too small to compare
function split<T>(items: T[], matches: (item: T) => boolean): [T[], T[]] | null {
  const groups: [T[], T[]] = [items.filter(matches), items.filter((x) => !matches(x))];
  return groups.every((g) => g.length >= MIN_DAYS) ? groups : null;
}

// The only relations the assistant may speak of
export function linkFacts({ today, days, blocks, sport, sleep, habits }: LinkInput): Fact[] {
  const from = addDays(today, 1 - days);
  // The date of a night is the day of waking up: it follows the evening of the day before and precedes the blocks of
  // its own date
  const nights = (sleep ?? []).flatMap((log) => {
    const minutes = sleepMinutes(log.sleptAt, log.wokeAt);
    return minutes === null || log.date < from || log.date > today ? [] : [{ date: log.date, dayBefore: addDays(log.date, -1), minutes, sleptAt: log.sleptAt }];
  });
  const decidedOn = (date: IsoDate) => (blocks ?? []).filter((b) => b.day === date && isDecided(b));
  const doneShare = (dates: IsoDate[]) => {
    const list = dates.flatMap(decidedOn);
    const done = list.filter(isDone).length;
    return `${done} z ${list.length} (${percent(done, list.length)}%, dni: ${dates.length})`;
  };
  const texts: string[] = [];

  if (sleep && sport) {
    const runDays = new Set(sport.filter((i) => i.kind === "run" && !i.planned && i.startMin < 600).map((i) => i.date));
    const groups = split(nights, (n) => runDays.has(n.dayBefore));
    if (groups) {
      const [after, other] = groups.map((g) => `${hours(average(g.map((n) => n.minutes)))} (${nightsText(g.length)})`);
      texts.push(`Po dniach z porannym biegiem (start przed 10:00) sen trwał średnio ${after}, po pozostałych dniach ${other}.`);
    }
  }

  if (sleep && blocks) {
    const groups = split(
      nights.filter((n) => decidedOn(n.date).length > 0),
      (n) => n.minutes < 390,
    );
    if (groups) {
      const [short, longer] = groups.map((g) => doneShare(g.map((n) => n.date)));
      texts.push(`W dni po nocy krótszej niż 6:30 h zrobione bloki ${WITH_PARTIAL} to ${short}, w dni po nocy 6:30 h lub dłuższej ${longer}.`);
    }

    const endsLate = (date: IsoDate, counts: (b: TodayBlock) => boolean) => blocks.some((b) => b.day === date && counts(b) && b.startMin + b.durationMin >= 1200);
    // Blocks from before the period are not loaded, and an unconfirmed late block leaves the evening unknown
    const known = nights.filter((n) => n.dayBefore >= from && (endsLate(n.dayBefore, isDone) || !endsLate(n.dayBefore, (b) => b.status === "pending")));
    const evenings = split(known, (n) => endsLate(n.dayBefore, isDone));
    if (evenings) {
      const [late, other] = evenings.map((g) => `${time((Math.round(average(g.map((n) => bedtimeOffset(n.sleptAt)))) + 720) % 1440)} (${nightsText(g.length)})`);
      texts.push(`Po dniach, w których ostatni zrobiony (także częściowo) blok skończył się o 20:00 lub później, średnia pora zaśnięcia to ${late}, po pozostałych dniach ${other}.`);
    }
  }

  if (habits && blocks) {
    const planned = (date: IsoDate) => habits.habits.filter((h) => isPlanned(h, date));
    // Without today: its habits can still be checked
    const dates = Array.from({ length: days - 1 }, (_, i) => addDays(from, i)).filter((date) => planned(date).length > 0 && decidedOn(date).length > 0);
    const groups = split(dates, (date) => planned(date).every((h) => habits.checks.get(h.id)?.has(date)));
    if (groups) {
      const [all, other] = groups.map(doneShare);
      texts.push(`W dni ze wszystkimi zaplanowanymi nawykami odhaczonymi zrobione bloki ${WITH_PARTIAL} to ${all}, w pozostałe dni ${other}.`);
    }
  }

  return numbered("X", texts);
}
