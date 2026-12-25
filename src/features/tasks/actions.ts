"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { pastMoment } from "@/lib/time/past-moment";
import {
  idSchema,
  isoDateSchema,
  taskTitleSchema,
} from "@/features/calendar/schemas";
import { loadOccurrence } from "@/features/calendar/load-occurrence";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const NOT_FOUND = "Nie znaleziono wystąpienia bloku.";

// `date` is the original date of the occurrence
export async function addTask(input: {
  blockId: string;
  date: IsoDate;
  title: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = z
    .object({ blockId: idSchema, date: isoDateSchema, title: taskTitleSchema })
    .safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? SAVE_ERROR,
    };
  }
  const values = parsed.data;

  // The task is due on the day the occurrence is shown, which may have been moved
  const loaded = await loadOccurrence(supabase, values.blockId, values.date);
  if (!loaded) return { ok: false, message: NOT_FOUND };

  const { data, error } = await supabase
    .from("tasks")
    .insert({
      user_id: user.id,
      title: values.title,
      block_id: values.blockId,
      occurrence_date: values.date,
      due_date: loaded.occurrence.date,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: SAVE_ERROR };

  revalidatePath("/kalendarz");
  revalidatePath("/dzis");
  revalidatePath("/nawyki");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return { ok: true, id: data.id };
}

// `at`: when the user decided, if the phone sends it later
export async function toggleTask(input: {
  id: string;
  done: boolean;
  at?: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = z.object({ id: idSchema, done: z.boolean(), at: z.iso.datetime().optional() }).safeParse(input);
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };

  const { data, error } = await supabase
    .from("tasks")
    .update({
      done: parsed.data.done,
      done_at: parsed.data.done ? pastMoment(parsed.data.at) : null,
    })
    .eq("id", parsed.data.id)
    .select("id");
  if (error || !data || data.length === 0)
    return { ok: false, message: SAVE_ERROR };

  revalidatePath("/kalendarz");
  revalidatePath("/dzis");
  revalidatePath("/nawyki");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return { ok: true };
}

export async function renameTask(input: {
  id: string;
  title: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = z
    .object({ id: idSchema, title: taskTitleSchema })
    .safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? SAVE_ERROR,
    };
  }

  const { data, error } = await supabase
    .from("tasks")
    .update({ title: parsed.data.title })
    .eq("id", parsed.data.id)
    .select("id");
  if (error || !data || data.length === 0)
    return { ok: false, message: SAVE_ERROR };

  revalidatePath("/kalendarz");
  revalidatePath("/dzis");
  revalidatePath("/nawyki");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return { ok: true };
}

export async function deleteTask(input: { id: string }): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = z.object({ id: idSchema }).safeParse(input);
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };

  const { data, error } = await supabase
    .from("tasks")
    .delete()
    .eq("id", parsed.data.id)
    .select("id");
  if (error || !data || data.length === 0)
    return { ok: false, message: SAVE_ERROR };

  revalidatePath("/kalendarz");
  revalidatePath("/dzis");
  revalidatePath("/nawyki");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return { ok: true };
}
