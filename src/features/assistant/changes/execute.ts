// Carries a stored change out, undoes it and finishes one that a killed function left behind. All operations of a card
// succeed or the plan returns to what it was, and "applied" is written only after the plan was read again.
import type { IsoDate } from "@/components/controls/calendar-math";
import { changeOccurrence } from "@/features/calendar/actions";
import type { Json } from "@/types/database";
import { clean } from "../context/facts";
import { loadAccess, type Access } from "../access";
import type { SourceKey } from "../sources";
import { isUntouched, slotIn, undoBlock, type Now, type Snapshot } from "./block-undo";
import { advance, insertRow, isOverLimit, isStale, loadRow, MAX_APPLIED_PER_DAY, type ChangeRow, type Db, type RowPatch, type StoredOp } from "./change-store";
import type { Decision } from "./decide";
import type { ResolvedOp } from "./operations";
import { quoted } from "./planned-change";
import { checkWords, loadEnv, prepare, readBlock, Stop, withClashes, type Env, type Undo } from "./prepare";
import type { Busy } from "./targets";
import { applyOp, isBack, isBlockOp, isDone, laterEdits, lookAlikes, readThing, undoThing, type BlockOp, type Saved, type State, type ThingOp } from "./things";

// The plan right after the change. null = gone.
type After = { blocks: Record<string, Snapshot | null>; items: (State | null)[] };
// conflict: what was changed later; the same call with force undoes it anyway
export type Outcome = { ok: boolean; row: ChangeRow; message: string | null; conflict?: string };

const UNCHANGED = "Nic się nie zmieniło.";
const SAVE_ERROR = `Nie udało się zapisać. ${UNCHANGED} Spróbuj ponownie.`;
const UNDO_ERROR = "Nie udało się cofnąć wszystkiego. Spróbuj ponownie.";
const BUSY = "Ta zmiana właśnie się zapisuje. Poczekaj chwilę.";
const TOO_LARGE = `Tej zmiany nie dałoby się potem cofnąć, bo blok ma za dużo danych. ${UNCHANGED}`;
const INTERRUPTED = "Zapis się przerwał.";

// Why no change may be applied now; null = it may. The consent that counts is the one at this moment.
export async function refusal(supabase: Db, userId: string, access: Access, row: ChangeRow): Promise<string | null> {
  if (!access.enabled || !row.card.modules.every((module) => access.changeModules.includes(module))) return `Zmiany w tym module są wyłączone. Włączysz je w Ustawieniach. ${UNCHANGED}`;
  return (await isOverLimit(supabase, userId)) ? `Dziś jest już ${MAX_APPLIED_PER_DAY} zmian, więcej zrobisz jutro. ${UNCHANGED}` : null;
}

// Another call has taken the change over
class Lost extends Error {}

// Without the text of the error: it can quote the plan
const log = (what: string, error: unknown) => console.error(`Assistant change: ${what}`, (error as { code?: string })?.code ?? (error as Error)?.name);
const sentences = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" ");
const noted = (row: ChangeRow, note: string | null) => ({ ...row.card, note });

// The present state of the changed things ------------------------------------------------------------------------------

type Present = { blocks: Record<string, Now>; items: (State | null)[] };

async function readPresent(env: Env, ops: ResolvedOp[], undo: Undo): Promise<Present> {
  const created = ops.flatMap((op, i) => (isBlockOp(op) ? (undo.items[i].id ?? []) : []));
  const present: Present = { blocks: {}, items: [] };
  for (const id of new Set([...Object.keys(undo.blocks), ...created])) present.blocks[id] = await readBlock(env, id);
  for (const [i, op] of ops.entries()) present.items.push(isBlockOp(op) ? null : await readThing(env, op, undo.items[i].id));
  return present;
}

const toAfter = (p: Present): After => ({ blocks: Object.fromEntries(Object.entries(p.blocks).map(([id, b]) => [id, b.inTrash ? null : b.snapshot])), items: p.items });

// strict: also the tasks of that day, which an action cut in the middle leaves behind
function isBlockDone(op: BlockOp, saved: Saved, present: Present, strict: boolean): boolean {
  const live = (id: string | undefined) => (id === undefined || present.blocks[id].inTrash ? null : present.blocks[id].snapshot);
  if (op.kind === "add_block") return live(saved.id) !== null;
  const found = live(saved.id) ?? live(op.blockId);
  const slot = slotIn(found, op.date);
  const isSeries = found !== null && found.block.recurrence !== null;
  const tasks = strict && op.scope === "this" ? (found?.tasks ?? []).filter((t) => !isSeries || t.occurrence_date === op.date) : [];
  if (op.kind === "delete_block") return slot === null && tasks.length === 0;
  const { after } = op;
  return slot?.date === after.date && slot.startMin === after.startMin && slot.durationMin === after.durationMin && tasks.every((t) => t.due_date === after.date && (isSeries || t.occurrence_date === after.date));
}
const isOpDone = (op: ResolvedOp, i: number, undo: Undo, present: Present, strict = false) => (isBlockOp(op) ? isBlockDone(op, undo.items[i], present, strict) : isDone(op, present.items[i]));

// Undoing -------------------------------------------------------------------------------------------------------------

type Verdict = {
  // Why it must not be undone, also when the user insists
  blocked: string | null;
  // What the user changed later
  edits: string[];
  isBack: boolean;
  items: number[];
  restore: Snapshot[];
  remove: string[];
  trash: string[];
};

async function isSkipped({ supabase, userId }: Env, target: { templateId: string; date: IsoDate }): Promise<boolean> {
  const { data, error } = await supabase.from("template_skips").select("date").eq("user_id", userId).eq("template_id", target.templateId).eq("date", target.date).is("trip_id", null).maybeSingle();
  if (error) throw error;
  return data !== null;
}

// What undoing would do now. after: null = nobody knows what the plan was like after the change.
async function judge(env: Env, ops: ResolvedOp[], undo: Undo, after: After | null, present: Present): Promise<Verdict> {
  const v: Verdict = { blocked: null, edits: [], isBack: true, items: [], restore: [], remove: [], trash: [] };
  const name = (text: string, list: string[]) => list.length > 0 && v.edits.push(`${quoted(text)}: ${list.join(", ")}`);

  for (const [i, op] of ops.entries()) {
    const { state: before, id } = undo.items[i];
    if (op.kind === "add_block") {
      const now = id === undefined ? null : present.blocks[id];
      // In the Trash it was put by the user
      if (!id || !now?.snapshot || now.inTrash) continue;
      v.isBack = false;
      const was = after?.blocks[id];
      if (was && isUntouched(was, now.snapshot)) v.remove.push(id);
      else {
        v.trash.push(id);
        if (after) name(op.name, ["blok ma nowe zmiany, więc trafi z nimi do Kosza"]);
      }
      continue;
    }
    if (isBlockOp(op)) continue;

    const now = present.items[i];
    const base = after ? after.items[i] : now;
    if (now === null) {
      // Deleting a workout of a template also takes its day out of the plan
      const isGone = before !== null || (op.kind === "move_workout" && "templateId" in op.target && id !== undefined && (await isSkipped(env, op.target)));
      if (isGone) v.blocked ??= `${quoted(op.name)}: tego już nie ma.`;
      continue;
    }
    if (base === null || isBack(before, base, now)) continue;
    v.isBack = false;
    v.items.push(i);
    if (now.isDone) v.blocked ??= `Trening ${quoted(op.name)} jest już zapisany jako zrobiony.`;
    if (op.kind === "change_habit" && now.paused !== null) v.blocked ??= `Nawyk ${quoted(op.name)} jest w archiwum. Najpierw go stamtąd przywróć.`;
    name(op.name, laterEdits(before, base, now));
  }

  for (const [id, before] of Object.entries(undo.blocks)) {
    const part = ops.flatMap((op, i) => ("blockId" in op && op.blockId === id ? (undo.items[i].id ?? []) : []))[0];
    const owner = undo.items.findIndex((item) => item.seriesBlock === id);
    const result = undoBlock({
      before,
      after: after ? after.blocks[id] : undefined,
      now: present.blocks[id],
      part: part === undefined ? null : { after: after ? after.blocks[part] : undefined, now: present.blocks[part] },
      projectDue: present.items[owner]?.due as IsoDate | null | undefined,
    });
    if (result.blocked !== null) v.blocked ??= result.blocked;
    else if (result.restore) {
      v.isBack = false;
      v.restore.push(result.restore);
      if (part !== undefined) v.remove.push(part);
      name(clean(before.block.title), result.edits);
    }
  }
  return v;
}

// null = everything is back as it was. Can be repeated: what is back already is passed over.
async function carryBack(env: Env, ops: ResolvedOp[], undo: Undo, after: After | null, force: boolean): Promise<{ message: string; isQuestion: boolean } | null> {
  const look = async () => {
    const present = await readPresent(env, ops, undo);
    return { present, verdict: await judge(env, ops, undo, after, present) };
  };
  const { present, verdict } = await look();
  for (const i of [...verdict.items].reverse()) {
    const now = present.items[i]!;
    const result = await undoThing(env, ops[i] as ThingOp, undo.items[i], after?.items[i] ?? now, now, force);
    if (!result.ok) return { message: result.message, isQuestion: result.lost !== undefined };
  }
  for (const id of verdict.trash) {
    const date = present.blocks[id].snapshot!.block.start_local.slice(0, 10);
    const result = await changeOccurrence({ blockId: id, date, scope: "all", delete: true });
    if (!result.ok) return { message: result.message, isQuestion: false };
  }
  // The fixed blocks of a project have just moved together with its due date
  const { restore, remove } = ops.some((op) => op.kind === "change_project_due") ? (await look()).verdict : verdict;
  if (restore.length > 0 || remove.length > 0) {
    const { error } = await env.supabase.rpc("undo_block_changes", { p_restore: restore as unknown as Json, p_remove: remove });
    if (error) throw error;
  }
  const { verdict: left } = await look();
  return left.isBack && !left.blocked ? null : { message: left.blocked ?? "", isQuestion: false };
}

// Writing the state ---------------------------------------------------------------------------------------------------

// The text that comes back when nothing was done, with the state from before the call
async function release(env: Env, row: ChangeRow, patch: RowPatch, message: string): Promise<Outcome> {
  const released = await advance(env.supabase, env.userId, row, patch).catch((error: unknown) => {
    // Stays "applying" or "undoing", and settle() finishes it
    log("state not saved", error);
    return null;
  });
  return { ok: false, row: released ?? row, message };
}

async function finish(env: Env, row: ChangeRow, after: After): Promise<Outcome> {
  const done = { state: "applied", applied_at: new Date().toISOString(), card: noted(row, null) } as const;
  // Too large to keep (23514) or not sent: without it undoing asks first, because later edits cannot be seen
  for (const patch of [{ ...done, after }, { ...done, after: null }]) {
    try {
      const saved = await advance(env.supabase, env.userId, row, patch);
      if (saved) return { ok: true, row: saved, message: null };
      break;
    } catch (error) {
      log("result not saved", error);
    }
  }
  // Also when the first write took effect and only its answer was lost
  const stored = await loadRow(env.supabase, env.userId, row.id).catch(() => null);
  if (stored?.state === "applied") return { ok: true, row: stored, message: null };
  return { ok: false, row: stored ?? row, message: "Zmiana weszła do planu, ale karta jeszcze tego nie wie. Odśwież za 2 minuty." };
}

// Applying ------------------------------------------------------------------------------------------------------------

// The row must be open, declined or undone. The caller has checked the permission and the daily limit.
export async function runApply(supabase: Db, userId: string, row: ChangeRow, sources: readonly SourceKey[]): Promise<Outcome> {
  const ops = row.ops as StoredOp[];
  let env: Env;
  let current: ChangeRow;
  try {
    env = await loadEnv(supabase, userId);
    const claimed = await advance(supabase, userId, row, { state: "applying", undo: null, after: null, card: noted(row, null) });
    if (!claimed) return { ok: false, row, message: BUSY };
    current = claimed;
  } catch (error) {
    log("not started", error);
    return { ok: false, row, message: SAVE_ERROR };
  }
  // Every write also says that the change is still running
  const write = async (patch: RowPatch) => {
    const next = await advance(supabase, userId, current, patch);
    if (!next) throw new Lost();
    current = next;
  };

  // 1. On any problem here nothing has changed, and the card returns to where it was
  let undo: Undo;
  try {
    undo = await prepare(env, row, sources);
    await write({ undo });
  } catch (error) {
    if (error instanceof Lost) return { ok: false, row: current, message: BUSY };
    if (!(error instanceof Stop)) log("not prepared", error);
    const message = error instanceof Stop ? sentences(error.message, UNCHANGED) : (error as { code?: string } | null)?.code === "23514" ? TOO_LARGE : SAVE_ERROR;
    return release(env, current, { state: row.state, card: noted(row, message) }, message);
  }

  // 2. One after another, and then a look at what the plan really shows
  let after: After;
  try {
    for (const [i, op] of ops.entries()) {
      const result = await applyOp(env, op);
      if (!result.ok) throw new Stop(result.message);
      const made = Object.entries(result.saved ?? {}).filter(([, value]) => value !== undefined);
      undo.items[i] = { ...undo.items[i], ...Object.fromEntries(made) };
      await write({ undo });
    }
    const present = await readPresent(env, ops, undo);
    if (!ops.every((op, i) => isOpDone(op, i, undo, present))) throw new Stop("Plan po zapisie wygląda inaczej niż na karcie.");
    after = toAfter(present);
  } catch (error) {
    if (error instanceof Lost) return { ok: false, row: current, message: BUSY };
    if (!(error instanceof Stop)) log("failed", error);
    return rollBack(env, current, undo, { reason: error instanceof Stop ? error.message : "Nie udało się zapisać zmiany.", indexes: [...ops.keys()] });
  }
  return finish(env, current, after);
}

// The answer with the id of a new thing was lost, so it is found by how it looks
async function findCreated(env: Env, op: ResolvedOp, undo: Undo, i: number): Promise<void> {
  const saved = undo.items[i];
  if (saved.id || !saved.known) return;
  const found = await lookAlikes(env, op, "blockId" in op ? undo.blocks[op.blockId].block.title : undefined);
  // A series changed from its first day keeps its block, which must never count as the new one
  const added = found.filter((id) => !saved.known!.includes(id) && !("blockId" in op && op.blockId === id));
  if (added.length === 1) undo.items[i] = { ...saved, id: added[0] };
}

const onlyOf = (undo: Undo, ops: ResolvedOp[], indexes: number[]): Undo => ({
  items: indexes.map((i) => undo.items[i]),
  blocks: Object.fromEntries(Object.entries(undo.blocks).filter(([id]) => indexes.some((i) => undo.items[i].seriesBlock === id || (ops[i] as { blockId?: string }).blockId === id))),
});

// indexes: the operations to take back. unsure: names of things changed in a way we do not know; they are left alone.
async function rollBack(env: Env, row: ChangeRow, undo: Undo, { reason, indexes, unsure }: { reason: string; indexes: number[]; unsure?: string[] }): Promise<Outcome> {
  const ops = row.ops as StoredOp[];
  let left: string | null;
  try {
    for (const i of indexes) await findCreated(env, ops[i], undo, i);
    const [part, partOps] = [onlyOf(undo, ops, indexes), indexes.map((i) => ops[i])];
    // A moment after the change all that differs is ours. Later it is not known, and a new block goes to the Trash.
    const after = unsure ? null : toAfter(await readPresent(env, partOps, part));
    const result = await carryBack(env, partOps, part, after, true);
    left = result && sentences("Nie udało się też wrócić do poprzedniego stanu.", result.message);
  } catch (error) {
    // Without a connection or a session; settle() tries again
    log("not rolled back", error);
    const message = sentences(reason, "Plan sprawdzi się sam za 2 minuty.");
    return release(env, row, { undo, card: noted(row, message) }, message);
  }
  if (unsure?.length) left = sentences(left, "Część zmiany mogła zostać w planie.");
  const names = [...new Set(unsure?.length ? unsure : ops.map((op) => quoted(op.name)))].join(", ");
  const message = sentences(reason, left === null ? "Wszystko jest tak, jak było." : `${left} Sprawdź: ${names}.`);
  return release(env, row, { state: left === null && row.applied_at ? "undone" : "failed", undo, card: noted(row, message) }, message);
}

// Undoing on request --------------------------------------------------------------------------------------------------

export async function runUndo(supabase: Db, userId: string, row: ChangeRow, force: boolean): Promise<Outcome> {
  const ops = row.ops as StoredOp[];
  const [undo, after] = [row.undo, row.after] as unknown as [Undo | null, After | null];
  if (ops.length === 0 || !undo) return { ok: false, row, message: "Zmianę da się cofnąć tylko przez 30 dni." };
  let env: Env;
  let claimed: ChangeRow;
  try {
    env = await loadEnv(supabase, userId);
    const next = await advance(supabase, userId, row, { state: "undoing", card: noted(row, null) });
    if (!next) return { ok: false, row, message: BUSY };
    claimed = next;
  } catch (error) {
    log("undo not started", error);
    return { ok: false, row, message: UNDO_ERROR };
  }
  const stop = async (message: string, conflict?: string): Promise<Outcome> => ({ ...(await release(env, claimed, { state: "applied" }, message)), ...(conflict !== undefined && { conflict }) });
  try {
    const verdict = await judge(env, ops, undo, after, await readPresent(env, ops, undo));
    if (verdict.blocked) return await stop(sentences("Nie da się cofnąć.", verdict.blocked));
    if (!force && !verdict.isBack && (!after || verdict.edits.length > 0)) {
      const conflict = after ? verdict.edits.join("; ") : "nie wiadomo, czy coś jeszcze się potem zmieniło";
      return await stop(after ? `Po tej zmianie doszły następne. ${conflict}.` : "Nie wiadomo, czy po tej zmianie doszły następne.", conflict);
    }
    const left = await carryBack(env, ops, undo, after, force);
    if (left?.isQuestion && !force) return await stop(left.message, left.message);
    if (left) return await stop(sentences(UNDO_ERROR, left.message));
  } catch (error) {
    log("not undone", error);
    return stop(UNDO_ERROR);
  }
  const saved = await release(env, claimed, { state: "undone" }, "Plan jest już cofnięty, ale karta jeszcze tego nie wie. Odśwież za 2 minuty.");
  return saved.row.state === "undone" ? { ok: true, row: saved.row, message: null } : saved;
}

// Choosing ------------------------------------------------------------------------------------------------------------

// The option becomes a change of its own, linked to the same message. The choice is "applied" with the index of the
// option; when the change did not happen, it is open again. child: null = the option leaves things as they are.
export async function runChoice(supabase: Db, userId: string, row: ChangeRow, index: number, sources: readonly SourceKey[]): Promise<{ outcome: Outcome; child: ChangeRow | null }> {
  const failed = (message: string, at = row) => ({ outcome: { ok: false, row: at, message }, child: null });
  const option = row.card.type === "choice" ? row.card.options[index] : undefined;
  if (!option) return failed("Nie ma takiej odpowiedzi.");
  const ops = (row.ops as StoredOp[][])[index];
  if (option.card && !ops?.length) return failed("Ta karta ma ponad 30 dni.");
  try {
    if (!option.card) {
      const declined = await advance(supabase, userId, row, { state: "declined", card: { ...row.card, note: null, chosen: index, child: null } });
      return declined ? { outcome: { ok: true, row: declined, message: null }, child: null } : failed(BUSY);
    }
    checkWords(await loadEnv(supabase, userId), row);
    const id = crypto.randomUUID();
    const claimed = await advance(supabase, userId, row, { state: "applying", card: { ...row.card, note: null, chosen: index, child: id } });
    if (!claimed) return failed(BUSY);
    let child: ChangeRow | null = null;
    let message: string | null = SAVE_ERROR;
    try {
      child = await insertRow(supabase, userId, { id, kind: "request", state: "open", card: { ...option.card, text: option.text, parent: row.id }, ops, conversation_id: row.conversation_id, message_id: row.message_id });
      ({ row: child, message } = await runApply(supabase, userId, child, sources));
    } catch (error) {
      log("option not stored", error);
    }
    // Its own state is not known yet, so the choice waits for settle()
    if (child?.state === "applying") return { outcome: { ok: false, row: claimed, message }, child };
    const answered = await settleChoice(supabase, userId, claimed, child, message);
    return { outcome: { ok: child?.state === "applied", row: answered, message }, child };
  } catch (error) {
    if (error instanceof Stop) return failed(sentences(error.message, UNCHANGED));
    log("choice", error);
    return failed(SAVE_ERROR);
  }
}

async function settleChoice(supabase: Db, userId: string, row: ChangeRow, child: ChangeRow | null, note: string | null): Promise<ChangeRow> {
  const isMade = child !== null && child.applied_at !== null;
  const patch: RowPatch = isMade ? { state: "applied" } : { state: "open", card: { ...row.card, note, chosen: null, child: null } };
  return (await advance(supabase, userId, row, patch).catch(() => null)) ?? row;
}

// After a killed function ---------------------------------------------------------------------------------------------

// Looks at the plan and writes down what really happened. Throws when the plan cannot be read; the change then waits.
export async function settle(supabase: Db, userId: string, row: ChangeRow): Promise<ChangeRow> {
  if (!isStale(row)) return row;
  if (row.kind === "choice") {
    const stored = row.card.child ? await loadRow(supabase, userId, row.card.child) : null;
    const child = stored && (await settle(supabase, userId, stored));
    return child?.state === "applying" ? row : settleChoice(supabase, userId, row, child, `${INTERRUPTED} ${UNCHANGED}`);
  }
  const ops = row.ops as StoredOp[];
  const [undo, after] = [row.undo, row.after] as unknown as [Undo | null, After | null];
  const env = await loadEnv(supabase, userId);
  const claimed = await advance(supabase, userId, row, {});
  if (!claimed) return row;
  const finishAs = async (patch: RowPatch) => (await advance(supabase, userId, claimed, patch)) ?? claimed;

  if (row.state === "undoing") {
    const verdict = undo && (await judge(env, ops, undo, after, await readPresent(env, ops, undo)));
    if (verdict?.isBack && !verdict.blocked) return finishAs({ state: "undone", card: noted(row, null) });
    return finishAs({ state: "applied", card: noted(row, "Cofanie się przerwało. Kliknij „Cofnij” jeszcze raz.") });
  }
  // The state to go back to is saved before anything changes
  if (!undo) return finishAs({ state: row.applied_at ? "undone" : "failed", card: noted(row, `${INTERRUPTED} ${UNCHANGED}`) });
  for (const [i, op] of ops.entries()) await findCreated(env, op, undo, i);
  const present = await readPresent(env, ops, undo);
  const done = ops.flatMap((op, i) => (isOpDone(op, i, undo, present, true) ? [i] : []));
  // Edits made since then cannot be told from the change, so undoing will ask
  if (done.length === ops.length) return finishAs({ state: "applied", applied_at: new Date().toISOString(), undo, after: null, card: noted(row, null) });
  // Neither done nor as before: cut in the middle, or changed by the user since
  const unsure: string[] = [];
  for (const [i, op] of ops.entries()) {
    if (done.includes(i)) continue;
    const part = onlyOf(undo, ops, [i]);
    if (!(await judge(env, [op], part, null, { ...present, items: [present.items[i]] })).isBack) unsure.push(quoted(op.name));
  }
  return (await rollBack(env, claimed, undo, { reason: INTERRUPTED, indexes: done, unsure })).row;
}

// For the answer of the model -----------------------------------------------------------------------------------------

// Stores the card of a decision and, when the person plainly asked for it, carries the change out. Call it only after
// the answer itself is saved: a stopped answer must not change anything. null = a refusal, which has no card.
export async function runDecision(
  supabase: Db,
  userId: string,
  decision: Decision,
  { conversationId, messageId, busy, sources }: { conversationId: string; messageId: string; busy: Busy[]; sources: readonly SourceKey[] },
): Promise<Outcome | null> {
  if (decision.outcome === "refusal") return null;
  const known = withClashes(busy);
  const row = await insertRow(supabase, userId, {
    kind: decision.outcome === "done" ? "request" : decision.outcome,
    card: { ...decision.card, text: decision.text },
    ops: decision.outcome === "choice" ? decision.ops.map(known) : known(decision.ops),
    conversation_id: conversationId,
    message_id: messageId,
  });
  if (decision.outcome !== "done") return { ok: true, row, message: null };
  try {
    const message = await refusal(supabase, userId, await loadAccess(supabase, userId), row);
    if (message) return { ok: false, row, message };
  } catch (error) {
    log("access not read", error);
    return { ok: false, row, message: SAVE_ERROR };
  }
  return runApply(supabase, userId, row, sources);
}
