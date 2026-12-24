"use server";

// Confirming and moving block occurrences on Today. `date` is always the ORIGINAL date of the occurrence (the key in
// block_statuses, tasks and block_exceptions).
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { pastMoment } from "@/lib/time/past-moment";
import { safeTimezone } from "@/lib/time/timezones";
import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { changeOccurrence } from "@/features/calendar/actions";
import { loadOccurrence } from "@/features/calendar/load-occurrence";
import { minutesNow } from "@/features/calendar/load-calendar";
import { idSchema, isoDateSchema, taskTitleSchema } from "@/features/calendar/schemas";
import { awayClock } from "./away-clock";
import type { MissReason } from "./status-model";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const ON_OCCURRENCE = { onConflict: "block_id,occurrence_date" };

const reasonSchema = z.enum(["no_time", "tired", "unexpected", "forgot"]).nullable().optional();
const slotSchema = z.object({ date: isoDateSchema, startMin: z.number().int().min(0).max(1439) });

const setBlockStatusSchema = z
  .object({
    blockId: idSchema,
    date: isoDateSchema,
    status: z.enum(["done", "partial", "missed"]).nullable(),
    reason: reasonSchema,
    at: z.iso.datetime().optional(),
  })
  .refine((s) => !s.reason || s.status === "missed", { message: SAVE_ERROR });

const moveOccurrenceSchema = z.object({
  blockId: idSchema,
  date: isoDateSchema,
  to: slotSchema,
  scope: z.enum(["all", "rest"]),
});

const saveDaySummarySchema = z.object({
  items: z
    .array(
      z
        .object({
          blockId: idSchema,
          date: isoDateSchema,
          status: z.enum(["done", "missed", "move"]),
          reason: reasonSchema,
          to: slotSchema.optional(),
        })
        .refine((p) => (!p.reason || p.status === "missed") && (p.status !== "move" || p.to !== undefined), {
          message: SAVE_ERROR,
        }),
    )
    .min(1)
    .max(200),
});

// Sets or clears (null) the status of an occurrence that has already started. Leaves the move counter alone. On an old
// database (a check without 'partial', error 23514) "partial" is saved as "done" with the `fallback` flag. `at`: when
// the user decided, if the phone sends it later.
export async function setBlockStatus(input: {
  blockId: string;
  date: IsoDate;
  status: "done" | "partial" | "missed" | null;
  reason?: MissReason | null;
  at?: string;
}): Promise<ActionResult & { fallback?: true }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = setBlockStatusSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? SAVE_ERROR };
  }
  const data = parsed.data;

  // The phone drops a change after any other message than SAVE_ERROR, so a failed query must not look like a refusal
  const loaded = await loadOccurrence(supabase, data.blockId, data.date, { strict: true }).catch(() => "failed" as const);
  if (loaded === "failed") return { ok: false, message: SAVE_ERROR };
  if (!loaded) return { ok: false, message: "Nie znaleziono tego wystąpienia." };
  const { occurrence } = loaded;

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("user_id", user.id)
    .maybeSingle();
  if (profileError) return { ok: false, message: SAVE_ERROR };
  const timezone = safeTimezone(profile?.timezone);
  // The day and start of the occurrence after a possible move; during a trip the destination time also decides
  const notStarted = (clock: { today: IsoDate; nowMin: number }) => occurrence.date > clock.today || (occurrence.date === clock.today && clock.nowMin < occurrence.startMin);
  if (notStarted({ today: todayIso(timezone), nowMin: minutesNow(timezone) }) && notStarted((await awayClock(supabase, user.id)) ?? { today: "", nowMin: 0 })) {
    return { ok: false, message: "Ten blok jeszcze się nie zaczął." };
  }

  const row = {
    block_id: data.blockId,
    user_id: user.id,
    occurrence_date: data.date,
    status: data.status,
    reason: data.status === "missed" ? (data.reason ?? null) : null,
    decided_at: data.status === null ? null : pastMoment(data.at),
  };
  let { error } = await supabase.from("block_statuses").upsert(row, ON_OCCURRENCE);
  const fallback = error?.code === "23514" && data.status === "partial";
  if (fallback) ({ error } = await supabase.from("block_statuses").upsert({ ...row, status: "done" }, ON_OCCURRENCE));
  if (error) return { ok: false, message: SAVE_ERROR };

  revalidatePath("/dzis");
  revalidatePath("/kalendarz");
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return fallback ? { ok: true, fallback: true } : { ok: true };
}

// Moves an occurrence: the whole block ("all", like a move in the calendar) or only the open tasks to a new one-off
// block ("rest", the original is marked as done).
export async function moveOccurrence(input: {
  blockId: string;
  date: IsoDate;
  to: { date: IsoDate; startMin: number };
  scope: "all" | "rest";
}): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = moveOccurrenceSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? SAVE_ERROR };
  }
  const data = parsed.data;

  const loaded = await loadOccurrence(supabase, data.blockId, data.date);
  if (!loaded) {
    // A moved one-off block has a key with the new date: a second click is not an error
    const alreadyThere = await loadOccurrence(supabase, data.blockId, data.to.date);
    if (alreadyThere && !alreadyThere.occurrence.recurring && alreadyThere.occurrence.startMin === data.to.startMin) {
      return { ok: true };
    }
    return { ok: false, message: "Nie znaleziono tego wystąpienia." };
  }
  const { block, occurrence } = loaded;

  // The occurrence is already in this slot (such as a second click): nothing to do
  if (occurrence.date === data.to.date && occurrence.startMin === data.to.startMin) {
    return { ok: true };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("user_id", user.id)
    .maybeSingle();
  const timezone = safeTimezone(profile?.timezone);
  const hasPassed = (clock: { today: IsoDate; nowMin: number }) => data.to.date < clock.today || (data.to.date === clock.today && data.to.startMin < clock.nowMin);
  if (hasPassed({ today: todayIso(timezone), nowMin: minutesNow(timezone) }) && hasPassed((await awayClock(supabase, user.id)) ?? { today: "9999-12-31", nowMin: 0 })) {
    return { ok: false, message: "Wybierz termin w przyszłości." };
  }

  // The move counter is read before the change, because a one-off block changes the date in its key
  const { data: row } = await supabase
    .from("block_statuses")
    .select("moves, moved_at")
    .eq("block_id", data.blockId)
    .eq("occurrence_date", data.date)
    .maybeSingle();
  const now = new Date().toISOString();
  // Only a later day counts, as in changeOccurrence
  const isLater = data.to.date > occurrence.date;
  const moves = (row?.moves ?? 0) + (isLater ? 1 : 0);
  const movedAt = isLater ? now : (row?.moved_at ?? null);

  if (data.scope === "all") {
    const result = await changeOccurrence({
      blockId: data.blockId,
      date: data.date,
      scope: "this",
      patch: { date: data.to.date, startMin: data.to.startMin },
    });
    if (!result.ok) return result;

    // A series occurrence keeps its key, a one-off block gets the new date. In the new slot the occurrence is planned
    // again, so the status is cleared. The error is ignored: the block has already moved and the counter is secondary.
    await supabase.from("block_statuses").upsert(
      {
        block_id: data.blockId,
        user_id: user.id,
        occurrence_date: occurrence.recurring ? data.date : data.to.date,
        status: null,
        reason: null,
        decided_at: null,
        moves,
        moved_at: movedAt,
      },
      ON_OCCURRENCE,
    );

    revalidatePath("/dzis");
    revalidatePath("/kalendarz");
    revalidatePath("/nauka");
    revalidatePath("/nauka/kursy");
    revalidatePath("/projekty");
    revalidatePath("/projekty/[id]", "page");
    return { ok: true };
  }

  // Moving only the open tasks makes sense only when some are done (0 < d < t)
  const { data: tasks, error: tasksError } = await supabase
    .from("tasks")
    .select("id, done")
    .eq("block_id", data.blockId)
    .eq("occurrence_date", data.date);
  if (tasksError || !tasks) return { ok: false, message: SAVE_ERROR };
  const openIds = tasks.filter((t) => !t.done).map((t) => t.id);
  if (openIds.length === 0 || openIds.length === tasks.length) {
    return { ok: false, message: SAVE_ERROR };
  }
  if (data.to.startMin + occurrence.durationMin > 1440) {
    return { ok: false, message: "Blok nie może przechodzić przez północ." };
  }

  // The new block belongs to the original's project, also one in Trash (after a restore both come back)
  const { data: link, error: linkError } = await supabase
    .from("project_blocks")
    .select("project_id, origin")
    .eq("block_id", data.blockId)
    .maybeSingle();
  if (linkError) return { ok: false, message: SAVE_ERROR };

  const hh = String(Math.floor(data.to.startMin / 60)).padStart(2, "0");
  const mm = String(data.to.startMin % 60).padStart(2, "0");
  const { data: newBlock, error: blockError } = await supabase
    .from("blocks")
    .insert({
      user_id: user.id,
      title: occurrence.title,
      category_id: occurrence.categoryId,
      note: occurrence.note,
      remind: occurrence.remind,
      duration_min: occurrence.durationMin,
      timezone: block.timezone,
      start_local: `${data.to.date}T${hh}:${mm}:00`,
      recurrence: null,
    })
    .select("id")
    .single();
  if (blockError || !newBlock) return { ok: false, message: SAVE_ERROR };

  // Before the tasks: a project task would link the new block itself as "calendar". A project has one
  // series block, hence "project".
  if (link) {
    const { error: projectError } = await supabase.rpc("set_block_project", {
      p_block: newBlock.id,
      p_project: link.project_id,
      p_origin: link.origin === "series" ? "project" : link.origin,
    });
    if (projectError) {
      await supabase.from("blocks").delete().eq("id", newBlock.id);
      return { ok: false, message: SAVE_ERROR };
    }
  }

  const { error: moveError } = await supabase
    .from("tasks")
    .update({ block_id: newBlock.id, occurrence_date: data.to.date, due_date: data.to.date })
    .in("id", openIds);
  if (moveError) {
    // Without tasks the new block would be an empty copy
    await supabase.from("blocks").delete().eq("id", newBlock.id);
    return { ok: false, message: SAVE_ERROR };
  }

  // The error is ignored: the tasks have already moved and a retry would create a second block
  await supabase.from("block_statuses").upsert(
    {
      block_id: data.blockId,
      user_id: user.id,
      occurrence_date: data.date,
      status: "done",
      reason: null,
      decided_at: now,
      moves,
      moved_at: movedAt,
    },
    ON_OCCURRENCE,
  );

  revalidatePath("/dzis");
  revalidatePath("/kalendarz");
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return { ok: true, id: newBlock.id };
}

// Saves the day summary: statuses in one upsert, then moves of whole blocks one by one.
export async function saveDaySummary(input: {
  items: {
    blockId: string;
    date: IsoDate;
    status: "done" | "missed" | "move";
    reason?: MissReason | null;
    to?: { date: IsoDate; startMin: number };
  }[];
}): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = saveDaySummarySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? SAVE_ERROR };
  }
  const items = parsed.data.items;
  const now = new Date().toISOString();

  // shortcut: statuses without checking that the occurrence has started (the list comes from the blocks to confirm);
  // RLS guards ownership
  const statuses = items
    .filter((p) => p.status !== "move")
    .map((p) => ({
      block_id: p.blockId,
      user_id: user.id,
      occurrence_date: p.date,
      status: p.status as "done" | "missed",
      reason: p.status === "missed" ? (p.reason ?? null) : null,
      decided_at: now,
    }));
  if (statuses.length > 0) {
    const { error } = await supabase.from("block_statuses").upsert(statuses, ON_OCCURRENCE);
    if (error) return { ok: false, message: SAVE_ERROR };
  }

  let savedCount = statuses.length;
  for (const p of items) {
    if (p.status !== "move" || !p.to) continue;
    const result = await moveOccurrence({ blockId: p.blockId, date: p.date, to: p.to, scope: "all" });
    if (!result.ok) {
      return { ok: false, message: `Zapisano ${savedCount} z ${items.length}. Spróbuj ponownie.` };
    }
    savedCount++;
  }

  revalidatePath("/dzis");
  revalidatePath("/kalendarz");
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return { ok: true };
}


// The block_statuses row from before the change (for undo); null = there was no row
export type PrevStatus = {
  status: "done" | "partial" | "missed" | null;
  reason: MissReason | null;
  decidedAt: string | null;
  moves: number;
  movedAt: string | null;
};

const prevStatusSchema = z
  .object({
    status: z.enum(["done", "partial", "missed"]).nullable(),
    reason: reasonSchema,
    decidedAt: z.string().max(40).nullable(),
    moves: z.number().int().min(0).max(999),
    movedAt: z.string().max(40).nullable(),
  })
  .nullable();

const occurrenceKeySchema = z.object({ blockId: idSchema, date: isoDateSchema });

const finishBlockSchema = occurrenceKeySchema.extend({
  status: z.enum(["done", "partial", "missed"]),
  // Open tasks: move to the occurrence `to` or delete
  rest: z
    .discriminatedUnion("kind", [
      z.object({ kind: z.literal("move"), to: occurrenceKeySchema }),
      z.object({ kind: z.literal("delete") }),
    ])
    .nullable(),
});

// A task deleted by finishBlock (to be restored with the same id)
const deletedTaskSchema = z.object({
  id: idSchema,
  title: taskTitleSchema,
  done: z.boolean(),
  done_at: z.string().max(40).nullable(),
  position: z.number().int(),
  due_date: isoDateSchema.nullable(),
  // Missing in data from a tab opened before the Projects deploy (the same for `pinned`)
  project_task_id: idSchema.nullish(),
});

const undoFinishSchema = occurrenceKeySchema.extend({
  undo: z.object({
    status: prevStatusSchema,
    movedIds: z.array(idSchema).max(200),
    dueDate: isoDateSchema,
    deleted: z.array(deletedTaskSchema).max(200),
    // A block without a project that got linked by a moved project task
    pinned: idSchema.nullish(),
  }),
});

export type FinishUndo = z.infer<typeof undoFinishSchema>["undo"];

const restoreSchema = occurrenceKeySchema.extend({
  to: slotSchema.extend({ durationMin: z.number().int().min(5).max(1440) }),
  // undefined = the status is left alone
  status: prevStatusSchema.optional(),
});

const templateSchema = z.object({ items: z.array(occurrenceKeySchema).min(1).max(50) });

async function previousStatus(
  supabase: Awaited<ReturnType<typeof createClient>>,
  blockId: string,
  date: IsoDate,
): Promise<PrevStatus | null> {
  const { data } = await supabase
    .from("block_statuses")
    .select("status, reason, decided_at, moves, moved_at")
    .eq("block_id", blockId)
    .eq("occurrence_date", date)
    .maybeSingle();
  if (!data) return null;
  return {
    status: data.status as PrevStatus["status"],
    reason: data.reason as MissReason | null,
    decidedAt: data.decided_at,
    moves: data.moves,
    movedAt: data.moved_at,
  };
}

// The occurrence's status and the fate of its open tasks. Returns `undo` for undoFinishBlock.
export async function finishBlock(input: {
  blockId: string;
  date: IsoDate;
  status: "done" | "partial" | "missed";
  rest: { kind: "move"; to: { blockId: string; date: IsoDate } } | { kind: "delete" } | null;
}): Promise<{ ok: true; fallback?: true; undo: FinishUndo; moved: number } | { ok: false; message: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = finishBlockSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? SAVE_ERROR };
  const data = parsed.data;

  const loaded = await loadOccurrence(supabase, data.blockId, data.date);
  if (!loaded) return { ok: false, message: "Nie znaleziono tego wystąpienia." };

  // The target must be another occurrence of the user's own (RLS hides other people's blocks)
  let target: { blockId: string; date: IsoDate; day: IsoDate } | null = null;
  if (data.rest?.kind === "move") {
    const { to } = data.rest;
    if (to.blockId === data.blockId && to.date === data.date) return { ok: false, message: SAVE_ERROR };
    const targetOccurrence = await loadOccurrence(supabase, to.blockId, to.date);
    if (!targetOccurrence) return { ok: false, message: "Nie znaleziono bloku, do którego mają trafić zadania." };
    target = { blockId: to.blockId, date: to.date, day: targetOccurrence.occurrence.date };
  }

  const { data: tasks, error: tasksError } = await supabase
    .from("tasks")
    .select("id, title, done, done_at, position, due_date, project_task_id")
    .eq("block_id", data.blockId)
    .eq("occurrence_date", data.date);
  if (tasksError || !tasks) return { ok: false, message: SAVE_ERROR };
  const openTasks = tasks.filter((t) => !t.done);
  const openIds = openTasks.map((t) => t.id);

  // A project task links a block without a project (a database trigger): undo has to unlink it
  let pinned: string | null = null;
  if (target && openTasks.some((t) => t.project_task_id)) {
    const { data: link, error } = await supabase
      .from("project_blocks")
      .select("block_id")
      .eq("block_id", target.blockId)
      .maybeSingle();
    if (error) return { ok: false, message: SAVE_ERROR };
    if (!link) pinned = target.blockId;
  }

  const status = await previousStatus(supabase, data.blockId, data.date);
  // The status goes first: it checks whether the block has started
  const saved = await setBlockStatus({ blockId: data.blockId, date: data.date, status: data.status });
  if (!saved.ok) return saved;

  const undo: FinishUndo = { status, movedIds: [], dueDate: loaded.occurrence.date, deleted: [], pinned };
  if (openIds.length > 0 && data.rest) {
    const { error } = target
      ? await supabase
          .from("tasks")
          .update({ block_id: target.blockId, occurrence_date: target.date, due_date: target.day })
          .in("id", openIds)
      : await supabase.from("tasks").delete().in("id", openIds);
    if (error) {
      // Without the tasks the status would not match the choice, so it goes back to the previous one
      await supabase.from("block_statuses").upsert(
        {
          block_id: data.blockId,
          user_id: user.id,
          occurrence_date: data.date,
          status: status?.status ?? null,
          reason: status?.reason ?? null,
          decided_at: status?.decidedAt ?? null,
        },
        ON_OCCURRENCE,
      );
      return { ok: false, message: SAVE_ERROR };
    }
    if (target) undo.movedIds = openIds;
    else undo.deleted = openTasks;
  }

  revalidatePath("/dzis");
  revalidatePath("/kalendarz");
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return { ok: true, ...(saved.fallback ? { fallback: true as const } : {}), undo, moved: undo.movedIds.length };
}

// Undo of finishBlock: the previous status, tasks return to the occurrence, deleted ones (always open) come back with
// the same id.
export async function undoFinishBlock(input: { blockId: string; date: IsoDate; undo: FinishUndo }): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = undoFinishSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };
  const { blockId, date, undo } = parsed.data;

  const { error } = await supabase.from("block_statuses").upsert(
    {
      block_id: blockId,
      user_id: user.id,
      occurrence_date: date,
      status: undo.status?.status ?? null,
      reason: undo.status?.reason ?? null,
      decided_at: undo.status?.decidedAt ?? null,
    },
    ON_OCCURRENCE,
  );
  if (error) return { ok: false, message: SAVE_ERROR };

  // Returning project tasks would link a block that had no project
  const toUnpin = undo.pinned ? [undo.pinned] : [];
  if (undo.movedIds.length + undo.deleted.length > 0) {
    const { data: link, error: linkError } = await supabase
      .from("project_blocks")
      .select("block_id")
      .eq("block_id", blockId)
      .maybeSingle();
    if (linkError) return { ok: false, message: SAVE_ERROR };
    if (!link) toUnpin.push(blockId);
  }

  if (undo.movedIds.length > 0) {
    const { error: tasksError } = await supabase
      .from("tasks")
      .update({ block_id: blockId, occurrence_date: date, due_date: undo.dueDate })
      .in("id", undo.movedIds);
    if (tasksError) return { ok: false, message: SAVE_ERROR };
  }
  if (undo.deleted.length > 0) {
    // RLS: the block must belong to the user
    const { error: insertError } = await supabase
      .from("tasks")
      .insert(undo.deleted.map((t) => ({ ...t, done: false, done_at: null, user_id: user.id, block_id: blockId, occurrence_date: date })));
    if (insertError) return { ok: false, message: SAVE_ERROR };
  }
  if (toUnpin.length > 0) {
    // The trigger links as "calendar"
    const { error: unpinError } = await supabase.from("project_blocks").delete().in("block_id", toUnpin).eq("origin", "calendar");
    if (unpinError) return { ok: false, message: SAVE_ERROR };
  }

  revalidatePath("/dzis");
  revalidatePath("/kalendarz");
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return { ok: true };
}

// Moves the end of this occurrence by 15 min (the series does not change). `undo` → restoreOccurrence({ to: undo }).
export async function extendOccurrence(input: {
  blockId: string;
  date: IsoDate;
}): Promise<{ ok: true; undo: { date: IsoDate; startMin: number; durationMin: number } } | { ok: false; message: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = occurrenceKeySchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };

  const loaded = await loadOccurrence(supabase, parsed.data.blockId, parsed.data.date);
  if (!loaded) return { ok: false, message: "Nie znaleziono tego wystąpienia." };
  const { occurrence } = loaded;

  const result = await changeOccurrence({
    ...parsed.data,
    scope: "this",
    patch: { durationMin: occurrence.durationMin + 15 },
  });
  if (!result.ok) return result;

  revalidatePath("/dzis");
  return {
    ok: true,
    undo: { date: occurrence.date, startMin: occurrence.startMin, durationMin: occurrence.durationMin },
  };
}

// Undo of a move, an extension or "Na dziś": the occurrence's slot (also in the past) and optionally the previous
// status row. `date` = the CURRENT key of the occurrence (a moved one-off block has a key with the new date).
export async function restoreOccurrence(input: {
  blockId: string;
  date: IsoDate;
  to: { date: IsoDate; startMin: number; durationMin: number };
  status?: PrevStatus | null;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = restoreSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };
  const data = parsed.data;

  const loaded = await loadOccurrence(supabase, data.blockId, data.date);
  if (!loaded) return { ok: false, message: "Nie znaleziono tego wystąpienia." };
  const { occurrence } = loaded;

  if (
    occurrence.date !== data.to.date ||
    occurrence.startMin !== data.to.startMin ||
    occurrence.durationMin !== data.to.durationMin
  ) {
    const result = await changeOccurrence({
      blockId: data.blockId,
      date: data.date,
      scope: "this",
      patch: data.to,
      undo: true,
    });
    if (!result.ok) return result;
  }

  if (data.status !== undefined) {
    // A one-off block changes its key together with the date
    const occurrenceDate = occurrence.recurring ? data.date : data.to.date;
    const p = data.status;
    const { error } = await supabase.from("block_statuses").upsert(
      {
        block_id: data.blockId,
        user_id: user.id,
        occurrence_date: occurrenceDate,
        status: p?.status ?? null,
        reason: p?.reason ?? null,
        decided_at: p?.decidedAt ?? null,
        moves: p?.moves ?? 0,
        moved_at: p?.movedAt ?? null,
      },
      ON_OCCURRENCE,
    );
    if (error) return { ok: false, message: SAVE_ERROR };
    // The row under the old key of a one-off block is no longer valid
    if (occurrenceDate !== data.date) {
      await supabase.from("block_statuses").delete().eq("block_id", data.blockId).eq("occurrence_date", data.date);
    }
  }

  revalidatePath("/dzis");
  revalidatePath("/kalendarz");
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return { ok: true };
}

// One-off blocks today from the chosen occurrences (the same times, names, categories and projects, without tasks).
// Undo = changeOccurrence({ blockId: id, date: today, scope: "this", delete: true, discard: true }) for each id.
export async function insertFromTemplate(input: {
  items: { blockId: string; date: IsoDate }[];
}): Promise<{ ok: true; ids: string[] } | { ok: false; message: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = templateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };

  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("user_id", user.id)
    .maybeSingle();
  const timezone = safeTimezone(profile?.timezone);
  const today = todayIso(timezone);

  const { data: links, error: linksError } = await supabase
    .from("project_blocks")
    .select("block_id, project_id, projects!inner(id)")
    .in("block_id", parsed.data.items.map((item) => item.blockId))
    .is("projects.deleted_at", null)
    .in("projects.status", ["wip", "plan"]);
  if (linksError || !links) return { ok: false, message: SAVE_ERROR };

  const rows = [];
  const pins: { block_id: string; user_id: string; project_id: string; origin: string }[] = [];
  for (const item of parsed.data.items) {
    const loaded = await loadOccurrence(supabase, item.blockId, item.date);
    if (!loaded) return { ok: false, message: "Nie znaleziono tego wystąpienia." };
    const o = loaded.occurrence;
    const hh = String(Math.floor(o.startMin / 60)).padStart(2, "0");
    const mm = String(o.startMin % 60).padStart(2, "0");
    // The id is set here so that the project reaches the right block
    const id = crypto.randomUUID();
    const project = links.find((p) => p.block_id === item.blockId);
    if (project) pins.push({ block_id: id, user_id: user.id, project_id: project.project_id, origin: "calendar" });
    rows.push({
      id,
      user_id: user.id,
      title: o.title,
      category_id: o.categoryId,
      note: o.note,
      remind: o.remind,
      duration_min: o.durationMin,
      timezone,
      start_local: `${today}T${hh}:${mm}:00`,
      recurrence: null,
    });
  }

  const { data, error } = await supabase.from("blocks").insert(rows).select("id");
  if (error || !data) return { ok: false, message: SAVE_ERROR };

  if (pins.length > 0) {
    const { error: pinError } = await supabase.from("project_blocks").insert(pins);
    if (pinError) {
      await supabase.from("blocks").delete().in("id", rows.map((row) => row.id));
      return { ok: false, message: SAVE_ERROR };
    }
  }

  revalidatePath("/dzis");
  revalidatePath("/kalendarz");
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return { ok: true, ids: data.map((b) => b.id) };
}
