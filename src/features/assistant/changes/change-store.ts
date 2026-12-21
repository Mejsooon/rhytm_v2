// assistant_changes: the rows, their states and what a screen gets of them. Every change of a state is one conditional
// update, so two windows or a double click carry it out once.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/types/database";
import { addDays } from "@/features/calendar/view-range";
import { readAllPages } from "@/features/learn/load-learn";
import type { Card, ChangeCard, ChoiceCard } from "./cards";
import type { FillForm } from "./fill";
import { menuCard, type MenuCard, type MenuForm, type MenuPicks } from "./menu";
import type { ResolvedOp } from "./operations";
import { planCard, type PlanCard, type PlanForm } from "./plan";
import type { SourceKey } from "../sources";

export type Db = SupabaseClient<Database>;
export type ChangeState = "open" | "applying" | "applied" | "declined" | "undoing" | "undone" | "failed";
type ChangeKind = "request" | "proposal" | "choice";

// clashes: what the new time already ran into when the card was made, so that the user knew about it
export type StoredOp = ResolvedOp & { clashes?: string[] };
// text: the sentence over the card; note: what happened to it, for example why nothing changed; chosen and child: of an
// answered choice, the option and the change it made; parent: the choice that a change comes from; fill: the card
// "Uzupełnij" from which the change was made, to show it again when nothing was saved
// menu, plan: the meal plan or the week / training behind the card, with what was picked when it was last saved
// review: a choice about this habit; after pauseOption the assistant asks about it again in a month
export type StoredCard = (ChangeCard | ChoiceCard) & { fill?: FillForm; menu?: { form: MenuForm; picks: MenuPicks | null }; plan?: { form: PlanForm; picks: MenuPicks | null }; text: string; note?: string | null; chosen?: number | null; child?: string | null; parent?: string; review?: { habitId: string; pauseOption: number } };

export type ChangeRow = {
  id: string;
  kind: ChangeKind;
  state: ChangeState;
  card: StoredCard;
  // By the index of the option for a choice. Empty after 30 days.
  ops: StoredOp[] | StoredOp[][];
  undo: Json | null;
  after: Json | null;
  conversation_id: string | null;
  message_id: string | null;
  created_at: string;
  state_at: string;
  applied_at: string | null;
};

// For the browser: no operations and no ids of the changed things
export type ChangeView = {
  id: string;
  kind: ChangeKind;
  state: ChangeState;
  card: Card;
  text: string;
  note: string | null;
  // Index of the picked option of a choice
  chosen: number | null;
  messageId: string | null;
  createdAt: string;
  appliedAt: string | null;
  canUndo: boolean;
  // Older than 30 days: its operations are gone and no button can work
  isExpired: boolean;
  // Made of the values that the person put on the card "Uzupełnij"
  isFilled?: true;
  // A meal plan, which has a card of its own. picks: as saved; null = never
  menu?: { card: MenuCard; picks: MenuPicks | null };
  // A made week or training, the same way
  plan?: { card: PlanCard; picks: MenuPicks | null };
};

const COLUMNS = "id, kind, state, card, ops, undo, after, conversation_id, message_id, created_at, state_at, applied_at";
// Without the snapshots, which can be large
const VIEW_COLUMNS = "id, kind, state, card, ops, conversation_id, message_id, created_at, state_at, applied_at";
const KEPT_DAYS = 30;
export const MAX_APPLIED_PER_DAY = 100;
// A function that was killed leaves its state behind. Longer than any function of the app can run (300 s on Vercel), so
// that a slow one cannot write after the plan was judged.
const STALE_MS = 360_000;

const fail = (what: string, code: string | undefined) => new Error(`Assistant change ${what}: ${code}`);
export const isStale = (row: Pick<ChangeRow, "state" | "state_at">, now = Date.now()) => (row.state === "applying" || row.state === "undoing") && now - Date.parse(row.state_at) > STALE_MS;

// A failed change with a date of applying has left something in the plan
export const isUndoable = (row: ChangeRow) => row.kind !== "choice" && row.ops.length > 0 && (row.state === "applied" || (row.state === "failed" && row.applied_at !== null));

// The fields that still wait to be filled in; null = it is another card, or something from it was saved
export const fillOf = ({ card, state, applied_at }: Pick<ChangeRow, "card" | "state" | "applied_at">): FillForm | null =>
  card.fill && (state === "open" || state === "declined" || (state === "failed" && applied_at === null)) ? card.fill : null;

// A plan that can still be added, also again after undoing
const canAddAgain = ({ state, applied_at }: Pick<ChangeRow, "state" | "applied_at">) => ["open", "declined", "undone"].includes(state) || (state === "failed" && applied_at === null);
export const menuOf = (row: Pick<ChangeRow, "card" | "state" | "applied_at">): MenuForm | null => (row.card.menu && canAddAgain(row) ? row.card.menu.form : null);
export const planOf = (row: Pick<ChangeRow, "card" | "state" | "applied_at">): PlanForm | null => (row.card.plan && canAddAgain(row) ? row.card.plan.form : null);

export function toView(row: ChangeRow): ChangeView {
  const { text, note, chosen, ...shown } = row.card;
  delete shown.child;
  delete shown.parent;
  delete shown.fill;
  delete shown.menu;
  delete shown.plan;
  delete shown.review;
  const card: Card = fillOf(row)?.card ?? shown;
  return {
    id: row.id,
    kind: row.kind,
    state: row.state,
    card,
    text,
    note: note ?? null,
    chosen: chosen ?? null,
    messageId: row.message_id,
    createdAt: row.created_at,
    appliedAt: row.applied_at,
    canUndo: isUndoable(row),
    isExpired: row.ops.length === 0,
    ...(row.card.fill && card.type === "change" && { isFilled: true as const }),
    ...(row.card.menu && { menu: { card: menuCard(row.card.menu.form), picks: row.card.menu.picks } }),
    ...(row.card.plan && { plan: { card: planCard(row.card.plan.form), picks: row.card.plan.picks } }),
  };
}

export async function loadRow(supabase: Db, userId: string, id: string): Promise<ChangeRow | null> {
  const { data, error } = await supabase.from("assistant_changes").select(COLUMNS).eq("id", id).eq("user_id", userId).maybeSingle();
  if (error) throw fail("not read", error.code);
  return data as ChangeRow | null;
}

type NewRow = Pick<ChangeRow, "kind" | "ops" | "conversation_id" | "message_id"> & Partial<Pick<ChangeRow, "id" | "state" | "state_at">> & { card: StoredCard };

export async function insertRow(supabase: Db, userId: string, row: NewRow): Promise<ChangeRow> {
  // The id comes from here, so that a lost reply does not leave a second card after a retry
  const values = { id: row.id ?? crypto.randomUUID(), state_at: new Date().toISOString(), ...row, user_id: userId, card: row.card as unknown as Json, ops: row.ops as unknown as Json };
  const { data, error } = await supabase.from("assistant_changes").insert(values).select(COLUMNS).maybeSingle();
  if (data) return data as unknown as ChangeRow;
  const stored = await loadRow(supabase, userId, values.id);
  if (!stored) throw fail("not stored", error?.code);
  return stored;
}

export type RowPatch = { state?: ChangeState; card?: StoredCard; ops?: StoredOp[]; undo?: unknown; after?: unknown; applied_at?: string | null };

// Only while the row is still in the state and at the moment that the caller knows. null = somebody else was faster.
// The returned row holds the new moment, the key to the next write.
export async function advance(supabase: Db, userId: string, row: ChangeRow, patch: RowPatch): Promise<ChangeRow | null> {
  // A later moment also within one millisecond, otherwise the old key would still fit
  const state_at = new Date(Math.max(Date.now(), Date.parse(row.state_at) + 1)).toISOString();
  const { data, error } = await supabase
    .from("assistant_changes")
    .update({ ...(patch as Database["public"]["Tables"]["assistant_changes"]["Update"]), state_at })
    .eq("id", row.id)
    .eq("user_id", userId)
    .eq("state", row.state)
    .eq("state_at", row.state_at)
    .select("id");
  if (error) throw Object.assign(fail("not saved", error.code), { code: error.code });
  return data.length > 0 ? ({ ...row, ...patch, state_at } as ChangeRow) : null;
}

// How many changes were applied in the last 24 hours; an answered choice is not one
// shortcut: checked before the claim, so a few clicks at once can pass 100; move it into the database if that matters
export async function isOverLimit(supabase: Db, userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("assistant_changes")
    .select("id")
    .eq("user_id", userId)
    .gte("applied_at", new Date(Date.now() - 86_400_000).toISOString())
    .limit(MAX_APPLIED_PER_DAY);
  if (error) throw fail("limit", error.code);
  return data.length >= MAX_APPLIED_PER_DAY;
}

// Cards of one conversation, the oldest first. Also for a page while it renders, so nothing is written here:
// refreshChange finishes one that a killed function left behind.
export async function loadConversationChanges(supabase: Db, userId: string, conversationId: string): Promise<ChangeView[]> {
  const data = await readAllPages((first, last) =>
    supabase.from("assistant_changes").select(VIEW_COLUMNS).eq("user_id", userId).eq("conversation_id", conversationId).order("created_at", { ascending: true }).order("id", { ascending: true }).range(first, last),
  );
  // An option that came to nothing is told by its choice, which is open again
  return (data as unknown as ChangeRow[]).filter((row) => !row.card.parent || row.applied_at !== null || row.state === "applying").map(toView);
}

// "Ostatnie zmiany" in Settings: what was applied within 30 days, also when it was undone later, the newest first
export async function loadRecentRows(supabase: Db, userId: string): Promise<ChangeRow[]> {
  const since = `${addDays(new Date().toISOString().slice(0, 10), -KEPT_DAYS)}T00:00:00Z`;
  const data = await readAllPages((first, last) =>
    supabase.from("assistant_changes").select(VIEW_COLUMNS).eq("user_id", userId).gte("applied_at", since).order("applied_at", { ascending: false }).order("id", { ascending: true }).range(first, last),
  );
  return data as unknown as ChangeRow[];
}

// The newest meal plan or made plan of the conversation, for a question that changes a part of it. picks: what is saved
// now; null = it is only a draft
async function loadLast<K extends "menu" | "plan">(supabase: Db, userId: string, conversationId: string, key: K): Promise<{ form: NonNullable<StoredCard[K]>["form"]; picks: MenuPicks | null; messageId: string | null } | null> {
  const { data, error } = await supabase.from("assistant_changes").select("card, message_id, state, applied_at").eq("user_id", userId).eq("conversation_id", conversationId).order("created_at", { ascending: false });
  if (error) throw fail(key, error.code);
  const row = (data as unknown as Pick<ChangeRow, "card" | "message_id" | "state" | "applied_at">[]).find((r) => r.card[key]);
  const card = row?.card[key];
  return row && card ? { form: card.form, picks: canAddAgain(row) ? null : card.picks, messageId: row.message_id } : null;
}
export const loadLastMenu = async (supabase: Db, userId: string, conversationId: string) => (await loadLast(supabase, userId, conversationId, "menu"))?.form ?? null;

// Its names and reasons can come from anything that its answer has read, so all of that has to be allowed now. null = there
// is no plan, or it may not be told.
export async function loadLastPlan(supabase: Db, userId: string, conversationId: string, allowed: readonly SourceKey[]): Promise<{ form: PlanForm; picks: MenuPicks | null; sources: SourceKey[] } | null> {
  const last = await loadLast(supabase, userId, conversationId, "plan");
  if (!last?.messageId) return null;
  const { data, error } = await supabase.from("assistant_messages").select("sources").eq("id", last.messageId).eq("user_id", userId).maybeSingle();
  if (error) throw fail("plan", error.code);
  const sources = data?.sources as SourceKey[] | undefined;
  return sources?.every((s) => allowed.includes(s)) ? { form: last.form, picks: last.picks, sources } : null;
}
