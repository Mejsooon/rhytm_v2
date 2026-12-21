import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";
import { z } from "zod";

import { deleteMemoriesOf } from "./memory/memory-store";
import { SOURCES, type SourceKey } from "./sources";
import { MAX_NOTE_SECONDS } from "./voice/wav";

type Db = SupabaseClient<Database>;

export type StoredConversation = { id: string; title: string; sources: SourceKey[] };
// The place on the screen that a question is about
const sourceKeys = Object.keys(SOURCES) as [SourceKey, ...SourceKey[]];
// Also used on reading: a user can edit their own rows
export const aboutSchema = z.object({
  module: z.enum(sourceKeys),
  label: z.string().trim().min(1).max(80),
  detail: z.string().trim().min(1).max(200).optional(),
  ref: z.string().regex(/^#[0-9a-f]{4,12}$/).optional(),
});
// How many seconds of the question were dictated. Only shown, so just the range is checked.
export const voiceSchema = z.number().int().min(1).max(MAX_NOTE_SECONDS);
export type AskAbout = z.infer<typeof aboutSchema>;
export type Ask =
  | { kind: "new"; text: string; conversation: StoredConversation | null; newSources: SourceKey[]; about?: AskAbout; voice?: number }
  | { kind: "edit"; text: string; conversation: StoredConversation; messageId: string }
  | { kind: "again"; conversation: StoredConversation };
export type StoredQuestion = { conversation: StoredConversation; question: { id: string; seq: number; text: string }; messageId: string };

const MAX_TITLE_CHARS = 40;

export function titleOf(question: string): string {
  const letters = [...question.replace(/\s+/g, " ").trim()];
  if (letters.length <= MAX_TITLE_CHARS) return letters.join("");
  const start = letters.slice(0, MAX_TITLE_CHARS).join("");
  const wordEnd = letters[MAX_TITLE_CHARS] === " " ? -1 : start.lastIndexOf(" ");
  return `${(wordEnd > 0 ? start.slice(0, wordEnd) : start).trimEnd()}…`;
}

const failed = (step: string, error: { code: string }) => new Error(`Assistant ${step}: ${error.code}`);
const logged = (step: string, error: { code: string } | null) => {
  if (error) console.error(`Assistant ${step}:`, error.code);
};

// Call it only with a reservation. null = the message was deleted after the check. After a thrown error the new rows
// are gone again, so the same request can be sent once more. Ids come from here, so a row can be removed even when the
// reply to its insert was lost.
export async function storeQuestion(supabase: Db, userId: string, ask: Ask): Promise<StoredQuestion | null> {
  const messageId = crypto.randomUUID();
  const now = new Date().toISOString();
  const messages = () => supabase.from("assistant_messages");
  const answerRow = (conversationId: string) => ({ id: messageId, conversation_id: conversationId, user_id: userId, role: "assistant", status: "pending", text: "" });

  if (ask.kind === "new") {
    const conversation = ask.conversation ?? { id: crypto.randomUUID(), title: titleOf(ask.text), sources: ask.newSources };
    const questionId = crypto.randomUUID();
    const undo = async () => {
      const { error } = ask.conversation
        ? await messages().delete().eq("user_id", userId).in("id", [questionId, messageId])
        : await supabase.from("assistant_conversations").delete().eq("id", conversation.id).eq("user_id", userId);
      logged("question not removed", error);
    };
    if (!ask.conversation) {
      const { error } = await supabase.from("assistant_conversations").insert({ ...conversation, user_id: userId, last_message_at: now, opened_at: now });
      if (error) {
        await undo();
        throw failed("conversation not saved", error);
      }
    }
    // One statement: either both rows exist or none
    const { data, error } = await messages()
      .insert([{ ...answerRow(conversation.id), id: questionId, role: "user", status: "done", text: ask.text, ...((ask.about || ask.voice) && { details: { ...(ask.about && { about: ask.about }), ...(ask.voice && { voice: ask.voice }) } }) }, answerRow(conversation.id)], { defaultToNull: false })
      .select("id, seq, text");
    const question = data?.find((m) => m.id === questionId);
    if (error || !question) {
      await undo();
      throw failed("question not saved", error ?? { code: "no row" });
    }
    if (ask.conversation) {
      // Best effort: such answers never reach the model
      const { error: deleteError } = await messages()
        .delete()
        .eq("conversation_id", conversation.id)
        .eq("user_id", userId)
        .eq("role", "assistant")
        .in("status", ["error", "stopped", "pending"])
        // What was asked on the web stays visible
        .is("details->steps", null)
        .lt("seq", question.seq);
      logged("old failed answers not deleted", deleteError);
      await touch(supabase, userId, conversation.id);
    }
    return { conversation, question, messageId };
  }

  const { conversation } = ask;
  // Read now and not before the reservation, when another tab could still add a question
  const { data: question, error } =
    ask.kind === "edit"
      ? await messages().select("id, seq, text").eq("id", ask.messageId).eq("conversation_id", conversation.id).eq("user_id", userId).eq("role", "user").maybeSingle()
      : await messages().select("id, seq, text").eq("conversation_id", conversation.id).eq("user_id", userId).eq("role", "user").order("seq", { ascending: false }).limit(1).maybeSingle();
  if (error) throw failed("question not read", error);
  if (!question) return null;

  const setText = (text: string) => messages().update({ text }).eq("id", question.id).eq("user_id", userId).select("id");
  const undo = async () => {
    logged("answer not removed", (await messages().delete().eq("id", messageId).eq("user_id", userId)).error);
    if (ask.kind === "edit") logged("old question not restored", (await setText(question.text)).error);
  };

  // The old messages go last, when their replacement is already stored
  const { error: insertError } = await messages().insert(answerRow(conversation.id));
  if (insertError) {
    await undo();
    throw failed("answer not started", insertError);
  }
  if (ask.kind === "edit") {
    const { data, error: textError } = await setText(ask.text);
    if (textError || !data.length) {
      await undo();
      if (!textError) return null;
      throw failed("question not saved", textError);
    }
  }
  // What was asked on the web for this question stays visible; the later questions go with all their answers
  const { data: next, error: nextError } = await messages().select("seq").eq("conversation_id", conversation.id).eq("user_id", userId).eq("role", "user").gt("seq", question.seq).order("seq").limit(1).maybeSingle();
  const { data: deleted, error: deleteError } = nextError ? { data: null, error: nextError } : await messages().delete().eq("conversation_id", conversation.id).eq("user_id", userId).gt("seq", question.seq).neq("id", messageId).or(`status.eq.done,details->steps.is.null${next ? `,seq.gte.${next.seq}` : ""}`).select("id");
  if (deleteError) {
    await undo();
    throw failed("later messages not deleted", deleteError);
  }
  // Their returns went with them by the foreign key. Too late to undo, so a failure here does not stop the question.
  if (deleted.length > 0) await deleteMemoriesOf(supabase, userId, conversation.id, deleted.map((m) => m.id)).catch((error: Error) => console.error(error.message));
  await touch(supabase, userId, conversation.id);
  return { conversation, question: ask.kind === "edit" ? { ...question, text: ask.text } : question, messageId };
}

// Best effort: only the order of the list and the mark of a new answer depend on it
export async function touch(supabase: Db, userId: string, conversationId: string): Promise<void> {
  const { error } = await supabase.from("assistant_conversations").update({ last_message_at: new Date().toISOString() }).eq("id", conversationId).eq("user_id", userId);
  logged("message time not saved", error);
}
