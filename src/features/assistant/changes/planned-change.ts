// One operation on one thing: checks what the model sent and gives the resolved operation with its card texts
import type { IsoDate } from "@/components/controls/calendar-math";
import { isoDateSchema } from "@/features/calendar/schemas";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { describeSchedule } from "@/features/habits/text";
import { formatKm, type SportClock } from "@/features/sport/model";
import { shortDay } from "@/features/sport/week-model";
import { time } from "../context/facts";
import type { ChangeModule, SourceKey } from "../sources";
import type { Kind, Operation, ResolvedOp } from "./operations";
import { plain, type Mentions, type Named } from "./request";
import { endTime, HORIZON_DAYS, type BlockTarget, type Busy, type HabitTarget, type ProjectTarget, type Schedule, type Slot, type Target, type TaskTarget, type TemplateTarget, type WorkoutTarget } from "./targets";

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
  // The message does not confirm that this is the thing, day, time or amount meant
  doubt: boolean;
  clash: Busy | null;
  pastMidnight: boolean;
};

export type Context = {
  question: string;
  afterCard: boolean;
  targets: Target[];
  busy: Busy[];
  clock: SportClock;
  sources: readonly SourceKey[];
  changeModules: readonly ChangeModule[];
  list: Operation[];
  named: Mentions;
  kinds: Set<Kind>;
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
  return km;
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

// What the message confirms -------------------------------------------------------------------------------------------

// base: the value when nothing is named
function confirmed<T>(value: T, base: T, named: Named<T>): boolean {
  if (named.vague) return false;
  if (named.shared) return value === base || named.to.has(value) || named.any.has(value);
  // "Na jutro, nie na piątek" names two, so neither is sure
  const values = named.to.size > 0 ? named.to : named.any;
  return values.size > 0 ? values.size === 1 && values.has(value) : value === base;
}

// "o godzinę później"; without a direction it is not known which way
function shifted(value: number, base: number, { named, question }: Context): boolean {
  if (named.times.vague || named.times.to.size + named.times.any.size > 0) return false;
  const text = plain(question);
  const later = /\b(?:pozniej|dalej)\b/.test(text);
  return later !== /\bwczesniej\b/.test(text) && named.minutes.by.has(later ? value - base : base - value);
}

const confirmedSlot = (slot: Slot, base: { date: IsoDate; startMin: number | null }, c: Context) =>
  confirmed(slot.date, base.date, c.named.dates) &&
  (confirmed<number | null>(slot.startMin, base.startMin, c.named.times) || (base.startMin !== null && shifted(slot.startMin, base.startMin, c)));

const isShorter = (question: string) => /\b(?:skro|zmniej)/.test(plain(question));

function confirmedLength(slot: Slot, base: number, { named, question }: Context): boolean {
  const { by, to } = named.minutes;
  if (to.has(slot.durationMin) || named.ends.has(slot.startMin + slot.durationMin)) return true;
  if (by.size === 0) return to.size + named.ends.size === 0 && slot.durationMin === base;
  return by.has(isShorter(question) ? base - slot.durationMin : slot.durationMin - base);
}

// One word in two cases of the Polish declension: "siłownia" and "siłownię", "praca" and "pracy"
function sameWord(a: string, b: string): boolean {
  let same = 0;
  while (same < Math.min(a.length, b.length) && a[same] === b[same]) same++;
  return same >= 3 && same >= Math.min(a.length, b.length) - 1 && same >= Math.max(a.length, b.length) - 3;
}
export const wordsOf = (text: string) => plain(text).match(/[\p{L}\p{N}]{3,}/gu) ?? [];
// The words of the message that are in the name
export const namedBy = (name: string, words: string[]) => words.filter((w) => wordsOf(name).some((n) => sameWord(w, n)));

// Changes -------------------------------------------------------------------------------------------------------------

const sameSlot = (a: Slot, b: Slot) => a.date === b.date && a.startMin === b.startMin && a.durationMin === b.durationMin;
const alreadySo = (name: string, text: string) => new Refusal(`${quoted(name)} już tak jest w planie: ${text}.`);
const NO_SLOT = { slot: null, clash: null, pastMidnight: false };

export function deleteBlock(t: BlockTarget, scope: "this" | "following", { clock: { today } }: Context): PlannedChange {
  const rest = scope === "following" ? t.rest : null;
  const before: Slot = rest ? { date: rest.from, startMin: rest.startMin, durationMin: rest.durationMin } : t.slot;
  return {
    op: { kind: "delete_block", name: t.name, blockId: t.blockId, date: rest?.from ?? t.origDate, scope, before },
    title: rest ? "Seria usunięta" : "Blok usunięty",
    openTitle: rest ? "Usunąć serię?" : "Usunąć blok?",
    // Only a whole block goes to the Trash; one day of a series does not
    row: [t.name, rest ? `${t.repeats} ${time(before.startMin)}` : whenText(before, today), t.repeats === null ? "w Koszu" : "usunięte"],
    text: rest
      ? `${quoted(t.name)}: usuwam serię od ${dayText(before.date, today)}. Zrobione bloki zostają w historii.`
      : `${quoted(t.name)}: usuwam ${spanText(before, today)}.${t.repeats === null ? "" : " Reszta serii zostaje."}`,
    link: calendarLink(before.date),
    key: `block:${t.blockId}:${t.origDate}`,
    doubt: false,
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
    op: { kind: resize ? "resize_block" : "move_block", name: t.name, blockId: t.blockId, date: rest ? base.date : t.origDate, scope, before: base, after: slot },
    title: `${rest ? "Seria" : "Blok"} ${resize ? (longer ? "wydłużon" : "skrócon") : "przesunięt"}${rest ? "a" : "y"}`,
    openTitle: `${resize ? (longer ? "Wydłużyć" : "Skrócić") : "Przesunąć"} ${rest ? "serię" : "blok"}?`,
    row: [t.name, shown(base), shown(slot)],
    text: `${quoted(t.name)}: zamiast ${shown(base)} ustawiam ${shown(slot)}${rest ? `, od ${dayText(base.date, today)}` : ""}.${!rest && t.repeats ? " Reszta serii zostaje." : ""}`,
    link: calendarLink(slot.date),
    key: `block:${t.blockId}:${t.origDate}`,
    slot,
    doubt: !(resize || confirmedSlot(slot, base, c)) || !((!resize && sameLength) || confirmedLength(slot, base.durationMin, c)),
    clash: firstClash(slot, c.busy, new Set([...c.moved, `${t.blockId}:${t.origDate}`, ...seriesDays.map((d) => `${t.blockId}:${d}`)])),
    pastMidnight: false,
  };
}

function changeDistance(o: Operation, t: WorkoutTarget, c: Context): PlannedChange {
  if (t.workout !== "run" || !("sessionId" in t.target)) throw new Refusal();
  const { today } = c.clock;
  const km = readKm(o.km);
  if (km === null) throw new Refusal("Podaj nowy dystans w kilometrach.");
  if (km === t.km) throw alreadySo(t.name, `${formatKm(km)} km`);
  // As in extendRun
  const durationMin = t.hasEnd && t.km ? Math.max(1, Math.round((t.slot.durationMin * km) / t.km)) : t.slot.durationMin;
  const slot = { ...t.slot, durationMin };
  const { by, to } = c.named.km;
  const difference = t.km === null ? null : Math.round((isShorter(c.question) ? t.km - km : km - t.km) * 1000) / 1000;
  const shown = (distance: number | null, min: number) => (distance === null ? "bez dystansu" : `${formatKm(distance)} km, ${lengthText(min)}`);
  return {
    op: { kind: "change_distance", name: t.name, sessionId: t.target.sessionId, before: { ...t.slot, km: t.km }, after: { ...slot, km } },
    title: "Dystans zmieniony",
    openTitle: "Zmienić dystans?",
    row: [t.name, shown(t.km, t.slot.durationMin), shown(km, durationMin)],
    text: `${quoted(t.name)}, ${whenText(t.slot, today)}: ustawiam ${formatKm(km)} km${t.km === null ? "" : ` zamiast ${formatKm(t.km)} km`}.`,
    link: sportLink(slot.date),
    key: `workout:${t.key}`,
    slot,
    doubt: !(to.has(km) || (difference !== null && by.has(difference))),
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
    text: `${quoted(t.name)}: zamiast ${whenText(t.slot, today)} ustawiam ${whenText(slot, today)}.`,
    link: sportLink(slot.date),
    key: `workout:${t.key}`,
    slot,
    doubt: !confirmedSlot(slot, t.slot, c),
    clash: firstClash(slot, c.busy, new Set([...c.moved, t.key])),
    pastMidnight: slot.startMin + slot.durationMin > 1440,
  };
}

// The place of a new block, run or workout from a template
function newSlot(o: Operation, name: string, defaults: { startMin: number | null; durationMin: number }, block: boolean, c: Context) {
  const { today } = c.clock;
  if (o.series || c.named.repeats) throw new Refusal(`Tu da się dodać tylko pojedynczy ${block ? "blok. Nową serię dodasz w Kalendarzu" : "trening. Stałe dni ustawisz w Sporcie"}.`);
  const startMin = readStart(o.start) ?? defaults.startMin;
  if (startMin === null) throw new Refusal(`Podaj godzinę dla: ${quoted(name)}.`);
  const slot: Slot = { date: readDate(o.date, today) ?? today, startMin, durationMin: readMinutes(o.minutes) ?? defaults.durationMin };
  checkSlot(slot, c, { block });
  return {
    slot,
    doubt: !confirmedSlot(slot, { date: today, startMin: defaults.startMin }, c) || !confirmedLength(slot, defaults.durationMin, c),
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
    text: `${quoted(name)}: dodaję na ${when}.`,
    link: calendarLink(place.slot.date),
    key: null,
    ...place,
    doubt: place.doubt || namedBy(name, wordsOf(c.question)).length === 0,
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
    text: `Planuję bieg: ${when}.`,
    link: sportLink(place.slot.date),
    key: null,
    ...place,
    doubt: place.doubt || (km === null ? c.named.km.to.size > 0 : !c.named.km.to.has(km)),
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
    text: `${quoted(t.name)}: planuję na ${when}.`,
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
  text: `${quoted(t.name)}: przenoszę do archiwum. Historia zostaje.`,
  link: HABITS_LINK,
  key: `habit:${t.habitId}`,
  doubt: false,
  ...NO_SLOT,
});

function changeHabit(o: Operation, t: HabitTarget, { named }: Context): PlannedChange {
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
    text: `${quoted(t.name)}: od dziś ${scheduleText(after)} zamiast ${scheduleText(t.schedule)}. Historia zostaje.`,
    link: HABITS_LINK,
    key: `habit:${t.habitId}`,
    doubt: times !== null ? !named.numbers.has(times) : named.weekdays.size !== weekdays.length || weekdays.some((d) => !named.weekdays.has(d)),
    ...NO_SLOT,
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
    text: `${quoted(t.name)}: ${check ? "odhaczam" : "cofam odhaczenie"}, ${on}.`,
    link: HABITS_LINK,
    key: `habit:${t.habitId}:${date}`,
    // "Wczorajszy" names the day of a check; there is no other day to change it to
    doubt: !confirmed(date, today, { ...c.named.dates, any: new Set([...c.named.dates.any, ...c.named.dates.from]) }),
    ...NO_SLOT,
  };
}

const completeTask = (t: TaskTarget): PlannedChange => ({
  op: { kind: "complete_task", name: t.name, projectId: t.projectId, taskId: t.taskId, before: t.status },
  title: "Zadanie zrobione",
  openTitle: "Oznaczyć zadanie jako zrobione?",
  row: [t.name, t.status === "doing" ? "w toku" : "do zrobienia", "zrobione"],
  text: `${quoted(t.name)}: oznaczam jako zrobione.`,
  link: projectLink(t.projectId),
  key: `task:${t.taskId}`,
  doubt: false,
  ...NO_SLOT,
});

function changeDue(o: Operation, t: TaskTarget | ProjectTarget, c: Context): PlannedChange {
  const { today } = c.clock;
  const due = readDate(o.date, today);
  const start = t.type === "task" ? t.projectStart : t.start;
  if (due !== null && start !== null && due < start) throw new Refusal(`Termin nie może być przed startem projektu (${shortDay(start)}).`);
  const dueText = (date: IsoDate | null) => (date === null ? "bez terminu" : date.slice(0, 4) === today.slice(0, 4) ? dayText(date, today) : `${shortDay(date)}.${date.slice(0, 4)}`);
  // A far date is more often a mistake, so it waits for a click
  const doubt = !confirmed(due, null, c.named.dates) || (due !== null && due > addDays(today, HORIZON_DAYS));

  if (o.kind === "add_task") {
    const name = readTitle(o.title, 200, "zadania");
    return {
      op: { kind: "add_task", name, projectId: t.projectId, due },
      title: "Zadanie dodane",
      openTitle: "Dodać zadanie?",
      row: [name, "", `${t.name}, ${dueText(due)}`],
      text: `${quoted(name)}: dodaję do projektu ${quoted(t.name)}, ${due === null ? "" : "termin "}${dueText(due)}.`,
      link: projectLink(t.projectId),
      key: null,
      doubt: doubt || namedBy(name, wordsOf(c.question)).length === 0,
      ...NO_SLOT,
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
    text: `${quoted(t.name)}: ustawiam termin ${dueText(due)}${t.due === null ? "" : ` zamiast ${dueText(t.due)}`}.`,
    link: projectLink(t.projectId),
    key: t.type === "task" ? `task:${t.taskId}` : `project:${t.projectId}`,
    doubt,
    ...NO_SLOT,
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
      return o.kind === "pause_habit" ? pauseHabit(t) : o.kind === "change_habit" ? changeHabit(o, t, c) : checkHabit(o, t, c);
    case "task":
      return o.kind === "complete_task" ? completeTask(t) : changeDue(o, t, c);
    case "project":
      return changeDue(o, t, c);
  }
}
