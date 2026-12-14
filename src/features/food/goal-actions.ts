"use server";

import type { ActionResult } from "@/lib/action-result";
import { BLAD_ZAPISU, odswiez, zaloguj } from "./food-db";
import { loadFoodProfile } from "./load-food";
import { autoMacro, DEFAULT_KCAL, type GoalKind } from "./model";
import { goalInputSchema, type GoalInput } from "./schemas";

// Cele od dziś: minione dni zostają przy swoich. Przy liczeniu automatycznym białko i tłuszcz biorą się z wagi.
export async function saveFoodGoal(input: GoalInput): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  const parsed = goalInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const g = parsed.data;
  const profil = await loadFoodProfile(supabase, userId).catch(() => null);
  if (!profil) return { ok: false, message: BLAD_ZAPISU };
  const makro = g.own ? g : autoMacro(g.goal, profil.weightKg);
  const { error } = await supabase
    .from("food_goals")
    .upsert(
      { valid_from: profil.today, base_kcal: g.baseKcal, goal: g.goal, own: g.own, protein_g: makro?.proteinG ?? null, fat_g: makro?.fatG ?? null },
      { onConflict: "user_id,valid_from" },
    );
  if (error) return { ok: false, message: BLAD_ZAPISU };
  odswiez();
  return { ok: true };
}

// Po zmianie wagi w Profilu: nowe cele automatyczne od dziś. Konto bez zapisanych celów dostaje najpierw domyślne
// ze starą wagą, żeby minione dni zostały przy swoich.
export async function refreshGoalAfterWeight(staraWaga: number | null): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  const { data, error } = await supabase.from("food_goals").select("base_kcal, goal, own").eq("user_id", userId).order("valid_from", { ascending: false }).limit(1).maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (data?.own) return { ok: true };
  if (!data) {
    const makro = autoMacro("keep", staraWaga);
    const { error: blad } = makro
      ? await supabase.from("food_goals").upsert({ valid_from: "2000-01-01", protein_g: makro.proteinG, fat_g: makro.fatG }, { onConflict: "user_id,valid_from" })
      : { error: null };
    if (blad) return { ok: false, message: BLAD_ZAPISU };
    return saveFoodGoal({ baseKcal: DEFAULT_KCAL, goal: "keep", own: false, proteinG: 0, fatG: 0 });
  }
  return saveFoodGoal({ baseKcal: data.base_kcal, goal: data.goal as GoalKind, own: false, proteinG: 0, fatG: 0 });
}
