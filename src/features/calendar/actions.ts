"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { Database, Json } from "@/types/database";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { loadTripEvents } from "@/features/travel/load-travel";
import { tripEvents } from "@/features/travel/model";
import { safeTimezone } from "@/lib/time/timezones";
import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import type { Busy } from "@/features/today/slots-model";
import { SPORT_COLOR, sportStatus } from "@/features/sport/model";
import { loadCalendar, loadCalendarProfile, minutesNow } from "./load-calendar";
import { addDays } from "./view-range";
import { loadOccurrence } from "./load-occurrence";
import { planScopeChange, type BlockPatch, type Scope } from "./scope";
import { changeOccurrenceSchema, createBlockSchema, isoDateSchema } from "./schemas";
import { normalizeSeriesStart } from "./series-start";
import { expandOccurrences, type Recurrence } from "./occurrences";
import { TRIP_COLOR } from "./trip-model";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const INVALID_PROJECT = "Wybierz inny projekt.";
const UNTIL_ERROR = "Koniec powtarzania nie może być przed początkiem.";

function timeFromMinutes(minutes: number): string {
  const hours = String(Math.floor(minutes / 60)).padStart(2, "0");
  const minutesText = String(minutes % 60).padStart(2, "0");
  return `${hours}:${minutesText}:00`;
}

export async function createBlock(input: {
  title: string;
  categoryId: string | null;
  date: IsoDate;
  startMin: number;
  durationMin: number;
  recurrence: Recurrence | null;
  note: string;
  remind: boolean;
  tasks?: string[];
  project?: { id: string; origin: "project" | "calendar" } | null;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = createBlockSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? SAVE_ERROR,
    };
  }
  const fields = parsed.data;

  // RLS hides other people's categories, so no row also means "not yours"
  if (fields.categoryId !== null) {
    const { data: category } = await supabase
      .from("categories")
      .select("id, is_system")
      .eq("id", fields.categoryId)
      .maybeSingle();
    if (!category || category.is_system) {
      return { ok: false, message: "Wybierz inną kategorię." };
    }
  }

  // Only the user's own project (RLS hides others), in progress or planned
  if (fields.project) {
    const { data: project, error } = await supabase
      .from("projects")
      .select("id")
      .eq("id", fields.project.id)
      .is("deleted_at", null)
      .in("status", ["wip", "plan"])
      .maybeSingle();
    if (error) return { ok: false, message: SAVE_ERROR };
    if (!project) return { ok: false, message: INVALID_PROJECT };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("user_id", user.id)
    .maybeSingle();
  const timeZone = safeTimezone(profile?.timezone);

  // A series cannot start on a day that does not belong to it
  const startDate = normalizeSeriesStart(fields.date, fields.recurrence);

  const { data: block, error } = await supabase
    .from("blocks")
    .insert({
      user_id: user.id,
      title: fields.title,
      category_id: fields.categoryId,
      note: fields.note,
      start_local: `${startDate}T${timeFromMinutes(fields.startMin)}`,
      duration_min: fields.durationMin,
      timezone: timeZone,
      recurrence: fields.recurrence as Json | null,
      remind: fields.remind,
    })
    .select("id")
    .single();
  if (error || !block) return { ok: false, message: SAVE_ERROR };

  if (fields.project) {
    const { error } = await supabase.rpc("set_block_project", {
      p_block: block.id,
      p_project: fields.project.id,
      p_origin: fields.project.origin,
    });
    if (error) {
      // Do not leave a block without the project the user asked for
      await supabase.from("blocks").delete().eq("id", block.id);
      return { ok: false, message: SAVE_ERROR };
    }
  }

  if (fields.tasks && fields.tasks.length > 0) {
    const { error } = await supabase.from("tasks").insert(
      fields.tasks.map((title, i) => ({
        user_id: user.id,
        title,
        block_id: block.id,
        occurrence_date: startDate,
        due_date: startDate,
        position: i,
      })),
    );
    if (error) {
      // Do not leave a block without the tasks the user asked for
      await supabase.from("blocks").delete().eq("id", block.id);
      return { ok: false, message: SAVE_ERROR };
    }
  }

  revalidatePath("/kalendarz");
  revalidatePath("/dzis");
  revalidatePath("/nawyki");
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return { ok: true, id: block.id };
}

// Changes or deletes a block occurrence in the given scope. `date` is the ORIGINAL date of the occurrence. The result
// has the `id` of the new series after a split, and `date` when this occurrence now has another original date.
export async function changeOccurrence(input: {
  blockId: string;
  date: IsoDate;
  scope: Scope;
  patch?: BlockPatch;
  delete?: boolean;
  discard?: boolean;
  undo?: boolean;
}): Promise<ActionResult & { date?: IsoDate }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = changeOccurrenceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? SAVE_ERROR,
    };
  }
  const fields = parsed.data;
  const patch: BlockPatch = fields.patch ?? {};

  const loaded = await loadOccurrence(supabase, fields.blockId, fields.date);
  if (!loaded) {
    return { ok: false, message: "Nie znaleziono tego wystąpienia." };
  }
  const { block, occurrence } = loaded;

  if (patch.categoryId) {
    const { data: category } = await supabase
      .from("categories")
      .select("id, is_system")
      .eq("id", patch.categoryId)
      .maybeSingle();
    if (!category || category.is_system) {
      return { ok: false, message: "Wybierz inną kategorię." };
    }
  }

  // Any status is allowed, because Undo can bring back a project that is on hold or finished;
  // RLS still limits it to the user's own ones
  if (patch.project) {
    const { data: project, error } = await supabase
      .from("projects")
      .select("id")
      .eq("id", patch.project.id)
      .is("deleted_at", null)
      .maybeSingle();
    if (error) return { ok: false, message: SAVE_ERROR };
    if (!project) return { ok: false, message: INVALID_PROJECT };
  }

  // The database does not limit exceptions, so midnight is checked here, before planning. "Only this" looks at the
  // occurrence, the other scopes at the block itself.
  if (fields.delete !== true) {
    const blockStartMin =
      Number(block.start_local.slice(11, 13)) * 60 +
      Number(block.start_local.slice(14, 16));
    const baseStart =
      fields.scope === "this" ? occurrence.startMin : blockStartMin;
    const baseDuration =
      fields.scope === "this" ? occurrence.durationMin : block.duration_min;
    const finalStart = patch.startMin ?? baseStart;
    const finalDuration = patch.durationMin ?? baseDuration;
    if (finalStart + finalDuration > 1440) {
      return { ok: false, message: "Blok nie może przechodzić przez północ." };
    }
  }

  const plan = planScopeChange({
    block,
    occurrence,
    scope: fields.scope,
    patch,
    delete: fields.delete,
  });

  if (plan.kind === "reject") {
    return { ok: false, message: plan.message };
  }

  if (plan.kind === "upsertException") {
    const { error } = await supabase
      .from("block_exceptions")
      .upsert(plan.row, { onConflict: "block_id,occurrence_date" });
    if (error) return { ok: false, message: SAVE_ERROR };

    // The due date of an occurrence's tasks follows the occurrence: the new day after a move, the original one after
    // moving back. This keeps the tasks in the week where the block is shown.
    const newDay = (
      plan.row.new_start_local ?? plan.row.occurrence_date
    ).slice(0, 10);
    const { error: tasksError } = await supabase
      .from("tasks")
      .update({ due_date: newDay })
      .eq("block_id", plan.row.block_id)
      .eq("occurrence_date", plan.row.occurrence_date);
    if (tasksError) return { ok: false, message: SAVE_ERROR };
  }

  if (plan.kind === "deleteException") {
    const { error } = await supabase
      .from("block_exceptions")
      .delete()
      .eq("block_id", block.id)
      .eq("occurrence_date", plan.date);
    if (error) return { ok: false, message: SAVE_ERROR };

    // The tasks return to the original day of the occurrence, as when it is moved back
    const { error: tasksError } = await supabase
      .from("tasks")
      .update({ due_date: plan.date })
      .eq("block_id", block.id)
      .eq("occurrence_date", plan.date);
    if (tasksError) return { ok: false, message: SAVE_ERROR };
  }

  if (plan.kind === "deleteBlock") {
    // To the Trash with tasks, statuses and links; undoing an add deletes at once (a foreign key removes the tasks)
    if (fields.discard) {
      const { data: deleted, error } = await supabase.from("blocks").delete().eq("id", block.id).select("id");
      if (error || !deleted || deleted.length === 0) return { ok: false, message: SAVE_ERROR };
    } else {
      const { error } = await supabase.rpc("trash_block", { p_id: block.id });
      if (error) return { ok: false, message: SAVE_ERROR };
      revalidatePath("/ustawienia/kosz");
    }
  }

  let newId: string | null = null;
  let newDate: IsoDate = fields.date;
  if (plan.kind === "split") {
    // The new repetition must include the day the series is split at
    const newRecurrence = patch.recurrence;
    if (
      !plan.delete &&
      newRecurrence?.until !== undefined &&
      newRecurrence.until < plan.from
    ) {
      return { ok: false, message: UNTIL_ERROR };
    }
    if (
      !plan.delete &&
      newRecurrence &&
      normalizeSeriesStart(plan.from, newRecurrence) !== plan.from
    ) {
      return {
        ok: false,
        message: "Nowe powtarzanie musi obejmować ten dzień.",
      };
    }
    const { data, error } = await supabase.rpc("split_block_series", {
      p_block_id: block.id,
      p_from: plan.from,
      p_patch: plan.patch as Json,
      p_delete: plan.delete,
    });
    if (error) return { ok: false, message: SAVE_ERROR };
    newId = data;
    newDate = patch.date ?? fields.date;

    // Statuses from the split day on move to the new series. The error is ignored: the status matters less than the
    // calendar change.
    if (newId) {
      await supabase
        .from("block_statuses")
        .update({ block_id: newId })
        .eq("block_id", block.id)
        .gte("occurrence_date", plan.from);
    }
  }

  if (plan.kind === "deleteTasksAndCancel") {
    // Cancel first, then the tasks: if the second save fails, hidden tasks are left over instead of a live occurrence
    // that lost its list
    const { error: exceptionError } = await supabase.from("block_exceptions").upsert(
      {
        block_id: block.id,
        user_id: block.user_id,
        occurrence_date: plan.date,
        kind: "cancelled",
      },
      { onConflict: "block_id,occurrence_date" },
    );
    if (exceptionError) return { ok: false, message: SAVE_ERROR };

    const { error: tasksError } = await supabase
      .from("tasks")
      .delete()
      .eq("block_id", block.id)
      .eq("occurrence_date", plan.date);
    if (tasksError) return { ok: false, message: SAVE_ERROR };
  }

  if (plan.kind === "updateBlock") {
    const p = plan.patch;
    const blockDate = block.start_local.slice(0, 10);
    const blockStartMin =
      Number(block.start_local.slice(11, 13)) * 60 +
      Number(block.start_local.slice(14, 16));

    const newStart = p.startMin ?? blockStartMin;

    const changes: Database["public"]["Tables"]["blocks"]["Update"] = {
      updated_at: new Date().toISOString(),
    };
    if (p.title !== undefined) changes.title = p.title;
    if (p.categoryId !== undefined) changes.category_id = p.categoryId;
    if (p.note !== undefined) changes.note = p.note;
    if (p.remind !== undefined) changes.remind = p.remind;
    if (p.durationMin !== undefined) changes.duration_min = p.durationMin;
    if (p.recurrence !== undefined)
      changes.recurrence = p.recurrence as Json | null;

    const rec =
      p.recurrence !== undefined
        ? p.recurrence
        : (block.recurrence as Recurrence | null);
    let startDate = blockDate;
    if (
      p.date !== undefined ||
      p.startMin !== undefined ||
      p.recurrence !== undefined
    ) {
      // A series cannot start on a day that does not belong to it
      startDate = normalizeSeriesStart(p.date ?? blockDate, rec);
      changes.start_local = `${startDate}T${timeFromMinutes(newStart)}`;
    }
    if (rec?.until !== undefined && rec.until < startDate) {
      return { ok: false, message: UNTIL_ERROR };
    }

    // The project goes before the block: a retry after an error must not move the series twice
    if (p.project !== undefined) {
      const { error: projectError } = await supabase.rpc("set_block_project", {
        p_block: block.id,
        p_project: p.project?.id ?? null,
        p_origin: p.project?.origin ?? null,
      });
      if (projectError) return { ok: false, message: SAVE_ERROR };
    }

    const { data: updated, error } = await supabase
      .from("blocks")
      .update(changes)
      .eq("id", block.id)
      .select("id");
    if (error || !updated || updated.length === 0) {
      return { ok: false, message: SAVE_ERROR };
    }

    // Where the edited occurrence is now: the series moves by as many days as its start, and a day outside the new
    // pattern goes to the nearest one that belongs to it
    if (rec === null) newDate = startDate;
    else {
      const shifted = addDays(fields.date, Math.round((Date.parse(p.date ?? blockDate) - Date.parse(blockDate)) / 86_400_000));
      const series = { ...block, start_local: changes.start_local ?? block.start_local, recurrence: rec as Json };
      newDate = expandOccurrences([series], [], shifted, addDays(shifted, 7))[0]?.key.slice(-10) ?? shifted;
    }

    // Tasks on dates that are no longer occurrences of the changed series are deleted (a task does not exist without
    // its block)
    if (changes.start_local !== undefined || changes.recurrence !== undefined) {
      const { data: tasks } = await supabase
        .from("tasks")
        .select("id, occurrence_date")
        .eq("block_id", block.id);
      const pinned = tasks ?? [];
      const oneOffMoved =
        block.recurrence === null &&
        changes.recurrence === undefined &&
        startDate !== blockDate;
      if (oneOffMoved) {
        // The status follows the block to the new date. The error is ignored: the status matters less than the calendar
        // change.
        await supabase
          .from("block_statuses")
          .update({ occurrence_date: startDate })
          .eq("block_id", block.id)
          .eq("occurrence_date", blockDate);
        if (pinned.length > 0) {
          const { error: moveError } = await supabase
            .from("tasks")
            .update({ occurrence_date: startDate, due_date: startDate })
            .eq("block_id", block.id);
          if (moveError) return { ok: false, message: SAVE_ERROR };
        }
      } else if (pinned.length > 0) {
        const dates = pinned.map((t) => t.occurrence_date).sort();
        const newBlock = {
          ...block,
          start_local: changes.start_local ?? block.start_local,
          recurrence:
            changes.recurrence === undefined
              ? block.recurrence
              : changes.recurrence,
        };
        const seriesDays = new Set(
          expandOccurrences([newBlock], [], dates[0], dates[dates.length - 1]).map(
            (o) => o.key.slice(-10),
          ),
        );
        const toDelete = pinned
          .filter((t) => !seriesDays.has(t.occurrence_date))
          .map((t) => t.id);
        if (toDelete.length > 0) {
          const { error: deleteError } = await supabase
            .from("tasks")
            .delete()
            .in("id", toDelete);
          if (deleteError) return { ok: false, message: SAVE_ERROR };
        }
      }

      // A series turned into a one-off block loses ALL its exceptions (like the split in SQL): a cancellation on the
      // block's day would hide it, and a change would overwrite its time and title
      const becameOneOff = changes.recurrence === null;
      if (becameOneOff) {
        const { error: exceptionsError } = await supabase
          .from("block_exceptions")
          .delete()
          .eq("block_id", block.id);
        if (exceptionsError) return { ok: false, message: SAVE_ERROR };
      }

      // Exceptions on days that no longer belong to the series are deleted, both cancelled and modified, so that they
      // do not come back with the next change of the series
      const { data: exceptions } = await supabase
        .from("block_exceptions")
        .select("occurrence_date")
        .eq("block_id", block.id);
      if (!becameOneOff && exceptions && exceptions.length > 0) {
        const dates = exceptions.map((e) => e.occurrence_date).sort();
        const newBlock = {
          ...block,
          start_local: changes.start_local ?? block.start_local,
          recurrence:
            changes.recurrence === undefined
              ? block.recurrence
              : changes.recurrence,
        };
        const seriesDays = new Set(
          expandOccurrences([newBlock], [], dates[0], dates[dates.length - 1]).map(
            (o) => o.key.slice(-10),
          ),
        );
        const orphans = dates.filter((d) => !seriesDays.has(d));
        if (orphans.length > 0) {
          const { error: exceptionsError } = await supabase
            .from("block_exceptions")
            .delete()
            .eq("block_id", block.id)
            .in("occurrence_date", orphans);
          if (exceptionsError) return { ok: false, message: SAVE_ERROR };
        }
      }
    }
  }

  // How many times this one occurrence went to a later day. The error is ignored: the block has already moved and the
  // counter is secondary. The status is left alone.
  const isOneOff = block.recurrence === null && !patch.recurrence;
  if (!fields.delete && patch.date !== undefined && (isOneOff || (block.recurrence !== null && fields.scope === "this"))) {
    if (fields.undo ? patch.date < occurrence.date : patch.date > occurrence.date) {
      const key = isOneOff ? patch.date : fields.date;
      const { data: row, error } = await supabase.from("block_statuses").select("moves").eq("block_id", block.id).eq("occurrence_date", key).maybeSingle();
      const moves = row?.moves ?? 0;
      if (!error && !fields.undo) {
        await supabase
          .from("block_statuses")
          .upsert({ block_id: block.id, user_id: user.id, occurrence_date: key, moves: moves + 1, moved_at: new Date().toISOString() }, { onConflict: "block_id,occurrence_date" });
      } else if (!error && moves > 0) {
        await supabase.from("block_statuses").update({ moves: moves - 1 }).eq("block_id", block.id).eq("occurrence_date", key);
      }
    }
  }

  revalidatePath("/kalendarz");
  revalidatePath("/dzis");
  revalidatePath("/nawyki");
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return { ok: true, ...(newId && { id: newId }), ...(newDate !== fields.date && { date: newDate }) };
}

type Taken = Busy & { key: string; title: string; color: string };

// All occurrences (no category filter), workouts and timed trip entries of the range, without the one being moved
async function takenTimes(
  excludeKey: string | null,
  rangeFrom: (today: IsoDate) => { from: IsoDate; to: IsoDate },
  withTrips: boolean,
): Promise<{ ok: true; busy: Taken[] } | { ok: false }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  if (excludeKey !== null && typeof excludeKey !== "string") return { ok: false };
  try {
    const profile = await loadCalendarProfile(supabase, user.id);
    const today = todayIso(profile.timezone);
    const nowMin = minutesNow(profile.timezone);
    const range = rangeFrom(today);
    const [calendar, trips] = await Promise.all([
      loadCalendar(supabase, user.id, range, profile, today, { allWorkouts: true }),
      withTrips ? loadTripEvents(supabase, user.id, range) : null,
    ]);
    const colors = new Map(calendar.categories.map((c) => [c.id, c.color]));
    return {
      ok: true,
      busy: [
        ...expandOccurrences(calendar.blocks, calendar.exceptions, range.from, range.to)
          .filter((o) => o.key !== excludeKey)
          .map((o) => ({
            key: o.key,
            title: o.title,
            color: (o.categoryId && colors.get(o.categoryId)) || "#a3a3a3",
            day: o.date,
            startMin: o.startMin,
            endMin: o.startMin + o.durationMin,
          })),
        // A missed workout does not take up time
        ...calendar.sport
          .filter((i) => sportStatus(i, { today, nowMin }) !== "missed" && i.key !== excludeKey)
          .map((i) => ({ key: i.key, title: i.title, color: SPORT_COLOR, day: i.date, startMin: i.startMin, endMin: i.startMin + i.durationMin })),
        ...(trips?.trips ?? [])
          .flatMap((t) => tripEvents(t, range.from, range.to, trips!.context))
          .flatMap((e) => (e.startMin === null || e.endMin === null ? [] : [{ key: e.key, title: e.title, color: TRIP_COLOR, day: e.date, startMin: e.startMin, endMin: e.endMin }])),
      ],
    };
  } catch {
    return { ok: false };
  }
}

// Busy times for the "leave or move" dialog, as on Today: from today to today+6 in the profile time zone. With `day`
// (the workout plan dialog) only that day and its neighbours, because a block can cross midnight.
export async function loadMoveBusy(
  excludeKey: string | null,
  day?: IsoDate,
): Promise<{ ok: true; busy: (Busy & { title: string })[] } | { ok: false }> {
  if (day !== undefined && !isoDateSchema.safeParse(day).success) return { ok: false };
  const result = await takenTimes(excludeKey, (today) => (day ? { from: addDays(day, -1), to: addDays(day, 1) } : { from: today, to: addDays(today, 6) }), false);
  return result.ok ? { ok: true, busy: result.busy.map(({ title, day, startMin, endMin }) => ({ title, day, startMin, endMin })) } : result;
}

// Two weeks from the given day for "Wybierz termin", with the day before, because a workout can end after midnight
export async function loadSlotBusy(excludeKey: string | null, from: IsoDate): Promise<{ ok: true; busy: Taken[] } | { ok: false }> {
  if (!isoDateSchema.safeParse(from).success) return { ok: false };
  return takenTimes(excludeKey, () => ({ from: addDays(from, -1), to: addDays(from, 13) }), true);
}
