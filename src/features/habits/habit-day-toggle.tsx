"use client";

// Przełącznik dnia nawyku w tabeli (pole i kwadraty) i na osi: zwykły odhacza od razu, ilościowy otwiera okienko ilości.
import type { ComponentPropsWithoutRef } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { formatQty, HabitQtyPopover } from "./habit-qty-popover";
import type { HabitQty } from "./load-habits";
import { canCheck, isMinutes, type Checks, type Habit } from "./model";
import type { DayValue } from "./use-habits-store";

// Stan dnia: `qty` i `text` („1 z 2 l”) tylko dla nawyku ilościowego; `active` = dzień da się zmienić
// (odhaczenie spoza obecnego planu można tylko zdjąć)
export function dayState(habit: Habit, checks: Checks, progress: HabitQty[], date: IsoDate, today: IsoDate) {
  const done = checks.get(habit.id)?.has(date) ?? false;
  const wPlanie = canCheck(habit, date, today);
  const goal = wPlanie && habit.goalQty && habit.goalUnit ? { qty: habit.goalQty, unit: habit.goalUnit } : null;
  const zapisana = progress.find((p) => p.habitId === habit.id && p.date === date)?.qty;
  const qty = goal ? (zapisana ?? (done ? goal.qty : 0)) : null;
  return {
    done,
    active: wPlanie || done,
    goal,
    qty,
    text: goal && qty !== null ? `${formatQty(qty)} z ${formatQty(goal.qty)} ${goal.unit}` : null,
  };
}

export function HabitDayToggle({
  habit,
  state,
  onChange,
  ...props
}: {
  habit: Habit;
  state: ReturnType<typeof dayState>;
  onChange: (value: DayValue) => void;
} & Omit<ComponentPropsWithoutRef<"button">, "onChange" | "onClick">) {
  const { done, active, goal, qty } = state;
  const przycisk = (
    <button
      type="button"
      aria-disabled={!active || undefined}
      {...props}
      onClick={goal || !active ? undefined : () => onChange({ done: !done, qty: null })}
    />
  );
  if (!goal || qty === null) return przycisk;
  return (
    <HabitQtyPopover
      habit={{ name: habit.name, goalQty: goal.qty, goalUnit: goal.unit }}
      qty={qty}
      done={done}
      trigger={przycisk}
      // Minuty ponad cel też się zapisują
      onSave={(ile) => onChange({ done: ile >= goal.qty, qty: isMinutes(goal.unit) ? ile : Math.min(ile, goal.qty) })}
    />
  );
}
