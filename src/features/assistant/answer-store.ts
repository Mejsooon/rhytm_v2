// What every way of answering shares: the events for the browser, the history and the saving of the answer
import type { SupabaseClient } from "@supabase/supabase-js";

import type { AccountModule } from "@/features/modules/model";
import { GOALS } from "@/features/onboarding/model";
import type { Database, Json } from "@/types/database";
import type { StepEvent } from "./agent/steps";
import type { ChangeView } from "./changes/change-store";
import { SourceError } from "./context/load-context";
import type { AddressForm } from "./instructions";
import { MESSAGE_COLUMNS, toMessage, type AnswerDetails, type Message } from "./load-conversations";
import { ASSISTANT_SETTINGS_HREF } from "./settings-href";
import type { ChangeModule, SourceKey } from "./sources";
import type { StoredQuestion } from "./store-question";

type Db = SupabaseClient<Database>;

// One line of the response each
export type AnswerEvent =
  // deep: whether used and max are of the counter of stronger answers
  | { t: "start"; conversationId: string; title: string; userMessageId: string; messageId: string; used: number; max: number; deep?: boolean }
  // What is going on before the text. The same id again: the line changes.
  | StepEvent
  // The stronger model answers: the question moved from its counter to the one of stronger answers
  | { t: "strong"; used: number; max: number }
  | { t: "cite"; id: string; source: string; text: string; url?: string; date?: string | null }
  | { t: "delta"; text: string }
  // The whole text so far is this one: what came before a tool is not a part of the answer
  | { t: "replace"; text: string }
  // change: the card under the answer as it is now
  // usd: what it cost, for the monthly limit
  | { t: "done"; message: Message; change?: ChangeView; usd?: number }
  // refunded: false = the question counts towards the limit
  | { t: "error"; code: "provider" | "source" | "credit" | "stopped"; refunded: boolean; usd?: number };

export type Input = StoredQuestion & {
  supabase: Db;
  userId: string;
  requestId: string;
  // The person asked for the stronger model, and the request is reserved on its counter
  deep: boolean;
  // Asked for, but none is left this month
  isOutOfStrong?: boolean;
  // Sources the user lets the assistant read now. Those of the conversation are pinned, the rest is picked by the question.
  allowed: SourceKey[];
  accountModules: AccountModule[];
  // What it may change now
  changeModules: ChangeModule[];
  // Must not throw, also after the browser has left
  send: (event: AnswerEvent) => void;
};

// More than MAX_HISTORY_MESSAGES, because some answers are left out
const HISTORY_ROWS = 50;
// Checked by the database
const MAX_ANSWER_CHARS = 20_000;
export async function loadHistory({ supabase, userId, conversation, question }: Input) {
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

// The goals chosen at the beginning, only of modules that may be read, and the form of address. name: only for the check of
// the queries, null = not known
export async function loadPerson({ supabase, userId }: Input, sources: readonly SourceKey[]): Promise<{ goals: string[]; addressForm: AddressForm; name: string | null; weightKg: number | null }> {
  const { data, error } = await supabase.from("profiles").select("goals, address_form, display_name, weight_kg").eq("user_id", userId).maybeSingle();
  // The answer is right also without them
  if (error) console.error("Assistant: goals not read", error.code);
  const readable: string[] = sources.map((source) => GOAL_OF[source] ?? "");
  const form = data?.address_form;
  return { goals: GOALS.filter(({ key }) => data?.goals?.includes(key) && readable.includes(key)).map(({ title }) => title), addressForm: form === "m" || form === "f" ? form : "neutral", name: error ? null : (data?.display_name ?? ""), weightKg: data?.weight_kg ?? null };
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
