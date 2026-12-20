import "server-only";

import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database } from "@/types/database";
import { ABANDONED_AFTER_MS, MAX_PAID_REFUNDS } from "./limits";
import type { ModelUsage } from "./model";

// The only place of the assistant with the secret key. It touches nothing but assistant_requests, and userId always
// comes from the verified session.
function secretClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) throw new Error("Assistant: no SUPABASE_SECRET_KEY");
  return createClient<Database>(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

const reservationSchema = z.union([
  z.object({ ok: z.literal(true), id: z.string(), used: z.number(), max: z.number() }),
  z.object({ ok: z.literal(false), reason: z.enum(["disabled", "busy"]) }),
  z.object({ ok: z.literal(false), reason: z.literal("limit"), used: z.number(), max: z.number() }),
  z.object({ ok: z.literal(false), reason: z.literal("cost"), spent: z.number() }),
]);
export type Reservation = z.infer<typeof reservationSchema> | { ok: false; reason: "missing" };

type Kind = keyof typeof MAX_PAID_REFUNDS;
// model: null = the answer broke off before the model gave its usage
// usd: also of a question that is given back, because it was paid for
type Spent = Omit<ModelUsage, "model"> & { model: string | null; usd?: number };

export async function reserveRequest(userId: string, kind: Kind, conversationId: string | null): Promise<Reservation> {
  const db = secretClient();
  // A function killed in the middle left its reservation open: give the question back, or it would count for the month
  const { error: staleError } = await db
    .from("assistant_requests")
    .update({ status: "refunded", finished_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("status", "reserved")
    .lt("created_at", new Date(Date.now() - ABANDONED_AFTER_MS).toISOString());
  if (staleError) console.error("Assistant: abandoned requests not refunded", staleError.code);

  // When only the reply is lost, the account stays busy until the refund above takes the reservation back in 3 minutes
  const { data, error } = await db.rpc("reserve_assistant_request", { p_user: userId, p_kind: kind, p_conversation: conversationId });
  // The conversation was deleted after the check
  if (error?.code === "23503") return { ok: false, reason: "missing" };
  if (error) throw new Error(`Assistant reservation: ${error.code}`);
  return reservationSchema.parse(data);
}

export async function linkRequest(id: string, userId: string, conversationId: string): Promise<void> {
  const { error } = await secretClient().from("assistant_requests").update({ conversation_id: conversationId }).eq("id", id).eq("user_id", userId);
  if (error) console.error("Assistant: request not linked", error.code);
}

const upgradeSchema = z.union([z.object({ ok: z.literal(true), used: z.number(), max: z.number() }), z.object({ ok: z.literal(false) })]);

// Moves a reserved question to the counter of stronger answers. "none" = the month has no more of them. "failed" = it is
// not known whether it was moved, so it is put back on the counter of questions. Never throws.
export async function upgradeRequest(id: string, userId: string): Promise<{ used: number; max: number } | "none" | "failed"> {
  // A repeated call is safe, so a lost reply is asked for again
  for (let attempt = 1; attempt <= 2; attempt++) {
    const { data, error } = await secretClient().rpc("upgrade_assistant_request", { p_user: userId, p_id: id });
    const reply = upgradeSchema.safeParse(data);
    if (!error && reply.success) return reply.data.ok ? { used: reply.data.used, max: reply.data.max } : "none";
    console.error("Assistant: request not upgraded", { attempt, code: error?.code });
  }
  const { error } = await secretClient().from("assistant_requests").update({ kind: "question" }).eq("id", id).eq("user_id", userId).eq("status", "reserved");
  if (error) console.error("Assistant: kind of the request not known", error.code);
  return "failed";
}

// Never throws. Only a reserved row changes, so a repeated call is safe; when every try fails, the next question refunds it.
export async function finishRequest(id: string, userId: string, status: "done" | "refunded", usage: Spent | null = null): Promise<void> {
  const values = { status, model: usage?.model ?? null, input_tokens: usage?.inputTokens ?? null, output_tokens: usage?.outputTokens ?? null, cost_usd: usage?.usd ?? null, finished_at: new Date().toISOString() };
  for (let attempt = 1; attempt <= 3; attempt++) {
    const { error } = await secretClient().from("assistant_requests").update(values).eq("id", id).eq("user_id", userId).eq("status", "reserved");
    if (!error) return;
    console.error("Assistant: request not finished", { status, attempt, code: error.code });
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 300 * attempt));
  }
}

// Gives a failed question back. spent: what the model used, without outputTokens when it gave no output. A question with
// output can be refused and then counts. The count needs no lock: an account has one reservation at a time.
export async function refundRequest(id: string, userId: string, kind: Kind, spent: Spent | null): Promise<{ refunded: boolean }> {
  let refunded = true;
  // Without output only the sources were picked, which costs next to nothing
  if (spent && spent.outputTokens !== null) {
    const max = MAX_PAID_REFUNDS[kind];
    const { data, error } = await secretClient()
      .from("assistant_requests")
      .select("id")
      .eq("user_id", userId)
      .eq("kind", kind)
      .eq("status", "refunded")
      .not("output_tokens", "is", null)
      .gte("created_at", new Date(Date.now() - 24 * 60 * 60_000).toISOString())
      .limit(max);
    if (error) console.error("Assistant: paid refunds not counted", error.code);
    refunded = !error && data.length < max;
  }
  await finishRequest(id, userId, refunded ? "refunded" : "done", spent);
  return { refunded };
}
