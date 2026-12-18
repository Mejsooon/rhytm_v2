"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { todayIso } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { awayClock } from "@/features/today/away-clock";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import { mapHabits } from "./load-habits";
import {
  activeVersion,
  archivedSince,
  canCheck,
  currentStreak,
  isMinutes,
  linkOn,
  longestStreak,
  scheduleOn,
  TODAY_LIMIT,
  type Checks,
  type Habit,
  type HabitColorKey,
  type HabitIconKey,
  type HabitLink,
  type ScheduleType,
  type ScheduleVersion,
} from "./model";
import { streakLabel } from "./text";
import {
  checkInputSchema,
  timeSchema,
  habitArchiveUndoSchema,
  habitInputSchema,
  habitUndoSchema,
  idSchema,
  isoDateSchema,
  noteTextSchema,
  sleepInputSchema,
} from "./schemas";
import { limitResult } from "@/features/plan/limits";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const NO_HABIT = "Nie znaleziono nawyku.";
const NO_BLOCK = "Wybierz powtarzalny blok z kalendarza.";
const TODAY_FULL = `Na Dziś jest już ${TODAY_LIMIT} z ${TODAY_LIMIT} nawyków. Wyłącz któryś, żeby dodać ten.`;

export type HabitInput = {
  name: string;
  schedule: {
    type: ScheduleType;
    weekdays: number[];
    timesPerWeek: number | null;
  };
  remindAt: string | null;
  showOnToday: boolean;
  goal?: { qty: number; unit: string } | null;
  // Saved together with the goal; with a unit other than minutes always false
  countsReading?: boolean;
  // Omitted = leave as is; blockId null = no block
  icon?: HabitIconKey;
  color?: HabitColorKey;
  blockId?: string | null;
};

// The habit before the edit: its fields and, if the edit changed the block, all links with exact dates
export type HabitUndo = { input: HabitInput; links?: HabitLink[] };

// The state before archiving or restoring: versions from the day before the change and the today switch. `day` = the
// day of the change; without it an undo after midnight cannot tell which versions are newer.
export type HabitArchiveUndo = {
  day: IsoDate;
  schedules: ScheduleVersion[];
  showOnToday: boolean;
};

export type SleepInput = {
  date: IsoDate;
  sleptAt: string;
  wokeAt: string;
  feeling: number | null;
  tags: string[];
  note: string | null;
  wakeups?: number | null; // omitted = leave as is
};

// Today in the profile time zone; null on a query error (the action must then return an error instead of using the
// server time zone). `date` from the today screen may be a day ahead while that screen counts the time of a trip
// destination.
async function todayFor(
  supabase: SupabaseClient<Database>,
  userId: string,
  date?: IsoDate,
): Promise<IsoDate | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return null;
  const today = todayIso(safeTimezone(data?.timezone));
  return date && date > today ? ((await awayClock(supabase, userId))?.today ?? today) : today;
}

function revalidateHabits() {
  revalidatePath("/nawyki");
  revalidatePath("/nawyki/[id]", "page");
  revalidatePath("/dzis");
  revalidatePath("/kalendarz");
  // Minutes from reading habits
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
}

// Is the today screen full, not counting `exceptId`; null on a query error. shortcut: two writes at once can give 6;
// move the limit to the database if that becomes a problem.
async function todayIsFull(
  supabase: SupabaseClient<Database>,
  userId: string,
  today: IsoDate,
  exceptId?: string,
): Promise<boolean | null> {
  const { data: habits, error } = await supabase
    .from("habits")
    .select("*")
    .eq("user_id", userId)
    .eq("show_on_today", true);
  if (error) return null;
  const others = (habits ?? []).filter((h) => h.id !== exceptId);
  if (others.length < TODAY_LIMIT) return false;
  const { data: versions, error: versionError } = await supabase
    .from("habit_schedules")
    .select("*")
    .eq("user_id", userId)
    .in("habit_id", others.map((h) => h.id));
  if (versionError) return null;
  return (
    mapHabits(others, versions ?? []).filter((h) => archivedSince(h, today) === null)
      .length >= TODAY_LIMIT
  );
}

// Which of the given blocks belong to the user and repeat; null on a query error
async function ownSeries(
  supabase: SupabaseClient<Database>,
  userId: string,
  ids: string[],
): Promise<string[] | null> {
  const { data, error } = await supabase
    .from("blocks")
    .select("id")
    .eq("user_id", userId)
    .in("id", ids)
    .not("recurrence", "is", null);
  return error ? null : (data ?? []).map((b) => b.id);
}

// `fitToday`: with a full today list save without showing there instead of returning an error
export async function createHabit(
  input: HabitInput,
  o: { fitToday?: boolean } = {},
): Promise<ActionResult & { id?: string; hiddenFromToday?: boolean }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = habitInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? SAVE_ERROR,
    };
  }
  const fields = parsed.data;
  const today = await todayFor(supabase, user.id);
  if (!today) return { ok: false, message: SAVE_ERROR };

  const isFull = fields.showOnToday && (await todayIsFull(supabase, user.id, today));
  if (isFull === null) return { ok: false, message: SAVE_ERROR };
  if (isFull && !o.fitToday) return { ok: false, message: TODAY_FULL };
  if (fields.blockId) {
    const ownBlocks = await ownSeries(supabase, user.id, [fields.blockId]);
    if (!ownBlocks) return { ok: false, message: SAVE_ERROR };
    if (ownBlocks.length === 0) return { ok: false, message: NO_BLOCK };
  }

  const { data: created, error } = await supabase
    .from("habits")
    .insert({
      user_id: user.id,
      name: fields.name,
      remind_at: fields.remindAt,
      show_on_today: fields.showOnToday && !isFull,
      // Omitted fields take the database defaults
      icon: fields.icon,
      color: fields.color,
      ...(fields.goal
        ? {
            goal_qty: fields.goal.qty,
            goal_unit: fields.goal.unit,
            counts_reading: isMinutes(fields.goal.unit) && fields.countsReading,
          }
        : {}),
    })
    .select("id")
    .single();
  if (error || !created) return limitResult(error) ?? { ok: false, message: SAVE_ERROR };

  const { error: versionError } = await supabase.from("habit_schedules").insert({
    habit_id: created.id,
    user_id: user.id,
    valid_from: today,
    schedule_type: fields.schedule.type,
    weekdays: fields.schedule.weekdays,
    times_per_week: fields.schedule.timesPerWeek,
  });
  const { error: blockError } =
    fields.blockId && !versionError
      ? await supabase.from("habit_blocks").insert({
          habit_id: created.id,
          user_id: user.id,
          block_id: fields.blockId,
          valid_from: today,
        })
      : { error: null };
  if (versionError || blockError) {
    // Leave no habit without a schedule or without the chosen block
    const { error: undoError } = await supabase
      .from("habits")
      .delete()
      .eq("id", created.id)
      .eq("user_id", user.id);
    if (undoError) {
      revalidateHabits();
      return {
        ok: false,
        message:
          "Nie udało się zapisać nawyku. Sprawdź listę nawyków i spróbuj ponownie.",
      };
    }
    return { ok: false, message: SAVE_ERROR };
  }

  revalidateHabits();
  return { ok: true, id: created.id, ...(isFull ? { hiddenFromToday: true } : {}) };
}

// Saves the habit fields and the schedule from today. Shared by an edit and its undo.
async function saveHabit(
  supabase: SupabaseClient<Database>,
  userId: string,
  habit: Habit,
  fields: z.output<typeof habitInputSchema>,
  today: IsoDate,
): Promise<ActionResult> {
  // Fields first: if saving the version then fails, only a new name or time is left, which is harmless.
  const { data: updated, error } = await supabase
    .from("habits")
    .update({
      name: fields.name,
      remind_at: fields.remindAt,
      show_on_today: fields.showOnToday,
      // Omitted (undefined) fields do not reach the query
      icon: fields.icon,
      color: fields.color,
      // undefined = leave the goal alone
      ...(fields.goal === undefined
        ? {}
        : {
            goal_qty: fields.goal?.qty ?? null,
            goal_unit: fields.goal?.unit ?? null,
            counts_reading: isMinutes(fields.goal?.unit ?? null) && fields.countsReading,
          }),
    })
    .eq("id", habit.id)
    .eq("user_id", userId)
    .select("id");
  if (error) return { ok: false, message: SAVE_ERROR };
  if (!updated || updated.length === 0)
    return { ok: false, message: NO_HABIT };
  // Already here (Next refreshes after the action ends): the screen must show these fields also when a later write
  // fails
  revalidateHabits();

  // When all versions are in the future, the first one
  const currentVersion = scheduleOn(habit, today) ?? habit.schedules[0];
  // An archived habit: an edit must not restore it silently
  if (currentVersion?.type === "paused") return { ok: true };

  const isSame = (version: ScheduleVersion | null | undefined) =>
    !!version &&
    version.type === fields.schedule.type &&
    version.timesPerWeek === fields.schedule.timesPerWeek &&
    [...version.weekdays].sort().join(",") === fields.schedule.weekdays.join(",");
  if (isSame(currentVersion)) return { ok: true };

  // Back to the version from before today (none when the habit was created today): today's change is undone, so delete
  // today's row instead of inserting a second, identical version
  if (isSame(scheduleOn(habit, addDays(today, -1)))) {
    const { error: deleteError } = await supabase
      .from("habit_schedules")
      .delete()
      .eq("habit_id", habit.id)
      .eq("user_id", userId)
      .eq("valid_from", today);
    return deleteError ? { ok: false, message: SAVE_ERROR } : { ok: true };
  }
  const { error: saveError } = await supabase.from("habit_schedules").upsert(
    {
      habit_id: habit.id,
      user_id: userId,
      valid_from: today,
      schedule_type: fields.schedule.type,
      weekdays: fields.schedule.weekdays,
      times_per_week: fields.schedule.timesPerWeek,
    },
    { onConflict: "habit_id,valid_from" },
  );
  return saveError ? { ok: false, message: SAVE_ERROR } : { ok: true };
}

export async function updateHabit(
  id: string,
  input: HabitInput,
): Promise<ActionResult & { undo?: HabitUndo }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = habitInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? SAVE_ERROR,
    };
  }
  const fields = parsed.data;

  const found = await ownHabit(supabase, user.id, id);
  if (!found.ok) return found;
  const { today } = found;
  const { data: linkRows, error: linksError } = await supabase
    .from("habit_blocks")
    .select("*")
    .eq("habit_id", id)
    .eq("user_id", user.id)
    .order("valid_from", { ascending: true });
  if (linksError) return { ok: false, message: SAVE_ERROR };
  const habit: Habit = {
    ...found.habit,
    links: (linkRows ?? []).map((l) => ({
      blockId: l.block_id,
      from: l.valid_from,
      to: l.valid_to,
    })),
  };

  // The limit guards only turning the switch on: whoever already has more than 5 loses nothing. An archived habit takes
  // no place; restoring will check it.
  if (
    fields.showOnToday &&
    !habit.showOnToday &&
    archivedSince(habit, today) === null
  ) {
    const isFull = await todayIsFull(supabase, user.id, today, id);
    if (isFull === null) return { ok: false, message: SAVE_ERROR };
    if (isFull) return { ok: false, message: TODAY_FULL };
  }
  const blockChanged =
    fields.blockId !== undefined &&
    fields.blockId !== (linkOn(habit, today)?.blockId ?? null);
  if (blockChanged && fields.blockId) {
    const ownBlocks = await ownSeries(supabase, user.id, [fields.blockId]);
    if (!ownBlocks) return { ok: false, message: SAVE_ERROR };
    if (ownBlocks.length === 0) return { ok: false, message: NO_BLOCK };
  }

  const saved = await saveHabit(supabase, user.id, habit, fields, today);
  if (!saved.ok) return saved;

  if (blockChanged) {
    // Order: future, current, new. After an error halfway the past is whole and today's link still differs from the
    // chosen one, so saving again finishes the change.
    const { error: futureError } = await supabase
      .from("habit_blocks")
      .delete()
      .eq("habit_id", id)
      .eq("user_id", user.id)
      .gte("valid_from", today);
    if (futureError) return { ok: false, message: SAVE_ERROR };
    // Also a link to a series that has already ended: its end is still open
    const { error: closeError } = await supabase
      .from("habit_blocks")
      .update({ valid_to: addDays(today, -1) })
      .eq("habit_id", id)
      .eq("user_id", user.id)
      .lt("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`);
    if (closeError) return { ok: false, message: SAVE_ERROR };
    if (fields.blockId) {
      const { error: insertError } = await supabase.from("habit_blocks").insert({
        habit_id: id,
        user_id: user.id,
        block_id: fields.blockId,
        valid_from: today,
      });
      if (insertError) return { ok: false, message: SAVE_ERROR };
    }
  }

  // An archived habit gives back the schedule from before the pause (the undo does not save it then anyway)
  const previousVersion = activeVersion(habit, today) ?? habit.schedules[0];
  return {
    ok: true,
    undo: {
      input: {
        name: habit.name,
        schedule: previousVersion
          ? {
              type: previousVersion.type,
              weekdays: previousVersion.weekdays,
              timesPerWeek: previousVersion.timesPerWeek,
            }
          : fields.schedule,
        remindAt: habit.remindAt,
        showOnToday: habit.showOnToday,
        goal:
          habit.goalQty && habit.goalUnit
            ? { qty: habit.goalQty, unit: habit.goalUnit }
            : null,
        countsReading: habit.countsReading,
        icon: habit.icon,
        color: habit.color,
      },
      ...(blockChanged ? { links: habit.links } : {}),
    },
  };
}

// Undo of an edit. No today limit: it brings back a state that already existed (the account may have more than 5).
export async function undoHabitEdit(
  id: string,
  undo: HabitUndo,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = habitUndoSchema.safeParse(undo);
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };
  const payload = parsed.data;

  const found = await ownHabit(supabase, user.id, id);
  if (!found.ok) return found;
  const { habit, today } = found;
  if (!payload.links) return saveHabit(supabase, user.id, habit, payload.input, today);

  const { data: currentLinks, error: linksError } = await supabase
    .from("habit_blocks")
    .select("valid_from")
    .eq("habit_id", id)
    .eq("user_id", user.id);
  if (linksError) return { ok: false, message: SAVE_ERROR };
  // A block deleted or changed to a one-off in the meantime: the rest comes back without this link
  const ownBlocks = await ownSeries(supabase, user.id, [
    ...new Set(payload.links.map((l) => l.blockId)),
  ]);
  if (!ownBlocks) return { ok: false, message: SAVE_ERROR };
  const targets = payload.links.filter((l) => ownBlocks.includes(l.blockId));

  const saved = await saveHabit(supabase, user.id, habit, payload.input, today);
  if (!saved.ok) return saved;

  // Links outside the undo go first, then the previous ones come back: nothing overlaps on the way, and after an error
  // the same undo can be repeated
  const stale = (currentLinks ?? [])
    .map((l) => l.valid_from)
    .filter((from) => !targets.some((l) => l.from === from));
  if (stale.length > 0) {
    const { error } = await supabase
      .from("habit_blocks")
      .delete()
      .eq("habit_id", id)
      .eq("user_id", user.id)
      .in("valid_from", stale);
    if (error) return { ok: false, message: SAVE_ERROR };
  }
  if (targets.length > 0) {
    const { error } = await supabase.from("habit_blocks").upsert(
      targets.map((l) => ({
        habit_id: id,
        user_id: user.id,
        block_id: l.blockId,
        valid_from: l.from,
        valid_to: l.to,
      })),
      { onConflict: "habit_id,valid_from" },
    );
    if (error) return { ok: false, message: SAVE_ERROR };
  }
  return { ok: true };
}

// Only the reminder (the insight button and its undo); Settings use a separate action with a 5-minute grid
export async function setHabitReminder(
  id: string,
  remindAt: string | null,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (
    !idSchema.safeParse(id).success ||
    !timeSchema.nullable().safeParse(remindAt).success
  )
    return { ok: false, message: SAVE_ERROR };

  const { data, error } = await supabase
    .from("habits")
    .update({ remind_at: remindAt })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) return { ok: false, message: SAVE_ERROR };
  if (!data || data.length === 0) return { ok: false, message: NO_HABIT };

  revalidateHabits();
  revalidatePath("/ustawienia/powiadomienia");
  return { ok: true };
}

// To the trash for 30 days, with history, notes and block links
export async function deleteHabit(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  if (!idSchema.safeParse(id).success) return { ok: false, message: SAVE_ERROR };

  const { error } = await supabase.rpc("trash_habit", { p_id: id });
  if (error) return { ok: false, message: error.code === "P0002" ? NO_HABIT : SAVE_ERROR };
  revalidateAfterDelete();
  return { ok: true };
}

// Without /nawyki/[id]: refreshing the route of a deleted habit would flash a 404 before moving to the list
function revalidateAfterDelete() {
  for (const path of ["/nawyki", "/dzis", "/kalendarz", "/ustawienia/kosz"]) revalidatePath(path);
}

// Skips the trash: the undo of adding and permanent deletion in the archive
export async function discardHabit(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (!idSchema.safeParse(id).success)
    return { ok: false, message: SAVE_ERROR };

  // The database cascade deletes versions, checks and notes
  const { data: deleted, error } = await supabase
    .from("habits")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) return { ok: false, message: SAVE_ERROR };
  if (!deleted || deleted.length === 0)
    return { ok: false, message: NO_HABIT };

  revalidateAfterDelete();
  return { ok: true };
}

// The sidebar is in the shell, so the whole layout is refreshed
export async function setHabitPinned(id: string, pinned: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (!idSchema.safeParse(id).success || typeof pinned !== "boolean")
    return { ok: false, message: SAVE_ERROR };

  const { data, error } = await supabase
    .from("habits")
    .update({ pinned })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) return { ok: false, message: SAVE_ERROR };
  if (!data || data.length === 0) return { ok: false, message: NO_HABIT };

  revalidatePath("/", "layout");
  return { ok: true };
}

// A streak as a notification: milestones 7, 10, 14, 21, 30, then every 30 days, daily streaks only. The ref
// <habit>:<length>, unique per day in the database, keeps unchecking and checking again from sending it twice. after():
// the save returns before this work starts. Best effort: an old database without the function or a read error does not
// break the save. shortcut: checks from 400 days (under the 1000-row PostgREST limit), so milestones above ~400 are
// never reached and the longest streak comes from that window; for longer streaks read it in pages.
function notifyStreak(
  supabase: SupabaseClient<Database>,
  userId: string,
  habit: Habit,
  today: IsoDate,
) {
  after(async () => {
    try {
      const { data: checkRows, error: checksError } = await supabase
        .from("habit_checks")
        .select("date")
        .eq("habit_id", habit.id)
        .eq("user_id", userId)
        .gte("date", addDays(today, -400));
      if (checksError) throw new Error(checksError.message);
      const checks: Checks = new Map([[habit.id, new Set((checkRows ?? []).map((c) => c.date))]]);
      // weekStart matters only for weekly streaks, which are skipped anyway
      const streak = currentStreak(habit, checks, today, "mon");
      const milestone = [7, 10, 14, 21, 30].includes(streak.value) || (streak.value > 30 && streak.value % 30 === 0);
      if (streak.unit !== "days" || !milestone) return;
      const longest = longestStreak(habit, checks, today, "mon");
      const { error: rpcError } = await supabase.rpc("add_event_notification", {
        p_kind: "streak",
        p_ref: `${habit.id}:${streak.value}`,
        p_title: `${habit.name}: ${streak.value} dni z rzędu`,
        p_body: `Nawyki · najdłuższa seria to ${streakLabel(longest)}`,
        p_url: `/nawyki/${habit.id}`,
      });
      if (rpcError) console.error("add_event_notification (seria):", rpcError.message);
    } catch (e) {
      console.error("Powiadomienie o serii:", e);
    }
  });
}

// `minutes`: the minutes from before unchecking, given back by the undo. Without them a check saves the goal in
// minutes, and checking again leaves what is already saved.
export async function setHabitCheck(
  habitId: string,
  date: IsoDate,
  done: boolean,
  minutes?: number,
): Promise<ActionResult & { removedQty?: number; removedMinutes?: number }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = checkInputSchema.safeParse({ habitId, date, done, minutes });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? SAVE_ERROR,
    };
  }

  // RLS hides habits of other users anyway
  const { data: habitRow, error } = await supabase
    .from("habits")
    .select("*")
    .eq("id", habitId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) return { ok: false, message: SAVE_ERROR };
  if (!habitRow) return { ok: false, message: NO_HABIT };

  const today = await todayFor(supabase, user.id, date);
  if (!today) return { ok: false, message: SAVE_ERROR };
  if (date > today)
    return { ok: false, message: "Tego dnia nie można odhaczyć." };

  // Any day up to today can be unchecked (also a check orphaned by a schedule change); only days the schedule allows
  // can be checked
  let habit: Habit | null = null;
  if (done) {
    const { data: versions, error: versionError } = await supabase
      .from("habit_schedules")
      .select("*")
      .eq("habit_id", habitId);
    if (versionError) return { ok: false, message: SAVE_ERROR };
    [habit] = mapHabits([habitRow], versions ?? []);
    if (!canCheck(habit, date, today)) {
      return { ok: false, message: "Tego dnia nie można odhaczyć." };
    }
  }

  const goalMinutes = isMinutes(habitRow.goal_unit) ? habitRow.goal_qty : null;
  let removedMinutes: number | undefined;
  if (done) {
    const { error: saveError } = await supabase
      .from("habit_checks")
      .upsert(
        { habit_id: habitId, user_id: user.id, date, ...(goalMinutes && { minutes: minutes ?? goalMinutes }) },
        { onConflict: "habit_id,date", ignoreDuplicates: !goalMinutes || minutes === undefined },
      );
    if (saveError) return { ok: false, message: SAVE_ERROR };
  } else {
    // Unchecking an unchecked day is not an error, so the number of rows is not verified
    const { data: removed, error: deleteError } = await supabase
      .from("habit_checks")
      .delete()
      .eq("habit_id", habitId)
      .eq("date", date)
      .eq("user_id", user.id)
      .select("minutes");
    if (deleteError) return { ok: false, message: SAVE_ERROR };
    // A check without saved minutes counts as the current goal
    if (goalMinutes && removed?.[0]) removedMinutes = Number(removed[0].minutes ?? goalMinutes);
  }

  // Switching a day by hand deletes partial progress; the deleted amount goes back to the caller so that the undo can
  // return it
  let removedQty: number | undefined;
  if (habitRow.goal_qty) {
    const { data: deleted, error: progressError } = await supabase
      .from("habit_progress")
      .delete()
      .eq("habit_id", habitId)
      .eq("date", date)
      .eq("user_id", user.id)
      .select("qty");
    if (progressError) return { ok: false, message: SAVE_ERROR };
    removedQty = deleted?.[0]?.qty;
  }

  if (habit && date === today) notifyStreak(supabase, user.id, habit, today);

  revalidateHabits();
  return {
    ok: true,
    ...(removedQty !== undefined && { removedQty }),
    ...(removedMinutes !== undefined && { removedMinutes }),
  };
}

// An amount goal: the full goal = a check, less = only progress, 0 = nothing. With a goal in minutes the check holds
// the entered amount, and the minutes of an overwritten or removed check go back for the undo.
export async function setHabitProgress(
  habitId: string,
  date: IsoDate,
  qty: number,
): Promise<ActionResult & { removedMinutes?: number }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = checkInputSchema.safeParse({ habitId, date, done: true });
  if (!parsed.success || !Number.isFinite(qty) || qty < 0 || qty > 100000)
    return { ok: false, message: SAVE_ERROR };

  const found = await ownHabit(supabase, user.id, habitId, date);
  if (!found.ok) return found;
  const { habit, goalQty, today } = found;
  if (goalQty === null || !canCheck(habit, date, today))
    return { ok: false, message: "Tego dnia nie można odhaczyć." };

  const inMinutes = isMinutes(habit.goalUnit ?? null);
  let removedMinutes: number | undefined;
  if (inMinutes) {
    const { data: previousCheck, error } = await supabase
      .from("habit_checks")
      .select("minutes")
      .eq("habit_id", habitId)
      .eq("date", date)
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) return { ok: false, message: SAVE_ERROR };
    if (previousCheck) removedMinutes = Number(previousCheck.minutes ?? goalQty);
  }

  const key = { habit_id: habitId, user_id: user.id, date };
  const deleteFrom = (table: "habit_checks" | "habit_progress") =>
    supabase
      .from(table)
      .delete()
      .eq("habit_id", habitId)
      .eq("date", date)
      .eq("user_id", user.id);

  const writes =
    qty >= goalQty
      ? [
          supabase
            .from("habit_checks")
            .upsert(
              { ...key, ...(inMinutes && { minutes: qty }) },
              { onConflict: "habit_id,date", ignoreDuplicates: !inMinutes },
            ),
          deleteFrom("habit_progress"),
        ]
      : [
          deleteFrom("habit_checks"),
          qty === 0
            ? deleteFrom("habit_progress")
            : supabase
                .from("habit_progress")
                .upsert({ ...key, qty }, { onConflict: "habit_id,date" }),
        ];
  for (const write of writes) {
    const { error } = await write;
    if (error) return { ok: false, message: SAVE_ERROR };
  }
  if (qty >= goalQty && date === today) notifyStreak(supabase, user.id, habit, today);

  revalidateHabits();
  return { ok: true, ...(removedMinutes !== undefined && { removedMinutes }) };
}

async function ownHabit(
  supabase: SupabaseClient<Database>,
  userId: string,
  habitId: string,
  date?: IsoDate,
): Promise<
  | { ok: true; habit: Habit; goalQty: number | null; today: IsoDate }
  | { ok: false; message: string }
> {
  if (!idSchema.safeParse(habitId).success)
    return { ok: false, message: SAVE_ERROR };
  const { data: habitRow, error } = await supabase
    .from("habits")
    .select("*")
    .eq("id", habitId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return { ok: false, message: SAVE_ERROR };
  if (!habitRow) return { ok: false, message: NO_HABIT };
  const { data: versions, error: versionError } = await supabase
    .from("habit_schedules")
    .select("*")
    .eq("habit_id", habitId);
  if (versionError) return { ok: false, message: SAVE_ERROR };
  const today = await todayFor(supabase, userId, date);
  if (!today) return { ok: false, message: SAVE_ERROR };
  const [habit] = mapHabits([habitRow], versions ?? []);
  return { ok: true, habit, goalQty: habit.goalQty ?? null, today };
}

// Archive = a "paused" version from today. Restoring goes back to the schedule from before the pause. `fitToday`: with
// a full list the habit comes back without showing on today. The undo of both changes is undoHabitArchive, not a call
// the other way: archiving may move today's version to yesterday.
export async function setHabitArchived(
  habitId: string,
  archived: boolean,
  o: { fitToday?: boolean } = {},
): Promise<
  // Without `undo` the schedule was already like that, so there is nothing to give back. `hiddenFromToday` only with a
  // full today list: true = hidden, false = hiding failed
  | { ok: true; undo?: HabitArchiveUndo; hiddenFromToday?: boolean }
  | Extract<ActionResult, { ok: false }>
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const found = await ownHabit(supabase, user.id, habitId);
  if (!found.ok) return found;
  const { habit, today } = found;
  const hide =
    !archived &&
    !!o.fitToday &&
    habit.showOnToday &&
    (await todayIsFull(supabase, user.id, today, habitId));
  if (hide === null) return { ok: false, message: SAVE_ERROR };
  const previous = activeVersion(habit, today) ?? habit.schedules[0];
  if (!previous) return { ok: false, message: SAVE_ERROR };

  const version = (validFrom: IsoDate, type: ScheduleType) => ({
    habit_id: habitId,
    user_id: user.id,
    valid_from: validFrom,
    schedule_type: type,
    weekdays: type === "paused" ? [] : previous.weekdays,
    times_per_week: type === "paused" ? null : previous.timesPerWeek,
  });
  const upsertVersions = (...rows: ReturnType<typeof version>[]) =>
    supabase
      .from("habit_schedules")
      .upsert(rows, { onConflict: "habit_id,valid_from" });

  const unchanged = (archivedSince(habit, today) !== null) === archived;
  if (unchanged) {
    // The schedule is already like that (a second click)
  } else if (
    (archived && scheduleOn(habit, addDays(today, -1))?.type === "paused") ||
    (!archived && archivedSince(habit, today) === today)
  ) {
    // Reverting today's restoring or today's archiving: no trace of the change, so the pause keeps its original date
    const { error } = await supabase
      .from("habit_schedules")
      .delete()
      .eq("habit_id", habitId)
      .eq("user_id", user.id)
      .eq("valid_from", today);
    if (error) return limitResult(error) ?? { ok: false, message: SAVE_ERROR };
  } else if (archived) {
    // A schedule dated today moves to yesterday, otherwise "paused" would overwrite it (in one query, so that an error
    // does not leave only the move). Ordinary restoring on the same day, without the undo, leaves it on yesterday.
    const { error } = await upsertVersions(
      ...(previous.validFrom >= today
        ? [version(addDays(today, -1), previous.type)]
        : []),
      version(today, "paused"),
    );
    if (error) return { ok: false, message: SAVE_ERROR };
  } else {
    const { error } = await upsertVersions(version(today, previous.type));
    if (error) return limitResult(error) ?? { ok: false, message: SAVE_ERROR };
  }

  revalidateHabits();
  revalidatePath("/nawyki/archiwum");

  // After the schedule: if this write fails the habit is restored anyway, only it also shows on today
  let hidden: boolean | undefined;
  if (hide) {
    const { error } = await supabase
      .from("habits")
      .update({ show_on_today: false })
      .eq("id", habitId)
      .eq("user_id", user.id);
    hidden = !error;
  }
  return {
    ok: true,
    ...(unchanged
      ? {}
      : {
          undo: {
            day: today,
            schedules: habit.schedules.filter((v) => v.validFrom >= addDays(today, -1)),
            showOnToday: habit.showOnToday,
          },
        }),
    ...(hidden === undefined ? {} : { hiddenFromToday: hidden }),
  };
}

// Undo of archiving or restoring: gives back exactly these versions and this today switch, without the limit of 5. Both
// changes touch only their day and the day before, so newer versions are left alone.
export async function undoHabitArchive(
  id: string,
  undo: HabitArchiveUndo,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = habitArchiveUndoSchema.safeParse(undo);
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };
  const payload = parsed.data;

  const found = await ownHabit(supabase, user.id, id);
  if (!found.ok) return found;
  const { habit, today } = found;
  // The toast may have outlived midnight, but not longer
  if (payload.day > today || payload.day < addDays(today, -1))
    return { ok: false, message: SAVE_ERROR };

  const isTouched = (v: ScheduleVersion) =>
    v.validFrom >= addDays(payload.day, -1) && v.validFrom <= payload.day;
  const targets = payload.schedules.filter(isTouched);
  const kept = habit.schedules.filter((v) => !isTouched(v));
  // With no schedule other than a pause the habit could never be restored
  if (![...kept, ...targets].some((v) => v.type !== "paused"))
    return { ok: false, message: SAVE_ERROR };

  // The write first (one query), then deleting the rest: the habit is never without a version, and after an error the
  // same undo finishes the job. The database checks the Free limit when a habit becomes active again.
  revalidateHabits();
  revalidatePath("/nawyki/archiwum");
  if (targets.length > 0) {
    const { error } = await supabase.from("habit_schedules").upsert(
      targets.map((v) => ({
        habit_id: id,
        user_id: user.id,
        valid_from: v.validFrom,
        schedule_type: v.type,
        weekdays: v.weekdays,
        times_per_week: v.timesPerWeek,
      })),
      { onConflict: "habit_id,valid_from" },
    );
    if (error) return limitResult(error) ?? { ok: false, message: SAVE_ERROR };
  }
  const stale = habit.schedules
    .filter(isTouched)
    .map((v) => v.validFrom)
    .filter((from) => !targets.some((v) => v.validFrom === from));
  if (stale.length > 0) {
    const { error } = await supabase
      .from("habit_schedules")
      .delete()
      .eq("habit_id", id)
      .eq("user_id", user.id)
      .in("valid_from", stale);
    if (error) return limitResult(error) ?? { ok: false, message: SAVE_ERROR };
  }
  if (payload.showOnToday !== habit.showOnToday) {
    const { error } = await supabase
      .from("habits")
      .update({ show_on_today: payload.showOnToday })
      .eq("id", id)
      .eq("user_id", user.id);
    if (error) return { ok: false, message: SAVE_ERROR };
  }
  return { ok: true };
}

export async function addHabitNote(
  habitId: string,
  date: IsoDate,
  text: string,
): Promise<ActionResult & { id?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsedText = noteTextSchema.safeParse(text);
  if (!isoDateSchema.safeParse(date).success)
    return { ok: false, message: SAVE_ERROR };
  if (!parsedText.success) {
    return {
      ok: false,
      message: parsedText.error.issues[0]?.message ?? SAVE_ERROR,
    };
  }

  const found = await ownHabit(supabase, user.id, habitId);
  if (!found.ok) return found;
  const { habit, today } = found;
  const startDate = habit.schedules[0]?.validFrom;
  if (date > today || (startDate && date < startDate))
    return { ok: false, message: "Do tego dnia nie można dodać notatki." };

  const { data, error } = await supabase
    .from("habit_notes")
    .insert({
      habit_id: habitId,
      user_id: user.id,
      date,
      text: parsedText.data,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: SAVE_ERROR };

  revalidateHabits();
  return { ok: true, id: data.id };
}

export async function deleteHabitNote(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (!idSchema.safeParse(id).success)
    return { ok: false, message: SAVE_ERROR };

  const { data, error } = await supabase
    .from("habit_notes")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) return { ok: false, message: SAVE_ERROR };
  if (!data || data.length === 0)
    return { ok: false, message: "Nie znaleziono notatki." };

  revalidateHabits();
  return { ok: true };
}

export async function saveSleepLog(input: SleepInput): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = sleepInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? SAVE_ERROR,
    };
  }
  const fields = parsed.data;

  const today = await todayFor(supabase, user.id, fields.date);
  if (!today) return { ok: false, message: SAVE_ERROR };
  if (fields.date > today)
    return { ok: false, message: "Nie można zapisać snu z przyszłości." };

  // One entry per wake-up day: saving the same date again overwrites it. The table has no updated_at trigger, so it is
  // set here.
  const { error } = await supabase.from("sleep_logs").upsert(
    {
      user_id: user.id,
      date: fields.date,
      slept_at: fields.sleptAt,
      woke_at: fields.wokeAt,
      feeling: fields.feeling,
      tags: fields.tags,
      note: fields.note,
      // Omitted (undefined) does not reach the query, so the number in an existing entry stays
      wakeups: fields.wakeups,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,date" },
  );
  // An upsert always creates or overwrites the user's own row (RLS rejects others with an error), so the number of rows
  // is not verified
  if (error) return { ok: false, message: SAVE_ERROR };

  revalidateHabits();
  return { ok: true };
}

// The undo of the first save of a night; a missing entry is not an error, because that is the goal
export async function deleteSleepLog(date: IsoDate): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (!isoDateSchema.safeParse(date).success)
    return { ok: false, message: SAVE_ERROR };

  const { error } = await supabase
    .from("sleep_logs")
    .delete()
    .eq("user_id", user.id)
    .eq("date", date);
  if (error) return { ok: false, message: SAVE_ERROR };

  revalidateHabits();
  return { ok: true };
}
