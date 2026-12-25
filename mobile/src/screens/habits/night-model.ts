import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { bedtimeOffset, nightLog, sleepMinutes, sleepStats, sleepSummary, sleepTimeBars, sleepWindow, type HabitRange, type SleepLog } from "@/features/habits/sleep";
import { formatDuration, goalLabel } from "@/features/habits/text";
import type { PhoneFunctions, PhoneSleep } from "@/features/phone/contract";
import { dm, hoursText } from "@/features/travel/model";

import { type Clock, clockText } from "~/screens/today/words";

export type Night = SleepLog;
type NightInput = Parameters<PhoneFunctions["saveSleepLog"]>[0];
// What was read from the server fits the schema it was saved with
export const nightInput = (night: Night) => night as NightInput;

export const timeMin = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const minTime = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

export const newNight = (date: IsoDate): Night => ({ date, sleptAt: "23:30", wokeAt: "07:00", feeling: null, tags: [], note: null, wakeups: 0 });

// "Noce krótsze niż 7,5 h"
const shortGoal = (min: number) => (min % 60 === 30 ? `${Math.floor(min / 60)},5 h` : goalLabel(min));

export const CHART_NIGHTS = 3;
const SCALE_MIN = 600;
export type View = "length" | "time";
export type Bar = { date: IsoDate; minutes: number | null; startMin: number | null; top: number; height: number; isShort: boolean };

const isKnown = (min: number | null): min is number => min !== null;
export const nightsIn = (logs: SleepLog[], today: IsoDate, days: HabitRange) => sleepSummary(logs, today, days, 0).nights;

// Places in percent of the chart, from its top
export function readNights({ logs, goalMin, bedtime }: PhoneSleep, { today, days, view, picked, clock }: { today: IsoDate; days: HabitRange; view: View; picked: IsoDate | null; clock: Clock }) {
  const nights = sleepTimeBars(logs, today, days);
  const { avg, metGoal, nights: count, avgSleptAt } = sleepSummary(logs, today, days, goalMin);
  const window = sleepWindow(bedtime, nights);
  const peak = Math.max(SCALE_MIN, goalMin, ...nights.map(({ minutes }) => minutes ?? 0));
  const span = window.to - window.from;
  const bars = nights.map(({ date, startMin, minutes }): Bar => {
    const isShort = minutes !== null && minutes < goalMin - 30;
    if (startMin === null || minutes === null) return { date, minutes, startMin, isShort, top: 100, height: 0 };
    return view === "length"
      ? { date, minutes, startMin, isShort, top: 100 - (minutes / peak) * 100, height: (minutes / peak) * 100 }
      : { date, minutes, startMin, isShort, top: ((startMin - window.from) / span) * 100, height: (minutes / span) * 100 };
  });
  const line = view === "length" ? { top: 100 - (goalMin / peak) * 100, label: `cel ${goalLabel(goalMin)}` } : { top: ((bedtimeOffset(bedtime) - window.from) / span) * 100, label: `plan ${clockText(timeMin(bedtime), clock)}` };

  const length = avg === null ? "–" : `${formatDuration(avg)} h`;
  const asleep = avgSleptAt === null ? "–" : clockText(avgSleptAt, clock);
  const rows = [
    { label: `Noce z celem ${goalLabel(goalMin)}`, value: `${metGoal} z ${count}`, color: NIGHT },
    { label: `Krótsze niż ${shortGoal(goalMin - 30)}`, value: `${bars.filter(({ isShort }) => isShort).length} z ${count}`, color: SHORT },
    view === "length" ? { label: "Średnie zaśnięcie", value: asleep } : { label: "Średnia długość", value: length },
  ];
  return { bars, line, rows, head: head() };

  function head(): { label: string; value: string; note: string } {
    const night = picked && bars.find(({ date }) => date === picked);
    if (night) {
      const label = `Noc na ${night.date === today ? "dziś" : dm(night.date)}`;
      if (night.startMin === null || night.minutes === null) return { label, value: "brak wpisu", note: "" };
      const hours = `${clockText(night.startMin + 720, clock)}–${clockText(night.startMin + 720 + night.minutes, clock)}`;
      const long = `${formatDuration(night.minutes)} h`;
      return view === "length" ? { label, value: long, note: hours } : { label, value: hours, note: long };
    }
    if (view === "time") return { label: "Średnie zaśnięcie", value: asleep, note: line.label };
    return { label: "Średnio", value: length, note: compared(sleepStats(logs, addDays(today, -days), days, goalMin)) };
  }
  // One night against fourteen says nothing
  function compared(before: ReturnType<typeof sleepStats>): string {
    const known = before.bars.map(({ minutes }) => minutes).filter(isKnown).length;
    if (avg === null || before.avg === null || known < CHART_NIGHTS || count < CHART_NIGHTS) return `cel ${goalLabel(goalMin)}`;
    const diff = avg - before.avg;
    return diff === 0 ? "tyle samo co wcześniej" : `${hoursText(Math.abs(diff))} ${diff > 0 ? "więcej" : "mniej"} niż przez poprzednie ${days} nocy`;
  }
}
export const NIGHT = "#93a0c8";
export const SHORT = "#d9b56a";
export const LAST = "#2b3767";

export const goalText = (minutes: number, goalMin: number) => (minutes >= goalMin ? `Cel ${goalLabel(goalMin)} osiągnięty` : `${hoursText(goalMin - minutes)} poniżej celu ${goalLabel(goalMin)}`);
export const lastNight = (logs: SleepLog[], today: IsoDate) => {
  const log = nightLog(logs, today);
  const minutes = log && sleepMinutes(log.sleptAt, log.wokeAt);
  return log && minutes ? { log, minutes } : null;
};

// The dial: a whole day around, midnight at the top
export const DIAL = 264;
const CENTER = DIAL / 2;
export const RING = 108;
const RING_WIDTH = 44;
const DAY = 1440;
const STEP = 5;
const SHORTEST = 30;
const LONGEST = 960;
export type Grab = "from" | "to" | "night";
export type Times = { from: number; to: number };

// Worklets: the dial is turned on the UI thread
const wrap = (min: number) => {
  "worklet";
  return ((min % DAY) + DAY) % DAY;
};
export function dialPoint(min: number, radius: number): [x: number, y: number] {
  "worklet";
  const angle = (min / DAY) * 2 * Math.PI;
  return [CENTER + radius * Math.sin(angle), CENTER - radius * Math.cos(angle)];
}
export function dialMin(x: number, y: number): number {
  "worklet";
  return wrap((Math.atan2(x - CENTER, CENTER - y) / (2 * Math.PI)) * DAY);
}
// null: beside the night, so the sheet can scroll
export function grabAt(x: number, y: number, { from, to }: Times): Grab | null {
  "worklet";
  const far = (min: number) => {
    const [knobX, knobY] = dialPoint(min, RING);
    return Math.hypot(x - knobX, y - knobY);
  };
  const [toFrom, toEnd] = [far(from), far(to)];
  if (Math.min(toFrom, toEnd) <= RING_WIDTH / 2 + 2) return toFrom <= toEnd ? "from" : "to";
  if (Math.abs(Math.hypot(x - CENTER, y - CENTER) - RING) > RING_WIDTH / 2) return null;
  return wrap(dialMin(x, y) - from) <= wrap(to - from) ? "night" : null;
}
// null: too short or too long a night
export function turned({ from, to }: Times, grab: Grab, by: number): Times | null {
  "worklet";
  const near = (min: number) => wrap(Math.round((min + by) / STEP) * STEP);
  // A time from another place, such as 23:42, stays until the finger really moves
  const shift = wrap(by + DAY / 2) - DAY / 2;
  if (Math.abs(shift) < STEP / 2) return { from, to };
  if (grab === "night") return { from: near(from), to: wrap(near(from) + wrap(to - from)) };
  const next = grab === "from" ? { from: near(from), to } : { from, to: near(to) };
  const length = wrap(next.to - next.from);
  return length < SHORTEST || length > LONGEST ? null : next;
}
