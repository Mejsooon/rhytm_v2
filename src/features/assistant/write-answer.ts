import type { SupabaseClient } from "@supabase/supabase-js";

import { addDays } from "@/features/calendar/view-range";
import { loadTripProfile } from "@/features/travel/load-travel";
import type { Database, Json } from "@/types/database";
import { hasConsent, loadAccess } from "./access";
import { createAnswerParser } from "./answer-parser";
import { unverifiedNumbers } from "./check-numbers";
import { day, periodDays } from "./context/facts";
import { loadContext, SourceError } from "./context/load-context";
import { historyForModel, MAX_HISTORY_MESSAGES } from "./history";
import { buildMessages, MAX_OUTPUT_TOKENS } from "./instructions";
import { MESSAGE_COLUMNS, toMessage, type AnswerDetails, type Message } from "./load-conversations";
import { streamAnswer, type ModelUsage } from "./model";
import { finishRequest, refundRequest } from "./requests";
import { SOURCES, type SourceKey } from "./sources";
import { touch, type StoredQuestion } from "./store-question";

type Db = SupabaseClient<Database>;

// One line of the response each
export type AnswerEvent =
  | { t: "start"; conversationId: string; title: string; userMessageId: string; messageId: string; used: number; max: number }
  | { t: "cite"; id: string; source: string; text: string }
  | { t: "delta"; text: string }
  | { t: "done"; message: Message }
  // refunded: false = the question counts towards the limit
  | { t: "error"; code: "provider" | "source" | "stopped"; refunded: boolean };

type Input = StoredQuestion & {
  supabase: Db;
  userId: string;
  requestId: string;
  deep: boolean;
  // Sources the user lets the assistant read now
  allowed: SourceKey[];
  // Must not throw, also after the browser has left
  send: (event: AnswerEvent) => void;
};

// More than MAX_HISTORY_MESSAGES, because some answers are left out
const HISTORY_ROWS = 50;
// Checked by the database
const MAX_ANSWER_CHARS = 20_000;
const MARKERS = /\[\[([A-Z]\d+)\]\]/g;

async function loadHistory({ supabase, userId, conversation, question }: Input) {
  const { data, error } = await supabase
    .from("assistant_messages")
    .select("role, status, text, sources")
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
const cutAnswer = (text: string) => (text.length <= MAX_ANSWER_CHARS ? text : [...text].slice(0, MAX_ANSWER_CHARS).join("").replace(/\[\[?(?:[A-Z]\d*)?\]?$/, ""));

// null = the answer is no longer pending: the user stopped it or deleted the conversation. The result can be "done" also
// after saving an error, when the answer was stored but the replies were lost.
async function saveAnswer({ supabase, userId, messageId }: Input, values: AnswerValues): Promise<Message | null> {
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
const errorInfo = (error: unknown) => {
  const { name, statusCode } = (error ?? {}) as { name?: string; statusCode?: number };
  return { name, statusCode, source: error instanceof SourceError ? error.source : undefined };
};

// Writes the pending answer and finishes the reservation on every path. It does not know whether the browser still
// listens.
export async function writeAnswer(input: Input): Promise<void> {
  const { supabase, userId, conversation, question, requestId, deep, allowed, send } = input;
  const startedAt = Date.now();
  let usage: ModelUsage | null = null;
  let hasOutput = false;
  let code: "provider" | "source" = "source";
  let failure: string | null = null;
  let message: Message | null = null;

  try {
    const now = new Date(startedAt);
    const sources = [...new Set(conversation.sources)].filter((s) => allowed.includes(s));
    const [rows, { header, contexts, links }, profile] = await Promise.all([
      loadHistory(input),
      loadContext(supabase, userId, sources, { deep, now }),
      deep ? loadTripProfile(supabase, userId, now) : null,
    ]);
    const history = historyForModel(rows, allowed);
    const { instructions, messages } = buildMessages({ header, contexts, links, history, question: question.text, deep });

    // An answer can repeat what earlier answers said, so switching off their sources must drop it too
    const sentRows = rows.filter((row) => historyForModel([row], allowed).length > 0).slice(-MAX_HISTORY_MESSAGES);
    const used = [...new Set([...sources, ...sentRows.filter((row) => row.role === "assistant").flatMap((row) => row.sources as SourceKey[])])];
    // The last moment before the data leaves: the consent could have been withdrawn while it was being read
    const access = await loadAccess(supabase, userId);
    if (!hasConsent(access) || used.some((s) => !access.sources.includes(s))) throw new Error("Assistant consent changed");

    code = "provider";
    const parser = createAnswerParser(contexts, links);
    const citable = new Map([
      ...contexts.flatMap((c) => c.facts.map((f) => [f.id, { source: SOURCES[c.source].short as string, text: f.text }] as const)),
      ...links.map((f) => [f.id, { source: "Zestawienie", text: f.text }] as const),
    ]);
    let sent = "";
    const show = (text: string) => {
      if (!text) return;
      for (const [, id] of text.matchAll(MARKERS)) {
        const citation = citable.get(id);
        if (citation) send({ t: "cite", id, ...citation });
        citable.delete(id);
      }
      send({ t: "delta", text });
      sent += text;
    };
    let reason = "none";
    for await (const part of streamAnswer({ instructions, messages, deep })) {
      if (part.type === "text") {
        hasOutput = true;
        show(parser.push(part.text));
      } else {
        usage = { model: part.model, inputTokens: part.inputTokens, outputTokens: part.outputTokens };
        reason = part.reason;
        hasOutput ||= reason !== "error";
      }
    }

    const { text, citations, suggestions } = parser.end();
    if (reason !== "stop") failure = `finish ${reason}`;
    else if (!text.replace(MARKERS, "").trim()) failure = "empty";
    else {
      show(text.slice(sent.length));
      const userTexts = history.filter((m) => m.role === "user").map((m) => m.text);
      const details: AnswerDetails = {
        citations,
        counts: contexts.map((c) => [c.source, c.count]),
        suggestions,
        unverified: unverifiedNumbers(text, [...contexts.flatMap((c) => c.facts), ...links], [header, question.text, ...userTexts]),
      };
      if (profile) details.period = `${day(addDays(profile.today, 1 - periodDays(true)))}–${day(profile.today)}`;
      message = await saveAnswer(input, { status: "done", text: cutAnswer(text), sources: used, details });
    }
  } catch (error) {
    failure = "error";
    // The model may have worked, also without a visible word
    if (code === "provider" && (error as Error | null)?.name === "TimeoutError") hasOutput = true;
    console.error("Assistant answer failed", { code, ...errorInfo(error) });
  }

  let stopped = !failure && !message;
  if (failure) {
    try {
      const saved = await saveAnswer(input, { status: "error", text: "" });
      stopped = saved === null;
      if (saved?.status === "done") {
        message = saved;
        failure = null;
      }
    } catch {
      // Stays pending, which reads as an error after a while
      console.error("Assistant: failed answer not marked");
    }
  }
  if (message) await touch(supabase, userId, conversation.id);
  // Before the last event: the user may ask again at once
  let refunded = false;
  if (failure && !stopped) {
    const kind = deep ? "deep" : "normal";
    const known = usage ?? { model: null, inputTokens: null, outputTokens: null };
    const spent = hasOutput ? { ...known, outputTokens: known.outputTokens ?? MAX_OUTPUT_TOKENS[kind] } : null;
    ({ refunded } = await refundRequest(requestId, userId, deep ? "deep" : "question", spent));
  } else await finishRequest(requestId, userId, "done", usage);
  console.info("Assistant answer", { result: stopped ? "stopped" : (failure ?? "done"), refunded, ...usage, ms: Date.now() - startedAt });
  send(message ? { t: "done", message } : { t: "error", code: stopped ? "stopped" : code, refunded });
}
