// The events for the browser, the history and the saving of the answer
import type { SupabaseClient } from "@supabase/supabase-js";

import { GOALS } from "@/features/onboarding/model";
import type { Database, Json } from "@/types/database";
import type { StepEvent } from "./agent/steps";
import type { ChangeView } from "./changes/change-store";
import { SourceError } from "./context/load-context";
import type { AddressForm } from "./instructions";
import { MESSAGE_COLUMNS, toMessage, type AnswerDetails, type Message } from "./load-conversations";
import type { StoredNotes } from "./simple/note-tools";
import { ASSISTANT_SETTINGS_HREF } from "./settings-href";
import type { SourceKey } from "./sources";
import type { StoredQuestion } from "./store-question";

type Db = SupabaseClient<Database>;

// One line of the response each
export type AnswerEvent =
  | { t: "start"; conversationId: string; title: string; userMessageId: string; messageId: string; used: number; max: number }
  // What is going on before the text. The same id again: the line changes.
  | StepEvent
  | { t: "delta"; text: string }
  // The whole text so far is this one: what came before a tool is not a part of the answer
  | { t: "replace"; text: string }
  // The short title that replaces the one made of the question
  | { t: "title"; title: string; usd: number }
  // change: the card under the answer as it is now
  // usd: what it cost, for the monthly limit; planned: it used up one made plan of the month
  | ({ t: "done"; message: Message; change?: ChangeView; planned?: true; usd?: number } & StoredNotes)
  // refunded: false = the question counts towards the limit
  | { t: "error"; code: "provider" | "source" | "credit" | "stopped"; refunded: boolean; usd?: number };

export type Input = StoredQuestion & {
  supabase: Db;
  userId: string;
  requestId: string;
  // Sources the user lets the assistant read now. Those of the conversation are pinned, the rest is picked by the question.
  allowed: SourceKey[];
  // Must not throw, also after the browser has left
  send: (event: AnswerEvent) => void;
  // For tests
  name?: (input: { question: string; answer: string }) => Promise<{ title: string; usd: number } | null>;
};

// More than MAX_HISTORY_MESSAGES, because some answers are left out
const HISTORY_ROWS = 50;
// Checked by the database
const MAX_ANSWER_CHARS = 20_000;
export async function loadHistory({ supabase, userId, conversation, question }: Pick<Input, "supabase" | "userId"> & { conversation: { id: string }; question: { seq: number } }) {
  const { data, error } = await supabase
    .from("assistant_messages")
    .select("id, role, status, text, sources, details")
    .eq("conversation_id", conversation.id)
    .eq("user_id", userId)
    .lt("seq", question.seq)
    .order("seq", { ascending: false })
    .limit(HISTORY_ROWS);
  if (error) throw new Error(`Assistant history: ${error.code}`);
  return data.reverse();
}

type AnswerValues = { status: "done"; text: string; sources: SourceKey[]; details: Json } | { status: "error"; text: "" };

// Whole characters, and no half of a marker at the end
export const cutAnswer = (text: string) => (text.length <= MAX_ANSWER_CHARS ? text : [...text].slice(0, MAX_ANSWER_CHARS).join("").replace(/\[\[?(?:[A-Z]\d*)?\]?$/, ""));

// null = the answer is no longer pending: the user stopped it or deleted the conversation. The result can be "done" also
// after saving an error, when the answer was stored but the replies were lost.
export async function saveAnswer({ supabase, userId, messageId }: Input, values: AnswerValues): Promise<Message | null> {
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await supabase.from("assistant_messages").update(values).eq("id", messageId).eq("user_id", userId).eq("status", "pending").select(MESSAGE_COLUMNS).maybeSingle();
    if (data) return toMessage(data);
    let code = error?.code;
    if (!error) {
      const { data: row, error: readError } = await supabase.from("assistant_messages").select(MESSAGE_COLUMNS).eq("id", messageId).eq("user_id", userId).maybeSingle();
      if (!readError) return row && [values.status, "done"].includes(row.status) ? toMessage(row) : null;
      code = readError.code;
    }
    if (attempt === 3) throw new Error(`Assistant answer not saved: ${code}`);
    await new Promise((resolve) => setTimeout(resolve, 300 * attempt));
  }
}

// No error texts: they can quote the question or the data
export const errorInfo = (error: unknown) => {
  const { name, statusCode } = (error ?? {}) as { name?: string; statusCode?: number };
  return { name, statusCode, source: error instanceof SourceError ? error.source : undefined };
};

// The goals chosen at the beginning, only of modules that may be read, and the form of address
export async function loadPerson({ supabase, userId }: Pick<Input, "supabase" | "userId">, sources: readonly SourceKey[]): Promise<{ goals: string[]; addressForm: AddressForm; weightKg: number | null }> {
  const { data, error } = await supabase.from("profiles").select("goals, address_form, weight_kg").eq("user_id", userId).maybeSingle();
  // The answer is right also without them
  if (error) console.error("Assistant: goals not read", error.code);
  const readable: string[] = sources.map((source) => GOAL_OF[source] ?? "");
  const form = data?.address_form;
  return { goals: GOALS.filter(({ key }) => data?.goals?.includes(key) && readable.includes(key)).map(({ title }) => title), addressForm: form === "m" || form === "f" ? form : "neutral", weightKg: data?.weight_kg ?? null };
}
const GOAL_OF: Partial<Record<SourceKey, (typeof GOALS)[number]["key"]>> = { sport: "train", sleep: "sleep", learn: "learn", projects: "proj", money: "money", food: "food", travel: "travel" };

export const CARD_ERROR = "Nie udało się przygotować tej zmiany. Nic się nie zmieniło. Spróbuj ponownie.";
export const SETTINGS = { href: ASSISTANT_SETTINGS_HREF, label: "Otwórz Ustawienia" };

// The sentence that was right before the change is wrong when nothing came of it. When every try fails, the card, or
// its absence, still tells the truth.
export async function correctAnswer({ supabase, userId }: Input, message: Message, text: string, details: AnswerDetails): Promise<Message> {
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await supabase.from("assistant_messages").update({ text, details }).eq("id", message.id).eq("user_id", userId).select(MESSAGE_COLUMNS).maybeSingle();
    if (data) return toMessage(data);
    if (error) console.error("Assistant: answer not corrected", { attempt, code: error.code });
    if (!error || attempt === 3) return { ...message, text, details };
    await new Promise((resolve) => setTimeout(resolve, 300 * attempt));
  }
}
