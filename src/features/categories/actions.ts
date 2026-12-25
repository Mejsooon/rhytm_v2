"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/features/calendar/schemas";
import { CATEGORY_COLOR_VALUES } from "./colors";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";

const nameSchema = z
  .string()
  .trim()
  .min(1, "Podaj nazwę kategorii.")
  .max(30, "Nazwa może mieć maksymalnie 30 znaków.");
const colorSchema = z
  .string()
  .refine((c) => CATEGORY_COLOR_VALUES.includes(c), "Wybierz kolor z palety.");

export async function createCategory(input: {
  id?: string;
  name: string;
  color: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = z
    .object({ id: idSchema.optional(), name: nameSchema, color: colorSchema })
    .safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? SAVE_ERROR,
    };
  }

  const { data: last } = await supabase
    .from("categories")
    .select("position")
    .eq("user_id", user.id)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data, error } = await supabase
    .from("categories")
    .insert({
      ...(parsed.data.id && { id: parsed.data.id }),
      user_id: user.id,
      name: parsed.data.name,
      color: parsed.data.color,
      position: (last?.position ?? 0) + 1,
      is_system: false,
    })
    .select("id")
    .single();
  if (error?.message.includes("row_limit")) return { ok: false, message: "Możesz mieć najwyżej 100 kategorii." };
  if (error || !data) return { ok: false, message: SAVE_ERROR };

  revalidatePath("/kalendarz");
  revalidatePath("/ustawienia/kalendarz");
  return { ok: true, id: data.id };
}

export async function updateCategory(input: {
  id: string;
  name?: string;
  color?: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = z
    .object({
      id: idSchema,
      name: nameSchema.optional(),
      color: colorSchema.optional(),
    })
    .safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? SAVE_ERROR,
    };
  }
  const values = parsed.data;

  const { data: category } = await supabase
    .from("categories")
    .select("id, is_system")
    .eq("id", values.id)
    .maybeSingle();
  if (!category || category.is_system) {
    return { ok: false, message: "Tej kategorii nie można edytować." };
  }

  const changes: { name?: string; color?: string } = {};
  if (values.name !== undefined) changes.name = values.name;
  if (values.color !== undefined) changes.color = values.color;

  const { data, error } = await supabase
    .from("categories")
    .update(changes)
    .eq("id", values.id)
    .select("id");
  if (error || !data || data.length === 0)
    return { ok: false, message: SAVE_ERROR };

  revalidatePath("/kalendarz");
  revalidatePath("/ustawienia/kalendarz");
  return { ok: true };
}

// Works for system categories too
export async function setCategoryHidden(input: {
  id: string;
  hidden: boolean;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = z
    .object({ id: idSchema, hidden: z.boolean() })
    .safeParse(input);
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };

  const { data, error } = await supabase
    .from("categories")
    .update({ hidden: parsed.data.hidden })
    .eq("id", parsed.data.id)
    .select("id");
  if (error || !data || data.length === 0)
    return { ok: false, message: SAVE_ERROR };

  revalidatePath("/kalendarz");
  revalidatePath("/ustawienia/kalendarz");
  return { ok: true };
}

// -1 = up, 1 = down; works for system categories too
export async function moveCategory(input: {
  id: string;
  dir: -1 | 1;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = z
    .object({ id: idSchema, dir: z.union([z.literal(-1), z.literal(1)]) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };

  // The database swaps both positions in one transaction, so there is no race
  const { error } = await supabase.rpc("move_category", {
    p_id: parsed.data.id,
    p_dir: parsed.data.dir,
  });
  if (error) return { ok: false, message: SAVE_ERROR };

  revalidatePath("/kalendarz");
  revalidatePath("/ustawienia/kalendarz");
  return { ok: true };
}

// Blocks lose the category through ON DELETE SET NULL
export async function deleteCategory(input: {
  id: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = z.object({ id: idSchema }).safeParse(input);
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };

  const { data: category } = await supabase
    .from("categories")
    .select("id, is_system")
    .eq("id", parsed.data.id)
    .maybeSingle();
  if (!category || category.is_system) {
    return { ok: false, message: "Tej kategorii nie można usunąć." };
  }

  const { data, error } = await supabase
    .from("categories")
    .delete()
    .eq("id", parsed.data.id)
    .select("id");
  if (error || !data || data.length === 0)
    return { ok: false, message: SAVE_ERROR };

  revalidatePath("/kalendarz");
  revalidatePath("/ustawienia/kalendarz");
  return { ok: true };
}
