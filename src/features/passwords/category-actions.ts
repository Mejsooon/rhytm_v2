"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { BLAD_ZAPISU } from "@/features/pages/messages";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import type { Category } from "./model";

const CATEGORY_NOT_FOUND = "Nie znaleziono kategorii.";
const CATEGORY_TAKEN = "Taka kategoria już jest.";
// Messages for SQL functions (raise exception 'code')
const MESSAGES: Record<string, string> = {
  category_not_found: CATEGORY_NOT_FOUND,
  category_name: "Wpisz nazwę kategorii.",
  category_taken: CATEGORY_TAKEN,
  too_many_categories: "Masz już maksymalną liczbę kategorii (100).",
  last_category: "Ostatniej kategorii nie da się usunąć.",
  category_not_empty: "Ta kategoria ma hasła. Wybierz, dokąd je przenieść.",
};

// An option id is a uuid, but old options may have had other ones
const idSchema = z.string().min(1).max(100);
// JS trim also removes tabs and hard spaces, which SQL (btrim) does not; length in characters, like char_length
const nameSchema = z
  .string()
  .trim()
  .min(1, MESSAGES.category_name)
  .refine((n) => [...n].length <= 30, "Nazwa kategorii może mieć maksymalnie 30 znaków.");
const undoSchema = z.looseObject({
  option: z.looseObject({ id: idSchema, label: z.string() }),
  index: z.number().int().min(0),
  to: idSchema,
  was_default: z.boolean(),
  rows: z.array(idSchema),
});

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase };
}

function refresh() {
  for (const path of ["/hasla", "/ustawienia/kosz"]) revalidatePath(path);
}

// A new category (id null) or a rename. "Cofnij" of a rename = saveCategory with `before`, of a new one =
// deleteCategory(id, null).
export async function saveCategory(i: { id: string | null; name: string }): Promise<ActionResult & { id?: string; before?: Category }> {
  const { supabase } = await requireUser();
  const parsed = z.object({ id: idSchema.nullable(), name: nameSchema }).safeParse(i);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const { id, name } = parsed.data;

  // The previous name for "Cofnij"; read before the save, because it is gone afterwards
  let before: Category | undefined;
  if (id !== null) {
    const { data: field, error: readError } = await supabase
      .from("page_fields")
      .select("config, page_blocks!inner(pages!inner(template_key, is_system))")
      .eq("name", "Kategoria")
      .eq("page_blocks.pages.template_key", "passwords")
      .eq("page_blocks.pages.is_system", true)
      .maybeSingle();
    if (readError) return { ok: false, message: BLAD_ZAPISU };
    const options = ((field?.config as { options?: { id?: unknown; label?: unknown }[] } | null)?.options ?? []).filter((o) => o.id === id);
    if (typeof options[0]?.label !== "string") return { ok: false, message: CATEGORY_NOT_FOUND };
    before = { id, name: options[0].label };
  }

  const { data, error } = await supabase.rpc("save_password_category", { p_id: id, p_name: name });
  if (error || typeof data !== "string") return { ok: false, message: MESSAGES[error?.message ?? ""] ?? BLAD_ZAPISU };
  refresh();
  return before ? { ok: true, id: data, before } : { ok: true, id: data };
}

// to: where to move the entries; null only for a category without live entries (those in the trash go to "Prywatne")
export async function deleteCategory(id: string, to: string | null): Promise<ActionResult & { undo?: Json }> {
  const { supabase } = await requireUser();
  if (!idSchema.safeParse(id).success) return { ok: false, message: CATEGORY_NOT_FOUND };
  if (to !== null && (to === id || !idSchema.safeParse(to).success)) return { ok: false, message: "Wybierz kategorię z listy." };
  const { data, error } = await supabase.rpc("delete_password_category", { p_id: id, p_to: to });
  if (error) return { ok: false, message: MESSAGES[error.message] ?? BLAD_ZAPISU };
  refresh();
  return { ok: true, undo: data };
}

export async function undoDeleteCategory(undo: Json): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const parsed = undoSchema.safeParse(undo);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.rpc("undo_delete_password_category", { p_undo: undo });
  if (error) {
    // Without the name, because this message may stay on the screen after the vault locks
    if (error.message === "category_taken") return { ok: false, message: "Nie można cofnąć: taka kategoria już jest." };
    return { ok: false, message: MESSAGES[error.message] ?? BLAD_ZAPISU };
  }
  refresh();
  return { ok: true };
}
