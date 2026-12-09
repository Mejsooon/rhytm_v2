"use server";

// Akcje listy Sportu (Northwind): start, pominięcie i zmiana terminu planu dowolnego rodzaju.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { startWorkout } from "./actions";
import { idSchema, isoDateSchema, rescheduleSchema } from "./schemas";
import type { z } from "zod";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";

async function zalogowany() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

function odswiez() {
  revalidatePath("/sport");
  revalidatePath("/kalendarz");
  revalidatePath("/dzis");
}

// „Rozpocznij”: plan dostaje started_at (status „W toku”); istniejącego znacznika nie nadpisujemy.
// Trening siłowy startuje przez startWorkout (przesuwa też godzinę startu).
export async function startSession(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zalogowany();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BLAD_ZAPISU };

  const { data: sesja, error } = await supabase
    .from("sport_sessions")
    .select("type, started_at, completed")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!sesja) return { ok: false, message: "Nie znaleziono treningu." };
  if (sesja.type === "gym") return startWorkout(id);
  if (sesja.completed || sesja.started_at) return { ok: true };

  const { error: bladZapisu } = await supabase
    .from("sport_sessions")
    .update({ started_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .is("started_at", null);
  if (bladZapisu) return { ok: false, message: BLAD_ZAPISU };

  odswiez();
  return { ok: true };
}

// „Pomiń”: tylko plan, który się jeszcze nie zaczął
export async function skipSession(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zalogowany();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BLAD_ZAPISU };

  const { data, error } = await supabase
    .from("sport_sessions")
    .update({ skipped_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .eq("completed", false)
    .is("started_at", null)
    .select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data?.length) return { ok: false, message: "Tego treningu nie można pominąć." };

  odswiez();
  return { ok: true };
}

// „Przywróć”: cofa pominięcie sesji albo wystąpienia szablonu (key t:{templateId}:{date} → wpis template_skips)
export async function restoreSession(input: { sessionId: string | null; templateId?: string | null; date?: string }): Promise<ActionResult> {
  const { supabase, userId } = await zalogowany();

  if (input.sessionId !== null) {
    if (!idSchema.safeParse(input.sessionId).success) return { ok: false, message: BLAD_ZAPISU };
    const { data, error } = await supabase
      .from("sport_sessions")
      .update({ skipped_at: null })
      .eq("id", input.sessionId)
      .eq("user_id", userId)
      .not("skipped_at", "is", null)
      .select("id");
    if (error) return { ok: false, message: BLAD_ZAPISU };
    if (!data?.length) return { ok: false, message: "Tego treningu nie można przywrócić." };
  } else {
    if (!idSchema.safeParse(input.templateId).success || !isoDateSchema.safeParse(input.date).success)
      return { ok: false, message: BLAD_ZAPISU };
    const { error } = await supabase
      .from("template_skips")
      .delete()
      .eq("template_id", input.templateId as string)
      .eq("date", input.date as string)
      .eq("user_id", userId);
    if (error) return { ok: false, message: BLAD_ZAPISU };
  }

  odswiez();
  return { ok: true };
}

// „Jak się czułeś?” z podsumowania siłowni: trudność zakończonego treningu (Ciężko 8, Dobrze 5, Lekko 3)
export async function setSessionDifficulty(id: string, difficulty: number): Promise<ActionResult> {
  const { supabase, userId } = await zalogowany();
  if (!idSchema.safeParse(id).success || !Number.isInteger(difficulty) || difficulty < 1 || difficulty > 10)
    return { ok: false, message: BLAD_ZAPISU };

  const { data, error } = await supabase
    .from("sport_sessions")
    .update({ difficulty })
    .eq("id", id)
    .eq("user_id", userId)
    .eq("completed", true)
    .select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data?.length) return { ok: false, message: "Nie znaleziono treningu." };

  odswiez();
  revalidatePath("/sport/trening/[id]", "page");
  return { ok: true };
}

// „Zmień termin”: nowy termin przywraca też pominięty plan
export async function rescheduleSession(input: z.input<typeof rescheduleSchema>): Promise<ActionResult> {
  const { supabase, userId } = await zalogowany();
  const parsed = rescheduleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const d = parsed.data;

  const { data, error } = await supabase
    .from("sport_sessions")
    .update({
      start_local: `${d.date}T${d.start}:00`,
      end_local: `${d.date}T${d.end}:00`,
      show_in_calendar: d.showInCalendar,
      skipped_at: null,
    })
    .eq("id", d.id)
    .eq("user_id", userId)
    .eq("completed", false)
    .is("started_at", null)
    .select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data?.length) return { ok: false, message: "Tego treningu nie można już przenieść." };

  odswiez();
  return { ok: true };
}
