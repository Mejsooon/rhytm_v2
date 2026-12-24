import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { BlockSeries } from "@/features/habits/block-items";
import { activeVersion, type Habit, type HabitColorKey, type HabitIconKey, isMinutes, linkOn, TODAY_LIMIT } from "@/features/habits/model";
import { type HabitPreset, PRESETS } from "@/features/habits/presets";
import type { PhoneFunctions } from "@/features/phone/contract";
import { dm } from "@/features/travel/model";

import { decimal, weekdayLower } from "~/screens/today/words";

import { minutesOf } from "./model";

export type HabitInput = Parameters<PhoneFunctions["createHabit"]>[0];
export type Schedule = HabitInput["schedule"]["type"];
export type Draft = {
  name: string;
  icon: HabitIconKey;
  color: HabitColorKey;
  hasAmount: boolean;
  qty: string;
  unit: string;
  countsReading: boolean;
  schedule: Schedule;
  weekdays: number[];
  times: number;
  hasReminder: boolean;
  remindMin: number;
  blockId: string | null;
  showOnToday: boolean;
};

// The web asks about the hour in a step of its own
export const PHONE_PRESETS: HabitPreset[] = PRESETS.map((preset) => (preset.icon === "phone" ? { ...preset, remindAt: "22:45" } : preset));

export const newDraft = (othersOnToday: number, preset?: HabitPreset): Draft => ({
  name: preset?.name ?? "",
  icon: preset?.icon ?? "act",
  color: preset?.color ?? "szalwia",
  hasAmount: preset?.goal !== undefined,
  qty: String(preset?.goal?.qty ?? 20),
  unit: preset?.goal?.unit ?? "min",
  countsReading: preset?.countsReading ?? false,
  schedule: "daily",
  weekdays: [1, 2, 3, 4, 5],
  times: 3,
  hasReminder: true,
  remindMin: minutesOf(preset?.remindAt ?? "08:00"),
  blockId: null,
  showOnToday: othersOnToday < TODAY_LIMIT,
});

// A series that has already ended is not on the list: the habit is then separate
export const blockOf = (habit: Habit, series: BlockSeries[], today: IsoDate) => series.find(({ id }) => id === linkOn(habit, today)?.blockId)?.id ?? null;

export function draftOf(habit: Habit, series: BlockSeries[], today: IsoDate): Draft {
  const version = activeVersion(habit, today) ?? habit.schedules[0];
  return {
    name: habit.name,
    icon: habit.icon,
    color: habit.color,
    hasAmount: Boolean(habit.goalQty),
    qty: decimal(habit.goalQty ?? 20),
    unit: habit.goalUnit ?? "min",
    countsReading: habit.countsReading,
    schedule: version && version.type !== "paused" ? version.type : "daily",
    weekdays: version?.type === "weekdays" ? version.weekdays : [1, 2, 3, 4, 5],
    times: version?.timesPerWeek ?? 3,
    hasReminder: habit.remindAt !== null,
    remindMin: minutesOf(habit.remindAt ?? "08:00"),
    blockId: blockOf(habit, series, today),
    showOnToday: habit.showOnToday,
  };
}

const qtyOf = (draft: Draft) => Number(draft.qty.trim().replace(",", "."));
// The same as on the server
const MAX_QTY = 100_000;
const hasGoodAmount = (draft: Draft) => !draft.hasAmount || (qtyOf(draft) > 0 && qtyOf(draft) <= MAX_QTY && draft.unit.trim() !== "");
export const countsMinutes = (draft: Draft) => draft.hasAmount && isMinutes(draft.unit);
const hasDays = (draft: Draft) => draft.schedule !== "weekdays" || draft.weekdays.length > 0;
export const canSave = (draft: Draft) => draft.name.trim() !== "" && hasGoodAmount(draft) && hasDays(draft);

const pad = (n: number) => String(n).padStart(2, "0");
export function inputOf(draft: Draft, original: Habit | null, originalBlockId: string | null): HabitInput {
  return {
    name: draft.name.trim(),
    icon: draft.icon,
    color: draft.color,
    // A new simple habit sends no goal; in an edit null clears it
    goal: draft.hasAmount ? { qty: qtyOf(draft), unit: draft.unit.trim() } : original?.goalQty ? null : undefined,
    countsReading: countsMinutes(draft) && draft.countsReading,
    schedule: { type: draft.schedule, weekdays: draft.schedule === "weekdays" ? draft.weekdays : [], timesPerWeek: draft.schedule === "times_per_week" ? draft.times : null },
    remindAt: draft.hasReminder ? `${pad(Math.floor(draft.remindMin / 60))}:${pad(draft.remindMin % 60)}` : null,
    showOnToday: draft.showOnToday,
    // An unchanged block is left alone, together with links from a future date
    blockId: draft.blockId === originalBlockId ? undefined : draft.blockId,
  };
}

export function amountHint(draft: Draft): string {
  const qty = qtyOf(draft);
  if (qty > MAX_QTY) return "Za duża ilość.";
  return `Możesz odhaczać częściowo${qty > 0 && draft.unit.trim() ? `, np. ${decimal(qty / 2)} z ${decimal(qty)} ${draft.unit.trim()}` : ""}. Dzień liczy się po osiągnięciu celu.`;
}

export function scheduleHint(draft: Draft, isEdit: boolean, today: IsoDate): string {
  if (!hasDays(draft)) return "Zaznacz co najmniej jeden dzień.";
  const streak =
    draft.schedule === "times_per_week" ? `Seria liczy pełne tygodnie z ${draft.times} ${draft.times === 1 ? "odhaczeniem" : "odhaczeniami"}.` : draft.schedule === "weekdays" ? "Seria liczy tylko zaznaczone dni." : "Seria liczy kolejne dni.";
  if (isEdit) return `${streak} Zmiana harmonogramu i celu nie przelicza przeszłych dni.`;
  const isOn = (day: IsoDate) => draft.schedule !== "weekdays" || draft.weekdays.includes(weekdayOf(day));
  if (isOn(today)) return `${streak} Dziś (${weekdayLower(today)}) już w planie.`;
  const first = [1, 2, 3, 4, 5, 6].map((n) => addDays(today, n)).find(isOn)!;
  return `${streak} Pierwszy raz: ${`${weekdayLower(first)} ${dm(first)}`}.`;
}
