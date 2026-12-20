import { after } from "next/server";
import { z } from "zod";

import { hasConsent, loadAccess } from "@/features/assistant/access";
import { MAX_QUESTION_CHARS } from "@/features/assistant/instructions";
import { ASSISTANT_LIMITS } from "@/features/assistant/limits";
import { loadConversations, loadUsage } from "@/features/assistant/load-conversations";
import { repeatsChange } from "@/features/assistant/repeats-change";
import { finishRequest, linkRequest, reserveRequest } from "@/features/assistant/requests";
import { isSimpleAgentOn } from "@/features/assistant/simple/is-on";
import { SOURCES, type SourceKey } from "@/features/assistant/sources";
import { storeQuestion, type Ask, type StoredConversation, type StoredQuestion } from "@/features/assistant/store-question";
import { writeAnswer, type AnswerEvent } from "@/features/assistant/write-answer";
import { idSchema } from "@/features/calendar/schemas";
import { createClient } from "@/lib/supabase/server";

// Shorter than ABANDONED_AFTER_MS, longer than the timeout of a deep analysis
export const maxDuration = 170;

const text = z.string().trim().min(1).max(MAX_QUESTION_CHARS);
const deep = z.boolean().default(false);
const sourceKeys = Object.keys(SOURCES) as [SourceKey, ...SourceKey[]];
// The last message that the window knows. Without it (an older client) nothing is compared.
const lastMessageId = idSchema.optional();
// The pinned ones, as the screen shows them, so a pin removed a moment ago does not count. Without it (an older client)
// the stored ones count. The rest is picked by the question.
const sources = z.array(z.enum(sourceKeys)).max(20).optional();
const bodySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("new"), conversationId: idSchema.optional(), text, deep, sources }),
  z.object({ kind: z.literal("edit"), conversationId: idSchema, messageId: idSchema, text, deep, sources, lastMessageId }),
  z.object({ kind: z.literal("again"), conversationId: idSchema, deep, sources, lastMessageId }),
]);

const NO_STORE = { "Cache-Control": "no-store" };
const refuse = (status: number, code: string, more: object = {}) => Response.json({ code, ...more }, { status, headers: NO_STORE });

// The list and the counter: after a lost connection it tells whether a new conversation was stored
export async function GET(): Promise<Response> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return refuse(401, "session");
  try {
    const [access, conversations, usage] = await Promise.all([loadAccess(supabase, user.id), loadConversations(supabase, user.id), loadUsage(supabase)]);
    return access.enabled ? Response.json({ conversations, usage }, { headers: NO_STORE }) : refuse(404, "missing");
  } catch {
    console.error("Assistant conversations not read");
    return refuse(500, "server");
  }
}

// One question to the assistant. The answer comes as JSON lines (AnswerEvent) and is stored also when the browser leaves.
export async function POST(request: Request): Promise<Response> {
  try {
    return await ask(request);
  } catch (error) {
    // Other messages could quote the question
    console.error("Assistant question failed", error instanceof Error && error.message.startsWith("Assistant") ? error.message : (error as Error)?.name);
    return refuse(500, "server");
  }
}

async function ask(request: Request): Promise<Response> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return refuse(401, "session");

  // A form on another site cannot send JSON
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return refuse(415, "input");
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return refuse(400, "input");
  const body = parsed.data;

  const access = await loadAccess(supabase, user.id);
  if (!access.enabled) return refuse(404, "missing");
  if (!hasConsent(access)) return refuse(403, "consent");

  let conversation: StoredConversation | null = null;
  if (body.conversationId) {
    const { data, error } = await supabase.from("assistant_conversations").select("id, title, sources").eq("id", body.conversationId).eq("user_id", user.id).maybeSingle();
    if (error) throw new Error(`Assistant conversation: ${error.code}`);
    if (!data) return refuse(404, "missing");
    conversation = { ...data, sources: data.sources as SourceKey[] };
  }
  if (body.kind !== "new" && body.lastMessageId) {
    // Both delete messages, so never ones that the user has not seen. Before the check below: an edited question that
    // is gone is a change too.
    const { data, error } = await supabase
      .from("assistant_messages")
      .select("id")
      .eq("conversation_id", body.conversationId)
      .eq("user_id", user.id)
      .order("seq", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(`Assistant last message: ${error.code}`);
    if (data?.id !== body.lastMessageId) return refuse(409, "stale");
  }
  if (body.kind !== "new") {
    const messages = supabase.from("assistant_messages").select("seq").eq("conversation_id", body.conversationId).eq("user_id", user.id).eq("role", "user");
    const { data, error } = await (body.kind === "edit" ? messages.eq("id", body.messageId) : messages).order("seq", { ascending: false }).limit(1).maybeSingle();
    if (error) throw new Error(`Assistant message: ${error.code}`);
    if (!data) return refuse(404, "missing");
    const later = await supabase.from("assistant_messages").select("id, details").eq("conversation_id", body.conversationId).eq("user_id", user.id).eq("role", "assistant").gt("seq", data.seq);
    if (later.error) throw new Error(`Assistant answers: ${later.error.code}`);
    const cards = await supabase.from("assistant_changes").select("message_id, state, applied_at").eq("conversation_id", body.conversationId).eq("user_id", user.id);
    if (cards.error) throw new Error(`Assistant cards: ${cards.error.code}`);
    if (repeatsChange(later.data, cards.data.map((c) => ({ messageId: c.message_id, state: c.state, appliedAt: c.applied_at })))) return refuse(409, "changed");
  }
  // One model for every question, so nothing is taken from the counter of stronger answers
  if (isSimpleAgentOn()) body.deep = false;
  if (body.deep && ASSISTANT_LIMITS[access.plan].deep === 0) return refuse(403, "deep");

  let { deep } = body;
  let reservation = await reserveRequest(user.id, deep ? "deep" : "question", conversation?.id ?? null);
  // No stronger answer is left this month: the ordinary model answers and says so
  const isOutOfStrong = deep && !reservation.ok && reservation.reason === "limit";
  if (isOutOfStrong) {
    deep = false;
    reservation = await reserveRequest(user.id, "question", conversation?.id ?? null);
  }
  if (!reservation.ok) {
    if (reservation.reason === "busy") return refuse(409, "busy");
    if (reservation.reason === "limit") return refuse(429, "limit", { used: reservation.used, max: reservation.max, ...(isOutOfStrong && { kind: "question" }) });
    if (reservation.reason === "cost") return refuse(429, "cost", { spent: reservation.spent });
    return refuse(404, "missing");
  }

  const asked = body.sources && [...new Set(body.sources)].filter((s) => access.sources.includes(s));
  const storedSources = conversation?.sources.join() ?? "";
  const rememberSources = conversation && asked && asked.join() !== storedSources;
  if (conversation && asked) conversation.sources = asked;

  let stored: StoredQuestion | null = null;
  try {
    const question: Ask =
      body.kind === "new"
        ? { kind: "new", text: body.text, conversation, newSources: asked ?? [] }
        : body.kind === "edit"
          ? { kind: "edit", text: body.text, conversation: conversation!, messageId: body.messageId }
          : { kind: "again", conversation: conversation! };
    stored = await storeQuestion(supabase, user.id, question, deep);
  } finally {
    // Also after an error, which goes on to POST
    if (!stored) await finishRequest(reservation.id, user.id, "refunded");
  }
  if (!stored) return refuse(404, "missing");
  if (rememberSources) {
    // Only over the ones read above: a change made since then is newer
    const { error } = await supabase
      .from("assistant_conversations")
      .update({ sources: asked })
      .eq("id", stored.conversation.id)
      .eq("user_id", user.id)
      .filter("sources", "eq", `{${storedSources}}`);
    if (error) console.error("Assistant: sources not remembered", error.code);
  }

  let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
  const stream = new ReadableStream<Uint8Array>({
    start: (c) => {
      controller = c;
    },
    cancel: () => {
      controller = null;
    },
  });
  const encoder = new TextEncoder();
  const send = (event: AnswerEvent) => controller?.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
  const { conversation: target, question, messageId } = stored;
  const requestId = reservation.id;
  send({ t: "start", conversationId: target.id, title: target.title, userMessageId: question.id, messageId, used: reservation.used, max: reservation.max, deep });

  const write = async () => {
    try {
      if (!conversation) await linkRequest(requestId, user.id, target.id);
      await writeAnswer({ conversation: target, question, messageId, supabase, userId: user.id, requestId, deep, isOutOfStrong, allowed: access.sources, accountModules: access.accountModules, changeModules: access.changeModules, send });
    } finally {
      controller?.close();
      controller = null;
    }
  };
  // Does not depend on request.signal; after() keeps the function alive when the browser leaves
  after(write());
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", ...NO_STORE } });
}
