"use server";

import type { ActionResult } from "@/lib/action-result";
import { SAVE_ERROR, refresh, authenticate } from "./food-db";
import { loadFoodProfile } from "./load-food";
import { autoMacro, DEFAULT_KCAL, type GoalKind } from "./model";
import { goalInputSchema, type GoalInput } from "./schemas";

// Goals from today: past days keep theirs. With automatic goals protein and fat come from the weight.
export async function saveFoodGoal(input: GoalInput): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  const parsed = goalInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? SAVE_ERROR };
  const g = parsed.data;
  const profile = await loadFoodProfile(supabase, userId).catch(() => null);
  if (!profile) return { ok: false, message: SAVE_ERROR };
  const macro = g.own ? g : autoMacro(g.goal, profile.weightKg);
  const { error } = await supabase
    .from("food_goals")
    .upsert(
      { valid_from: profile.today, base_kcal: g.baseKcal, goal: g.goal, own: g.own, protein_g: macro?.proteinG ?? null, fat_g: macro?.fatG ?? null },
      { onConflict: "user_id,valid_from" },
    );
  if (error) return { ok: false, message: SAVE_ERROR };
  refresh();
  return { ok: true };
}

// After a weight change in Profile: new automatic goals from today. An account with no saved goals first gets the
// defaults with the old weight, so past days keep theirs.
export async function refreshGoalAfterWeight(previousWeight: number | null): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  const { data, error } = await supabase.from("food_goals").select("base_kcal, goal, own").eq("user_id", userId).order("valid_from", { ascending: false }).limit(1).maybeSingle();
  if (error) return { ok: false, message: SAVE_ERROR };
  if (data?.own) return { ok: true };
  if (!data) {
    const macro = autoMacro("keep", previousWeight);
    const { error } = macro
      ? await supabase.from("food_goals").upsert({ valid_from: "2000-01-01", protein_g: macro.proteinG, fat_g: macro.fatG }, { onConflict: "user_id,valid_from" })
      : { error: null };
    if (error) return { ok: false, message: SAVE_ERROR };
    return saveFoodGoal({ baseKcal: DEFAULT_KCAL, goal: "keep", own: false, proteinG: 0, fatG: 0 });
  }
  return saveFoodGoal({ baseKcal: data.base_kcal, goal: data.goal as GoalKind, own: false, proteinG: 0, fatG: 0 });
}
