"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { refreshGoalAfterWeight } from "@/features/food/goal-actions";
import { goalsPatchSchema, profilePatchSchema, type GoalsPatch, type ProfilePatch } from "@/features/profile/schemas";
import { createClient } from "@/lib/supabase/server";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";

export type SaveOutcome = { ok: true } | { ok: false; message: string };

// Autozapis: przychodzą tylko zmienione pola
export async function saveProfile(input: ProfilePatch): Promise<SaveOutcome> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = profilePatchSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const zmiana = parsed.data;
  if (Object.keys(zmiana).length === 0) return { ok: true };

  const { data: stary, error: bladOdczytu } = await supabase.from("profiles").select("weight_kg").eq("user_id", user.id).maybeSingle();
  if (bladOdczytu) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.from("profiles").update(zmiana).eq("user_id", user.id);
  if (error) return { ok: false, message: BLAD_ZAPISU };

  // Nowa waga zmienia automatyczne cele makro od dziś. Gdy się nie uda, wraca stara waga i karta pokazuje błąd.
  const stara = stary?.weight_kg ?? null;
  if (zmiana.weight_kg !== undefined && stara !== zmiana.weight_kg && !(await refreshGoalAfterWeight(stara).catch(() => null))?.ok) {
    await supabase.from("profiles").update({ weight_kg: stara }).eq("user_id", user.id);
    return { ok: false, message: BLAD_ZAPISU };
  }

  revalidatePath("/", "layout");
  return { ok: true };
}

// Cele, waluta i początek tygodnia: też tylko zmienione pola, bo zapisują je dwie karty (Cele i Twój sport)
export async function saveGoals(input: GoalsPatch): Promise<SaveOutcome> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = goalsPatchSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  if (Object.keys(parsed.data).length === 0) return { ok: true };

  const { error } = await supabase.from("profiles").update(parsed.data).eq("user_id", user.id);
  // Baza pilnuje, żeby treningi albo kilometry były włączone
  if (error) return { ok: false, message: error.message.includes("profiles_training_goal_on_check") ? "Zostaw cel treningów albo kilometrów biegu." : BLAD_ZAPISU };

  revalidatePath("/", "layout");
  return { ok: true };
}

// Format godziny (Wygląd i region): tylko 24 h albo 12 h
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
  if (error) return { ok: false, message: BLAD_ZAPISU };

  revalidatePath("/", "layout");
  return { ok: true };
}

const sportySchema = z
  .record(
    z.string().min(1).max(40),
    z.object({
      on: z.boolean(),
      goal: z.number().int().min(1).max(14).nullable(),
    }),
  )
  .refine((s) => Object.values(s).some((w) => w.on), {
    message: "Zaznacz co najmniej jeden sport.",
  });

// „Twój sport”: śledzone sporty i cele sesji w tygodniu (klucz: run, gym albo nazwa małymi literami)
export async function saveTrackedSports(
  input: Record<string, { on: boolean; goal: number | null }>,
): Promise<SaveOutcome> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = sportySchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };

  const { error } = await supabase
    .from("profiles")
    .update({ tracked_sports: parsed.data })
    .eq("user_id", user.id);
  if (error) return { ok: false, message: BLAD_ZAPISU };

  revalidatePath("/", "layout");
  return { ok: true };
}

export type AvatarResult = { ok: true } | { ok: false; error: string };

// Zapisuje ścieżkę zdjęcia wgranego już przez przeglądarkę do bucketu `avatars`
export async function saveAvatar(path: string): Promise<AvatarResult> {
  const blad: AvatarResult = {
    ok: false,
    error: "Nie udało się wgrać zdjęcia.",
  };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  // Tylko własny plik `<uid>/avatar.<ext>` (user.id to UUID, więc bez znaków specjalnych w regexie)
  if (
    typeof path !== "string" ||
    !new RegExp(`^${user.id}/avatar\\.(png|jpg|jpeg|webp)$`).test(path)
  ) {
    return blad;
  }

  // Poprzednia ścieżka — do posprzątania, gdy zmieniło się rozszerzenie (np. png → jpg)
  const { data: stary } = await supabase
    .from("profiles")
    .select("avatar_path")
    .eq("user_id", user.id)
    .maybeSingle();

  const { error } = await supabase
    .from("profiles")
    .update({ avatar_path: path })
    .eq("user_id", user.id);
  if (error) return blad;

  // Błąd sprzątania pomijamy — nowe zdjęcie jest już zapisane
  if (stary?.avatar_path && stary.avatar_path !== path) {
    await supabase.storage.from("avatars").remove([stary.avatar_path]);
  }

  revalidatePath("/", "layout");
  return { ok: true };
}

// Usuwa plik zdjęcia z bucketu i czyści avatar_path (wracają inicjały)
export async function removeAvatar(): Promise<AvatarResult> {
  const blad: AvatarResult = {
    ok: false,
    error: "Nie udało się usunąć zdjęcia.",
  };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { data: profil } = await supabase
    .from("profiles")
    .select("avatar_path")
    .eq("user_id", user.id)
    .maybeSingle();

  if (profil?.avatar_path) {
    const { error: bladPliku } = await supabase.storage
      .from("avatars")
      .remove([profil.avatar_path]);
    if (bladPliku) return blad;
  }

  const { error } = await supabase
    .from("profiles")
    .update({ avatar_path: null })
    .eq("user_id", user.id);
  if (error) return blad;

  revalidatePath("/", "layout");
  return { ok: true };
}
