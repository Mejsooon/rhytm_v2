// Whether a change happens at once, needs a choice, is only proposed or is refused. Pure: the same input always gives
// the same cards. The model only points at things; everything it says is checked here.
import type { SportClock } from "@/features/sport/model";
import { plPlural } from "@/features/sport/model";
import { blocksCountLabel } from "@/features/today/model";
import { time } from "../context/facts";
import { ASSISTANT_SETTINGS_HREF } from "../settings-href";
import { SOURCES, type ChangeModule, type SourceKey } from "../sources";
import { KIND_INFO, MAX_OPERATIONS, operationsSchema, type Kind, type Operation, type ResolvedOp } from "./operations";
import {
  changeBlock,
  clashText,
  dayText,
  deleteBlock,
  firstClash,
  minuteOf,
  moveWorkout,
  namedBy,
  NOTHING_CHANGED,
  onDayText,
  overlap,
  pauseHabit,
  planChange,
  quoted,
  readDate,
  readStart,
  Refusal,
  scheduleText,
  spanText,
  whenText,
  wordsOf,
  type CardRow,
  type Context,
  type Link,
  type PlannedChange,
} from "./planned-change";
import { isNamed, mentions, plain, requestedKinds } from "./request";
import { endTime, type BlockTarget, type Busy, type HabitTarget, type Slot, type Target, type TargetType, type TemplateTarget, type WorkoutTarget } from "./targets";

// Plain JSON for assistant_changes.card. No ids, except the project in its link; a card is never sent to the model.
// title: after the change; openTitle: before it, or when it did not happen
export type ChangeCard = { type: "change"; modules: ChangeModule[]; title: string; openTitle: string; rows: CardRow[]; link: Link };
// text: the sentence after picking this option; card: of the change it makes, null = everything stays as it is
export type CardOption = { label: string; note: string | null; text: string; card: ChangeCard | null };
export type ChoiceCard = { type: "choice"; modules: ChangeModule[]; title: string; options: CardOption[] };
export type Card = ChangeCard | ChoiceCard;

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
  // The previous assistant message had a card of a change
  afterCard: boolean;
  targets: Target[];
  busy: Busy[];
  clock: SportClock;
  sources: readonly SourceKey[];
  changeModules: readonly ChangeModule[];
};

const NOT_YET = "Nic się jeszcze nie zmieniło.";
const STAYS = "Zostaje tak, jak było.";

type Option = { label: string; note?: string | null } & ({ change: PlannedChange } | { change: null; text: string });
type Question = { title: string; text: string; options: Option[] };
type Resolved = { change: PlannedChange; question?: undefined } | { question: Question; change?: undefined };

const slotOf = (t: Target): Slot | null => (t.type === "block" || t.type === "workout" ? t.slot : null);
// Occurrences of one series or one template are one group
const groupOf = (t: Target) => (t.type === "block" ? t.blockId : t.type === "workout" ? (t.templateId ?? t.key) : t.id);
const busyKey = (t: Target | undefined | null) => (t?.type === "block" ? `${t.blockId}:${t.origDate}` : t?.type === "workout" ? t.key : null);
const oneOfGroup = (list: Target[]) => list.filter((t, i) => list.findIndex((x) => groupOf(x) === groupOf(t)) === i);

// Words for a thing without its name
const GENERIC: Record<TargetType, RegExp> = { block: /\bblok/, workout: /\b(?:trening|silown|bieg)/, template: /\b(?:trening|silown|szablon)/, habit: /\bnawyk/, task: /\bzadani/, project: /\bprojekt/ };

// Does the message point to this thing? ask: it fits these as well, the nearest first.
function pointsTo(t: Target, next: Pick<Slot, "date" | "startMin"> | null, c: Context): { sure: boolean; ask: Target[] } {
  const words = wordsOf(c.question);
  const own = namedBy(t.name, words);
  // The message names something else, or names it better, and no other operation is about it
  const used = new Set(c.list.flatMap((o) => o.targets ?? []).map((id) => c.targets.find((x) => x.id === id)?.name));
  const better = c.targets.filter((x) => !used.has(x.name) && namedBy(x.name, words).length > own.length);
  if (better.length > 0) return { sure: false, ask: better.filter((x) => x.type === t.type) };
  if (own.length === 0) {
    // "A jednak na 17": the model knows the conversation
    if (c.afterCard) return { sure: true, ask: [] };
    // "Przesuń dentystę", and there is no dentist on the list
    if (!GENERIC[t.type].test(plain(c.question))) return { sure: false, ask: [] };
  }
  const fits = c.targets.filter((x) => x.type === t.type && (x.name === t.name || own.every((w) => namedBy(x.name, [w]).length > 0)));
  const others = (list: Target[]) => (own.length === 0 ? [] : list.filter((x) => x !== t));
  const slot = slotOf(t);
  if (!slot) return { sure: fits.length === 1, ask: others(fits) };

  // Days and hours that say which one it is now. The new ones do not, unless another of these things is there.
  const { dates, times } = c.named;
  const elsewhere = fits.filter((x) => x !== t).map((x) => slotOf(x)!);
  const days = [...dates.from, ...dates.any].filter((d) => d !== next?.date || d === slot.date || elsewhere.some((s) => s.date === d));
  const starts = [...times.from, ...times.any].filter((m) => m !== next?.startMin || m === slot.startMin || elsewhere.some((s) => s.startMin === m));
  const isMeant = (s: Slot) => (days.length === 0 || days.includes(s.date)) && (starts.length === 0 || starts.includes(s.startMin));
  // Several operations share the message, so its days may belong to another one
  if (!isMeant(slot) && !c.several) return { sure: false, ask: [] };
  const left = (isMeant(slot) ? fits.filter((x) => isMeant(slotOf(x)!)) : fits).sort((a, b) => minuteOf(slotOf(a)!) - minuteOf(slotOf(b)!));
  // "Przesuń jogę na 8" is about the nearest one of the series
  const sure = left.length === 1 || (left[0] === t && left.every((x) => groupOf(x) === groupOf(t)));
  return { sure, ask: sure ? [] : others(left) };
}

// [right after what is there, a later one on the half hour], on the same day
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
  const first = find(slot.startMin, (clash) => minuteOf(clash) + clash.durationMin - midnight);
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

function seriesQuestion(o: Operation, t: BlockTarget, c: Context): Question {
  const { today } = c.clock;
  const rest = t.rest!;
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
    text: `Pasuje więcej niż jedna rzecz. Wybierz właściwą. ${NOT_YET}`,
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
  const workout: WorkoutTarget = { type: "workout", id: "", name: t.name, workout: "gym", key, target: { templateId: t.templateId, date: slot.date }, templateId: t.templateId, slot: before, km: null, hasEnd: false, running: false };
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

const CHANGES_OFF: Record<ChangeModule, string> = { calendar: "Kalendarzu", sport: "Sporcie", habits: "Nawykach", projects: "Projektach" };

function resolve(o: Operation, c: Context): Resolved {
  const { module, target: type } = KIND_INFO[o.kind];
  if (!c.changeModules.includes(module)) throw new Refusal(`Zmiany w ${CHANGES_OFF[module]} są wyłączone. Włączysz je w Ustawieniach.`, { href: ASSISTANT_SETTINGS_HREF, label: "Otwórz Ustawienia" });
  if (!c.sources.includes(module)) throw new Refusal(`Dodaj ${SOURCES[module].short} przez „@”, wtedy da się to zmienić.`);
  if (type === null) return withoutClash(o, null, planChange(o, null, c), c);

  const things = [...new Set(o.targets ?? [])].map((id) => c.targets.find((t) => t.id === id));
  if (things.length === 0 || !things.every((t) => t !== undefined)) throw new Refusal("Nie widzę tej rzeczy na liście najbliższych dni. Podaj jej nazwę i dzień.");
  if (things.some((t) => t.type !== type)) throw new Refusal();

  const wholeSeries = type === "block" && (o.series === true || c.named.repeats);
  // Any day of a series stands for the whole of it
  const listed = wholeSeries ? oneOfGroup(things) : things;
  if (listed.length > 1) return { question: whichQuestion(o, listed, wholeSeries, c) };
  const [t] = listed;

  const slot = slotOf(t);
  const next = slot && (o.kind === "move_block" || o.kind === "move_workout") ? { date: readDate(o.date, c.clock.today) ?? slot.date, startMin: readStart(o.start) ?? slot.startMin } : null;
  const points = pointsTo(t, next, c);
  // The question about deleting already asks "this day or the whole series"
  const others = wholeSeries || o.kind === "delete_block" ? oneOfGroup([t, ...points.ask]).slice(1) : points.ask;
  // Without a request nothing happens by itself, so seeing the thing on the card is enough
  if (others.length > 0 && c.kinds.has(o.kind)) return { question: whichQuestion(o, [t, ...others], wholeSeries, c) };

  if (t.type === "block" && o.kind === "delete_block") return { question: deleteQuestion(t, c) };
  if (t.type === "block" && wholeSeries && t.rest !== null) return { question: seriesQuestion(o, t, c) };
  if (t.type === "habit" && o.kind === "pause_habit") return { question: pauseQuestion(t) };
  const change = planChange(o, t, c);
  const planned = t.type === "template" ? plannedQuestion(t, change.slot!, c) : null;
  if (planned) return { question: planned };
  return withoutClash(o, t, { ...change, doubt: change.doubt || !points.sure }, c);
}

// Several changes with a taken slot become a proposal with the sentence about it
const withoutClash = (o: Operation, t: Target | null, change: PlannedChange, c: Context): Resolved =>
  change.clash && !c.several ? { question: clashQuestion(o, t, change, c) } : { change };

// The part of the message about this one of several operations: "bieg na 7" in "przesuń bieg na 7 i siłownię na 16"
function ownPart(o: Operation, c: Context): Context {
  if (!c.several) return c;
  const { dates, times } = c.named;
  const shared: Context = { ...c, named: { ...c.named, dates: { ...dates, shared: true }, times: { ...times, shared: true } } };
  const nameOf = (x: Operation) => x.title ?? c.targets.find((t) => t.id === x.targets?.[0])?.name ?? "";
  const name = nameOf(o);
  const parts = c.question.split(/[,;\n]|\.\s|\s(?:i|oraz|a|potem)\s/i).filter((part) => namedBy(name, wordsOf(part)).length > 0);
  // "Odhacz telefon dziś i wczoraj": one part for two operations
  if (parts.length !== 1 || c.list.filter((x) => nameOf(x) === name).length > 1) return shared;
  const own = mentions(parts[0], c.clock.today, c.targets.map((t) => t.name));
  return { ...shared, question: parts[0], named: { ...own, dates: isNamed(own.dates) ? own.dates : shared.named.dates, times: isNamed(own.times) ? own.times : shared.named.times, repeats: c.named.repeats } };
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

function checkPairs(changes: PlannedChange[]): void {
  for (const [i, a] of changes.entries())
    for (const b of changes.slice(i + 1)) {
      if (a.key !== null && a.key === b.key) throw new Refusal(`${quoted(a.op.name)} zmienia się tu dwa razy naraz. Podaj jedną zmianę.`);
      if (a.slot && b.slot && overlap(a.slot, b.slot)) throw new Refusal(`${quoted(a.op.name)} i ${quoted(b.op.name)} wypadają w tym samym czasie.`);
    }
}

export function decide(input: DecisionInput): Decision {
  const names = input.targets.map((t) => t.name);
  const kinds = requestedKinds(input.question, input.afterCard, names);
  let requested = kinds.size > 0;
  try {
    const parsed = operationsSchema.safeParse(input.operations);
    if (!parsed.success) throw new Refusal(Array.isArray(input.operations) && input.operations.length > MAX_OPERATIONS ? `Naraz da się zrobić najwyżej ${plPlural(MAX_OPERATIONS, "zmianę", "zmiany", "zmian")}.` : undefined);
    const list = parsed.data;
    requested = list.every((o) => kinds.has(o.kind));
    const several = list.length > 1;
    const moving = list.filter((o) => o.kind === "move_block" || o.kind === "move_workout" || o.kind === "resize_block" || o.kind === "change_distance");
    const moved = moving.filter((o) => o.targets?.length === 1).flatMap((o) => busyKey(input.targets.find((t) => t.id === o.targets![0])) ?? []);
    const c: Context = { ...input, list, kinds, several, moved: new Set(several ? moved : []), named: mentions(input.question, input.clock.today, names) };

    const results = list.map((o) => ({ kind: o.kind, ...resolve(o, ownPart(o, c)) }));
    const changes: PlannedChange[] = [];
    for (const r of results) {
      if (r.question) return choiceOf(r.question, r.kind, requested, several);
      changes.push(r.change!);
    }
    checkPairs(changes);

    const card = cardOf(changes);
    const ops = changes.map((x) => x.op);
    const notes = changes.flatMap((x) => [clashText(x, input.clock.today) ?? [], x.pastMidnight ? `${quoted(x.op.name)}: koniec wypada po północy.` : []].flat());
    if (requested && notes.length === 0 && changes.every((x) => !x.doubt)) return { outcome: "done", requested: true, text: changes.map((x) => x.text).join(" "), card, ops };
    return { outcome: "proposal", requested, text: [...notes, ...(requested ? ["Sprawdź, czy o to chodzi."] : []), NOT_YET].join(" "), card, ops };
  } catch (e) {
    if (e instanceof Refusal) return { outcome: "refusal", requested, text: e.text, link: e.link };
    throw e;
  }
}
