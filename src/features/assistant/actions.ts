"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { idSchema } from "@/features/calendar/schemas";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import { CONSENT_VERSION } from "./access";
import { MODULES, SOURCES, type ReadModule, type SourceKey } from "./sources";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const DELETE_ERROR = "Nie udało się usunąć. Spróbuj ponownie.";
const NO_MESSAGE = "Nie znaleziono wiadomości.";
const NO_CONVERSATION = "Nie znaleziono rozmowy.";

const ratingSchema = z.enum(["up", "down"]).nullable();
const sourcesSchema = z.array(z.enum(Object.keys(SOURCES) as [SourceKey, ...SourceKey[]])).max(20);
const modulesSchema = z.array(z.enum(Object.keys(MODULES) as [ReadModule, ...ReadModule[]])).max(20);

async function session(): Promise<{ supabase: SupabaseClient<Database>; userId: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

type Reply = { data?: unknown[] | null; error: { code: string } | null };

// missing: the message when no row was changed
function finish({ data, error }: Reply, failed: string, missing?: string): ActionResult {
  if (error) {
    console.error("Assistant action:", error.code);
    return { ok: false, message: failed };
  }
  if (missing && !data?.length) return { ok: false, message: missing };
  revalidatePath("/", "layout");
  return { ok: true };
}

// The question still counts: the cost is already there
export async function stopAnswer(messageId: string): Promise<ActionResult> {
  const { supabase, userId } = await session();
  if (!idSchema.safeParse(messageId).success) return { ok: false, message: NO_MESSAGE };
  const reply = await supabase.from("assistant_messages").update({ status: "stopped", text: "" }).eq("id", messageId).eq("user_id", userId).eq("status", "pending").select("id");
  return finish(reply, SAVE_ERROR, "Ta odpowiedź jest już zakończona.");
}

export async function rateAnswer(messageId: string, rating: "up" | "down" | null): Promise<ActionResult> {
  const { supabase, userId } = await session();
  if (!idSchema.safeParse(messageId).success || !ratingSchema.safeParse(rating).success) return { ok: false, message: NO_MESSAGE };
  const reply = await supabase.from("assistant_messages").update({ rating }).eq("id", messageId).eq("user_id", userId).eq("role", "assistant").eq("status", "done").select("id");
  return finish(reply, SAVE_ERROR, NO_MESSAGE);
}

// What the assistant may really read is decided again with every question
export async function setConversationSources(id: string, sources: SourceKey[]): Promise<ActionResult> {
  const { supabase, userId } = await session();
  const parsed = sourcesSchema.safeParse(sources);
  if (!idSchema.safeParse(id).success) return { ok: false, message: NO_CONVERSATION };
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };
  const reply = await supabase.from("assistant_conversations").update({ sources: [...new Set(parsed.data)] }).eq("id", id).eq("user_id", userId).select("id");
  return finish(reply, SAVE_ERROR, NO_CONVERSATION);
}

export async function openConversation(id: string): Promise<ActionResult> {
  const { supabase, userId } = await session();
  if (!idSchema.safeParse(id).success) return { ok: false, message: NO_CONVERSATION };
  const reply = await supabase.from("assistant_conversations").update({ opened_at: new Date().toISOString() }).eq("id", id).eq("user_id", userId).select("id");
  return finish(reply, SAVE_ERROR, NO_CONVERSATION);
}

// At once and for good, without the trash
export async function deleteConversation(id: string): Promise<ActionResult> {
  const { supabase, userId } = await session();
  if (!idSchema.safeParse(id).success) return { ok: false, message: NO_CONVERSATION };
  return finish(await supabase.from("assistant_conversations").delete().eq("id", id).eq("user_id", userId), DELETE_ERROR);
}

export async function deleteAllConversations(): Promise<ActionResult> {
  const { supabase, userId } = await session();
  return finish(await supabase.from("assistant_conversations").delete().eq("user_id", userId), DELETE_ERROR);
}

// An empty list is a consent to talk without any data
export async function saveConsent(readModules: ReadModule[]): Promise<ActionResult> {
  const { supabase, userId } = await session();
  const parsed = modulesSchema.safeParse(readModules);
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };
  const reply = await supabase
    .from("assistant_settings")
    .upsert({ user_id: userId, consented_at: new Date().toISOString(), consent_version: CONSENT_VERSION, read_modules: [...new Set(parsed.data)] }, { onConflict: "user_id" });
  return finish(reply, SAVE_ERROR);
}

export async function withdrawConsent(): Promise<ActionResult> {
  const { supabase, userId } = await session();
  return finish(await supabase.from("assistant_settings").update({ consented_at: null, read_modules: [] }).eq("user_id", userId), SAVE_ERROR);
}
