"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { refreshGoalAfterWeight } from "@/features/food/goal-actions";
import { goalsPatchSchema, profilePatchSchema, type GoalsPatch, type ProfilePatch } from "@/features/profile/schemas";
import { createClient } from "@/lib/supabase/server";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";

export type SaveOutcome = { ok: true } | { ok: false; message: string };

// Autosave: only the changed fields arrive
export async function saveProfile(input: ProfilePatch): Promise<SaveOutcome> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = profilePatchSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? SAVE_ERROR };
  const patch = parsed.data;
  if (Object.keys(patch).length === 0) return { ok: true };

  const { data: previous, error: readError } = await supabase.from("profiles").select("weight_kg").eq("user_id", user.id).maybeSingle();
  if (readError) return { ok: false, message: SAVE_ERROR };
  const { error } = await supabase.from("profiles").update(patch).eq("user_id", user.id);
  if (error) return { ok: false, message: SAVE_ERROR };

  // A new weight changes the automatic macro goals from today. If that fails, the old weight comes back and the card
  // shows an error.
  const previousWeight = previous?.weight_kg ?? null;
  if (patch.weight_kg !== undefined && previousWeight !== patch.weight_kg && !(await refreshGoalAfterWeight(previousWeight).catch(() => null))?.ok) {
    await supabase.from("profiles").update({ weight_kg: previousWeight }).eq("user_id", user.id);
    return { ok: false, message: SAVE_ERROR };
  }

  revalidatePath("/", "layout");
  return { ok: true };
}

// Goals, currency and week start: also only the changed fields, because two cards save them (goals and sport)
export async function saveGoals(input: GoalsPatch): Promise<SaveOutcome> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = goalsPatchSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? SAVE_ERROR };
  if (Object.keys(parsed.data).length === 0) return { ok: true };

  const { error } = await supabase.from("profiles").update(parsed.data).eq("user_id", user.id);
  // The database makes sure that workouts or kilometers stay on
  if (error) return { ok: false, message: error.message.includes("profiles_training_goal_on_check") ? "Zostaw cel treningów albo kilometrów biegu." : SAVE_ERROR };

  revalidatePath("/", "layout");
  return { ok: true };
}

// Time format: only 24 h or 12 h
export async function saveClock(
  clock: "24" | "12",
): Promise<SaveOutcome> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (clock !== "24" && clock !== "12")
    return { ok: false, message: "Wybierz format 24 h albo 12 h." };

  const { error } = await supabase.from("profiles").update({ clock }).eq("user_id", user.id);
  if (error) return { ok: false, message: SAVE_ERROR };

  revalidatePath("/", "layout");
  return { ok: true };
}

const sportsSchema = z
  .record(
    z.string().min(1).max(40),
    z.object({
      on: z.boolean(),
      goal: z.number().int().min(1).max(14).nullable(),
    }),
  )
  .refine((s) => Object.values(s).some((sport) => sport.on), {
    message: "Zaznacz co najmniej jeden sport.",
  });

// Tracked sports and session goals per week (key: run, gym or a lower case name)
export async function saveTrackedSports(
  input: Record<string, { on: boolean; goal: number | null }>,
): Promise<SaveOutcome> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = sportsSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, message: parsed.error.issues[0]?.message ?? SAVE_ERROR };

  const { error } = await supabase
    .from("profiles")
    .update({ tracked_sports: parsed.data })
    .eq("user_id", user.id);
  if (error) return { ok: false, message: SAVE_ERROR };

  revalidatePath("/", "layout");
  return { ok: true };
}

export type AvatarResult = { ok: true } | { ok: false; error: string };

// Saves the path of a photo the browser has already uploaded to the `avatars` bucket
export async function saveAvatar(path: string): Promise<AvatarResult> {
  const failure: AvatarResult = {
    ok: false,
    error: "Nie udało się wgrać zdjęcia.",
  };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  // Only the user's own file `<uid>/<random>.<ext>` (user.id is a UUID, so no special characters in the regex)
  if (
    typeof path !== "string" ||
    !new RegExp(`^${user.id}/[0-9a-f-]{36}\\.(png|jpg|webp)$`).test(path)
  ) {
    return failure;
  }

  // The previous path, to clean up
  const { data: previous } = await supabase
    .from("profiles")
    .select("avatar_path")
    .eq("user_id", user.id)
    .maybeSingle();

  const { error } = await supabase
    .from("profiles")
    .update({ avatar_path: path })
    .eq("user_id", user.id);
  if (error) {
    await supabase.storage.from("avatars").remove([path]);
    return failure;
  }

  // A cleanup error is skipped: the new photo is already saved
  if (previous?.avatar_path && previous.avatar_path !== path) {
    await supabase.storage.from("avatars").remove([previous.avatar_path]);
  }

  revalidatePath("/", "layout");
  return { ok: true };
}

// Removes the photo file from the bucket and clears avatar_path (the initials come back)
export async function removeAvatar(): Promise<AvatarResult> {
  const failure: AvatarResult = {
    ok: false,
    error: "Nie udało się usunąć zdjęcia.",
  };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { data: profile } = await supabase
    .from("profiles")
    .select("avatar_path")
    .eq("user_id", user.id)
    .maybeSingle();

  if (profile?.avatar_path) {
    const { error: fileError } = await supabase.storage
      .from("avatars")
      .remove([profile.avatar_path]);
    if (fileError) return failure;
  }

  const { error } = await supabase
    .from("profiles")
    .update({ avatar_path: null })
    .eq("user_id", user.id);
  if (error) return failure;

  revalidatePath("/", "layout");
  return { ok: true };
}
