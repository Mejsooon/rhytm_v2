// One operation on one thing: checks what the model sent and gives the resolved operation with its card texts
import type { IsoDate } from "@/components/controls/calendar-math";
import { isoDateSchema } from "@/features/calendar/schemas";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { describeSchedule } from "@/features/habits/text";
import { formatKm, type SportClock } from "@/features/sport/model";
import { shortDay } from "@/features/sport/week-model";
import { time } from "../context/facts";
import type { ChangeModule, SourceKey } from "../sources";
import type { Operation, ResolvedOp } from "./operations";
import type { Field, Reading } from "./request";
import { endTime, HORIZON_DAYS, type BlockTarget, type Busy, type HabitTarget, type Past, type ProjectTarget, type Schedule, type Slot, type Target, type TaskTarget, type TemplateTarget, type WorkoutTarget } from "./targets";

export type Link = { href: string; label: string };
// [name, before, after]; an empty text = nothing to show there
export type CardRow = [string, string, string];

const DEFAULT_MINUTES = 60;
export const NOTHING_CHANGED = "Nic się nie zmieniło.";
const NOT_POSSIBLE = "Tego nie da się zmienić z rozmowy.";

export class Refusal extends Error {
  readonly text: string;
  constructor(
    reason: string = NOT_POSSIBLE,
    readonly link: Link | null = null,
  ) {
    super(reason);
    this.text = `${reason} ${NOTHING_CHANGED}`;
  }
}

export type PlannedChange = {
  op: ResolvedOp;
  // After the change, and before it
  title: string;
  openTitle: string;
  row: CardRow;
  text: string;
  link: Link;
  // What it changes; two operations of one card must not share it
  key: string | null;
  slot: Slot | null;
  // What the message has to confirm
  fields: Fields;
  // Needs a click whatever the message says
  doubt: boolean;
  clash: Busy | null;
  pastMidnight: boolean;
};

export type Context = {
  lastCard: readonly string[];
  targets: Target[];
  past: Past[];
  busy: Busy[];
  clock: SportClock;
  sources: readonly SourceKey[];
  changeModules: readonly ChangeModule[];
  question: string;
  list: Operation[];
  // "Całą serię", "w środy"
  repeats: boolean;
  several: boolean;
  // Busy keys of the things that the other operations of the card move away
  moved: ReadonlySet<string>;
};

// Texts ---------------------------------------------------------------------------------------------------------------

const ON_DAY = ["", "w poniedziałek", "we wtorek", "w środę", "w czwartek", "w piątek", "w sobotę", "w niedzielę"];
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
export const quoted = (name: string) => `„${name}”`;
// "dziś", "jutro", "czw. 19.11"
export const dayText = (date: IsoDate, today: IsoDate) => (date === today ? "dziś" : date === addDays(today, 1) ? "jutro" : shortDay(date));
// After "od"
const fromDayText = (date: IsoDate, today: IsoDate) => dayText(date, today).replace("jutro", "jutra");
export const whenText = (s: Slot, today: IsoDate) => `${dayText(s.date, today)} ${time(s.startMin)}`;
export const spanText = (s: Slot, today: IsoDate) => `${whenText(s, today)}–${endTime(s.startMin + s.durationMin)}`;
// "W piątek", and with the date when it is farther than the coming week
export const onDayText = (date: IsoDate, today: IsoDate) =>
  upper(date <= addDays(today, 1) ? dayText(date, today) : `${ON_DAY[weekdayOf(date)]}${date < addDays(today, 7) ? "" : ` ${shortDay(date).split(" ")[1]}`}`);
const lengthText = (min: number) => (min < 60 ? `${min} min` : min % 60 === 0 ? `${min / 60} h` : `${Math.floor(min / 60)} h ${min % 60} min`);
export const scheduleText = (s: Schedule) => describeSchedule({ ...s, validFrom: "" });

// "W piątek o 16:00 masz jeszcze „Fryzjer”, do 16:15."
export function clashText(change: Pick<PlannedChange, "clash" | "slot">, today: IsoDate): string | null {
  const { clash: b, slot } = change;
  if (!b || !slot) return null;
  const what = b.name !== null ? quoted(b.name) : b.source === "sport" ? "trening" : "inny blok";
  const end = endTime(b.startMin + b.durationMin);
  return minuteOf(b) <= minuteOf(slot)
    ? `${onDayText(slot.date, today)} o ${time(slot.startMin)} masz jeszcze ${what}, do ${end}.`
    : `${onDayText(b.date, today)} od ${time(b.startMin)} do ${end} masz już ${what}.`;
}

const calendarLink = (date: IsoDate): Link => ({ href: `/kalendarz?widok=tydzien&data=${date}`, label: "Pokaż w Kalendarzu" });
const sportLink = (date: IsoDate): Link => ({ href: `/sport?miesiac=${date.slice(0, 7)}`, label: "Pokaż w Sporcie" });
const HABITS_LINK: Link = { href: "/nawyki", label: "Pokaż w Nawykach" };
const projectLink = (id: string): Link => ({ href: `/projekty/${id}`, label: "Pokaż w Projektach" });

// Time ----------------------------------------------------------------------------------------------------------------

// Wall-clock minutes: a day with a DST change is as long as any other, like in the calendar
export const minuteOf = (s: Pick<Slot, "date" | "startMin">) => Date.parse(`${s.date}T00:00:00Z`) / 60_000 + s.startMin;
export const overlap = (a: Slot, b: Slot) => minuteOf(a) < minuteOf(b) + b.durationMin && minuteOf(b) < minuteOf(a) + a.durationMin;

export const firstClash = (slot: Slot, busy: Busy[], without: ReadonlySet<string>): Busy | null =>
  busy.filter((b) => !without.has(b.key) && overlap(b, slot)).sort((a, b) => minuteOf(a) - minuteOf(b))[0] ?? null;

// The sentence over the card: what the card does not show. True before the change and after it.
// own: the keys and the old time of the thing itself
function placeText(slot: Slot, c: Context, own?: { keys: string[]; before: Slot }): string {
  const { today } = c.clock;
  const without = new Set([...c.moved, ...(own?.keys ?? [])]);
  const clash = clashText({ slot, clash: firstClash(slot, c.busy, without) }, today);
  if (clash) return clash;
  const end = slot.startMin + slot.durationMin;
  const isOver = own !== undefined && overlap(slot, own.before);
  const free = `${onDayText(slot.date, today)} od ${time(slot.startMin)} do ${endTime(end)} ${isOver ? "nie masz nic innego" : "masz wolne"}`;
  if (end >= 1440) return `${free}.`;
  const next = c.busy.filter((b) => !without.has(b.key) && b.date === slot.date && b.startMin >= end).sort((a, b) => a.startMin - b.startMin)[0];
  // Until the change its own old time may still be later that day
  const isLater = own !== undefined && own.before.date === slot.date && own.before.startMin >= end;
  return `${free}, potem ${next ? `${next.name === null ? "masz coś" : quoted(next.name)} o ${time(next.startMin)}` : `już nic ${isLater ? "innego " : ""}w planie`}.`;
}

// Reading the operation -----------------------------------------------------------------------------------------------

export function readDate(text: string | null | undefined, today: IsoDate): IsoDate | null {
  if (!text) return null;
  if (!isoDateSchema.safeParse(text).success) throw new Refusal("Nie wiem, o który dzień chodzi.");
  if (text < today) throw new Refusal("Ten dzień już minął.");
  return text;
}

export function readStart(text: string | null | undefined): number | null {
  if (!text) return null;
  const m = /^(\d{1,2}):([0-5]\d)(?::00)?$/.exec(text.trim());
  if (!m || Number(m[1]) > 23) throw new Refusal("Nie wiem, o którą godzinę chodzi.");
  return Number(m[1]) * 60 + Number(m[2]);
}

function readMinutes(minutes: number | null | undefined): number | null {
  if (minutes == null) return null;
  if (!Number.isInteger(minutes) || minutes < 15 || minutes > 1440) throw new Refusal("Długość musi mieć od 15 minut do 24 godzin.");
  return minutes;
}

function readKm(km: number | null | undefined): number | null {
  if (km == null) return null;
  // The range of the run dialogs
  if (!(km >= 0.1 && km <= 100)) throw new Refusal("Dystans musi być między 0,1 a 100 km.");
  // As the database keeps it
  return Math.round(km * 100) / 100;
}

function readTitle(title: string | null | undefined, max: number, what: string): string {
  const text = (title ?? "").replace(/[\p{C}\p{Z}\s]+/gu, " ").trim();
  if (!text) throw new Refusal(`Podaj nazwę ${what}.`);
  if (text.length > max) throw new Refusal(`Nazwa ${what} może mieć najwyżej ${max} znaków.`);
  return text;
}

// In the future and within the horizon. running: what has already started may still change its length
function checkSlot(slot: Slot, { clock: { today, nowMin } }: Context, o: { block: boolean; running?: boolean }): void {
  const now = minuteOf({ date: today, startMin: nowMin });
  const end = slot.startMin + slot.durationMin;
  if (slot.date > addDays(today, HORIZON_DAYS)) throw new Refusal(`Plan da się tu zmieniać najdalej na ${HORIZON_DAYS} dni do przodu.`);
  if (o.running ? minuteOf(slot) + slot.durationMin <= now : minuteOf(slot) <= now)
    throw new Refusal(`Teraz jest ${time(nowMin)}, a ${dayText(slot.date, today)} ${o.running ? endTime(end) : time(slot.startMin)} to już przeszłość. Podaj późniejszą godzinę.`);
  if (o.block && end > 1440) throw new Refusal("Blok nie może przechodzić przez północ.");
}

// What has to be named in the message --------------------------------------------------------------------------------

// before: null = there was none. named: the message has to name `after`, because it differs from what is there or usual.
type Pair = { before: IsoDate | number | null; after: IsoDate | number; named: boolean };
export type Fields = Partial<Record<Field, Pair>>;
const changed = (before: IsoDate | number | null, after: IsoDate | number): Pair => ({ before, after, named: before !== after });
const added = (after: IsoDate | number, usual: IsoDate | number | null): Pair => ({ before: null, after, named: after !== usual });
const slotFields = (a: Slot, b: Slot): Fields => ({ day: changed(a.date, b.date), hour: changed(a.startMin, b.startMin), length: changed(a.durationMin, b.durationMin) });

const dayNumber = (value: IsoDate | number) => (typeof value === "string" ? Date.parse(value) / 86_400_000 : value);

// Every value of the message belongs to this change, and every new value of the change is in the message.
// siblings: all days of the same thing in the card ("dziś i wczoraj"); each has to be named then
export function confirms(fields: Fields, { values, verb }: Pick<Reading, "values" | "verb">, siblings: IsoDate[] = []): boolean {
  const way = /^(?:skr|zmniej)/.test(verb ?? "") ? -1 : /^(?:wyd|przedl|zwie|doda|dopi)/.test(verb ?? "") ? 1 : null;
  const named = new Set<Field>();
  const fits = values.every((v) => {
    const { hour, length } = fields;
    if (v.role === "end") {
      named.add("length");
      return hour !== undefined && length !== undefined && v.values.includes(Number(hour.after) + Number(length.after));
    }
    // "O godzinę później" moves, "o godzinę" changes the length
    const field = v.field === "length" && v.sign !== undefined ? "hour" : v.field;
    const pair = fields[field];
    if (!pair) return false;
    const { before, after } = pair;
    if (v.role === "from") return before !== null && v.values.includes(before) && (named.add(field), true);
    // "Dodaj 2 km do biegu"
    const by = v.role === "by" || (before !== null && /^do[dp]/.test(verb ?? "") && (field === "km" || field === "length"));
    const sign = v.sign ?? way;
    const matches = by ? before !== null && sign !== null && Math.abs(dayNumber(after) - dayNumber(before) - sign * Number(v.values[0])) < 0.001 : v.values.includes(after);
    if (matches) named.add(field);
    return matches || (v.role === "any" && before !== null && v.values.includes(before)) || (field === "day" && siblings.some((s) => v.values.includes(s)));
  });
  // "Z piątku" names the old day, not the new one
  const isNamed = (field: Field, p: Pair) => named.has(field) && (p.before === p.after || values.some((v) => v.role !== "from" && (v.field === field || (field === "length" && v.role === "end") || (field === "hour" && v.sign !== undefined))));
  const all = Object.entries(fields) as [Field, Pair][];
  if (!fits || all.some(([field, p]) => (p.named || (field === "day" && siblings.length > 1)) && !isNamed(field, p))) return false;
  // "Skróć do 2 h" must not make it longer
  if (way !== null && [fields.length, fields.km].some((p) => p && p.before !== null && p.before !== p.after && Math.sign(Number(p.after) - Number(p.before)) !== way)) return false;
  const { hour } = fields;
  if (!hour || hour.before === hour.after) return true;
  // "Jutro o 0:30" may be the night after; "na 8" for something at 19:00 may be 20:00
  const [old, now] = [hour.before, Number(hour.after)];
  const isEvening = values.some((v) => v.bare && v.values.includes(now)) && old !== null && now < 720 && Math.abs(now + 720 - Number(old)) < Math.abs(now - Number(old));
  return now >= 240 && !isEvening;
}

// Changes -------------------------------------------------------------------------------------------------------------

const sameSlot = (a: Slot, b: Slot) => a.date === b.date && a.startMin === b.startMin && a.durationMin === b.durationMin;
const alreadySo = (name: string, text: string) => new Refusal(`${quoted(name)} już tak jest w planie: ${text}.`);
const NO_SLOT = { fields: {}, doubt: false, slot: null, clash: null, pastMidnight: false };

export function deleteBlock(t: BlockTarget, scope: "this" | "following", { clock: { today } }: Context): PlannedChange {
  const rest = scope === "following" ? t.rest : null;
  const before: Slot = rest ? { date: rest.from, startMin: rest.startMin, durationMin: rest.durationMin } : t.slot;
  return {
    op: { kind: "delete_block", name: t.name, blockId: t.blockId, date: rest?.from ?? t.origDate, scope, ...(t.repeats !== null && { series: true }), before },
    title: rest ? "Seria usunięta" : "Blok usunięty",
    openTitle: rest ? "Usunąć serię?" : "Usunąć blok?",
    // Only a whole block goes to the Trash; one day of a series does not
    row: [t.name, rest ? `${t.repeats} ${time(before.startMin)}` : whenText(before, today), t.repeats === null ? "w Koszu" : "usunięte"],
    text: rest
      ? `Usuwam serię od ${fromDayText(before.date, today)}. Zrobione bloki zostają w historii.`
      : t.repeats === null
        ? "Usuwam blok, trafi do Kosza."
        : "Usuwam tylko ten dzień. Reszta serii zostaje.",
    link: calendarLink(before.date),
    key: `block:${t.blockId}:${t.origDate}`,
    ...NO_SLOT,
  };
}

// scope "following" changes the time of the series from its first occurrence that is still ahead at the new time too
export function changeBlock(o: Operation, t: BlockTarget, scope: "this" | "following", c: Context): PlannedChange {
  const { today } = c.clock;
  const date = readDate(o.date, today);
  const start = readStart(o.start);
  const minutes = readMinutes(o.minutes);
  const resize = o.kind === "resize_block";
  if (resize && minutes === null) throw new Refusal(`Podaj, ile ma trwać ${quoted(t.name)}.`);
  if (resize && ((date !== null && date !== t.slot.date) || (start !== null && start !== t.slot.startMin))) throw new Refusal("Podaj osobno nowy termin i osobno nową długość.");
  if (!resize && date === null && start === null) throw new Refusal(`Podaj, na kiedy przesunąć ${quoted(t.name)}.`);

  const rest = scope === "following" ? t.rest : null;
  const seriesDays = rest ? c.busy.filter((b) => b.key.startsWith(`${t.blockId}:`)).map((b) => b.key.slice(-10)) : [];
  const from = rest && rest.from === today && (resize ? rest.startMin : (start ?? rest.startMin)) <= c.clock.nowMin ? seriesDays.filter((d) => d > today).sort()[0] : rest?.from;
  if (rest && from === undefined) throw new Refusal(`${quoted(t.name)}: ta seria nie ma już kolejnych dni.`);
  const base: Slot = rest ? { date: from!, startMin: rest.startMin, durationMin: rest.durationMin } : t.slot;
  const slot: Slot = { date: rest ? base.date : (date ?? base.date), startMin: resize ? base.startMin : (start ?? base.startMin), durationMin: minutes ?? base.durationMin };
  const sameLength = slot.durationMin === base.durationMin;
  const shown = (s: Slot) => {
    if (!rest) return sameLength ? whenText(s, today) : spanText(s, today);
    return `${t.repeats} ${time(s.startMin)}${sameLength ? "" : `–${endTime(s.startMin + s.durationMin)}`}`;
  };
  if (sameSlot(slot, base)) throw alreadySo(t.name, shown(base));
  checkSlot(slot, c, { block: true, running: resize && t.running && !rest });

  const longer = slot.durationMin > base.durationMin;
  return {
    op: { kind: resize ? "resize_block" : "move_block", name: t.name, blockId: t.blockId, date: rest ? base.date : t.origDate, scope, ...(t.repeats !== null && { series: true }), before: base, after: slot },
    title: `${rest ? "Seria" : "Blok"} ${resize ? (longer ? "wydłużon" : "skrócon") : "przesunięt"}${rest ? "a" : "y"}`,
    openTitle: `${resize ? (longer ? "Wydłużyć" : "Skrócić") : "Przesunąć"} ${rest ? "serię" : "blok"}?`,
    row: [t.name, shown(base), shown(slot)],
    text: rest
      ? `Zmieniam serię od ${fromDayText(base.date, today)}. Wcześniejsze dni zostają bez zmian.`
      : `${placeText(slot, c, { keys: [`${t.blockId}:${t.origDate}`], before: base })}${t.repeats ? " Reszta serii zostaje." : ""}`,
    link: calendarLink(slot.date),
    key: `block:${t.blockId}:${t.origDate}`,
    slot,
    fields: slotFields(base, slot),
    doubt: false,
    clash: firstClash(slot, c.busy, new Set([...c.moved, `${t.blockId}:${t.origDate}`, ...seriesDays.map((d) => `${t.blockId}:${d}`)])),
    pastMidnight: false,
  };
}

function changeDistance(o: Operation, t: WorkoutTarget, c: Context): PlannedChange {
  if (t.workout !== "run" || !("sessionId" in t.target)) throw new Refusal();
  const km = readKm(o.km);
  if (km === null) throw new Refusal("Podaj nowy dystans w kilometrach.");
  if (km === t.km) throw alreadySo(t.name, `${formatKm(km)} km`);
  // As in extendRun
  const durationMin = t.hasEnd && t.km ? Math.max(1, Math.round((t.slot.durationMin * km) / t.km)) : t.slot.durationMin;
  const slot = { ...t.slot, durationMin };
  const shown = (distance: number | null, min: number) => (distance === null ? "bez dystansu" : `${formatKm(distance)} km, ${lengthText(min)}`);
  return {
    op: { kind: "change_distance", name: t.name, sessionId: t.target.sessionId, before: { ...t.slot, km: t.km }, after: { ...slot, km } },
    title: "Dystans zmieniony",
    openTitle: "Zmienić dystans?",
    row: [t.name, shown(t.km, t.slot.durationMin), shown(km, durationMin)],
    text: placeText(slot, c, { keys: [t.key], before: t.slot }),
    link: sportLink(slot.date),
    key: `workout:${t.key}`,
    slot,
    fields: { day: changed(slot.date, slot.date), hour: changed(slot.startMin, slot.startMin), km: changed(t.km, km) },
    doubt: false,
    clash: durationMin > t.slot.durationMin ? firstClash(slot, c.busy, new Set([...c.moved, t.key])) : null,
    pastMidnight: slot.startMin + durationMin > 1440,
  };
}

export function moveWorkout(o: Operation, t: WorkoutTarget, c: Context): PlannedChange {
  const { today } = c.clock;
  const run = t.workout === "run";
  const date = readDate(o.date, today);
  const start = readStart(o.start);
  if (o.minutes != null && o.minutes !== t.slot.durationMin) throw new Refusal("Trening da się tu przesunąć, a jego długość zmienisz w Sporcie.", sportLink(t.slot.date));
  if (date === null && start === null) throw new Refusal(`Podaj, na kiedy przesunąć ${quoted(t.name)}.`);
  const slot: Slot = { date: date ?? t.slot.date, startMin: start ?? t.slot.startMin, durationMin: t.slot.durationMin };
  if (sameSlot(slot, t.slot)) throw alreadySo(t.name, whenText(t.slot, today));
  checkSlot(slot, c, { block: false });
  return {
    op: { kind: "move_workout", name: t.name, target: t.target, before: t.slot, after: slot },
    title: run ? "Bieg przesunięty" : "Trening przesunięty",
    openTitle: run ? "Przesunąć bieg?" : "Przesunąć trening?",
    row: [t.name, whenText(t.slot, today), whenText(slot, today)],
    text: placeText(slot, c, { keys: [t.key], before: t.slot }),
    link: sportLink(slot.date),
    key: `workout:${t.key}`,
    slot,
    fields: slotFields(t.slot, slot),
    doubt: false,
    clash: firstClash(slot, c.busy, new Set([...c.moved, t.key])),
    pastMidnight: slot.startMin + slot.durationMin > 1440,
  };
}

// The place of a new block, run or workout from a template
function newSlot(o: Operation, name: string, defaults: { startMin: number | null; durationMin: number }, block: boolean, c: Context) {
  const { today } = c.clock;
  if (o.series || c.repeats) throw new Refusal(`Tu da się dodać tylko pojedynczy ${block ? "blok. Nową serię dodasz w Kalendarzu" : "trening. Stałe dni ustawisz w Sporcie"}.`);
  const startMin = readStart(o.start) ?? defaults.startMin;
  if (startMin === null) throw new Refusal(`Podaj godzinę dla: ${quoted(name)}.`);
  const slot: Slot = { date: readDate(o.date, today) ?? today, startMin, durationMin: readMinutes(o.minutes) ?? defaults.durationMin };
  checkSlot(slot, c, { block });
  return {
    slot,
    fields: { day: added(slot.date, today), hour: added(slot.startMin, defaults.startMin), length: added(slot.durationMin, defaults.durationMin) } as Fields,
    doubt: false,
    clash: firstClash(slot, c.busy, c.moved),
    pastMidnight: slot.startMin + slot.durationMin > 1440,
  };
}

function addBlock(o: Operation, c: Context): PlannedChange {
  const { today } = c.clock;
  const name = readTitle(o.title, 120, "bloku");
  const place = newSlot(o, name, { startMin: null, durationMin: DEFAULT_MINUTES }, true, c);
  const when = spanText(place.slot, today);
  return {
    op: { kind: "add_block", name, after: place.slot },
    title: "Blok dodany",
    openTitle: "Dodać blok?",
    row: [name, "", when],
    text: placeText(place.slot, c),
    link: calendarLink(place.slot.date),
    key: null,
    ...place,
  };
}

function planRun(o: Operation, c: Context): PlannedChange {
  const { today } = c.clock;
  const km = readKm(o.km);
  const place = newSlot(o, "Bieg", { startMin: null, durationMin: DEFAULT_MINUTES }, false, c);
  const when = `${spanText(place.slot, today)}${km === null ? "" : `, ${formatKm(km)} km`}`;
  return {
    op: { kind: "plan_run", name: "Bieg", after: place.slot, km },
    title: "Bieg zaplanowany",
    openTitle: "Zaplanować bieg?",
    row: ["Bieg", "", when],
    text: placeText(place.slot, c),
    link: sportLink(place.slot.date),
    key: null,
    ...place,
    fields: { ...place.fields, ...(km !== null && { km: added(km, null) }) },
  };
}

function planGym(o: Operation, t: TemplateTarget, c: Context): PlannedChange {
  const { today } = c.clock;
  const place = newSlot(o, t.name, t, false, c);
  const when = spanText(place.slot, today);
  return {
    op: { kind: "plan_gym", name: t.name, templateId: t.templateId, after: place.slot },
    title: "Trening zaplanowany",
    openTitle: "Zaplanować trening?",
    row: [t.name, "", when],
    text: placeText(place.slot, c),
    link: sportLink(place.slot.date),
    key: `template:${t.templateId}:${place.slot.date}`,
    ...place,
  };
}

export const pauseHabit = (t: HabitTarget): PlannedChange => ({
  op: { kind: "pause_habit", name: t.name, habitId: t.habitId, before: t.schedule },
  title: "Nawyk wstrzymany",
  openTitle: "Wstrzymać nawyk?",
  row: [t.name, scheduleText(t.schedule), "archiwum"],
  text: "Przenoszę nawyk do archiwum. Historia zostaje.",
  link: HABITS_LINK,
  key: `habit:${t.habitId}`,
  ...NO_SLOT,
});

function changeHabit(o: Operation, t: HabitTarget): PlannedChange {
  const weekdays = [...new Set(o.weekdays ?? [])].sort((a, b) => a - b);
  const times = o.timesPerWeek ?? null;
  if ((weekdays.length === 0) === (times === null)) throw new Refusal("Podaj dni tygodnia albo ile razy w tygodniu.");
  const valid = (n: number) => Number.isInteger(n) && n >= 1 && n <= 7;
  if (!weekdays.every(valid) || (times !== null && !valid(times))) throw new Refusal("Nawyk może być od 1 do 7 razy w tygodniu.");
  // The same form as habitInputSchema gives
  const after: Schedule =
    times !== null
      ? { type: "times_per_week", weekdays: [], timesPerWeek: times }
      : weekdays.length === 7
        ? { type: "daily", weekdays: [], timesPerWeek: null }
        : { type: "weekdays", weekdays, timesPerWeek: null };
  if (scheduleText(after) === scheduleText(t.schedule)) throw alreadySo(t.name, scheduleText(after));
  return {
    op: { kind: "change_habit", name: t.name, habitId: t.habitId, before: t.schedule, after },
    title: "Nawyk zmieniony",
    openTitle: "Zmienić nawyk?",
    row: [t.name, scheduleText(t.schedule), scheduleText(after)],
    text: `Od dziś ${times === 1 ? "cel to raz w tygodniu" : times !== null ? `cel to ${times} razy w tygodniu` : after.type === "daily" ? "codziennie" : `w dni: ${scheduleText(after)}`}. Historia zostaje.`,
    link: HABITS_LINK,
    key: `habit:${t.habitId}`,
    ...NO_SLOT,
    fields: times !== null ? { count: { before: t.schedule.timesPerWeek, after: times, named: true } } : { weekdays: { before: null, after: weekdays.join(), named: true } },
  };
}

function checkHabit(o: Operation, t: HabitTarget, c: Context): PlannedChange {
  const { today } = c.clock;
  const date = o.date || today;
  const day = t.days.find((d) => d.date === date);
  if (!day) throw new Refusal("Odhaczenie da się tu zmienić tylko na dziś albo na wczoraj.", HABITS_LINK);
  const check = o.kind === "check_habit";
  const on = date === today ? "dziś" : "wczoraj";
  if (day.checked === check) throw new Refusal(`${quoted(t.name)}: ${on} ${check ? "jest już odhaczone" : "nie ma odhaczenia"}.`);
  if (check && !day.canCheck) throw new Refusal(`${quoted(t.name)}: ${on} nie ma tego nawyku w planie.`, HABITS_LINK);
  const state = (checked: boolean) => `${on}: ${checked ? "odhaczony" : "nieodhaczony"}`;
  return {
    op: { kind: check ? "check_habit" : "uncheck_habit", name: t.name, habitId: t.habitId, date },
    title: check ? "Nawyk odhaczony" : "Odhaczenie cofnięte",
    openTitle: check ? "Odhaczyć nawyk?" : "Cofnąć odhaczenie?",
    row: [t.name, state(!check), state(check)],
    text: check ? `Odhaczam na ${on}.` : `Cofam odhaczenie z ${date === today ? "dzisiaj" : on}.`,
    link: HABITS_LINK,
    key: `habit:${t.habitId}:${date}`,
    ...NO_SLOT,
    fields: { day: { before: date, after: date, named: date !== today } },
  };
}

const completeTask = (t: TaskTarget): PlannedChange => ({
  op: { kind: "complete_task", name: t.name, projectId: t.projectId, taskId: t.taskId, before: t.status },
  title: "Zadanie zrobione",
  openTitle: "Oznaczyć zadanie jako zrobione?",
  row: [t.name, t.status === "doing" ? "w toku" : "do zrobienia", "zrobione"],
  text: `Oznaczam jako zrobione w projekcie ${quoted(t.project)}.`,
  link: projectLink(t.projectId),
  key: `task:${t.taskId}`,
  ...NO_SLOT,
});

function changeDue(o: Operation, t: TaskTarget | ProjectTarget, c: Context): PlannedChange {
  const { today } = c.clock;
  const due = readDate(o.date, today);
  const start = t.type === "task" ? t.projectStart : t.start;
  if (due !== null && start !== null && due < start) throw new Refusal(`Termin nie może być przed startem projektu (${shortDay(start)}).`);
  const dueText = (date: IsoDate | null) => (date === null ? "bez terminu" : date.slice(0, 4) === today.slice(0, 4) ? dayText(date, today) : `${shortDay(date)}.${date.slice(0, 4)}`);
  const named: Pick<PlannedChange, "fields" | "doubt"> = {
    fields: due === null ? {} : { day: { before: o.kind === "add_task" ? null : t.due, after: due, named: true } },
    // A far date is more often a mistake, so it waits for a click
    doubt: due !== null && due > addDays(today, HORIZON_DAYS),
  };

  if (o.kind === "add_task") {
    const name = readTitle(o.title, 200, "zadania");
    return {
      op: { kind: "add_task", name, projectId: t.projectId, due },
      title: "Zadanie dodane",
      openTitle: "Dodać zadanie?",
      row: [name, "", `${t.name}, ${dueText(due)}`],
      text: `Dodaję do projektu ${quoted(t.name)}.`,
      link: projectLink(t.projectId),
      key: null,
      ...NO_SLOT,
      ...named,
    };
  }
  if (due === null) throw new Refusal(`Podaj nowy termin dla: ${quoted(t.name)}.`);
  if (due === t.due) throw alreadySo(t.name, `termin ${dueText(due)}`);
  return {
    op:
      t.type === "task"
        ? { kind: "change_task_due", name: t.name, projectId: t.projectId, taskId: t.taskId, before: t.due, after: due }
        : { kind: "change_project_due", name: t.name, projectId: t.projectId, before: t.due, after: due },
    title: "Termin zmieniony",
    openTitle: "Zmienić termin?",
    row: [t.name, dueText(t.due), dueText(due)],
    text: t.type === "task" ? `Ustawiam nowy termin w projekcie ${quoted(t.project)}.` : "Ustawiam nowy termin całego projektu.",
    link: projectLink(t.projectId),
    key: t.type === "task" ? `task:${t.taskId}` : `project:${t.projectId}`,
    ...NO_SLOT,
    ...named,
  };
}

// The kind already fits the target (KIND_INFO). A block changes here only on its one day.
export function planChange(o: Operation, t: Target | null, c: Context): PlannedChange {
  if (t === null) return o.kind === "add_block" ? addBlock(o, c) : planRun(o, c);
  switch (t.type) {
    case "block":
      return o.kind === "delete_block" ? deleteBlock(t, "this", c) : changeBlock(o, t, "this", c);
    case "workout":
      return o.kind === "change_distance" ? changeDistance(o, t, c) : moveWorkout(o, t, c);
    case "template":
      return planGym(o, t, c);
    case "habit":
      return o.kind === "pause_habit" ? pauseHabit(t) : o.kind === "change_habit" ? changeHabit(o, t) : checkHabit(o, t, c);
    case "task":
      return o.kind === "complete_task" ? completeTask(t) : changeDue(o, t, c);
    case "project":
      return changeDue(o, t, c);
  }
}
