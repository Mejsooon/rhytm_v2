// The check right before a change: is everything still as the card showed it, and is the new time still free. A card can
// wait for days, and the decision knew only the plan from the moment of the question.
import { loadCalendar, type CalendarData } from "@/features/calendar/load-calendar";
import { startMinutes } from "@/features/calendar/occurrences";
import { addDays } from "@/features/calendar/view-range";
import { loadFoodProfile } from "@/features/food/load-food";
import { canEdit, mealOf } from "@/features/food/model";
import { sportStatus } from "@/features/sport/model";
import { shortDay } from "@/features/sport/week-model";
import { loadTripProfile } from "@/features/travel/load-travel";
import { localDate } from "../chat-texts";
import { clean, time } from "../context/facts";
import type { SourceKey } from "../sources";
import { same, type Now, type Snapshot } from "./block-undo";
import type { ChangeRow, Db, StoredOp } from "./change-store";
import { moduleOf, type ResolvedOp } from "./operations";
import { isRecordOp } from "./records";
import { clashText, minuteOf, overlap, quoted, scheduleText, spanText, whenText } from "./planned-change";
import { busyTime, HORIZON_DAYS, type Busy, type Schedule, type Slot } from "./targets";
import { isBlockOp, localStart, lookAlikes, readProject, saveThing, type Env as ThingEnv, type Saved, type ThingOp } from "./things";

export type Env = ThingEnv & { timezone: string };
// Saved before anything changes. blocks: snapshots by the block id; items: by the index of the operation
export type Undo = { blocks: Record<string, Snapshot>; items: Saved[] };

// Nothing was changed, and the text says why
export class Stop extends Error {}

export async function loadEnv(supabase: Db, userId: string): Promise<Env> {
  const { today, nowMin, timezone } = await loadTripProfile(supabase, userId);
  return { supabase, userId, clock: { today, nowMin }, timezone };
}

// Blocks in the Trash give their last state
export async function readBlock({ supabase, userId }: ThingEnv, id: string): Promise<Now> {
  const { data, error } = await supabase.rpc("block_snapshot", { p_block: id });
  if (error) throw error;
  if (data) return { snapshot: data as unknown as Snapshot, inTrash: false };
  const trash = await supabase.from("trash_items").select("payload").eq("id", id).eq("user_id", userId).eq("kind", "block").maybeSingle();
  if (trash.error) throw trash.error;
  return { snapshot: (trash.data?.payload as unknown as Snapshot | undefined) ?? null, inTrash: trash.data !== null };
}

// Clashes -------------------------------------------------------------------------------------------------------------

const isSlot = (v: unknown): v is Slot => typeof v === "object" && v !== null && "startMin" in v;
const slotBefore = (op: ResolvedOp) => ("before" in op && isSlot(op.before) ? op.before : null);
const slotAfter = (op: ResolvedOp) => ("after" in op && isSlot(op.after) ? op.after : null);
const sameSlot = (a: Slot, b: Slot) => a.date === b.date && a.startMin === b.startMin && a.durationMin === b.durationMin;
const isRest = (op: ResolvedOp) => "scope" in op && op.scope === "following";

// The key of Busy
function busyKey(op: ResolvedOp): string | null {
  if ("blockId" in op) return `${op.blockId}:${op.date}`;
  if (op.kind === "change_distance") return `s:${op.sessionId}`;
  // The template's own day, which it replaces
  if (op.kind === "plan_gym" && op.weights) return `t:${op.templateId}:${op.after.date}`;
  if (op.kind !== "move_workout") return null;
  return "sessionId" in op.target ? `s:${op.target.sessionId}` : `t:${op.target.templateId}:${op.target.date}`;
}

// With the time, so a thing that has moved counts as a new clash
const clashKey = (b: Busy) => `${b.key}@${b.date}:${b.startMin}+${b.durationMin}`;

// What the new time of an operation runs into. For the rest of a series: on any of its days.
function clashesOf(op: ResolvedOp, ops: ResolvedOp[], busy: Busy[]): { clash: Busy; slot: Slot }[] {
  const after = slotAfter(op);
  const before = slotBefore(op);
  if (!after || (op.kind === "change_distance" && after.durationMin <= op.before.durationMin)) return [];
  const moved = new Set(ops.map(busyKey));
  const ownDays = isRest(op) && "blockId" in op ? busy.filter((b) => b.key.startsWith(`${op.blockId}:`)) : null;
  const slots = ownDays && "date" in op ? ownDays.filter((b) => b.key.slice(-10) >= op.date && b.startMin === before?.startMin).map((b) => ({ ...after, date: b.date })) : [after];
  return slots.flatMap((slot) => busy.filter((b) => !moved.has(b.key) && !ownDays?.includes(b) && overlap(b, slot)).map((clash) => ({ clash, slot })));
}

// Adds what the new time runs into already, so that only a later clash stops the change
export const withClashes = (busy: Busy[]) => (ops: ResolvedOp[]): StoredOp[] =>
  ops.map((op) => {
    const clashes = clashesOf(op, ops, busy).map((x) => clashKey(x.clash));
    return clashes.length > 0 ? { ...op, clashes } : op;
  });

// Checks --------------------------------------------------------------------------------------------------------------

// "Jutro" on a card from yesterday is another day than the one it would change
export function checkWords({ timezone, clock }: Env, { card, state, created_at }: ChangeRow): void {
  const shown = card.type === "change" ? [card.rows.map(([, ...values]) => values), card.text] : card.options.map((o) => [o.label, o.text, o.card?.rows]);
  const isRelative = /(?<!\p{L})(?:dziś|jutro|jutra|wczoraj)(?!\p{L})/iu.test(JSON.stringify(shown));
  // The options of a reviewed habit are planned again right before
  if (isRelative && !card.review && state !== "undone" && localDate(created_at, timezone) !== clock.today) throw new Stop("Ta karta jest z innego dnia, więc „dziś” i „jutro” znaczą na niej co innego. Napisz o tym jeszcze raz.");
}

function checkTime(op: ResolvedOp, { today, nowMin }: Env["clock"]): void {
  const now = minuteOf({ date: today, startMin: nowMin });
  const [before, after] = [slotBefore(op), slotAfter(op)];
  if (before && minuteOf(before) + before.durationMin <= now) throw new Stop(`${quoted(op.name)}: to już się skończyło.`);
  const isLonger = op.kind === "resize_block" || op.kind === "change_distance";
  if (after && minuteOf(after) + (isLonger ? after.durationMin : 0) <= now) throw new Stop(`${quoted(op.name)}, ${shortDay(after.date)}: teraz jest ${time(nowMin)}, więc ta godzina już minęła.`);
  const due = op.kind === "add_task" ? op.due : op.kind === "change_task_due" || op.kind === "change_project_due" ? op.after : null;
  if (due !== null && due < today) throw new Stop("Ten termin już minął.");
  if ((op.kind === "check_habit" || op.kind === "uncheck_habit") && op.date !== today && op.date !== addDays(today, -1)) throw new Stop("Odhaczenie da się tu zmienić tylko na dziś albo na wczoraj.");
}

type Calendar = Omit<CalendarData, "projects" | "blockProjects">;

function checkPlan(op: ResolvedOp, calendar: Calendar, busy: Busy[], { clock }: Env): void {
  const name = quoted(op.name);
  if (op.kind === "plan_gym") {
    // planGymSession would put the new workout in its place
    const planned = calendar.sport.find((i) => i.templateId === op.templateId && (i.templateDate ?? i.date) === op.after.date && sportStatus(i, clock) !== "missed" && !(op.weights && i.sessionId === null));
    if (planned) throw new Stop(`${name} jest już w planie: ${whenText(planned, clock.today)}.`);
  }
  const [key, before] = [busyKey(op), slotBefore(op)];
  if (key === null || before === null) return;
  const found = busy.find((b) => b.key === key);
  if (!found) throw new Stop(`${name}: tego nie ma już w planie.`);
  let current: Slot = found;
  if ("blockId" in op) {
    const block = calendar.blocks.find((b) => b.id === op.blockId)!;
    if (calendar.statuses.some((s) => s.blockId === op.blockId && s.status !== null && (isRest(op) ? s.date >= op.date : s.date === op.date))) throw new Stop(`${name} ma już zapisane, czy się udało.`);
    if ((block.recurrence !== null) !== Boolean(op.series)) throw new Stop(`${name} ma już inne powtarzanie.`);
    if (isRest(op)) current = { date: op.date, startMin: startMinutes(block.start_local), durationMin: block.duration_min };
  } else {
    const item = calendar.sport.find((i) => i.key === key)!;
    if (!["planned", "live"].includes(sportStatus(item, clock))) throw new Stop(`${name}: tego nie ma już w planie.`);
    if (op.kind === "change_distance" && item.distanceKm !== op.before.km) throw new Stop(`${name} ma już inny dystans niż na karcie.`);
  }
  if (!isRest(op) && found.name !== op.name) throw new Stop(`${name} ma już inną nazwę: ${quoted(found.name ?? "")}.`);
  if (!sameSlot(current, before)) throw new Stop(`${name} ma już inny termin niż na karcie: ${spanText(current, clock.today)}.`);
}

// The card can wait for days: a day may be over or have other meals by now
async function checkMeals({ supabase, userId, clock: { today } }: Env, { recipes, entries }: Extract<ThingOp, { kind: "add_meals" }>): Promise<void> {
  const dates = [...new Set(entries.map((e) => e.date))];
  const { weekStart } = await loadFoodProfile(supabase, userId);
  const closed = dates.filter((date) => date < today || !canEdit(date, today, weekStart));
  if (closed.length > 0) throw new Stop(`${closed.map(shortDay).join(", ")}: na ten dzień nie da się już planować. Odznacz go.`);
  const own = new Set(entries.map((e) => e.id));
  const planned = await supabase.from("food_entries").select("id, date, meal").eq("user_id", userId).in("date", dates).neq("status", "skipped");
  if (planned.error) throw planned.error;
  const taken = entries.filter((e) => planned.data.some((p) => !own.has(p.id) && p.date === e.date && p.meal === e.meal));
  if (taken.length > 0) throw new Stop(`Te posiłki są już w planie: ${taken.map((e) => `${shortDay(e.date)} ${mealOf(e.meal).acc}`).join(", ")}. Odznacz te dni albo usuń tamte posiłki.`);
  const added = new Set(recipes.map((r) => r.id));
  const needed = [...new Set(entries.map((e) => e.recipeId))].filter((id) => !added.has(id));
  const live = await supabase.from("food_recipes").select("id, name").eq("user_id", userId).is("deleted_at", null);
  if (live.error) throw live.error;
  if (needed.some((id) => !live.data.some((r) => r.id === id))) throw new Stop("Któregoś z tych przepisów już nie ma.");
  const same = recipes.find((r) => live.data.some((x) => x.id !== r.id && x.name.trim().toLowerCase() === r.name.trim().toLowerCase()));
  if (same) throw new Stop(`Przepis ${quoted(same.name)} już jest w bazie. Poproś o jadłospis jeszcze raz.`);
}

// createBlock would refuse it only after the earlier operations
async function checkProjects({ supabase, userId }: Env, ops: ResolvedOp[]): Promise<void> {
  const linked = ops.flatMap((op) => (op.kind === "add_block" && op.projectId ? [{ name: quoted(op.name), id: op.projectId }] : []));
  if (linked.length === 0) return;
  const { data, error } = await supabase.from("projects").select("id, status").eq("user_id", userId).is("deleted_at", null).in("id", linked.map((x) => x.id));
  if (error) throw error;
  for (const { name, id } of linked) {
    const project = data.find((p) => p.id === id);
    if (!project) throw new Stop(`${name}: projektu tego bloku już nie ma.`);
    if (!["wip", "plan"].includes(project.status)) throw new Stop(`${name}: projekt tego bloku nie jest już w toku.`);
  }
}

async function checkThing(env: Env, op: ThingOp, { state }: Saved): Promise<void> {
  const name = quoted(op.name);
  if (op.kind === "plan_gym" && op.weights && state?.isFilled) throw new Stop(`${name} ma już niedokończony wpis na ${shortDay(op.after.date)}.`);
  if (op.kind === "move_workout" || op.kind === "change_distance" || op.kind === "plan_run" || op.kind === "plan_gym") return;
  if (op.kind === "log_sleep") {
    if (state) throw new Stop(`${name} ma już wpis.`);
    return;
  }
  if (op.kind === "update_book") {
    if (!state) throw new Stop(`${name}: tej książki już nie ma.`);
    if (!same(state.record, [op.before.status, op.before.page])) throw new Stop(`${name} ma już inny postęp niż na karcie.`);
    return;
  }
  // Their actions check the account, the course and the trip
  if (isRecordOp(op) || op.kind === "app") return;
  if (op.kind === "add_meals") return checkMeals(env, op);
  if (op.kind === "set_food_goal") {
    if ((state!.foodGoal as unknown[])[0] !== op.before) throw new Stop("Cel kalorii jest już inny niż na karcie.");
    return;
  }
  if (op.kind !== "add_task" && !state) throw new Stop(`${name}: tego już nie ma.`);
  if (op.kind === "check_habit" || op.kind === "uncheck_habit") {
    if (state!.checked === (op.kind === "check_habit")) throw new Stop(`${name}: ten dzień ${state!.checked ? "jest już odhaczony" : "nie ma już odhaczenia"}.`);
    if (op.kind === "check_habit" && !state!.isCheckable) throw new Stop(`${name}: tego dnia nie ma już w planie.`);
    return;
  }
  if (op.kind === "change_habit" || op.kind === "pause_habit") {
    if (state!.paused !== null) throw new Stop(`${name} jest już w archiwum.`);
    if (!same(state!.schedule, op.before)) throw new Stop(`${name} ma już inną częstotliwość niż na karcie${state!.schedule ? `: ${scheduleText(state!.schedule as Schedule)}` : ""}.`);
  } else if (op.kind === "confirm_block") {
    if (state!.status) throw new Stop(`${name} ma już zapisane, czy się udało.`);
    if (state!.start !== localStart(op.at) || state!.minutes !== op.at.durationMin) throw new Stop(`${name} ma już inny termin niż na karcie.`);
  } else if ("projectId" in op) {
    const project = await readProject(env, op.projectId);
    if (!project) throw new Stop("Tego projektu już nie ma.");
    if (project.status !== "wip") throw new Stop(`Projekt ${quoted(clean(project.title))} nie jest już w toku.`);
    if (op.kind === "add_task") return;
    if (op.kind !== "change_project_due" && state!.status === "done") throw new Stop(`${name}: to zadanie jest już zrobione.`);
    if (op.kind === "complete_task" && state!.status !== op.before) throw new Stop(`${name} ma już inny stan niż na karcie.`);
    if (op.kind !== "complete_task" && state!.due !== op.before) throw new Stop(`${name} ma już inny termin niż na karcie.`);
  }
  if (clean(state!.title as string) !== op.name) throw new Stop(`${name} ma już inną nazwę: ${quoted(clean(state!.title as string))}.`);
}

// Throws Stop with the reason. Otherwise gives what is needed to undo the change; nothing is written here.
// sources: what the assistant may read now; only names from them are said.
export async function prepare(env: Env, row: ChangeRow, sources: readonly SourceKey[]): Promise<Undo> {
  const ops = row.ops as StoredOp[];
  const { supabase, userId, clock } = env;
  if (ops.length === 0) throw new Stop("Ta karta ma ponad 30 dni.");
  checkWords(env, row);
  for (const op of ops) checkTime(op, clock);
  if (ops.some((op) => op.kind !== "confirm_block" && op.kind !== "app" && ["calendar", "sport"].includes(moduleOf(op)))) {
    const range = { from: addDays(clock.today, -1), to: addDays(clock.today, HORIZON_DAYS + 1) };
    const calendar = await loadCalendar(supabase, userId, range, undefined, clock.today, { allWorkouts: true, withStatuses: true });
    const busy = busyTime(calendar, clock, ["calendar", "sport"]);
    for (const op of ops) checkPlan(op, calendar, busy, env);
    for (const op of ops) {
      const added = clashesOf(op, ops, busy).find((x) => !op.clashes?.includes(clashKey(x.clash)));
      if (added) throw new Stop(clashText({ slot: added.slot, clash: { ...added.clash, name: sources.includes(added.clash.source) ? added.clash.name : null } }, clock.today)!);
    }
  }
  await checkProjects(env, ops);
  const undo: Undo = { blocks: {}, items: [] };
  const keep = async (id: string) => {
    const { snapshot, inTrash } = await readBlock(env, id);
    if (!snapshot || inTrash) throw new Stop("Tego bloku już nie ma.");
    undo.blocks[id] = snapshot;
  };
  for (const op of ops) {
    if (isBlockOp(op)) {
      if ("blockId" in op) await keep(op.blockId);
      undo.items.push({ state: null, known: await lookAlikes(env, op, "blockId" in op ? undo.blocks[op.blockId].block.title : undefined) });
    } else {
      const saved = await saveThing(env, op);
      await checkThing(env, op, saved);
      if (saved.seriesBlock) await keep(saved.seriesBlock);
      undo.items.push(saved);
    }
  }
  return undo;
}
