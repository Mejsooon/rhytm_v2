import "server-only";

import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database } from "@/types/database";
import { ABANDONED_AFTER_MS, MAX_PAID_REFUNDS } from "./limits";
import type { Planned } from "./simple/plans/plan-limit";

// The only place of the assistant that makes a client with the secret key. Here and in voice-requests.ts it touches
// nothing but assistant_requests, and userId always comes from the verified session.
export function secretClient() {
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
const returnReservationSchema = z.union([
  z.object({ ok: z.literal(true), id: z.string() }),
  z.object({ ok: z.literal(false), reason: z.enum(["disabled", "today", "cost"]) }),
]);
export type ReturnReservation = z.infer<typeof returnReservationSchema> | { ok: false; reason: "missing" };

export type Reservation = z.infer<typeof reservationSchema> | { ok: false; reason: "missing" };

// usd: also of a question that is given back, because it was paid for
export type ModelUsage = { model: string; inputTokens: number; outputTokens: number; usd: number };

// A function killed in the middle left its reservation open: give it back, or it would count for the month
export async function refundAbandoned(userId: string): Promise<void> {
  const { error } = await secretClient()
    .from("assistant_requests")
    .update({ status: "refunded", finished_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("status", "reserved")
    .lt("created_at", new Date(Date.now() - ABANDONED_AFTER_MS).toISOString());
  if (error) console.error("Assistant: abandoned requests not refunded", error.code);
}

export async function reserveRequest(userId: string, conversationId: string | null): Promise<Reservation> {
  await refundAbandoned(userId);

  // When only the reply is lost, the account stays busy until the refund above takes the reservation back in 3 minutes
  const { data, error } = await secretClient().rpc("reserve_assistant_request", { p_user: userId, p_kind: "question", p_conversation: conversationId });
  // The conversation was deleted after the check
  if (error?.code === "23503") return { ok: false, reason: "missing" };
  if (error) throw new Error(`Assistant reservation: ${error.code}`);
  return reservationSchema.parse(data);
}

export async function linkRequest(id: string, userId: string, conversationId: string): Promise<void> {
  const { error } = await secretClient().from("assistant_requests").update({ conversation_id: conversationId }).eq("id", id).eq("user_id", userId);
  if (error) console.error("Assistant: request not linked", error.code);
}

// After every step, so that a function killed in the middle does not lose what was already paid for. Never throws.
export async function saveCost(id: string, userId: string, usd: number): Promise<void> {
  const { error } = await secretClient().from("assistant_requests").update({ cost_usd: usd }).eq("id", id).eq("user_id", userId).eq("status", "reserved");
  if (error) console.error("Assistant: cost not stored", error.code);
}

// Never throws. Only a reserved row changes, so a repeated call is safe; when every try fails, the next question refunds it.
export async function finishRequest(id: string, userId: string, status: "done" | "refunded", usage: ModelUsage | null = null): Promise<void> {
  await closeRequest(id, userId, { status, model: usage?.model ?? null, input_tokens: usage?.inputTokens ?? null, output_tokens: usage?.outputTokens ?? null, cost_usd: usage?.usd ?? null });
}

// A column that is left out keeps its value
export async function closeRequest(id: string, userId: string, changes: { status: "done" | "refunded" } & Database["public"]["Tables"]["assistant_requests"]["Update"]): Promise<void> {
  const values = { ...changes, finished_at: new Date().toISOString() };
  for (let attempt = 1; attempt <= 3; attempt++) {
    const { error } = await secretClient().from("assistant_requests").update(values).eq("id", id).eq("user_id", userId).eq("status", "reserved");
    if (!error) return;
    console.error("Assistant: request not finished", { status: changes.status, attempt, code: error.code });
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 300 * attempt));
  }
}

// The cost of the short title, which comes after the request was finished. Never throws.
export async function addCost(id: string, userId: string, usd: number): Promise<void> {
  const db = secretClient();
  const { data, error } = await db.from("assistant_requests").select("cost_usd").eq("id", id).eq("user_id", userId).maybeSingle();
  if (!error && data) {
    // shortcut: read then write, fine while a request has one writer (its own answer)
    const { error: updateError } = await db.from("assistant_requests").update({ cost_usd: (data.cost_usd ?? 0) + usd }).eq("id", id).eq("user_id", userId);
    if (!updateError) return;
    console.error("Assistant: title cost not stored", updateError.code);
  } else console.error("Assistant: title cost not read", error?.code);
}

// A made plan, once its card is stored. The limit was checked before. Never throws: the person has the card already.
export async function countPlan(userId: string, conversationId: string, { kind, dates }: Planned): Promise<void> {
  try {
    const row = { user_id: userId, kind: "plan", status: "done", finished_at: new Date().toISOString(), plan_kind: kind, plan_dates: dates };
    const insert = (conversation: string | null) => secretClient().from("assistant_requests").insert({ ...row, conversation_id: conversation });
    let { error } = await insert(conversationId);
    // The conversation was deleted meanwhile, but its card stays
    if (error?.code === "23503") ({ error } = await insert(null));
    if (error) console.error("Assistant: plan not counted", error.code);
  } catch {
    console.error("Assistant: plan not counted");
  }
}

// Gives a failed question back. spent: null = the model gave nothing. A question that was paid for can be refused and
// then counts. The count needs no lock: an account has one reservation at a time.
export async function refundRequest(id: string, userId: string, spent: ModelUsage | null): Promise<{ refunded: boolean }> {
  let refunded = true;
  if (spent) {
    const { data, error } = await secretClient()
      .from("assistant_requests")
      .select("id")
      .eq("user_id", userId)
      .eq("kind", "question")
      .eq("status", "refunded")
      .not("output_tokens", "is", null)
      .gte("created_at", new Date(Date.now() - 24 * 60 * 60_000).toISOString())
      .limit(MAX_PAID_REFUNDS);
    if (error) console.error("Assistant: paid refunds not counted", error.code);
    refunded = !error && data.length < MAX_PAID_REFUNDS;
  }
  await finishRequest(id, userId, refunded ? "refunded" : "done", spent);
  return { refunded };
}

// One preparation of a return a day, at most RETURN_COST_LIMIT USD a month. It books RETURN_BOOKED_USD at once, in a row that
// is already done, so a question asked meanwhile is not busy. "missing": the conversation was deleted meanwhile.
export async function reserveReturn(userId: string, conversationId: string): Promise<ReturnReservation> {
  const { data, error } = await secretClient().rpc("reserve_assistant_return", { p_user: userId, p_conversation: conversationId });
  if (error?.code === "23503") return { ok: false, reason: "missing" };
  if (error) throw new Error(`Assistant return reservation: ${error.code}`);
  return returnReservationSchema.parse(data);
}

// Replaces the booked cost with the real one. Never throws: when it fails, the booked cost stays, which is the safe side.
export async function settleReturn(id: string, userId: string, usage: ModelUsage): Promise<void> {
  try {
    const { error } = await secretClient()
      .from("assistant_requests")
      .update({ model: usage.model, input_tokens: usage.inputTokens, output_tokens: usage.outputTokens, cost_usd: usage.usd })
      .eq("id", id)
      .eq("user_id", userId)
      .eq("kind", "return");
    if (error) console.error("Assistant: return cost not stored", error.code);
  } catch (error) {
    console.error("Assistant: return cost not stored", (error as Error).name);
  }
}
