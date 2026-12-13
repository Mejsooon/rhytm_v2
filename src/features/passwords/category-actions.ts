"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { BLAD_ZAPISU } from "@/features/pages/messages";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import type { Category } from "./model";

const BRAK_KATEGORII = "Nie znaleziono kategorii.";
const ZAJETA = "Taka kategoria już jest.";
// Komunikaty z funkcji SQL (raise exception 'kod')
const KOMUNIKATY: Record<string, string> = {
  category_not_found: BRAK_KATEGORII,
  category_name: "Wpisz nazwę kategorii.",
  category_taken: ZAJETA,
  too_many_categories: "Masz już maksymalną liczbę kategorii (100).",
  last_category: "Ostatniej kategorii nie da się usunąć.",
  category_not_empty: "Ta kategoria ma hasła. Wybierz, dokąd je przenieść.",
};

// Id opcji to uuid, ale dawne opcje mogły mieć inne
const idSchema = z.string().min(1).max(100);
// JS trim zdejmuje też tabulatory i twarde spacje, których SQL (btrim) nie zdejmuje; długość w znakach, jak char_length
const nameSchema = z
  .string()
  .trim()
  .min(1, KOMUNIKATY.category_name)
  .refine((n) => [...n].length <= 30, "Nazwa kategorii może mieć maksymalnie 30 znaków.");
const undoSchema = z.looseObject({
  option: z.looseObject({ id: idSchema, label: z.string() }),
  index: z.number().int().min(0),
  to: idSchema,
  was_default: z.boolean(),
  rows: z.array(idSchema),
});

async function zaloguj() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase };
}

function odswiez() {
  for (const adres of ["/hasla", "/ustawienia/kosz"]) revalidatePath(adres);
}

// Nowa kategoria (id null) albo zmiana nazwy. „Cofnij” zmiany = saveCategory z `before`, nowej = deleteCategory(id, null).
export async function saveCategory(i: { id: string | null; name: string }): Promise<ActionResult & { id?: string; before?: Category }> {
  const { supabase } = await zaloguj();
  const parsed = z.object({ id: idSchema.nullable(), name: nameSchema }).safeParse(i);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const { id, name } = parsed.data;

  // Poprzednia nazwa do „Cofnij”; odczyt przed zapisem, bo potem już jej nie ma
  let before: Category | undefined;
  if (id !== null) {
    const { data: pole, error: bladOdczytu } = await supabase
      .from("page_fields")
      .select("config, page_blocks!inner(pages!inner(template_key, is_system))")
      .eq("name", "Kategoria")
      .eq("page_blocks.pages.template_key", "passwords")
      .eq("page_blocks.pages.is_system", true)
      .maybeSingle();
    if (bladOdczytu) return { ok: false, message: BLAD_ZAPISU };
    const opcje = ((pole?.config as { options?: { id?: unknown; label?: unknown }[] } | null)?.options ?? []).filter((o) => o.id === id);
    if (typeof opcje[0]?.label !== "string") return { ok: false, message: BRAK_KATEGORII };
    before = { id, name: opcje[0].label };
  }

  const { data, error } = await supabase.rpc("save_password_category", { p_id: id, p_name: name });
  if (error || typeof data !== "string") return { ok: false, message: KOMUNIKATY[error?.message ?? ""] ?? BLAD_ZAPISU };
  odswiez();
  return before ? { ok: true, id: data, before } : { ok: true, id: data };
}

// to: dokąd przenieść wpisy; null tylko przy kategorii bez żywych wpisów (te z Kosza idą do „Prywatne”)
export async function deleteCategory(id: string, to: string | null): Promise<ActionResult & { undo?: Json }> {
  const { supabase } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_KATEGORII };
  if (to !== null && (to === id || !idSchema.safeParse(to).success)) return { ok: false, message: "Wybierz kategorię z listy." };
  const { data, error } = await supabase.rpc("delete_password_category", { p_id: id, p_to: to });
  if (error) return { ok: false, message: KOMUNIKATY[error.message] ?? BLAD_ZAPISU };
  odswiez();
  return { ok: true, undo: data };
}

export async function undoDeleteCategory(undo: Json): Promise<ActionResult> {
  const { supabase } = await zaloguj();
  const parsed = undoSchema.safeParse(undo);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.rpc("undo_delete_password_category", { p_undo: undo });
  if (error) {
    // Bez nazwy, bo ten komunikat może zostać na ekranie po blokadzie sejfu
    if (error.message === "category_taken") return { ok: false, message: "Nie można cofnąć: taka kategoria już jest." };
    return { ok: false, message: KOMUNIKATY[error.message] ?? BLAD_ZAPISU };
  }
  odswiez();
  return { ok: true };
}
