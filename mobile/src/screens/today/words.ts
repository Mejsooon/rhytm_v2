import type { IsoDate } from "@/components/controls/calendar-math";
import { MONTHS_GENITIVE, WEEKDAYS } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { FlowRow } from "@/features/today/flow-model";
import { DAYS_ACCUSATIVE } from "@/features/today/slots-model";
import { type TodayBlock, isHabitBlock } from "@/features/today/status-model";
import { plPlural } from "@/features/sport/model";
import { dm, hoursText, localClock, timeText } from "@/features/travel/model";

import type { BlockData, BlockDay, Day } from "./day";
import type { BlockActions } from "./use-block-actions";

export type Clock = "12" | "24";

// 1440 is the end of the day
export const clockText = (min: number, clock: Clock) => timeText(((min % 1440) + 1440) % 1440, clock);
export const spanText = (startMin: number, durationMin: number, clock: Clock) => `${clockText(startMin, clock)}–${clockText(startMin + durationMin, clock)}`;
export const inText = (min: number) => (min <= 0 ? "teraz" : `za ${hoursText(min)}`);
export const decimal = (value: number) => String(Math.round(value * 100) / 100).replace(".", ",");
export const tasksText = (n: number) => plPlural(n, "zadanie", "zadania", "zadań");
export const blocksText = (n: number) => plPlural(n, "blok", "bloki", "bloków");

const WEEKDAY_SHORT = ["", "pn", "wt", "śr", "czw", "pt", "sob", "nd"];
export const weekdayName = (day: IsoDate) => WEEKDAYS[weekdayOf(day)];
// 1 is Monday
export const weekdayShortOf = (weekday: number) => WEEKDAY_SHORT[weekday];
export const weekdayShort = (day: IsoDate) => weekdayShortOf(weekdayOf(day));
export const weekdayLower = (day: IsoDate) => weekdayName(day).toLowerCase();

// "dziś", "jutro", "czw 19.11"
export function dayText(day: IsoDate, today: IsoDate): string {
  if (day === today) return "dziś";
  return day === addDays(today, 1) ? "jutro" : `${WEEKDAY_SHORT[weekdayOf(day)]} ${dm(day)}`;
}
// "czwartek", for the coming week only
// "zeszły wtorek", "zeszłą środę"
export const lastWeekday = (day: IsoDate) => `${isFeminine(day) ? "zeszłą" : "zeszły"} ${DAYS_ACCUSATIVE[weekdayOf(day) - 1]}`;
export const freeDayName = (day: IsoDate) => `${isFeminine(day) ? "Wolna" : "Wolny"} ${weekdayLower(day)}`;
// "środa", "sobota", "niedziela"
const isFeminine = (day: IsoDate) => weekdayName(day).endsWith("a");

// "Na miejscu jest 11:20, godzina mniej niż w Polsce."
export function awayText(time: string, away: string, home: string, now: Date): string {
  const minutesIn = (timezone: string) => {
    const { today, nowMin } = localClock(timezone, now);
    return Date.parse(today) / 60_000 + nowMin;
  };
  const shift = minutesIn(away) - minutesIn(home);
  const amount = Math.abs(shift) === 60 ? "godzina" : hoursText(Math.abs(shift));
  return `Na miejscu jest ${time}, ${amount} ${shift < 0 ? "mniej" : "więcej"} niż ${home === "Europe/Warsaw" ? "w\u00a0Polsce" : "w\u00a0domu"}.`;
}
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const tasksDone = (b: Pick<TodayBlock, "tasksDone" | "tasksTotal">) => (b.tasksTotal ? `zadania ${b.tasksDone} z ${b.tasksTotal}` : "");
export const joined = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(", ");

// The second line of a row in "Przebieg dnia"
export function rowText(row: FlowRow, day: Day, goalMin: number, clock: Clock): string {
  const { block: b, state, startMin } = row;
  if (row.state === "sleep") {
    const missing = goalMin - (row.endMin - row.startMin);
    return missing > 0 ? `${hoursText(missing)} poniżej celu` : "cel osiągnięty";
  }
  if (row.state === "sleepPlan") return `pobudka o ${clockText(row.endMin, clock)}`;
  if (row.kind === "habit") return state === "habitDone" ? "nawyk zrobiony" : startMin > day.nowMin ? `nawyk, za ${hoursText(startMin - day.nowMin)}` : "nawyk, po czasie";
  if (!b) return "";
  if (state === "planned") return joined(inText(startMin - day.nowMin), tasksDone(b) || (isHabitBlock(b) && !b.habitsDone && "odhaczy też nawyk"));
  const name = { done: "zrobione", partial: "częściowo", missed: "niezrobione", running: `trwa do ${clockText(row.endMin, clock)}` }[state as string] ?? "czeka na decyzję";
  return joined(name, state !== "missed" && tasksDone(b));
}

export const categoryName = (data: Pick<BlockData, "categories">, id: string | null) => data.categories.find((category) => category.id === id)?.name ?? "";

export type BlockItem = { key: string; title: string; isDone: boolean; canToggle: boolean; project: string | null; toggle: (actions: Pick<BlockActions, "checkTask" | "checkHabit">) => void };

// Tasks and habits of one block as one list
export function itemsOf(data: Pick<BlockData, "tasks" | "taskProjects">, day: Pick<BlockDay, "blockHabits">, b: TodayBlock): BlockItem[] {
  const tasks = data.tasks.filter((task) => task.block_id === b.blockId && task.occurrence_date === b.origDate);
  return [
    ...tasks.map((task) => ({
      key: task.id,
      title: task.title,
      isDone: task.done,
      canToggle: true,
      project: (task.project_task_id && data.taskProjects[task.project_task_id]) || null,
      toggle: (actions: Pick<BlockActions, "checkTask">) => actions.checkTask(task.id),
    })),
    ...(day.blockHabits.get(b.key) ?? []).map(({ habit, date, done, canToggle }) => ({
      key: habit.id,
      title: habit.name,
      isDone: done,
      canToggle,
      project: null,
      toggle: (actions: Pick<BlockActions, "checkHabit">) => actions.checkHabit(habit.id, date),
    })),
  ];
}

const monthOf = (day: IsoDate) => MONTHS_GENITIVE[Number(day.slice(5, 7)) - 1];
// "16–22 listopada", "30 listopada – 6 grudnia"
export const dayRange = (from: IsoDate, to: IsoDate) =>
  from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8))}${from === to ? "" : `–${Number(to.slice(8))}`} ${monthOf(to)}` : `${Number(from.slice(8))} ${monthOf(from)} – ${Number(to.slice(8))} ${monthOf(to)}`;
// "w piątek 12.02", "we wtorek 9.02"
export const onDay = (day: IsoDate) => `${weekdayOf(day) === 2 ? "we" : "w"} ${DAYS_ACCUSATIVE[weekdayOf(day) - 1]} ${dm(day)}`;
