"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { HEALTH_CONSENT_VERSION } from "./consent";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";

// The screen before the app: the age is required, the consent is not. The database sets the dates.
export async function confirmStart(input: { isOldEnough: boolean; healthConsent: boolean }): Promise<ActionResult> {
  const supabase = await createClient({ anyState: true });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  if (input.isOldEnough !== true || typeof input.healthConsent !== "boolean")
    return { ok: false, message: "Potwierdź, że masz ukończone 16 lat." };

  const { data, error } = await supabase
    .from("profiles")
    .update({ age_confirmed_at: new Date().toISOString(), health_consent: input.healthConsent, health_consent_version: HEALTH_CONSENT_VERSION })
    .eq("user_id", user.id)
    .select("onboarded_at")
    .maybeSingle();
  if (error || !data) return { ok: false, message: SAVE_ERROR };

  revalidatePath("/", "layout");
  redirect(data.onboarded_at ? "/dzis" : "/onboarding");
}

// Withdrawal hides the data at once and the database deletes it after 30 days; a consent before that brings it back
export async function setHealthConsent(on: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  if (typeof on !== "boolean") return { ok: false, message: SAVE_ERROR };

  const { data, error } = await supabase
    .from("profiles")
    .update({ health_consent: on, health_consent_version: HEALTH_CONSENT_VERSION })
    .eq("user_id", user.id)
    .select("user_id")
    .maybeSingle();
  if (error || !data) return { ok: false, message: SAVE_ERROR };

  // The data appears or disappears on many screens at once
  revalidatePath("/", "layout");
  return { ok: true };
}
