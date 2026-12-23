import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { idSchema } from "@/features/calendar/schemas";
import { readAllPages } from "@/features/learn/load-learn";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import { loadConversationChanges, type ChangeView } from "./changes/change-store";
import type { Card } from "./changes/cards";
import { ABANDONED_AFTER_MS } from "./limits";
import { loadMemories, type MemoryView } from "./memory/memory-store";
import { plainAnswer } from "./plain-answer";
import type { ReturnDay } from "./returns/return-dates";
import { loadReturnDays, loadReturns, type ReturnView } from "./returns/return-store";
import { questionSchema } from "./simple/plans/question";
import type { Planned } from "./simple/plans/plan-limit";
import type { SourceKey } from "./sources";
import { aboutSchema, voiceSchema, type AskAbout } from "./store-question";
import { isWebUrl } from "./web-source";

type Db = SupabaseClient<Database>;

const webUrl = z.string().refine(isWebUrl);
const webDay = z.iso.date().nullish().catch(null);
const detailsSchema = z.object({
  // url, date: of a page from the web
  citations: z.record(z.string(), z.object({ source: z.string(), text: z.string(), url: webUrl.optional().catch(undefined), date: webDay })),
  // Pages that were found, when the text points to none of them
  pages: z.array(z.object({ url: webUrl, title: z.string(), date: webDay })).optional().catch(undefined),
  // A page from the web was in front of this answer or of an earlier one of the conversation
  web: z.literal(true).optional().catch(undefined),
  // What the answer was given this time: [source, for example "23 bloki"]
  counts: z.array(z.tuple([z.string() as z.ZodType<SourceKey>, z.string()])),
  suggestions: z.array(z.string()),
  unverified: z.array(z.string()),
  // What was done before the answer, in order
  steps: z.array(z.object({ text: z.string(), seconds: z.number() })).optional().catch(undefined),
  // The card under the answer as it was made; its present state is in assistant_changes
  change: z.object({ id: z.string(), card: z.looseObject({ type: z.enum(["change", "choice", "fill"]) }) as unknown as z.ZodType<Card> }).optional().catch(undefined),
  // A question with answers to click
  ask: questionSchema.optional().catch(undefined),
  // Where a refused change can be allowed, for example Settings
  link: z.object({ href: z.string().startsWith("/"), label: z.string() }).optional().catch(undefined),
  // The card "Czego mi brakuje". expectedOn: when there will be enough at the present pace; null = not at this pace
  need: z.object({ rows: z.array(z.object({ key: z.enum(["nights", "blocks"]), have: z.number(), need: z.number() })).min(1), expectedOn: z.iso.date().nullable() }).optional().catch(undefined),
  // A message that the assistant started by itself, so there is no question to answer again
  self: z.literal(true).optional().catch(undefined),
});
export type AnswerDetails = z.infer<typeof detailsSchema>;

export type MessageStatus = "pending" | "done" | "stopped" | "error";
export type Message = {
  id: string;
  role: "user" | "assistant";
  status: MessageStatus;
  text: string;
  // Also sources known only from earlier answers; to show what was used, take details.counts
  sources: SourceKey[];
  // null for the user's messages. An answer without text has only the steps, when it asked something on the web
  details: AnswerDetails | null;
  // Only on a question that was asked about a place on the screen
  about?: AskAbout;
  // Only on a question that was dictated: for how many seconds
  voice?: number;
  rating: "up" | "down" | null;
  createdAt: string;
};
// returnsOn: when the assistant comes back to it
export type ConversationSummary = { id: string; title: string; sources: SourceKey[]; lastMessageAt: string; preview: string; isNew: boolean; returnsOn?: ReturnDay };
// changes: the cards as they are now, the oldest first. returns: in every state. memories: made in this conversation
export type Conversation = { id: string; title: string; sources: SourceKey[]; messages: Message[]; changes: ChangeView[]; returns: ReturnView[]; memories: MemoryView[] };
// spent: USD
export type AssistantUsage = { question: number; plan: number; spent: number; resetsOn: IsoDate };

export const MESSAGE_COLUMNS = "id, role, status, text, sources, details, rating, created_at";
type MessageRow = Pick<Database["public"]["Tables"]["assistant_messages"]["Row"], "id" | "role" | "status" | "text" | "sources" | "details" | "rating" | "created_at">;

// The function that wrote it was killed
const currentStatus = ({ status, created_at }: Pick<MessageRow, "status" | "created_at">, now: number) =>
  (status === "pending" && now - Date.parse(created_at) > ABANDONED_AFTER_MS ? "error" : status) as MessageStatus;


export function toMessage(row: MessageRow, now = Date.now()): Message {
  const details = detailsSchema.safeParse(row.details);
  const asked = row.role === "user" ? (row.details as { about?: unknown; voice?: unknown } | null) : null;
  const about = aboutSchema.safeParse(asked?.about);
  const voice = voiceSchema.safeParse(asked?.voice);
  return {
    id: row.id,
    role: row.role as Message["role"],
    status: currentStatus(row, now),
    text: row.text,
    sources: row.sources as SourceKey[],
    details: details.success ? details.data : null,
    ...(about.success && { about: about.data }),
    ...(voice.success && { voice: voice.data }),
    rating: row.rating as Message["rating"],
    createdAt: row.created_at,
  };
}

const MAX_PREVIEW_CHARS = 160;

function previewOf({ role, text }: Pick<MessageRow, "role" | "text">): string {
  const plain = (role === "user" ? text : plainAnswer(text)).replace(/\s+/g, " ").trim();
  return `${role === "user" ? "Ty: " : ""}${[...plain].slice(0, MAX_PREVIEW_CHARS).join("")}`;
}

// Newest first. Throws on a read error.
export async function loadConversations(supabase: Db, userId: string): Promise<ConversationSummary[]> {
  const [rows, returnDays] = await Promise.all([readAllPages((first, last) =>
    supabase
      .from("assistant_conversations")
      .select("id, title, sources, last_message_at, opened_at, assistant_messages(role, status, text)")
      .eq("user_id", userId)
      .order("last_message_at", { ascending: false })
      .order("id", { ascending: true })
      .order("seq", { referencedTable: "assistant_messages", ascending: false })
      // Two, because an unfinished or failed answer has no text and the question is shown instead
      .limit(2, { referencedTable: "assistant_messages" })
      .range(first, last),
  ), loadReturnDays(supabase, userId)]);
  return rows.map((c) => {
    const last = c.assistant_messages[0];
    const shown = c.assistant_messages.find((m) => m.text);
    const returnsOn = returnDays.get(c.id);
    return {
      id: c.id,
      title: c.title,
      sources: c.sources as SourceKey[],
      lastMessageAt: c.last_message_at,
      preview: shown ? previewOf(shown) : "",
      isNew: last?.role === "assistant" && last.status === "done" && Date.parse(c.last_message_at) > Date.parse(c.opened_at),
      ...(returnsOn && { returnsOn }),
    };
  });
}

// The cards of answers without a row: the function was killed before the change, or has not come to it yet
function cardsWithoutRow(messages: Message[], changes: ChangeView[], now: number): ChangeView[] {
  const known = new Set(changes.map((c) => c.id));
  return messages.flatMap(({ id: messageId, details, createdAt }) => {
    const change = details?.change;
    // Without its row nothing can be filled in, and the answer is complete also without the card
    if (!change || known.has(change.id) || change.card.type === "fill") return [];
    const { id, card } = change;
    const isRecent = now - Date.parse(createdAt) < ABANDONED_AFTER_MS;
    return [{
      id, card, messageId, createdAt,
      kind: card.type === "choice" ? "choice" : "request",
      state: isRecent ? "applying" : "failed",
      text: "",
      note: isRecent ? null : "Ta zmiana nie doszła do skutku. Nic się nie zmieniło. Napisz o niej jeszcze raz.",
      chosen: null, appliedAt: null, canUndo: false, isExpired: false,
    }];
  });
}

// null = there is no such conversation on this account. Throws on a read error.
export async function loadConversation(supabase: Db, userId: string, id: string): Promise<Conversation | null> {
  if (!idSchema.safeParse(id).success) return null;
  const [conversation, rows, stored, returns, memories] = await Promise.all([
    supabase.from("assistant_conversations").select("id, title, sources").eq("id", id).eq("user_id", userId).maybeSingle(),
    readAllPages((first, last) =>
      supabase.from("assistant_messages").select(MESSAGE_COLUMNS).eq("conversation_id", id).eq("user_id", userId).order("seq", { ascending: true }).range(first, last),
    ),
    loadConversationChanges(supabase, userId, id),
    loadReturns(supabase, userId, id),
    loadMemories(supabase, userId, id),
  ]);
  if (conversation.error) throw new Error(conversation.error.message);
  if (!conversation.data) return null;
  const { title, sources } = conversation.data;
  const now = Date.now();
  const messages = rows.map((m) => toMessage(m, now));
  return { id, title, sources: sources as SourceKey[], messages, changes: [...stored, ...cardsWithoutRow(messages, stored, now)], returns, memories };
}

export type HistorySummary = { count: number; oldest: IsoDate | null };

// How many conversations there are and the day of the first one. Throws on a read error.
export async function loadHistorySummary(supabase: Db, userId: string): Promise<HistorySummary> {
  const [{ data, count, error }, profile] = await Promise.all([
    supabase.from("assistant_conversations").select("created_at", { count: "exact" }).eq("user_id", userId).order("created_at", { ascending: true }).limit(1),
    supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle(),
  ]);
  if (error) throw new Error(error.message);
  return { count: count ?? 0, oldest: data[0] ? todayIso(safeTimezone(profile.data?.timezone), new Date(data[0].created_at)) : null };
}

const usageSchema = z.object({ question: z.number(), plan: z.number(), spent: z.number() });

// Requests used this month; the limits are in ASSISTANT_LIMITS and COST_LIMITS. Throws on a read error.
// The plans of this conversation that used up the limit. Only the server writes these rows, unlike the cards.
export async function loadCountedPlans(supabase: Db, userId: string, conversationId: string): Promise<Planned[]> {
  const { data, error } = await supabase.from("assistant_requests").select("plan_kind, plan_dates").eq("user_id", userId).eq("conversation_id", conversationId).eq("kind", "plan").not("plan_kind", "is", null);
  if (error) throw new Error(`Assistant counted plans: ${error.code}`);
  return data.map((row) => ({ kind: row.plan_kind as Planned["kind"], dates: row.plan_dates ?? [] }));
}

export async function loadUsage(supabase: Db, now = new Date()): Promise<AssistantUsage> {
  const { data, error } = await supabase.rpc("assistant_usage");
  if (error) throw new Error(error.message);
  // The database counts months in Polish time for everyone
  const [year, month] = todayIso("Europe/Warsaw", now).split("-").map(Number);
  return { ...usageSchema.parse(data), resetsOn: new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10) };
}
