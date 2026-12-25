// "Podsumowanie dnia": one decision at a time, with a suggestion for each
import { randomUUID } from "expo-crypto";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { MealToConfirm } from "@/features/food/load-food";
import type { PhoneFunctions } from "@/features/phone/contract";
import type { MissReason } from "@/features/today/miss-reasons";
import { type Busy, moveProposals } from "@/features/today/slots-model";
import { isHabitBlock, suggestion, type TodayBlock } from "@/features/today/status-model";

import { busyWithout, type Day, type LoadedDay, previousStatus } from "./day";
import type { Clock } from "./words";

export type Slot = { date: IsoDate; startMin: number };
export type Scope = "all" | "rest";
export type Choice = { answer: "done" } | { answer: "missed"; reason: MissReason | null } | { answer: "move"; to: Slot; scope: Scope } | { answer: "eaten" | "skipped" | "later" };
export type Choices = Record<string, Choice>;
// `before` and `newId` (for a new block of the open tasks) stay the same in a second try, which so changes nothing twice
export type BlockStep = { key: string; block: TodayBlock; text: string; before: ReturnType<typeof previousStatus>; newId: string };
export type Step = BlockStep | { key: string; meal: MealToConfirm };

export function summarySteps(data: LoadedDay, day: Day): Step[] {
  // The day can wait for blocks of yesterday too, and those come first
  const blocks = day.toConfirm.map((block) => ({ key: block.key, block, text: textOf(block, day), before: previousStatus(data, block), newId: randomUUID() }));
  return [...blocks, ...(day.meals ? (data.mealList ?? []) : []).map((meal) => ({ key: meal.id, meal }))];
}

function textOf(b: TodayBlock, day: Day): string {
  const { pick } = suggestion(b);
  if (isHabitBlock(b)) {
    const item = day.blockHabits.get(b.key)?.[0];
    if (!item) return "";
    return item.done ? `Nawyk „${item.habit.name}” jest odhaczony.` : `Nawyk „${item.habit.name}” nie jest odhaczony.${item.canToggle && item.habit.goalQty == null ? " Zrobiony blok odhaczy też nawyk." : ""}`;
  }
  if (b.tasksTotal === 0) return "Nie ma zadań do odhaczenia, więc pewnie się odbył.";
  const isBetterElsewhere = day.candidate?.block.key === b.key;
  const advice = { done: "Wygląda na zrobiony.", move: `Resztę możesz przenieść${isBetterElsewhere ? " na lepszą porę" : ""}.`, missed: "Wygląda na niezrobiony." }[pick];
  return `Odhaczone ${b.tasksDone} z ${b.tasksTotal} ${b.tasksTotal === 1 ? "zadania" : "zadań"}. ${advice}`;
}

export const isPartly = (b: Pick<TodayBlock, "tasksDone" | "tasksTotal">) => b.tasksDone > 0 && b.tasksDone < b.tasksTotal;

// Free for this block: what the others in this summary were moved to is taken
export function busyFor(b: TodayBlock, steps: Step[], choices: Choices, day: Day): Busy[] {
  const taken = steps.flatMap((step) => {
    const choice = choices[step.key];
    return "block" in step && step.key !== b.key && choice?.answer === "move" ? [{ day: choice.to.date, startMin: choice.to.startMin, endMin: choice.to.startMin + step.block.durationMin }] : [];
  });
  return [...busyWithout(day.busy, b), ...taken];
}

export function proposalsFor(b: Pick<TodayBlock, "day" | "startMin" | "durationMin">, busy: Busy[], day: Pick<Day, "today" | "nowMin" | "best">, clock: Clock) {
  const { today, nowMin, best } = day;
  return moveProposals({ durationMin: b.durationMin, sameStartMin: b.startMin, busy, today, nowMin, clock, best }).filter((p) => p.date !== b.day || p.startMin !== b.startMin);
}

export function suggested(step: Step, steps: Step[], choices: Choices, day: Day, clock: Clock): Choice {
  if ("meal" in step) return { answer: "later" };
  const { block } = step;
  const { pick } = suggestion(block);
  if (pick === "done") return { answer: "done" };
  const slot = pick === "move" ? proposalsFor(block, busyFor(block, steps, choices, day), day, clock)[0] : undefined;
  return slot ? { answer: "move", to: { date: slot.date, startMin: slot.startMin }, scope: isPartly(block) ? "rest" : "all" } : { answer: "missed", reason: null };
}

// Decisions already made stay
export const withSuggestions = (steps: Step[], choices: Choices, day: Day, clock: Clock): Choices =>
  steps.reduce<Choices>((all, step) => (all[step.key] ? all : { ...all, [step.key]: suggested(step, steps, all, day, clock) }), choices);

type SummaryItems = Parameters<PhoneFunctions["saveDaySummary"]>[0]["items"];

export function itemsToSave(steps: Step[], choices: Choices): SummaryItems {
  return steps.flatMap((step): SummaryItems => {
    const choice = choices[step.key];
    if (!("block" in step) || !choice) return [];
    const key = { blockId: step.block.blockId, date: step.block.origDate };
    if (choice.answer === "done") return [{ ...key, status: "done" }];
    if (choice.answer === "missed") return [{ ...key, status: "missed", reason: choice.reason }];
    return choice.answer === "move" ? [{ ...key, status: "move", to: choice.to, ...(choice.scope === "rest" && { scope: "rest", newId: step.newId }) }] : [];
  });
}

export const mealsToSave = (steps: Step[], choices: Choices) =>
  steps.flatMap((step) => {
    const answer = choices[step.key]?.answer;
    return "meal" in step && (answer === "eaten" || answer === "skipped") ? [{ op: "status" as const, id: step.meal.id, status: answer }] : [];
  });

// `doneBefore`: blocks of today confirmed earlier
export function resultRows(steps: Step[], choices: Choices, doneBefore: number): [string, number][] {
  const count = (answer: Choice["answer"]) => steps.filter((step) => choices[step.key]?.answer === answer).length;
  const rows: [string, number][] = [
    ["Zrobione bloki", count("done") + doneBefore],
    ["Przeniesione", count("move")],
    ["Niezrobione", count("missed")],
    ["Zjedzone posiłki", count("eaten")],
    ["Posiłki do decyzji jutro", count("later")],
  ];
  return rows.filter(([, n]) => n > 0);
}
