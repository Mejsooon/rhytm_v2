"use client";

import type { ComponentPropsWithoutRef } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { formatQty, HabitQtyPopover } from "./habit-qty-popover";
import type { HabitQty } from "./load-habits";
import { canCheck, isMinutes, type Checks, type Habit } from "./model";
import type { DayValue } from "./use-habits-store";

// `qty` and `text` only for a habit with an amount; `active` = the day can be changed (a check outside the current plan
// can only be removed)
export function dayState(habit: Habit, checks: Checks, progress: HabitQty[], date: IsoDate, today: IsoDate) {
  const done = checks.get(habit.id)?.has(date) ?? false;
  const inPlan = canCheck(habit, date, today);
  const goal = inPlan && habit.goalQty && habit.goalUnit ? { qty: habit.goalQty, unit: habit.goalUnit } : null;
  const savedQty = progress.find((p) => p.habitId === habit.id && p.date === date)?.qty;
  const qty = goal ? (savedQty ?? (done ? goal.qty : 0)) : null;
  return {
    done,
    active: inPlan || done,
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
  const button = (
    <button
      type="button"
      aria-disabled={!active || undefined}
      {...props}
      onClick={goal || !active ? undefined : () => onChange({ done: !done, qty: null })}
    />
  );
  if (!goal || qty === null) return button;
  return (
    <HabitQtyPopover
      habit={{ name: habit.name, goalQty: goal.qty, goalUnit: goal.unit }}
      qty={qty}
      done={done}
      trigger={button}
      // Minutes above the goal are saved too
      onSave={(value) => onChange({ done: value >= goal.qty, qty: isMinutes(goal.unit) ? value : Math.min(value, goal.qty) })}
    />
  );
}
