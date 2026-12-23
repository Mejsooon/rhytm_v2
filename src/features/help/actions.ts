"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { loadToday } from "@/features/today/load-today";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";

const feedbackSchema = z.object({
  kind: z.enum(["idea", "bug", "other"]),
  message: z.string().trim().min(1).max(4000),
  contact: z.boolean(),
  // Sent only with a bug report
  context: z
    .object({
      screen: z.string().max(200),
      browser: z.string().max(100),
      version: z.string().max(20),
      code: z.string().max(100),
    })
    .partial()
    .strict(),
});

export type FeedbackInput = z.infer<typeof feedbackSchema>;

export async function sendFeedback(input: FeedbackInput): Promise<ActionResult> {
  const parsed = feedbackSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Nie udało się wysłać. Skróć treść i spróbuj ponownie." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  // No .select(): users have no right to read feedback. The database sets user_id from the session.
  const { error } = await supabase.from("feedback").insert(parsed.data);
  if (error?.message.includes("row_limit")) return { ok: false, message: "Dziś przyszło już od Ciebie 20 wiadomości. Napisz jutro." };
  return error ? { ok: false, message: "Nie udało się wysłać. Spróbuj ponownie." } : { ok: true };
}

// Called only after the menu opens. shortcut: loads all data of Today; use a separate query if the menu gets slow.
export async function firstStepsCount(): Promise<{ done: number; total: number } | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const today = await loadToday(supabase, user.id).catch(() => null);
  if (!today) return null;
  const steps = Object.values(today.firstSteps.done);
  return { done: steps.filter(Boolean).length, total: steps.length };
}
