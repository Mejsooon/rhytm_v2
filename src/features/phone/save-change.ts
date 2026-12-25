import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { idSchema, isoDateSchema } from "@/features/calendar/schemas";
import { setHabitCheck, setHabitProgress } from "@/features/habits/actions";
import { isMinutes } from "@/features/habits/model";
import { toggleTask } from "@/features/tasks/actions";
import { setBlockStatus } from "@/features/today/status-actions";
import type { ActionResult } from "@/lib/action-result";
import type { Database } from "@/types/database";
import { type BlockChange, type ChangeResult, type ChangeState, covers, type HabitChange, isSameState, type PhoneChange, type TaskChange } from "./changes";

const habitState = z.strictObject({ done: z.boolean(), amount: z.number().min(0).max(100000).nullable() });
const taskState = z.strictObject({ done: z.boolean() });
const blockState = z
  .strictObject({ status: z.enum(["done", "partial", "missed"]).nullable(), reason: z.enum(["no_time", "tired", "unexpected", "forgot"]).nullable() })
  .refine((state) => !state.reason || state.status === "missed");
const change = <State extends z.ZodType>(state: State) => ({ seen: z.array(state).min(1).max(10), target: state, at: z.iso.datetime() });

export const changeSchema: z.ZodType<PhoneChange> = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("habit"), habitId: idSchema, date: isoDateSchema, ...change(habitState) }),
  z.strictObject({ kind: z.literal("task"), id: idSchema, ...change(taskState) }),
  z.strictObject({ kind: z.literal("block"), blockId: idSchema, date: isoDateSchema, ...change(blockState) }),
]);

type Client = SupabaseClient<Database>;
// "failed": the database did not answer, which says nothing about the thing itself
type Found = { current: ChangeState } | "gone" | "failed";

// The web functions report a failed query with this text and a refusal with any other
const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";

async function findHabit(supabase: Client, { habitId, date }: HabitChange): Promise<Found> {
  const [habit, check, progress] = await Promise.all([
    supabase.from("habits").select("goal_qty, goal_unit").eq("id", habitId).maybeSingle(),
    supabase.from("habit_checks").select("minutes").eq("habit_id", habitId).eq("date", date).maybeSingle(),
    supabase.from("habit_progress").select("qty").eq("habit_id", habitId).eq("date", date).maybeSingle(),
  ]);
  if (habit.error || check.error || progress.error) return "failed";
  if (!habit.data) return "gone";
  if (!check.data) return { current: { done: false, amount: progress.data?.qty ?? null } };
  // A check without saved minutes counts as the goal, like in the web
  return { current: { done: true, amount: isMinutes(habit.data.goal_unit) ? (check.data.minutes ?? habit.data.goal_qty) : null } };
}

async function findTask(supabase: Client, { id }: TaskChange): Promise<Found> {
  const { data, error } = await supabase.from("tasks").select("done").eq("id", id).maybeSingle();
  if (error) return "failed";
  return data ? { current: { done: data.done } } : "gone";
}

async function findBlock(supabase: Client, { blockId, date }: BlockChange): Promise<Found> {
  const [block, status] = await Promise.all([
    supabase.from("blocks").select("id").eq("id", blockId).maybeSingle(),
    supabase.from("block_statuses").select("status, reason").eq("block_id", blockId).eq("occurrence_date", date).maybeSingle(),
  ]);
  if (block.error || status.error) return "failed";
  if (!block.data) return "gone";
  return { current: { status: status.data?.status ?? null, reason: status.data?.reason ?? null } as ChangeState };
}

function find(supabase: Client, input: PhoneChange): Promise<Found> {
  if (input.kind === "habit") return findHabit(supabase, input);
  return input.kind === "task" ? findTask(supabase, input) : findBlock(supabase, input);
}

function write(input: PhoneChange): Promise<ActionResult> {
  if (input.kind === "task") return toggleTask({ id: input.id, done: input.target.done, at: input.at });
  if (input.kind === "block") return setBlockStatus({ blockId: input.blockId, date: input.date as IsoDate, ...input.target, at: input.at });
  const { habitId, target } = input;
  const date = input.date as IsoDate;
  if (!target.done && target.amount) return setHabitProgress(habitId, date, target.amount);
  return setHabitCheck(habitId, date, target.done, (target.done && target.amount) || undefined);
}

// shortcut: a change made elsewhere between the comparison and the write (milliseconds) is overwritten; compare in the
// database if that ever matters
export async function saveChange(supabase: Client, input: PhoneChange): Promise<ChangeResult> {
  const found = await find(supabase, input);
  if (typeof found === "string") return { outcome: found };
  const { current } = found;
  if (isSameState(current, input.target)) return { outcome: "saved" };
  // The button of a notification does not know the progress, and checking off holds whatever it was
  const isCheckOff = input.kind === "habit" && input.target.done && "done" in current && !current.done && input.seen.some(({ done, amount }) => !done && amount === null);
  const isKnown = isCheckOff || input.seen.some((state) => covers(state, current) || covers(current, state));
  // Both sides may have decided the same, and one of them also gave an amount or a reason
  if (!isKnown && !covers(input.target, current)) return covers(current, input.target) ? { outcome: "saved" } : { outcome: "conflict", current };
  const result = await write(input);
  if (result.ok) return { outcome: "saved" };
  return result.message === SAVE_ERROR ? { outcome: "failed" } : { outcome: "refused", message: result.message };
}
