"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { limitResult } from "@/features/plan/limits";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { MODULE_KEYS, type AccountModule } from "./model";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";

// Dodaje moduł do konta albo go usuwa. Dane modułu zostają w bazie; limitu 3 w planie Free pilnuje wyzwalacz.
export async function setModule(key: AccountModule, on: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  if (!MODULE_KEYS.includes(key) || typeof on !== "boolean") return { ok: false, message: BLAD_ZAPISU };

  const { data: profil, error } = await supabase.from("profiles").select("modules").eq("user_id", user.id).maybeSingle();
  if (error || !profil) return { ok: false, message: BLAD_ZAPISU };
  const bez = profil.modules.filter((m) => m !== key);
  const { error: blad } = await supabase
    .from("profiles")
    .update({ modules: on ? [...bez, key] : bez })
    .eq("user_id", user.id);
  if (blad) return limitResult(blad) ?? { ok: false, message: BLAD_ZAPISU };

  // Moduł znika albo wraca na wielu ekranach naraz: pasek, Dziś, Kalendarz, Ustawienia
  revalidatePath("/", "layout");
  return { ok: true };
}
