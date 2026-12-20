// Whether a change happens at once, needs a choice, is only proposed or is refused. Pure: the same input always gives
// the same cards. The model only points at things; everything it says is checked here.
import type { SportClock } from "@/features/sport/model";
import { plPlural } from "@/features/sport/model";
import { blocksCountLabel } from "@/features/today/model";
import { time } from "../context/facts";
import { ASSISTANT_SETTINGS_HREF } from "../settings-href";
import type { ChangeModule, SourceKey } from "../sources";
import type { FillCard } from "./fill";
import { KIND_INFO, MAX_OPERATIONS, operationsSchema, type Kind, type Operation, type ResolvedOp } from "./operations";
import {
  changeBlock,
  clashText,
  confirms,
  dayText,
  deleteBlock,
  firstClash,
  minuteOf,
  moveWorkout,
  NOTHING_CHANGED,
  onDayText,
  overlap,
  pauseHabit,
  planChange,
  quoted,
  readDate,
  Refusal,
  scheduleText,
  spanText,
  whenText,
  type CardRow,
  type Context,
  type Link,
  type PlannedChange,
} from "./planned-change";
import { findCommand, hasCommand, hasTitle, inTitle, isFiller, isMain, namedBy, plain, prepare, readMessage, readValues, REPEATS, tokensOf, wordsOf, type Reading, type Value } from "./request";
import { endTime, type BlockTarget, type Busy, type HabitTarget, type Past, type Slot, type Target, type TargetType, type TemplateTarget, type WorkoutTarget } from "./targets";

// Plain JSON for assistant_changes.card. No ids, except the project in its link; a card is never sent to the model.
// title: after the change; openTitle: before it, or when it did not happen
export type ChangeCard = { type: "change"; modules: ChangeModule[]; title: string; openTitle: string; rows: CardRow[]; link: Link };
// text: the sentence after picking this option; card: of the change it makes, null = everything stays as it is
type CardOption = { label: string; note: string | null; text: string; card: ChangeCard | null };
export type ChoiceCard = { type: "choice"; modules: ChangeModule[]; title: string; options: CardOption[] };
export type Card = ChangeCard | ChoiceCard | FillCard;

// requested: the person asked for it. When false, the text of the model stays, and `text` goes under it.
// text never says that something is done: the change is carried out later and can fail.
// ops of a choice: by the index of the option, empty for leaving things as they are
export type Decision =
  | { outcome: "done"; requested: true; text: string; card: ChangeCard; ops: ResolvedOp[] }
  | { outcome: "proposal"; requested: boolean; text: string; card: ChangeCard; ops: ResolvedOp[] }
  | { outcome: "choice"; requested: boolean; text: string; card: ChoiceCard; ops: ResolvedOp[][] }
  | { outcome: "refusal"; requested: boolean; text: string; link: Link | null };

export type DecisionInput = {
  // Straight from the model
  operations: unknown;
  question: string;
  // thingKey of the operations on the card of the previous assistant message; empty = it had no card of a change
  lastCard: readonly string[];
  targets: Target[];
  past: Past[];
  busy: Busy[];
  clock: SportClock;
  sources: readonly SourceKey[];
  changeModules: readonly ChangeModule[];
  // This answer searched the web, so a page could be behind the change: nothing happens without a click
  hasUsedWeb?: boolean;
};

const FROM_WEB = "Przy tej odpowiedzi był przeszukiwany internet, więc to tylko propozycja.";
const NOT_YET = "Nic się jeszcze nie zmieniło.";
const STAYS = "Zostaje tak, jak było.";

type Option = { label: string; note?: string | null } & ({ change: PlannedChange } | { change: null; text: string });
type Question = { title: string; text: string; options: Option[] };
type Resolved = { change: PlannedChange; question?: undefined } | { question: Question; change?: undefined };

const slotOf = (t: Target): Slot | null => (t.type === "block" || t.type === "workout" ? t.slot : null);
// Occurrences of one series or one template are one group
const groupOf = (t: Target) => (t.type === "block" ? t.blockId : t.type === "workout" ? (t.templateId ?? t.key) : t.id);
const busyKey = (t: Target | undefined | null) => (t?.type === "block" ? `${t.blockId}:${t.origDate}` : t?.type === "workout" ? t.key : null);
// As thingKey() of an operation on this thing
const keysOf = (t: Target): string[] => {
  if (t.type === "block") return [t.repeats === null ? `block:${t.blockId}` : `block:${t.blockId}:${t.origDate}`];
  if (t.type === "workout") return [...("sessionId" in t.target ? [`workout:${t.target.sessionId}`] : []), ...(t.templateId && t.planDay ? [`workout:${t.templateId}:${t.planDay}`] : [])];
  return t.type === "habit" ? [`habit:${t.habitId}`] : t.type === "task" ? [`task:${t.taskId}`] : t.type === "project" ? [`project:${t.projectId}`] : [];
};
const oneOfGroup = (list: Target[]) => list.filter((t, i) => list.findIndex((x) => groupOf(x) === groupOf(t)) === i);

// The kinds of things that the same command could be about
function rivalTypes({ kind }: Operation, { typed, values }: Reading): TargetType[] {
  if (kind === "change_task_due" || kind === "change_project_due") return typed ? ["task", "project"] : ["block", "workout", "task", "project"];
  if (typed || kind === "change_distance") return [KIND_INFO[kind].target!];
  if (kind === "move_block" || kind === "move_workout") return values.some((v) => v.field === "hour") ? ["block", "workout"] : ["block", "workout", "task", "project"];
  if (kind === "resize_block") return ["block", "workout"];
  return kind === "check_habit" || kind === "complete_task" ? ["habit", "task"] : [KIND_INFO[kind].target!];
}

// Does the message point to this thing? ask: all that fit, the best first; empty when there is nothing to choose from.
function pointsTo(t: Target, o: Operation, reading: Reading, c: Context): { sure: boolean; ask: Target[] } {
  const { typed, values } = reading;
  // Without the words of a new title
  const own = namedBy(t.name, reading.own);
  const types = rivalTypes(o, reading);
  // The words of a new title are not about another thing
  const words = reading.words.filter((w) => !inTitle(o.title ?? "", w));
  const used = new Set(c.list.flatMap((x) => x.targets ?? []).map((id) => c.targets.find((x) => x.id === id)?.name));
  const better = c.targets.filter((x) => types.includes(x.type) && !used.has(x.name) && namedBy(x.name, words).length > own.length);
  if (better.length > 0) {
    const same = better.filter((x) => x.type === t.type);
    return { sure: false, ask: same.length > 0 ? [...same, t] : [] };
  }
  // "A jednak na 17" is about the one thing of the last card, and "też na 17" is about something else
  if (own.length === 0 && c.lastCard.length > 0) {
    const isNew = t.type === "template" || o.kind === "add_task";
    const isThat = new Set(c.lastCard).size === 1 && keysOf(t).includes(c.lastCard[0]) && !reading.words.some((w) => /^(?:tez|takze)$/.test(w));
    return { sure: isThat && !isNew && !c.several, ask: [] };
  }
  if (own.length > 0 && !isMain(t.name, own)) return { sure: false, ask: [] };
  const isOnly = o.kind === "add_task" && c.targets.filter((x) => x.type === "project").length === 1 && reading.words.some((w) => w.startsWith("zadani"));
  if (own.length === 0 && !typed && !isOnly) return { sure: false, ask: [] };

  const fits = (x: { type: TargetType; name: string }) => types.includes(x.type) && (own.length === 0 ? x.type === t.type : own.every((w) => namedBy(x.name, [w]).length > 0));
  const slot = slotOf(t);
  const valuesOf = (s: Slot) => values.filter((v) => v.role !== "by" && (v.field === "day" || v.field === "hour")).map((v) => ({ ...v, hit: v.values.includes(v.field === "day" ? s.date : s.startMin) }));
  const meant = slot && valuesOf(slot);
  // A day or an hour that says which one it is now, and this one is on another
  const isOut = (s: Slot) => valuesOf(s).some((v, i) => !v.hit && (v.role === "from" || (v.role === "any" && meant![i].hit)));
  // "W czwartek" reads as the new day, but there is such a thing on Thursday already
  const isInstead = (s: Slot) => valuesOf(s).some((v, i) => v.hit && v.role === "any" && !meant![i].hit);
  const others = c.targets.filter((x) => x !== t && fits(x));
  const left = others.filter((x) => !slot || !slotOf(x) || !isOut(slotOf(x)!));
  const same = left.filter((x) => x.type === t.type);
  const isMixed = left.length > same.length || (slot !== null && c.past.some((x) => fits(x) && !isOut(x.slot)));
  const isFirst = slot !== null && same.every((x) => groupOf(x) === groupOf(t) && minuteOf(slotOf(x)!) > minuteOf(slot) && !isInstead(slotOf(x)!));
  if (!isMixed && (same.length === 0 || isFirst)) return { sure: true, ask: [] };
  if (own.length === 0 || same.length === 0) return { sure: false, ask: [] };
  same.sort((a, b) => (slot ? minuteOf(slotOf(a)!) - minuteOf(slotOf(b)!) : 0));
  return { sure: false, ask: slot && isOut(slot) ? [...same, t] : [t, ...same] };
}

// [right after what is there, rounded up to 5 minutes; a later one on the half hour], on the same day
function freeStarts(slot: Slot, busy: Busy[], without: ReadonlySet<string>): number[] {
  // Not later than 23:00, unless the person asked for a late hour
  const latestEnd = Math.max(1380, Math.min(1440, slot.startMin + slot.durationMin));
  const find = (from: number, step: (clash: Busy, min: number) => number): number | null => {
    for (let min = from; min + slot.durationMin <= latestEnd; ) {
      const clash = firstClash({ ...slot, startMin: min }, busy, without);
      if (!clash) return min;
      min = step(clash, min);
    }
    return null;
  };
  const midnight = minuteOf({ date: slot.date, startMin: 0 });
  const first = find(slot.startMin, (clash) => Math.ceil((minuteOf(clash) + clash.durationMin - midnight) / 5) * 5);
  if (first === null) return [];
  const later = find((Math.floor(first / 30) + 1) * 30, (_, min) => min + 30);
  return later === null ? [first] : [first, later];
}

// Questions -----------------------------------------------------------------------------------------------------------

// What cannot be done is not an option
function possible(make: () => PlannedChange): PlannedChange | null {
  try {
    return make();
  } catch (e) {
    if (e instanceof Refusal) return null;
    throw e;
  }
}

function deleteQuestion(t: BlockTarget, c: Context): Question {
  const { today } = c.clock;
  const title = `Usunąć ${quoted(t.name)}?`;
  const leave: Option = { label: "Nic nie usuwaj", change: null, text: NOTHING_CHANGED };
  const one = deleteBlock(t, "this", c);
  if (t.repeats === null) return { title, text: `${quoted(t.name)}: ${spanText(t.slot, today)}. Przed usunięciem zawsze pytam. ${NOT_YET}`, options: [{ label: "Usuń", change: one }, leave] };
  const left = t.rest?.left == null ? "" : `, przed Tobą jeszcze ${blocksCountLabel(t.rest.left)}`;
  return {
    title,
    text: `To seria: ${t.repeats} o ${time(t.rest?.startMin ?? t.slot.startMin)}${left}. Przed usunięciem zawsze pytam. ${NOT_YET}`,
    options: [{ label: `Tylko ${dayText(t.slot.date, today)}`, change: one }, ...(t.rest ? [{ label: "Całą serię", change: deleteBlock(t, "following", c) }] : []), leave],
  };
}

// "Na 19" of a whole series read as the 19th: the message says the hour, so that is what the model meant. A day of the
// series next to the hour is only the day that the model looked at. A day that the message names stays.
function withoutSeriesDay(o: Operation, t: BlockTarget, { values }: Reading, c: Context): Operation {
  const date = readDate(o.date, c.clock.today);
  if (o.kind !== "move_block" || date === null || values.some((v) => v.field === "day" && v.role !== "from")) return o;
  const hour = values.find((v) => v.field === "hour" && v.role !== "from" && v.sign === undefined)?.values[0];
  if (!o.start && typeof hour === "number" && hour === Number(date.slice(8)) * 60) return { ...o, date: null, start: time(hour) };
  return o.start && c.busy.some((b) => b.key === `${t.blockId}:${date}`) ? { ...o, date: null } : o;
}

function seriesQuestion(asked: Operation, t: BlockTarget, reading: Reading, c: Context): Question {
  const { today } = c.clock;
  const rest = t.rest!;
  const o = withoutSeriesDay(asked, t, reading, c);
  const date = readDate(o.date, today);
  if (o.kind === "move_block" && date !== null && date !== t.slot.date) throw new Refusal("Tu da się zmienić godzinę całej serii albo przenieść jeden dzień. Dni serii zmienisz w Kalendarzu.");
  const whole = changeBlock({ ...o, date: null }, t, "following", c);
  const one = possible(() => changeBlock({ ...o, date: null }, t, "this", c));
  // Days of the series that would run into something
  const isOwn = (b: Busy) => b.key.startsWith(`${t.blockId}:`);
  const clashes = c.busy
    .filter((b) => isOwn(b) && b.key.slice(-10) >= whole.slot!.date && b.startMin === rest.startMin)
    .filter((b) => firstClash({ ...whole.slot!, date: b.date }, c.busy.filter((x) => !isOwn(x)), c.moved))
    .map((b) => dayText(b.date, today));
  const more = clashes.length > 3 ? ` i jeszcze ${plPlural(clashes.length - 3, "dzień", "dni", "dni")}` : "";
  const resize = o.kind === "resize_block";
  return {
    title: resize ? `Ile ma trwać ${quoted(t.name)}?` : `O której ${quoted(t.name)}?`,
    text: `To seria: ${t.repeats} o ${time(rest.startMin)}. Zmiana może objąć jeden dzień albo wszystkie kolejne. ${NOT_YET}`,
    options: [
      ...(one ? [{ label: `Tylko ${dayText(t.slot.date, today)}`, note: clashText(one, today), change: one }] : []),
      { label: "Całą serię", note: clashes.length === 0 ? null : `Wtedy jest już coś w planie: ${clashes.slice(0, 3).join(", ")}${more}.`, change: whole },
      { label: resize ? "Zostaw" : `Zostaw ${time(rest.startMin)}`, change: null, text: STAYS },
    ],
  };
}

const pauseQuestion = (t: HabitTarget): Question => ({
  title: `Wstrzymać ${quoted(t.name)}?`,
  text: `${quoted(t.name)} trafi do archiwum, a historia zostanie. ${NOT_YET}`,
  options: [
    { label: "Wstrzymaj", change: pauseHabit(t) },
    { label: "Zostaw", change: null, text: STAYS },
  ],
});

function describe(t: Target, { clock: { today } }: Context): string {
  if (t.type === "block" || t.type === "workout") return `${t.name}, ${whenText(t.slot, today)}`;
  if (t.type === "habit") return `${t.name}, ${scheduleText(t.schedule)}`;
  if (t.type === "template") return t.name;
  return [t.name, ...(t.type === "task" ? [t.project] : []), ...(t.due ? [dayText(t.due, today)] : [])].join(", ");
}

// One button for each thing that fits, three at most
function whichQuestion(o: Operation, candidates: Target[], wholeSeries: boolean, c: Context): Question {
  let refusal: unknown;
  const options = candidates.slice(0, 3).flatMap((t): Option[] => {
    try {
      const series = wholeSeries && t.type === "block" && t.rest !== null;
      const change = !series ? planChange(o, t, c) : o.kind === "delete_block" ? deleteBlock(t, "following", c) : changeBlock({ ...o, date: null }, t, "following", c);
      return [{ label: series ? `Cała seria: ${t.name}, ${t.repeats}` : describe(t, c), note: clashText(change, c.clock.today), change }];
    } catch (e) {
      if (!(e instanceof Refusal)) throw e;
      refusal ??= e;
      return [];
    }
  });
  if (options.length === 0) throw refusal;
  return {
    title: o.kind === "delete_block" ? "Co usunąć?" : "O którą rzecz chodzi?",
    text: `Nie wiem na pewno, o którą rzecz chodzi. Wybierz właściwą. ${NOT_YET}`,
    options: [...options, { label: "Żadne z nich", change: null, text: NOTHING_CHANGED }],
  };
}

function clashQuestion(o: Operation, t: Target | null, change: PlannedChange, c: Context): Question {
  const { today } = c.clock;
  const slot = change.slot!;
  const before = t && slotOf(t);
  const text = `${clashText(change, today)} ${NOT_YET}`;
  const end = (s: Slot) => endTime(s.startMin + s.durationMin);
  if (before && (o.kind === "resize_block" || o.kind === "change_distance")) {
    return {
      title: `Ile ma trwać ${quoted(change.op.name)}?`,
      text,
      options: [
        { label: `Mimo to do ${end(slot)}`, change },
        { label: `Zostaw do ${end(before)}`, change: null, text: STAYS },
      ],
    };
  }
  const free = freeStarts(slot, c.busy, new Set([...c.moved, busyKey(t) ?? ""])).flatMap((min, i): Option[] => {
    const moved = possible(() => planChange({ ...o, date: slot.date, start: time(min) }, t, c));
    return moved ? [{ label: `${time(min)}, ${i === 0 ? "od razu po" : "z zapasem"}`, change: moved }] : [];
  });
  return {
    title: `Kiedy ${quoted(change.op.name)}?`,
    text,
    options: [
      ...(free.length > 0 ? free : [{ label: `Mimo to ${time(slot.startMin)}`, change }]),
      before
        ? { label: `Zostaw ${before.date === slot.date ? time(before.startMin) : whenText(before, today)}`, change: null, text: `Zostaje ${whenText(before, today)}.` }
        : { label: "Nie dodawaj", change: null, text: NOTHING_CHANGED },
    ],
  };
}

// The workout already stands in the plan of that day: planGymSession would put the new one in its place
function plannedQuestion(t: TemplateTarget, slot: Slot, c: Context): Question | null {
  const key = `t:${t.templateId}:${slot.date}`;
  const planned = c.busy.find((b) => b.key === key);
  if (!planned) return null;
  const { today } = c.clock;
  const before: Slot = { date: planned.date, startMin: planned.startMin, durationMin: planned.durationMin };
  const text = `${onDayText(slot.date, today)} o ${time(before.startMin)} masz już w planie ${quoted(t.name)}.`;
  if (before.startMin === slot.startMin) throw new Refusal(text);
  const workout: WorkoutTarget = { type: "workout", id: "", name: t.name, workout: "gym", key, target: { templateId: t.templateId, date: slot.date }, templateId: t.templateId, planDay: slot.date, slot: before, km: null, hasEnd: false, running: false };
  const move = moveWorkout({ kind: "move_workout", start: time(slot.startMin) }, workout, c);
  return {
    title: `Kiedy ${quoted(t.name)}?`,
    text: `${text} ${NOT_YET}`,
    options: [
      { label: `Przesuń na ${time(slot.startMin)}`, note: clashText(move, today), change: move },
      { label: `Zostaw ${time(before.startMin)}`, change: null, text: `Zostaje ${whenText(before, today)}.` },
    ],
  };
}

// The whole answer ----------------------------------------------------------------------------------------------------

const CHANGES_OFF: Record<ChangeModule, string> = { calendar: "Kalendarzu", sport: "Sporcie", habits: "Nawykach", projects: "Projektach", food: "Odżywianiu", money: "Pieniądzach", learn: "Nauce", travel: "Podróżach" };

function resolve(o: Operation, reading: Reading, c: Context): Resolved {
  const { module, target: type } = KIND_INFO[o.kind];
  if (!c.changeModules.includes(module)) throw new Refusal(`Zmiany w ${CHANGES_OFF[module]} są wyłączone. Włączysz je w Ustawieniach.`, { href: ASSISTANT_SETTINGS_HREF, label: "Otwórz Ustawienia" });
  if (!c.sources.includes(module)) throw new Refusal(`Nie wiadomo, co zmienić w ${CHANGES_OFF[module]}. Napisz to dokładniej: co i na kiedy.`);
  const things = [...new Set(o.targets ?? [])].map((id) => c.targets.find((t) => t.id === id));
  const siblings = c.list.filter((x) => x.kind === o.kind && x.targets?.[0] === o.targets?.[0]).flatMap((x) => x.date ?? c.clock.today);
  const title = o.kind === "add_block" || o.kind === "add_task" ? (o.title ?? "") : "";
  // A new title has to be in the message as a whole, and "Nauka jutro" in quotes: else the day belongs to the plan
  const isQuoted = [...c.question.matchAll(/[„“"«]([^”"“»]*)/g)].some((m) => plain(m[1]).trim() === plain(title).trim());
  const isTitled = hasTitle(title, reading.words) && (isQuoted || readValues(plain(title), c.clock.today, false).values.length === 0);
  // "Oznacz umowę" does not say as what
  const isDone = !/^(?:oznacz|zaznacz)/.test(reading.verb ?? "") || reading.words.some((w) => /^(?:zrobi|ukonczon|gotow)/.test(w));
  // 10 km or 10:00?
  const isRun = o.kind === "plan_run" || (things[0]?.type === "workout" && things[0].workout === "run");
  const isDistance = isRun && !/^(?:prze|odl)/.test(reading.verb ?? "prze") && reading.values.some((v) => v.field === "hour" && v.bare && v.role === "to");
  const proven = (change: PlannedChange, sure: boolean): PlannedChange => ({
    ...change,
    doubt: change.doubt || !sure || !isTitled || !isDone || isDistance || reading.left.length > 0 || !confirms(change.fields, reading, o.kind === "check_habit" || o.kind === "uncheck_habit" ? siblings : []),
  });
  if (type === null) return withoutClash(o, null, proven(planChange(o, null, c), reading.own.length > 0), c);

  if (things.length === 0 || !things.every((t) => t !== undefined)) throw new Refusal("Nie widzę tej rzeczy na liście najbliższych dni. Podaj jej nazwę i dzień.");
  if (things.some((t) => t.type !== type)) throw new Refusal();

  const wholeSeries = type === "block" && (o.series === true || c.repeats);
  // Any day of a series stands for the whole of it
  const listed = wholeSeries ? oneOfGroup(things) : things;
  if (listed.length > 1) return { question: whichQuestion(o, listed, wholeSeries, c) };
  const [t] = listed;

  const points = pointsTo(t, o, reading, c);
  // The question about deleting already asks "this day or the whole series"
  const candidates = wholeSeries || o.kind === "delete_block" ? oneOfGroup(points.ask) : points.ask;
  // Without a request nothing happens by itself, so seeing the thing on the card is enough
  if (candidates.length > 1 && reading.asked) return { question: whichQuestion(o, candidates, wholeSeries, c) };

  if (t.type === "block" && o.kind === "delete_block") return { question: deleteQuestion(t, c) };
  if (t.type === "block" && wholeSeries && t.rest !== null) return { question: seriesQuestion(o, t, reading, c) };
  if (t.type === "habit" && o.kind === "pause_habit") return { question: pauseQuestion(t) };
  const change = planChange(o, t, c);
  const planned = t.type === "template" ? plannedQuestion(t, change.slot!, c) : null;
  if (planned) return { question: planned };
  return withoutClash(o, t, proven(change, points.sure), c);
}

// Several changes with a taken slot become a proposal with the sentence about it
const withoutClash = (o: Operation, t: Target | null, change: PlannedChange, c: Context): Resolved =>
  change.clash && !c.several ? { question: clashQuestion(o, t, change, c) } : { change };

const FOLLOW_UPS: Kind[] = ["move_block", "move_workout", "resize_block", "change_distance", "add_block", "plan_run", "plan_gym", "add_task"];
const isEmpty = (text: string) => wordsOf(text).every((w) => isFiller(w));

// What may be left out: ", bo o 15 mam spotkanie" and "Nie mam siły, …" when they say nothing about the plan
const REASON = /[,\s]+(bo|poniewaz|gdyz|zeby)\s+([^,.;!?\n–—]*)/g;
const EXCUSE = /^\s*(nie mam|nie dam rady|nie zdaze)\b([^,.;!?\n–—]*)[,.]/;
const HEDGE = /\b(?:jak|jesli|jezeli|gdy\w*|moze|chyba|czy|albo|lub|jednak|zostaw|wiem|pojecia|zastan\w*|byc)\b/;
const ABOUT_ME = /\b(?:mam|musze|ide|jade|pracuje|nie zdaze|nie moge)\b/;

// What the message says about every operation. Several operations share it, so each has to have its own part: "bieg na 7"
// and "siłownię na 16" in "przesuń bieg na 7 i siłownię na 16". Otherwise something is left over.
function readOperations(list: Operation[], { question, targets, lastCard, clock: { today } }: DecisionInput): Reading[] {
  const namesOf = (o: Operation) => ({ name: targets.find((t) => t.id === o.targets?.[0])?.name ?? (o.kind === "plan_run" ? "Bieg" : undefined), title: (o.kind === "add_block" || o.kind === "add_task" ? o.title : null) ?? undefined });
  const names = [...new Set(list.flatMap((o) => Object.values(namesOf(o)).filter((n) => n !== undefined)))];
  const news = list.flatMap((o): unknown[] => [o.date, /^\d{1,2}:\d{2}$/.test(o.start ?? "") ? Number(o.start!.split(":")[0]) * 60 + Number(o.start!.split(":")[1]) : null]);
  const isHarmless = (reason: string, isAboutMe: boolean) => {
    const { values } = readValues(reason, today, false);
    const hasTime = values.length > 0 || /\d|\b(?:godzin|minut|rano|wiecz|poludni|tydzien|pozniej|wczesniej)/.test(reason);
    const isAboutPlan = hasCommand(reason) || targets.some((t) => !names.includes(t.name) && namedBy(t.name, tokensOf(reason)).length > 0) || values.some((v) => v.values.some((x) => news.includes(x)));
    return !HEDGE.test(reason) && !isAboutPlan && (!hasTime || isAboutMe);
  };
  // The day of "nie dam rady dziś" is the one the thing is on now
  const excuse: Value[] = [];
  const text = prepare(question, names)
    .replace(REASON, (whole, word: string, reason: string) => (isHarmless(reason, word !== "zeby" && ABOUT_ME.test(reason)) ? " " : whole))
    .replace(EXCUSE, (whole, _, reason: string) => {
      if (!isHarmless(reason, list.length === 1)) return whole;
      excuse.push(...readValues(reason, today, false).values.map((v) => ({ ...v, role: "from" as const })));
      return " ";
    });
  const read = (part: string, o: Operation) => readMessage(part, o.kind, namesOf(o), names, today);
  const whole = list.map((o) => read(text, o)).map((r) => ({ ...r, values: [...r.values, ...excuse] }));
  const isOneThing = list.every((o) => o.kind === list[0].kind && o.targets?.[0] !== undefined && o.targets[0] === list[0].targets?.[0]);
  if (list.length === 1 || isOneThing) return whole.map((r, i) => (r.asked || r.verb !== null || lastCard.length === 0 || list.length > 1 ? r : { ...r, asked: FOLLOW_UPS.includes(list[i].kind) && r.left.length === 0 && r.values.length > 0 }));

  let command: string | null = null;
  let group = 0;
  const parts = text.split(/[,;\n]|\.\s|\s(?:i|oraz|a|potem)\s/).filter((p) => !isEmpty(p)).map((p) => {
    const found = findCommand(p);
    if (found) [command, group] = [found.imperative, group + 1];
    return { text: found || !command ? p : `${command} ${p}`, group, values: readValues(p, today, false).values.filter((v) => v.role !== "from") };
  });
  const owners = parts.map((p) => list.flatMap((o, i) => (read(p.text, o).own.length > 0 ? [i] : [])));
  return list.map((o, i) => {
    const mine = owners.flatMap((x, k) => (x.length === 1 && x[0] === i ? [parts[k]] : []));
    if (mine.length !== 1 || owners.some((x) => x.length !== 1)) return { ...whole[i], left: ["?"] };
    const reading = read(mine[0].text, o);
    if (mine[0].values.length > 0) return reading;
    // "Fryzjera i bieg na sobotę": what is said once, in the other part, counts for both
    const shared = parts.filter((p) => p.group === mine[0].group).flatMap((p) => p.values.filter((v) => v.field === "day" || v.field === "hour" || v.sign !== undefined));
    return { ...reading, values: [...reading.values, ...shared] };
  });
}

function cardOf(changes: PlannedChange[]): ChangeCard {
  const [first] = changes;
  const count = plPlural(changes.length, "zmiana", "zmiany", "zmian");
  return {
    type: "change",
    modules: [...new Set(changes.map((x) => KIND_INFO[x.op.kind].module))],
    title: changes.length > 1 ? `Zrobione: ${count}` : first.title,
    openTitle: changes.length > 1 ? `Propozycja: ${count}` : first.openTitle,
    rows: changes.map((x) => x.row),
    link: first.link,
  };
}

const choiceOf = ({ title, text, options }: Question, kind: Kind, requested: boolean, several: boolean): Decision => ({
  outcome: "choice",
  requested,
  text: several ? `${text} Najpierw ta jedna zmiana, reszta czeka. Napisz o niej potem jeszcze raz.` : text,
  card: {
    type: "choice",
    modules: [KIND_INFO[kind].module],
    title,
    options: options.map((x) => ({ label: x.label, note: x.note ?? null, text: x.change ? x.change.text : x.text, card: x.change && cardOf([x.change]) })),
  },
  ops: options.map((x) => (x.change ? [x.change.op] : [])),
});

const doneText = (changes: PlannedChange[]): string => {
  if (changes.length === 1) return changes[0].text;
  const places = changes.filter((x) => x.slot).length;
  if (places > 1) return "Nowe terminy nie nakładają się na nic innego.";
  return `To ${plPlural(changes.length, "zmiana", "zmiany", "zmian")} naraz, da się je cofnąć jednym kliknięciem.`;
};

// One day of a repeated block, or one workout of a template
const isOneOfSeries = (op: ResolvedOp) => ("series" in op && op.series === true && op.scope === "this") || (op.kind === "move_workout" && "templateId" in op.target);

function checkPairs(changes: PlannedChange[]): void {
  for (const [i, a] of changes.entries())
    for (const b of changes.slice(i + 1)) {
      if (a.key !== null && a.key === b.key) throw new Refusal(`${quoted(a.op.name)} zmienia się tu dwa razy naraz. Podaj jedną zmianę.`);
      if (a.slot && b.slot && overlap(a.slot, b.slot)) throw new Refusal(`${quoted(a.op.name)} i ${quoted(b.op.name)} wypadają w tym samym czasie.`);
    }
}

export function decide(input: DecisionInput): Decision {
  let requested = hasCommand(plain(input.question));
  try {
    const parsed = operationsSchema.safeParse(input.operations);
    if (!parsed.success) throw new Refusal(Array.isArray(input.operations) && input.operations.length > MAX_OPERATIONS ? `Naraz da się zrobić najwyżej ${plPlural(MAX_OPERATIONS, "zmianę", "zmiany", "zmian")}.` : "Nie udało się odczytać tej zmiany. Opisz ją jeszcze raz, prostszym zdaniem.");
    const list = parsed.data;
    const readings = readOperations(list, input);
    requested = readings.every((r) => r.asked);
    const several = list.length > 1;
    const moving = list.filter((o) => o.kind === "move_block" || o.kind === "move_workout" || o.kind === "resize_block" || o.kind === "change_distance");
    const moved = moving.filter((o) => o.targets?.length === 1).flatMap((o) => busyKey(input.targets.find((t) => t.id === o.targets![0])) ?? []);
    const c: Context = { ...input, list, several, moved: new Set(several ? moved : []), repeats: REPEATS.test(plain(input.question)) };

    const results = list.map((o, i) => ({ kind: o.kind, ...resolve(o, readings[i], c) }));
    const changes: PlannedChange[] = [];
    for (const r of results) {
      if (r.question) return choiceOf(r.question, r.kind, requested, several);
      changes.push(r.change!);
    }
    checkPairs(changes);

    const card = cardOf(changes);
    const ops = changes.map((x) => x.op);
    const notes = changes.flatMap((x) => [clashText(x, input.clock.today) ?? [], x.pastMidnight ? `${quoted(x.op.name)}: koniec wypada po północy.` : []].flat());
    if (requested && !input.hasUsedWeb && notes.length === 0 && changes.every((x) => !x.doubt)) return { outcome: "done", requested: true, text: doneText(changes), card, ops };
    // "Codziennie" of a card with several changes may be about a habit
    const days = !c.repeats ? [] : changes.filter((x) => x.slot && (changes.length === 1 || isOneOfSeries(x.op)));
    if (days.length > 0) notes.push(days.length > 1 ? "Zmienią się tylko te dni." : changes.length === 1 ? "Zmieni się tylko ten jeden dzień." : `${quoted(days[0].op.name)}: zmieni się tylko ten jeden dzień.`);
    return { outcome: "proposal", requested, text: [...notes, ...(input.hasUsedWeb ? [FROM_WEB] : []), ...(requested ? ["Sprawdź, czy o to chodzi."] : []), NOT_YET].join(" "), card, ops };
  } catch (e) {
    if (e instanceof Refusal) return { outcome: "refusal", requested, text: e.text, link: e.link };
    throw e;
  }
}
