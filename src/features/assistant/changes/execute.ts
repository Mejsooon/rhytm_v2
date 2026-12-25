// Carries a stored change out, undoes it and finishes one that a killed function left behind. All operations of a card
// succeed or the plan returns to what it was, and "applied" is written only after the plan was read again.
import type { IsoDate } from "@/components/controls/calendar-math";
import { changeOccurrence } from "@/features/calendar/actions";
import type { Json } from "@/types/database";
import { clean } from "../context/facts";
import { loadAccess, type Access } from "../access";
import type { SourceKey } from "../sources";
import { isUntouched, slotIn, undoBlock, type Now, type Snapshot } from "./block-undo";
import { advance, fillOf, insertRow, isOverLimit, isStale, loadRow, menuOf, planOf, MAX_APPLIED_PER_DAY, type ChangeRow, type Db, type RowPatch, type StoredOp } from "./change-store";
import type { ChangeCard, Decision } from "./cards";
import { BadValue, readFill, savedCard } from "./fill";
import { fromMenu, NO_PICKS, readPicks, type MenuForm, type MenuPicks } from "./menu";
import { fromPlan, readPlanPicks, type PlanForm } from "./plan";
import { scopeOf } from "../app-actions";
import { hasLaterChildren, withoutLater, type Part as ScopePart, type Rows } from "../app-actions/core";
import { moduleOf, type OpKind, type ResolvedOp } from "./operations";
import { quoted } from "./planned-change";
import { checkWords, loadEnv, prepare, readBlock, Stop, withClashes, type Env, type Undo } from "./prepare";
import type { Busy } from "./targets";
import { applyOp, isBack, isBlockOp, isDone, isUnfinished, laterEdits, lookAlikes, readThing, refusedUndo, undoThing, type BlockOp, type Saved, type State, type ThingOp } from "./things";

// The plan right after the change, saved after every operation. null = gone. items is shorter than the operations when
// the last of them were cut: then nobody knows what was edited later.
type After = { blocks: Record<string, Snapshot | null>; items: (State | null)[] };
const NOTHING: After = { blocks: {}, items: [] };
// conflict: what was changed later; the same call with force undoes it anyway
export type Outcome = { ok: boolean; row: ChangeRow; message: string | null; conflict?: string };

const UNCHANGED = "Nic się nie zmieniło.";
const SAVE_ERROR = `Nie udało się zapisać. ${UNCHANGED} Spróbuj ponownie.`;
const UNDO_ERROR = "Nie udało się cofnąć. Spróbuj ponownie.";
const BUSY = "Ta zmiana właśnie się zapisuje. Poczekaj chwilę.";
const TOO_LARGE = `Tej zmiany nie dałoby się potem cofnąć, bo blok ma za dużo danych. ${UNCHANGED}`;
const INTERRUPTED = "Zapis się przerwał.";
const LATER = "Odśwież za kilka minut.";

// Why no change may be applied now; null = it may. The consent that counts is the one at this moment.
export async function refusal(supabase: Db, userId: string, access: Access, ops: readonly OpKind[]): Promise<string | null> {
  if (!access.enabled || !ops.every((op) => access.changeModules.includes(moduleOf(op)))) return `Zmiany w tym module są wyłączone. Włączysz je w Ustawieniach. ${UNCHANGED}`;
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
  const created = ops.flatMap((op, i) => (isBlockOp(op) ? (undo.items[i].id ?? []) : (undo.items[i].made ?? [])));
  const present: Present = { blocks: {}, items: [] };
  for (const id of new Set([...Object.keys(undo.blocks), ...created])) present.blocks[id] = await readBlock(env, id);
  const once = { ...env, projects: new Map() };
  present.items = await Promise.all(ops.map((op, i) => (isBlockOp(op) ? null : readThing(once, op, undo.items[i].id))));
  return present;
}

const toAfter = (p: Present): After => ({ blocks: Object.fromEntries(Object.entries(p.blocks).map(([id, b]) => [id, b.inTrash ? null : b.snapshot])), items: p.items });

// strict: also the tasks of that day, which an action cut in the middle leaves behind
function isBlockDone(op: BlockOp, saved: Saved, present: Present, strict: boolean): boolean {
  const live = (id: string | undefined) => (id === undefined || present.blocks[id].inTrash ? null : present.blocks[id].snapshot);
  if (op.kind === "add_block") {
    const made = live(saved.id);
    return made !== null && (!op.projectId || made.project_link?.project_id === op.projectId);
  }
  const found = live(saved.id) ?? live(op.blockId);
  const slot = slotIn(found, op.date);
  const isSeries = found !== null && found.block.recurrence !== null;
  const tasks = strict && op.scope === "this" ? (found?.tasks ?? []).filter((t) => !isSeries || t.occurrence_date === op.date) : [];
  if (op.kind === "delete_block") return slot === null && tasks.length === 0;
  const { after } = op;
  return slot?.date === after.date && slot.startMin === after.startMin && slot.durationMin === after.durationMin && tasks.every((t) => t.due_date === after.date && (isSeries || t.occurrence_date === after.date));
}
const isOpDone = (op: ResolvedOp, i: number, undo: Undo, present: Present, strict = false) => (isBlockOp(op) ? isBlockDone(op, undo.items[i], present, strict) : isDone(op, present.items[i], undo.items[i]));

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

// What undoing would do now. What `after` does not know counts as unchanged, so the caller asks first.
async function judge(env: Env, ops: ResolvedOp[], undo: Undo, after: After, present: Present): Promise<Verdict> {
  const v: Verdict = { blocked: null, edits: [], isBack: true, items: [], restore: [], remove: [], trash: [] };
  const apps: { parts: ScopePart[]; before: Rows; now: Rows; name: string }[] = [];
  const name = (text: string, list: string[]) => list.length > 0 && v.edits.push(`${quoted(text)}: ${list.join(", ")}`);

  for (const [i, op] of ops.entries()) {
    const { state: before, id, made } = undo.items[i];
    if (op.kind === "add_block") {
      const now = id === undefined ? null : present.blocks[id];
      // In the Trash it was put by the user
      if (!id || !now?.snapshot || now.inTrash) continue;
      v.isBack = false;
      const was = after.blocks[id];
      if (was && isUntouched(was, now.snapshot)) v.remove.push(id);
      else {
        v.trash.push(id);
        name(op.name, ["blok ma nowe zmiany, więc trafi z nimi do Kosza"]);
      }
      continue;
    }
    if (isBlockOp(op)) continue;

    const base = i < after.items.length ? after.items[i] : present.items[i];
    if (op.kind === "app" && present.items[i]) {
      // What was added later stays, so it is no difference either
      const [parts, was] = [scopeOf(op, id), before!.record as Rows];
      const now = withoutLater(parts, was, (base?.record ?? []) as Rows, present.items[i].record as Rows);
      present.items[i] = { record: now };
      apps.push({ parts, before: was, now, name: op.name });
    }
    const now = present.items[i];
    if (now === null) {
      // Deleting a workout of a template also takes its day out of the plan
      const isGone = before !== null || (op.kind === "move_workout" && "templateId" in op.target && id !== undefined && (await isSkipped(env, op.target)));
      if (isGone) v.blocked ??= `${quoted(op.name)}: tego już nie ma.`;
      continue;
    }
    // The fixed blocks that a later due date has made
    for (const block of made ?? []) {
      const { snapshot, inTrash } = present.blocks[block];
      if (!snapshot) continue;
      v.isBack = false;
      v.remove.push(block);
      const was = after.blocks[block];
      if (inTrash || (was && !isUntouched(was, snapshot))) name(op.name, ["nowe stałe bloki"]);
    }
    if (base === null || isBack(before, base, now)) continue;
    v.isBack = false;
    v.items.push(i);
    v.blocked ??= refusedUndo(op, undo.items[i], now, env.clock.today);
    name(op.name, laterEdits(before, base, now));
  }

  if (apps.length > 0 && !v.blocked && (await hasLaterChildren(env, apps))) v.blocked = `${quoted(apps[0].name)}: cofnięcie skasowałoby też to, co doszło później. Zmień albo usuń to ręcznie.`;

  for (const [id, before] of Object.entries(undo.blocks)) {
    const part = ops.flatMap((op, i) => ("blockId" in op && op.blockId === id ? (undo.items[i].id ?? []) : []))[0];
    const owner = undo.items.findIndex((item) => item.seriesBlock === id);
    const result = undoBlock({
      before,
      after: after.blocks[id],
      now: present.blocks[id],
      part: part === undefined ? null : { after: after.blocks[part], now: present.blocks[part] },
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
async function carryBack(env: Env, ops: ResolvedOp[], undo: Undo, after: After, force: boolean): Promise<{ message: string; isQuestion: boolean } | null> {
  const look = async () => {
    const present = await readPresent(env, ops, undo);
    return { present, verdict: await judge(env, ops, undo, after, present) };
  };
  const { present, verdict } = await look();
  // A project first: only it can still ask about something
  for (const i of verdict.items.reverse().sort((a, b) => Number(ops[b].kind === "change_project_due") - Number(ops[a].kind === "change_project_due"))) {
    const now = present.items[i]!;
    const result = await undoThing(env, ops[i] as ThingOp, undo.items[i], now, force);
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

async function finish(env: Env, row: ChangeRow): Promise<Outcome> {
  const saved = await advance(env.supabase, env.userId, row, { state: "applied", applied_at: new Date().toISOString(), card: noted(row, null) }).catch((error: unknown) => {
    log("result not saved", error);
    return null;
  });
  // Also when the write took effect and only its answer was lost
  const stored = saved ?? (await loadRow(env.supabase, env.userId, row.id).catch(() => null)) ?? row;
  if (stored.state === "applied") return { ok: true, row: stored, message: null };
  return { ok: false, row: stored, message: `Zmiana weszła do planu, ale karta jeszcze tego nie wie. ${LATER}` };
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

  // 2. One after another, each with a look at what the plan really shows. The look is saved too: it tells later edits
  // from the change, also when the function dies before the next one.
  let after = NOTHING;
  let i = 0;
  try {
    for (; i < ops.length; i++) {
      const result = await applyOp(env, ops[i]);
      if (!result.ok) throw new Stop(result.message);
      const made = Object.entries(result.saved ?? {}).filter(([, value]) => value !== undefined);
      undo.items[i] = { ...undo.items[i], ...Object.fromEntries(made) };
      const present = await readPresent(env, ops.slice(0, i + 1), onlyOf(undo, ops, [...ops.keys()].slice(0, i + 1)));
      if (!isOpDone(ops[i], i, undo, present)) throw new Stop("Plan po zapisie wygląda inaczej niż na karcie.");
      after = toAfter(present);
      await write({ undo, after }).catch((error: { code?: string }) => {
        // Too large to keep: undoing will ask first
        if (error.code !== "23514") throw error;
        return write({ undo, after: { ...NOTHING, items: after.items } });
      });
    }
  } catch (error) {
    if (error instanceof Lost) return { ok: false, row: current, message: BUSY };
    if (!(error instanceof Stop)) log("failed", error);
    // Without the last look, when only saving it has failed
    return rollBack(env, current, undo, { ...after, items: after.items.slice(0, i) }, error instanceof Stop ? error.message : "Nie udało się zapisać zmiany.", true);
  }
  return finish(env, current);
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

// The operations that can be in the plan: the one after the last saved look may have been cut, those behind it have never
// started, so a difference there is the user's.
function begun(all: ResolvedOp[], undo: Undo, after: After): { ops: ResolvedOp[]; undo: Undo } {
  const indexes = [...all.keys()].slice(0, after.items.length + 1);
  return { ops: indexes.map((i) => all[i]), undo: onlyOf(undo, all, indexes) };
}

// When the cut operation shares a block with an earlier one, the look at that block is from before it: useless, unless
// the block is still the same
function withoutCut(ops: ResolvedOp[], undo: Undo, after: After, present: Present): After {
  const cut = after.items.length;
  if (cut >= ops.length) return after;
  const { blocks } = onlyOf(undo, ops, [cut]);
  const now = toAfter(present).blocks;
  const isSame = (was: Snapshot | null, is: Snapshot | null) => (was && is ? isUntouched(was, is) : was === is);
  return { ...after, blocks: Object.fromEntries(Object.entries(after.blocks).filter(([id, was]) => !(id in blocks) || isSame(was, now[id]))) };
}

// Can later edits of this operation be told from the change?
const isKnown = (ops: ResolvedOp[], undo: Undo, after: After, i: number) => i < after.items.length && Object.keys(onlyOf(undo, ops, [i]).blocks).every((id) => id in after.blocks);

// Every operation on its own
const judgeEach = (env: Env, ops: ResolvedOp[], undo: Undo, after: After, present: Present): Promise<Verdict[]> =>
  Promise.all(ops.map((op, i) => judge(env, [op], onlyOf(undo, ops, [i]), { ...after, items: after.items.slice(i, i + 1) }, { ...present, items: [present.items[i]] })));

// The rows of a card "Uzupełnij" and the items of a made plan have nothing to do with each other, so one that cannot go
// back (its thing is gone, the old date has passed, the workout is done) must not hold the others. Of any other change, or
// when nothing can go back, nothing is left out.
type Part = { ops: ResolvedOp[]; undo: Undo; after: After; skipped: string[] };
async function withoutBlocked(env: Env, row: ChangeRow, { ops, undo, after }: Omit<Part, "skipped">, present: Present): Promise<Part> {
  const reasons = row.card.fill || row.card.plan ? (await judgeEach(env, ops, undo, after, present)).map((v) => v.blocked) : [];
  const skipped = [...new Set(reasons.filter((x) => x !== null))];
  const rest = [...ops.keys()].filter((i) => !reasons[i]);
  if (skipped.length === 0 || rest.length === 0) return { ops, undo, after, skipped: [] };
  return { ops: rest.map((i) => ops[i]), undo: onlyOf(undo, ops, rest), after: { blocks: after.blocks, items: rest.filter((i) => i < after.items.length).map((i) => after.items[i]) }, skipped };
}
const skippedText = (skipped: string[]) => (skipped.length > 0 ? `Bez zmian zostało: ${skipped.join(" ")}` : null);

// The names of the operations that are still in the plan, whole or in part
async function leftIn(env: Env, ops: ResolvedOp[], undo: Undo, after: After): Promise<string[]> {
  const verdicts = await judgeEach(env, ops, undo, after, await readPresent(env, ops, undo));
  return [...new Set(ops.filter((_, i) => !verdicts[i].isBack || verdicts[i].blocked).map((op) => quoted(op.name)))];
}
const leftText = (names: string[]) => `W planie zostało: ${names.join(", ")}.`;

// Takes back what surely comes from the change alone; the rest stays and is named, and can be undone with a question.
// isFresh: the cut operation has failed just now, so what it left behind is ours too.
async function rollBack(env: Env, row: ChangeRow, saved: Undo, known: After, reason: string, isFresh = false): Promise<Outcome> {
  const { ops, undo } = begun(row.ops as StoredOp[], saved, known);
  let left: string[];
  let after = known;
  try {
    for (const [i, op] of ops.entries()) await findCreated(env, op, undo, i);
    let present = await readPresent(env, ops, undo);
    if (isFresh) {
      const cut = known.items.length;
      const own = new Set([...Object.keys(onlyOf(undo, ops, [cut]).blocks), undo.items[cut].id, ...(undo.items[cut].made ?? [])]);
      const look = toAfter(present);
      after = { items: [...known.items, look.items[cut]], blocks: { ...known.blocks, ...Object.fromEntries(Object.entries(look.blocks).filter(([id]) => own.has(id))) } };
    } else after = withoutCut(ops, undo, known, present);
    // Again after each round: what an operation made can go back only when the later ones no longer use it
    const tried = new Set<number>();
    for (;;) {
      const verdicts = await judgeEach(env, ops, undo, after, present);
      const take = [...ops.keys()].filter((i) => {
        const [op, v] = [ops[i], verdicts[i]];
        const isOurs = (isKnown(ops, undo, after, i) && v.edits.length === 0) || (!isBlockOp(op) && isUnfinished(op, present.items[i], undo.items[i]));
        return !tried.has(i) && !v.isBack && !v.blocked && isOurs;
      });
      if (take.length === 0) break;
      take.forEach((i) => tried.add(i));
      await carryBack(env, take.map((i) => ops[i]), onlyOf(undo, ops, take), { blocks: after.blocks, items: take.map((i) => after.items[i] ?? present.items[i]) }, false);
      present = await readPresent(env, ops, undo);
    }
    left = await leftIn(env, ops, undo, after);
  } catch (error) {
    // Without a connection or a session; settle() tries again
    log("not rolled back", error);
    const message = sentences(reason, "Plan sprawdzi się sam za kilka minut.");
    return release(env, row, { undo, card: noted(row, message) }, message);
  }
  const isLeft = left.length > 0;
  const message = sentences(reason, isLeft ? `${leftText(left)} Sprawdź to albo kliknij „Cofnij”.` : "Wszystko jest tak, jak było.");
  return release(env, row, { state: !isLeft && row.applied_at ? "undone" : "failed", undo, ...(!isFresh && { after }), card: noted(row, message), ...(isLeft && { applied_at: row.applied_at ?? new Date().toISOString() }) }, message);
}

// Undoing on request --------------------------------------------------------------------------------------------------

export async function runUndo(supabase: Db, userId: string, row: ChangeRow, force: boolean): Promise<Outcome> {
  let after = (row.after as unknown as After | null) ?? NOTHING;
  if (row.ops.length === 0 || !row.undo) return { ok: false, row, message: "Zmianę da się cofnąć tylko przez 30 dni." };
  let { ops, undo } = begun(row.ops as StoredOp[], row.undo as unknown as Undo, after);
  let skipped: string[] = [];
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
  const stop = async (message: string, conflict?: string): Promise<Outcome> => ({ ...(await release(env, claimed, { state: row.state }, message)), ...(conflict !== undefined && { conflict }) });
  try {
    let present = await readPresent(env, ops, undo);
    after = withoutCut(ops, undo, after, present);
    ({ ops, undo, after, skipped } = await withoutBlocked(env, row, { ops, undo, after }, present));
    if (skipped.length > 0) present = await readPresent(env, ops, undo);
    const verdict = await judge(env, ops, undo, after, present);
    if (verdict.blocked) return await stop(sentences("Nie da się cofnąć.", verdict.blocked));
    const isAllKnown = ops.every((_, i) => isKnown(ops, undo, after, i));
    const edits = verdict.isBack ? [] : [...(isAllKnown ? [] : ["nie wiadomo, czy coś jeszcze się potem zmieniło"]), ...verdict.edits];
    if (!force && (edits.length > 0 || skipped.length > 0)) {
      const conflict = edits.join("; ");
      const message = sentences(...skipped, skipped.length > 0 ? "Reszta wróci." : null, conflict && `Po tej zmianie mogły dojść następne: ${conflict}.`);
      return await stop(message, skipped.length > 0 ? message : conflict);
    }
  } catch (error) {
    log("undo not started", error);
    return stop(UNDO_ERROR);
  }
  const failure = await carryBack(env, ops, undo, after, force).catch((error: unknown) => {
    log("not undone", error);
    return { message: "", isQuestion: false };
  });
  if (failure?.isQuestion && !force) return stop(failure.message, failure.message);
  if (failure) {
    // What is back already is passed over the next time. When the plan cannot be read, settle() says it later.
    const left = await leftIn(env, ops, undo, after).catch(() => null);
    if (!left) return { ok: false, row: claimed, message: sentences(UNDO_ERROR, LATER) };
    if (left.length > 0) {
      const message = sentences("Nie udało się cofnąć wszystkiego.", failure.message, leftText(left), "Kliknij „Cofnij” jeszcze raz.");
      return release(env, claimed, { state: "failed", card: noted(row, message) }, message);
    }
    // All went back and only the answer was lost
  }
  const saved = await release(env, claimed, { state: "undone", ...(skipped.length > 0 && { card: noted(row, skippedText(skipped)) }) }, `Plan jest już cofnięty, ale karta jeszcze tego nie wie. ${LATER}`);
  return saved.row.state === "undone" ? { ok: true, row: saved.row, message: null } : saved;
}

// Filling in ----------------------------------------------------------------------------------------------------------

// Saves the chosen values as one change. A row whose thing has changed since the card was made is left out and named.
// The caller has checked the permission and the daily limit.
export async function runFill(supabase: Db, userId: string, row: ChangeRow, values: unknown, sources: readonly SourceKey[]): Promise<Outcome> {
  const form = fillOf(row);
  if (!form) return { ok: false, row, message: "Ta karta wygląda już inaczej." };
  if (row.ops.length === 0) return { ok: false, row, message: "Ta karta ma ponad 30 dni." };
  let next: ChangeRow | null;
  let left: string[];
  try {
    const env = { ...(await loadEnv(supabase, userId)), projects: new Map() };
    const filled = readFill(form, values, env.clock.today);
    const reasons = await Promise.all(
      filled.map(({ op, row: shown }) =>
        prepare(env, { ...row, card: { ...savedCard(form, [shown]), text: "" }, ops: [op] }, sources).then(
          () => null,
          (error: unknown) => {
            if (error instanceof Stop) return error.message.includes(quoted(op.name)) ? error.message : `${quoted(op.name)}: ${error.message}`;
            throw error;
          },
        ),
      ),
    );
    left = reasons.filter((x) => x !== null);
    const kept = filled.filter((_, i) => reasons[i] === null);
    if (kept.length === 0) return { ok: false, row, message: sentences(...left, UNCHANGED) };
    next = await advance(supabase, userId, row, { card: { ...savedCard(form, kept.map((x) => x.row)), text: "", fill: form }, ops: kept.map((x) => x.op) });
  } catch (error) {
    if (error instanceof BadValue) return { ok: false, row, message: sentences(error.message, UNCHANGED) };
    log("not filled in", error);
    return { ok: false, row, message: SAVE_ERROR };
  }
  if (!next) return { ok: false, row, message: BUSY };
  const outcome = await runApply(supabase, userId, next, sources);
  if (!outcome.ok || left.length === 0) return outcome;
  const named = await advance(supabase, userId, outcome.row, { card: noted(outcome.row, sentences("Bez zmian zostało to, co zmieniło się w międzyczasie.", ...left)) }).catch(() => null);
  return { ...outcome, row: named ?? outcome.row };
}

// The meal plan and the made plans -----------------------------------------------------------------------------------

type Picked<F> = { form: F | null; read: (form: F, value: unknown) => MenuPicks | null; build: (form: F, picks: MenuPicks) => { ops: ResolvedOp[]; card: ChangeCard }; key: "menu" | "plan"; empty: string };

// Saves the picks with the operations that they make and carries them out. value: straight from the browser. The caller
// has checked the permission.
async function runPicked<F>(supabase: Db, userId: string, row: ChangeRow, value: unknown, sources: readonly SourceKey[], { form, read, build, key, empty }: Picked<F>): Promise<Outcome> {
  if (!form) return { ok: false, row, message: "Ta karta wygląda już inaczej." };
  if (row.ops.length === 0) return { ok: false, row, message: "Ta karta ma ponad 30 dni." };
  const picks = read(form, value);
  if (!picks) return { ok: false, row, message: sentences(empty, UNCHANGED) };
  const { ops, card } = build(form, picks);
  try {
    const next = await advance(supabase, userId, row, { card: { ...card, text: row.card.text, [key]: { form, picks } }, ops });
    return next ? runApply(supabase, userId, next, sources) : { ok: false, row, message: BUSY };
  } catch (error) {
    log(`${key} not saved`, error);
    return { ok: false, row, message: SAVE_ERROR };
  }
}

// Adds the picked days with the picked dinners
export const runMenu = (supabase: Db, userId: string, row: ChangeRow, value: unknown, sources: readonly SourceKey[]) =>
  runPicked<MenuForm>(supabase, userId, row, value, sources, {
    form: menuOf(row),
    read: readPicks,
    build: (form, picks) => {
      const { op, card } = fromMenu(form, picks);
      return { ops: [op], card };
    },
    key: "menu",
    empty: "Wybierz co najmniej jeden dzień.",
  });

// Adds the picked items of a week or of a training, each at the picked time
export const runPlan = (supabase: Db, userId: string, row: ChangeRow, value: unknown, sources: readonly SourceKey[]) =>
  runPicked<PlanForm>(supabase, userId, row, value, sources, { form: planOf(row), read: readPlanPicks, build: fromPlan, key: "plan", empty: "Zostaw co najmniej jedną pozycję." });

// A card that code has made for an answer. Nothing happens without a click.
type At = { id: string; conversationId: string; messageId: string };
function storePicked(supabase: Db, userId: string, key: "menu" | "plan", form: MenuForm | PlanForm, { ops, card }: { ops: ResolvedOp[]; card: ChangeCard }, at: At): Promise<ChangeRow> {
  return insertRow(supabase, userId, { id: at.id, kind: "proposal", card: { ...card, text: "", [key]: { form, picks: null } }, ops, conversation_id: at.conversationId, message_id: at.messageId });
}
export function storeMenu(supabase: Db, userId: string, form: MenuForm, at: At): Promise<ChangeRow> {
  const { card, op } = fromMenu(form, NO_PICKS);
  return storePicked(supabase, userId, "menu", form, { ops: [op], card }, at);
}
export const storePlan = (supabase: Db, userId: string, form: PlanForm, at: At) => storePicked(supabase, userId, "plan", form, fromPlan(form, NO_PICKS), at);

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
  const saved = (row.after as unknown as After | null) ?? NOTHING;
  const env = await loadEnv(supabase, userId);
  const claimed = await advance(supabase, userId, row, {});
  if (!claimed) return row;
  const finishAs = async (patch: RowPatch) => (await advance(supabase, userId, claimed, patch)) ?? claimed;

  // The state to go back to is saved before anything changes
  if (!row.undo) return finishAs({ state: row.applied_at ? "undone" : "failed", card: noted(row, `${INTERRUPTED} ${UNCHANGED}`) });
  const { ops, undo } = begun(row.ops as StoredOp[], row.undo as unknown as Undo, saved);
  for (const [i, op] of ops.entries()) await findCreated(env, op, undo, i);
  const present = await readPresent(env, ops, undo);
  const after = withoutCut(ops, undo, saved, present);
  if (row.state === "undoing") {
    const part = await withoutBlocked(env, row, { ops, undo, after }, present);
    const left = await leftIn(env, part.ops, part.undo, part.after);
    if (left.length === 0) return finishAs({ state: "undone", card: noted(row, skippedText(part.skipped)) });
    return finishAs({ state: "failed", card: noted(row, `Cofanie się przerwało. ${leftText(left)} Kliknij „Cofnij” jeszcze raz.`) });
  }
  if (ops.length === row.ops.length && ops.every((op, i) => i < after.items.length || isOpDone(op, i, undo, present, true))) return finishAs({ state: "applied", applied_at: new Date().toISOString(), undo, after, card: noted(row, null) });
  return (await rollBack(env, claimed, undo, after, INTERRUPTED)).row;
}

// For the answer of the model -----------------------------------------------------------------------------------------

// Stores the card of a decision and, when the person plainly asked for it, carries the change out. Call it only after
// the answer itself is saved: a stopped answer must not change anything.
export async function runDecision(
  supabase: Db,
  userId: string,
  decision: Decision,
  { id, conversationId, messageId, busy, sources }: { id?: string; conversationId: string; messageId: string; busy: Busy[]; sources: readonly SourceKey[] },
): Promise<Outcome> {
  const row = await insertRow(supabase, userId, {
    // Known before, so that the saved answer can name its card
    ...(id && { id }),
    kind: decision.outcome === "done" ? "request" : "proposal",
    card: { ...decision.card, text: decision.text },
    // What the new time runs into already is known, so only a later clash stops the change
    ops: withClashes(busy)(decision.ops),
    conversation_id: conversationId,
    message_id: messageId,
  });
  if (decision.outcome !== "done") return { ok: true, row, message: null };
  try {
    const message = await refusal(supabase, userId, await loadAccess(supabase, userId), row.ops as StoredOp[]);
    if (message) return { ok: false, row, message };
  } catch (error) {
    log("access not read", error);
    return { ok: false, row, message: SAVE_ERROR };
  }
  return runApply(supabase, userId, row, sources);
}
