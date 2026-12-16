"use server";

// Kosz: nawyki i bloki z migawek, transakcje, dziennik przywróceń i opróżnianie. Resztę przywracają akcje modułów.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { idSchema } from "@/features/calendar/schemas";
import { limitResult } from "@/features/plan/limits";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
const NIE_MA = "Tej pozycji nie ma już w Koszu.";

async function zaloguj() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

// Nawyk i blok wracają do Dziś, Kalendarza i pasków, więc odświeżamy cały układ
export async function restoreTrashItem(id: string): Promise<ActionResult> {
  const { supabase } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: NIE_MA };
  const { error } = await supabase.rpc("restore_trash_item", { p_id: id });
  if (error) return limitResult(error) ?? { ok: false, message: error.code === "P0002" ? NIE_MA : BLAD_ZAPISU };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function trashBlock(id: string): Promise<ActionResult> {
  const { supabase } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.rpc("trash_block", { p_id: id });
  if (error) return { ok: false, message: BLAD_ZAPISU };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteTrashItem(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: NIE_MA };
  const { data, error } = await supabase.from("trash_items").delete().eq("id", id).eq("user_id", userId).select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (data.length === 0) return { ok: false, message: NIE_MA };
  revalidatePath("/ustawienia/kosz");
  return { ok: true };
}

export async function deleteTransactionForever(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: NIE_MA };
  const { data, error } = await supabase
    .from("money_transactions")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
    .is("renewal_date", null)
    .select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (data.length === 0) return { ok: false, message: NIE_MA };
  revalidatePath("/ustawienia/kosz");
  return { ok: true };
}

// Dziennik przywróceń do liczby „Przywrócone”; jego błąd nie psuje przywrócenia
export async function noteRestore(title: string): Promise<{ id: string | null }> {
  const { supabase, userId } = await zaloguj();
  const nazwa = z.string().trim().min(1).safeParse(title);
  if (!nazwa.success) return { id: null };
  const { data } = await supabase.from("trash_restores").insert({ user_id: userId, title: nazwa.data.slice(0, 300) }).select("id").maybeSingle();
  revalidatePath("/ustawienia/kosz");
  return { id: data?.id ?? null };
}

export async function forgetRestore(id: string): Promise<void> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return;
  await supabase.from("trash_restores").delete().eq("id", id).eq("user_id", userId);
  revalidatePath("/ustawienia/kosz");
}

// before: chwila wczytania ekranu, więc rzecz usunięta później w innej karcie zostaje
export async function emptyTrash(before: string): Promise<ActionResult> {
  const { supabase } = await zaloguj();
  if (!z.iso.datetime({ offset: true }).safeParse(before).success) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.rpc("empty_trash", { p_before: before });
  if (error) return { ok: false, message: "Nie udało się opróżnić kosza. Spróbuj ponownie." };
  revalidatePath("/ustawienia/kosz");
  revalidatePath("/ustawienia/ogolne");
  return { ok: true };
}
