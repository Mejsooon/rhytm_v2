"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { limitResult } from "@/features/plan/limits";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { MODULE_KEYS, TILE_KEYS, type AccountModule, type TileKey } from "./model";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";

// The module's data stays in the database; a trigger enforces the limit of 3 in the Free plan
export async function setModule(key: AccountModule, on: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  if (!MODULE_KEYS.includes(key) || typeof on !== "boolean") return { ok: false, message: SAVE_ERROR };

  const { data: profile, error } = await supabase.from("profiles").select("modules").eq("user_id", user.id).maybeSingle();
  if (error || !profile) return { ok: false, message: SAVE_ERROR };
  const others = profile.modules.filter((m) => m !== key);
  const { error: updateError } = await supabase
    .from("profiles")
    .update({ modules: on ? [...others, key] : others })
    .eq("user_id", user.id);
  if (updateError) return limitResult(updateError) ?? { ok: false, message: SAVE_ERROR };

  // The module appears or disappears on many screens at once
  revalidatePath("/", "layout");
  return { ok: true };
}

// Only the phone shows the modules in an own order, so nothing in the web needs a refresh
export async function setModuleOrder(order: TileKey[]): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  if (!Array.isArray(order) || new Set(order).size !== order.length || !order.every((key) => TILE_KEYS.includes(key))) return { ok: false, message: SAVE_ERROR };
  const { data, error } = await supabase.from("profiles").update({ module_order: order }).eq("user_id", user.id).select("user_id").maybeSingle();
  return error || !data ? { ok: false, message: SAVE_ERROR } : { ok: true };
}
