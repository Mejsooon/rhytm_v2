"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { idSchema, isoDateSchema } from "@/features/calendar/schemas";
import { addDays } from "@/features/calendar/view-range";
import { loadTripProfile } from "@/features/travel/load-travel";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import { CONSENT_VERSION, hasConsent, loadAccess, type Access } from "./access";
import { oneLine } from "./context/facts";
import type { AddressForm } from "./instructions";
import { MESSAGE_COLUMNS, toMessage } from "./load-conversations";
import { MAX_MEMORIES, MAX_MEMORY_CHARS, restoreMemories as restoreStoredMemories, type MemoryView } from "./memory/memory-store";
import { dropReturn as dropStoredReturn, endReturn as endStoredReturn, isReturnDate, MAX_RETURN_CHARS, setReturnDate, storeReturn } from "./returns/return-store";
import { changeableModules, CHANGES, MODULES, offeredModules, SOURCES, type ChangeModule, type ReadModule, type SourceKey } from "./sources";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const DELETE_ERROR = "Nie udało się usunąć. Spróbuj ponownie.";
const CONSENT_CHANGED = "Zgody zmieniły się w innym oknie. Sprawdź i wybierz jeszcze raz.";
const CONSENT_OUTDATED = "Treść zgody właśnie się zmieniła. Odśwież stronę i wybierz jeszcze raz.";
const NO_MESSAGE = "Nie znaleziono wiadomości.";
const NO_CONVERSATION = "Nie znaleziono rozmowy.";
const NO_CARD = "Tej karty już nie ma.";
const NO_MEMORY = "Tego już nie ma na liście.";
// A return for data that never comes ends without a card
const DATA_EXPIRES_DAYS = 60;

const ratingSchema = z.enum(["up", "down"]).nullable();
const sourcesSchema = z.array(z.enum(Object.keys(SOURCES) as [SourceKey, ...SourceKey[]])).max(20);
const addressFormSchema = z.enum(["neutral", "m", "f"] satisfies AddressForm[]);
const modulesSchema = z.array(z.enum(Object.keys(MODULES) as [ReadModule, ...ReadModule[]])).max(20);
const memorySchema = z.string().transform(oneLine).pipe(z.string().min(1).max(MAX_MEMORY_CHARS));
const restoredSchema = z
  .array(z.object({ id: idSchema, text: memorySchema, messageId: idSchema.nullable(), conversationId: idSchema.nullable(), createdAt: z.iso.datetime({ offset: true }) }))
  .min(1)
  .max(MAX_MEMORIES);
const changesSchema = z.array(z.enum(Object.keys(CHANGES) as [ChangeModule, ...ChangeModule[]])).max(20);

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
  // The card of the day says the same, so it has been seen. Best effort: it can still be closed on the today screen.
  const { error } = await supabase.from("assistant_returns").update({ state: "done" }).eq("conversation_id", id).eq("user_id", userId).eq("state", "ready");
  if (error) console.error("Assistant action:", error.code);
  return finish(reply, SAVE_ERROR, NO_CONVERSATION);
}

// Which grammatical forms the assistant uses when it writes to this person
export async function saveAddressForm(form: AddressForm): Promise<ActionResult> {
  const { supabase, userId } = await session();
  const parsed = addressFormSchema.safeParse(form);
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };
  return finish(await supabase.from("profiles").update({ address_form: parsed.data }).eq("user_id", userId).select("user_id"), SAVE_ERROR, SAVE_ERROR);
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

type Decision = "same" | "changed" | { consent_version?: number; read_modules?: ReadModule[]; change_modules?: ChangeModule[]; web_search?: boolean };

// decide gets the stored consent and says what to write. A second look only after somebody else has written in between.
async function writeConsent(decide: (access: Access) => Decision): Promise<ActionResult> {
  const { supabase, userId } = await session();
  for (let attempt = 1; attempt <= 3; attempt++) {
    const access = await loadAccess(supabase, userId).catch((error: Error) => {
      console.error(error.message);
      return null;
    });
    if (!access) return { ok: false, message: SAVE_ERROR };
    const decision = decide(access);
    // Also when the reply to an earlier try was lost
    if (decision === "same") return finish({ error: null }, SAVE_ERROR);
    if (decision === "changed") return { ok: false, message: CONSENT_CHANGED };

    const values = { consented_at: new Date().toISOString(), ...decision };
    const settings = supabase.from("assistant_settings");
    let reply: Reply;
    if (access.hasSettings) {
      // Every write changes consented_at, so it tells whether the row is still the one read above
      const update = settings.update(values).eq("user_id", userId);
      reply = await (access.consentedAt === null ? update.is("consented_at", null) : update.eq("consented_at", access.consentedAt)).select("user_id");
    } else reply = await settings.insert({ user_id: userId, ...values }).select("user_id");
    const changedMeanwhile = reply.error?.code === "23505" || (!reply.error && !reply.data?.length);
    if (!changedMeanwhile) return finish(reply, SAVE_ERROR);
  }
  return { ok: false, message: CONSENT_CHANGED };
}

const sameList = (a: readonly string[] | null, b: readonly string[] | null) => (a && b ? a.join() === b.join() : a === b);

// An empty list is a consent to talk without any data. before: what the screen showed, null = no consent, and then it
// also told where the data goes. The write happens only when that is still true, so a window opened earlier can neither
// bring back a withdrawn consent nor switch a module on again. allowChanges: only with a new consent, the chosen modules
// may also be changed; later saveChangeModules decides. version: of the text on the screen, because nobody can agree to
// another one than they saw. allowWeb: the same for the search, and later saveWebSearch.
export async function saveConsent(readModules: ReadModule[], before: ReadModule[] | null, version: number, allowChanges = false, allowWeb = false): Promise<ActionResult> {
  const [parsed, parsedBefore, parsedAllowed] = [modulesSchema.safeParse(readModules), modulesSchema.nullable().safeParse(before), z.tuple([z.boolean(), z.boolean()]).safeParse([allowChanges, allowWeb])];
  if (!parsed.success || !parsedBefore.success || !parsedAllowed.success) return { ok: false, message: SAVE_ERROR };
  if (version !== CONSENT_VERSION) return { ok: false, message: CONSENT_OUTDATED };

  return writeConsent((access) => {
    // Modules that are not on the account are on no screen
    const offered = offeredModules(access.accountModules);
    const visible = (modules: readonly string[] | null) => modules && offered.filter((key) => modules.includes(key));
    const next = visible(parsed.data)!;
    const current = hasConsent(access) ? visible(access.readModules) : null;
    const changeable = changeableModules(next);
    const isNew = parsedBefore.data === null;
    const changes = isNew ? (parsedAllowed.data[0] ? changeable : []) : access.changeModules.filter((key) => changeable.includes(key));
    const web = isNew ? parsedAllowed.data[1] : access.webSearch;
    if (sameList(current, next) && sameList(access.changeModules, changes) && access.webSearch === web) return "same";
    if (!sameList(current, visible(parsedBefore.data))) return "changed";
    return { consent_version: CONSENT_VERSION, read_modules: next, change_modules: changes, web_search: web };
  });
}

// before: what the screen showed. Only modules that the assistant may read, and only with a consent.
export async function saveChangeModules(changeModules: ChangeModule[], before: ChangeModule[]): Promise<ActionResult> {
  const [parsed, parsedBefore] = [changesSchema.safeParse(changeModules), changesSchema.safeParse(before)];
  if (!parsed.success || !parsedBefore.success) return { ok: false, message: SAVE_ERROR };

  return writeConsent((access) => {
    const offered = changeableModules(offeredModules(access.accountModules));
    const visible = (modules: ChangeModule[]) => offered.filter((key) => modules.includes(key));
    const next = visible(parsed.data);
    if (!hasConsent(access) || next.some((key) => !access.readModules.includes(key))) return "changed";
    if (sameList(access.changeModules, next)) return "same";
    if (!sameList(access.changeModules, visible(parsedBefore.data))) return "changed";
    return { change_modules: next };
  });
}

// before: what the screen showed, so a window opened earlier does not switch the search on again. Only with a consent.
export async function saveWebSearch(on: boolean, before: boolean): Promise<ActionResult> {
  const parsed = z.tuple([z.boolean(), z.boolean()]).safeParse([on, before]);
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };
  return writeConsent((access) => {
    if (!hasConsent(access)) return "changed";
    if (access.webSearch === on) return "same";
    return access.webSearch === before ? { web_search: on } : "changed";
  });
}

const TALK_SWITCHES = { returnsOn: "returns_on", habitReviewOn: "habit_review_on", memoryOn: "memory_on" } as const;
const talkSwitchSchema = z.tuple([z.enum(Object.keys(TALK_SWITCHES) as [keyof typeof TALK_SWITCHES, ...(keyof typeof TALK_SWITCHES)[]]), z.boolean()]);

// The three switches of returns and memory. They only matter with a current consent (loadAccess), so the consent itself is
// left alone: no new consented_at and no entry in the consent log.
export async function saveTalkSwitch(key: keyof typeof TALK_SWITCHES, on: boolean): Promise<ActionResult> {
  const { supabase, userId } = await session();
  const parsed = talkSwitchSchema.safeParse([key, on]);
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };
  const values: { returns_on?: boolean; habit_review_on?: boolean; memory_on?: boolean } = { [TALK_SWITCHES[parsed.data[0]]]: parsed.data[1] };
  const reply = await supabase.from("assistant_settings").update(values).eq("user_id", userId).select("user_id");
  return finish(reply, SAVE_ERROR, SAVE_ERROR);
}

// The stores throw with the code of the database and without any contents
async function tried(save: () => Promise<unknown>): Promise<ActionResult> {
  try {
    await save();
  } catch (error) {
    console.error("Assistant action:", (error as Error).message);
    return { ok: false, message: SAVE_ERROR };
  }
  return finish({ error: null }, SAVE_ERROR);
}

// The day when the assistant comes back to the conversation
export async function setReturn(conversationId: string, date: IsoDate): Promise<ActionResult> {
  const { supabase, userId } = await session();
  if (!idSchema.safeParse(conversationId).success) return { ok: false, message: NO_CONVERSATION };
  if (!isoDateSchema.safeParse(date).success) return { ok: false, message: SAVE_ERROR };
  return tried(async () => {
    const { today } = await loadTripProfile(supabase, userId);
    if (!isReturnDate(date, today)) throw new Error("return outside the range");
    await setReturnDate(supabase, userId, conversationId, date);
  });
}

export async function dropReturn(conversationId: string): Promise<ActionResult> {
  const { supabase, userId } = await session();
  if (!idSchema.safeParse(conversationId).success) return { ok: false, message: NO_CONVERSATION };
  return tried(() => dropStoredReturn(supabase, userId, conversationId));
}

// The three buttons of the card of the day. "Odpowiedz": the conversation goes on
export async function answerReturn(id: string): Promise<ActionResult> {
  const { supabase, userId } = await session();
  if (!idSchema.safeParse(id).success) return { ok: false, message: NO_CARD };
  return finish(await supabase.from("assistant_returns").update({ state: "done" }).eq("id", id).eq("user_id", userId).eq("state", "ready"), SAVE_ERROR);
}

// "Jutro": the same text comes the next day, without preparing it again
export async function postponeReturn(id: string): Promise<ActionResult> {
  const { supabase, userId } = await session();
  if (!idSchema.safeParse(id).success) return { ok: false, message: NO_CARD };
  return tried(async () => {
    const { today } = await loadTripProfile(supabase, userId);
    const { data, error } = await supabase.from("assistant_returns").update({ due_on: addDays(today, 1), last_shown_on: null, days_shown: 0 }).eq("id", id).eq("user_id", userId).eq("state", "ready").select("id");
    if (error || data.length === 0) throw new Error(`card not postponed: ${error?.code ?? "closed"}`);
  });
}

// "Nie wracaj do tego". A reviewed habit is left out of the next reviews and stays as it is.
export async function endReturn(id: string): Promise<ActionResult> {
  const { supabase, userId } = await session();
  if (!idSchema.safeParse(id).success) return { ok: false, message: NO_CARD };
  return tried(() => endStoredReturn(supabase, userId, id));
}

// "Daj znać, gdy się uzbiera" under an answer that had too little data: the return waits for the same data
export async function waitForData(messageId: string): Promise<ActionResult> {
  const { supabase, userId } = await session();
  if (!idSchema.safeParse(messageId).success) return { ok: false, message: NO_MESSAGE };
  const messages = () => supabase.from("assistant_messages");
  const { data: row, error } = await messages().select(`${MESSAGE_COLUMNS}, conversation_id, seq`).eq("id", messageId).eq("user_id", userId).eq("role", "assistant").maybeSingle();
  if (error) return finish({ error }, SAVE_ERROR);
  const need = row && toMessage(row).details?.need;
  if (!need) return { ok: false, message: NO_MESSAGE };
  return tried(async () => {
    // What was asked, because the answer comes back to it
    const { data: question, error: questionError } = await messages().select("text").eq("conversation_id", row.conversation_id).eq("user_id", userId).eq("role", "user").lt("seq", row.seq).order("seq", { ascending: false }).limit(1).maybeSingle();
    if (questionError) throw new Error(questionError.code);
    const { today } = await loadTripProfile(supabase, userId);
    await storeReturn(supabase, userId, {
      conversation_id: row.conversation_id, message_id: messageId, kind: "data", text: [...oneLine(question?.text ?? "")].slice(0, MAX_RETURN_CHARS).join(""),
      needs: need.rows.map((r) => r.key), sources: row.sources, expires_on: addDays(today, DATA_EXPIRES_DAYS),
    });
  });
}

// Memory can be corrected and forgotten also without a consent and with the switch off
export async function editMemory(id: string, text: string): Promise<ActionResult> {
  const { supabase, userId } = await session();
  const parsed = memorySchema.safeParse(text);
  if (!idSchema.safeParse(id).success) return { ok: false, message: NO_MEMORY };
  if (!parsed.success) return { ok: false, message: `Wpisz od 1 do ${MAX_MEMORY_CHARS} znaków.` };
  return finish(await supabase.from("assistant_memories").update({ text: parsed.data }).eq("id", id).eq("user_id", userId).select("id"), SAVE_ERROR, NO_MEMORY);
}

export async function forgetMemory(id: string): Promise<ActionResult> {
  const { supabase, userId } = await session();
  if (!idSchema.safeParse(id).success) return { ok: false, message: NO_MEMORY };
  return finish(await supabase.from("assistant_memories").delete().eq("id", id).eq("user_id", userId), DELETE_ERROR);
}

// Only what the screen shows, because only that can be restored
export async function forgetMemories(ids: string[]): Promise<ActionResult> {
  const { supabase, userId } = await session();
  const parsed = z.array(idSchema).min(1).max(MAX_MEMORIES).safeParse(ids);
  if (!parsed.success) return { ok: false, message: DELETE_ERROR };
  return finish(await supabase.from("assistant_memories").delete().eq("user_id", userId).in("id", parsed.data), DELETE_ERROR);
}

// "Cofnij" after forgetting. The rows come from the screen, because on the server they are already gone.
export async function restoreMemories(rows: MemoryView[]): Promise<ActionResult> {
  const { supabase, userId } = await session();
  const parsed = restoredSchema.safeParse(rows);
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };
  let fits = true;
  const result = await tried(async () => void (fits = await restoreStoredMemories(supabase, userId, parsed.data)));
  return fits ? result : { ok: false, message: `Pamięć mieści ${MAX_MEMORIES} rzeczy. Zapomnij coś innego i spróbuj ponownie.` };
}

export async function withdrawConsent(): Promise<ActionResult> {
  const { supabase, userId } = await session();
  return finish(await supabase.from("assistant_settings").update({ consented_at: null, read_modules: [], change_modules: [], web_search: false }).eq("user_id", userId), SAVE_ERROR);
}
