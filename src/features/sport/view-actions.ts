"use server";

// Zapisane widoki listy Sportu (tabela sport_views, limit 20 na użytkownika w bazie)
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { idSchema, sportViewSchema } from "./schemas";
import type { z } from "zod";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";

export async function saveSportView(input: z.input<typeof sportViewSchema>): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = sportViewSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };

  const { data, error } = await supabase
    .from("sport_views")
    .insert({ user_id: user.id, name: parsed.data.name, filter: parsed.data.filter })
    .select("id")
    .single();
  // Wyzwalacz sport_views_limit zgłasza 23514 po przekroczeniu 20 widoków
  if (error?.code === "23514") return { ok: false, message: "Możesz mieć maksymalnie 20 widoków." };
  if (error || !data) return { ok: false, message: BLAD_ZAPISU };

  revalidatePath("/sport");
  return { ok: true, id: data.id };
}

export async function deleteSportView(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  if (!idSchema.safeParse(id).success) return { ok: false, message: BLAD_ZAPISU };

  const { error } = await supabase.from("sport_views").delete().eq("id", id).eq("user_id", user.id);
  if (error) return { ok: false, message: BLAD_ZAPISU };

  revalidatePath("/sport");
  return { ok: true };
}
