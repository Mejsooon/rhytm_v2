"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { WIDOK_W_BAZIE, type CalendarSettings } from "./settings";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";

const schemat = z
  .object({
    view: z.enum(["dzien", "tydzien", "miesiac"]),
    blockMin: z.union([z.literal(30), z.literal(45), z.literal(60), z.literal(90)]),
    weekNumbers: z.boolean(),
    showSport: z.boolean(),
    showRenewals: z.boolean(),
    showPages: z.boolean(),
    confirmAsk: z.boolean(),
    eveningSummary: z.boolean(),
    // 19:00–23:00 co 30 min (jak check w bazie)
    eveningSummaryMin: z.number().int().min(1140).max(1380).multipleOf(30),
    autoRoutines: z.boolean(),
  })
  .partial();

// Zapisuje tylko podane pola
export async function saveCalendarSettings(patch: Partial<CalendarSettings>): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = schemat.safeParse(patch);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const p = parsed.data;

  const { error } = await supabase
    .from("profiles")
    .update({
      ...(p.view !== undefined && { calendar_view: WIDOK_W_BAZIE[p.view] }),
      ...(p.blockMin !== undefined && { calendar_block_min: p.blockMin }),
      ...(p.weekNumbers !== undefined && { calendar_week_numbers: p.weekNumbers }),
      ...(p.showSport !== undefined && { calendar_show_sport: p.showSport }),
      ...(p.showRenewals !== undefined && { calendar_show_renewals: p.showRenewals }),
      ...(p.showPages !== undefined && { calendar_show_pages: p.showPages }),
      ...(p.confirmAsk !== undefined && { confirm_ask: p.confirmAsk }),
      ...(p.eveningSummary !== undefined && { evening_summary: p.eveningSummary }),
      ...(p.eveningSummaryMin !== undefined && { evening_summary_min: p.eveningSummaryMin }),
      ...(p.autoRoutines !== undefined && { auto_routines: p.autoRoutines }),
    })
    .eq("user_id", user.id);
  if (error) return { ok: false, message: BLAD_ZAPISU };

  revalidatePath("/kalendarz");
  revalidatePath("/ustawienia/kalendarz");
  revalidatePath("/dzis");
  // przełącznik „Odnowienia w kalendarzu”
  revalidatePath("/pieniadze/subskrypcje");
  return { ok: true };
}
