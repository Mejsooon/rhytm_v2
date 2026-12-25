// One operation on one thing: checks what the model sent and gives the resolved operation with its card texts
import type { IsoDate } from "@/components/controls/calendar-math";
import { isoDateSchema } from "@/features/calendar/schemas";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { describeSchedule } from "@/features/habits/text";
import { plain } from "@/features/food/library";
import { formatKm, type SportClock } from "@/features/sport/model";
import { shortDay } from "@/features/sport/week-model";
import { clean, endTime, time } from "../context/facts";
import { calendarLink, sportLink } from "./links";
import type { Operation, ResolvedOp } from "./operations";
import { HORIZON_DAYS, type BlockCategory, type BlockTarget, type Busy, type HabitTarget, type ProjectTarget, type Schedule, type Slot, type Target, type TaskTarget, type TemplateTarget, type WorkoutTarget } from "./targets";

export type Link = { href: string; label: string };
// [name, before, after]; an empty text = nothing to show there
export type CardRow = [string, string, string];

const DEFAULT_MINUTES = 60;
const NOTHING_CHANGED = "Nic się nie zmieniło.";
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
  link: Link;
  // What it changes; two operations of one card must not share it
  key: string | null;
  slot: Slot | null;
  clash: Busy | null;
};

export type Context = {
  targets: Target[];
  categories: BlockCategory[];
  busy: Busy[];
  clock: SportClock;
  // Busy keys of the things that the other operations of the card move away
  moved: ReadonlySet<string>;
};

// Texts ---------------------------------------------------------------------------------------------------------------

const ON_DAY = ["", "w poniedziałek", "we wtorek", "w środę", "w czwartek", "w piątek", "w sobotę", "w niedzielę"];
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
export const quoted = (name: string) => `„${name}”`;
// By name; "" = without a category
export function categoryNamed<T extends BlockCategory>(name: string | null | undefined, own: T[]): T | null {
  if (!name?.trim()) return null;
  const found = own.filter((c) => plain(c.name) === plain(name));
  if (found.length > 1) throw new Refusal(`Jest więcej niż jedna kategoria ${quoted(clean(name))}. Zapytaj, o którą chodzi, i podaj jej numer #… z odczytu w polu category akcji new_block albo edit_block.`);
  if (found.length === 0) throw new Refusal(`Nie ma kategorii ${quoted(clean(name))}. Są: ${own.map((c) => clean(c.name)).join(", ") || "żadnej"}. Nową tworzy save_block_category, a blok z nową kategorią new_block albo edit_block, w tym samym act po niej.`);
  return found[0];
}
// "dziś", "jutro", "czw. 19.11"
export const dayText = (date: IsoDate, today: IsoDate) => (date === today ? "dziś" : date === addDays(today, 1) ? "jutro" : shortDay(date));
// After "od"
const fromDayText = (date: IsoDate, today: IsoDate) => dayText(date, today).replace("jutro", "jutra");
export const whenText = (s: Slot, today: IsoDate) => `${dayText(s.date, today)} ${time(s.startMin)}`;
export const spanText = (s: Slot, today: IsoDate) => `${whenText(s, today)}–${endTime(s.startMin + s.durationMin)}`;
// "W piątek", and with the date when it is farther than the coming week
const onDayText = (date: IsoDate, today: IsoDate) =>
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

function readStart(text: string | null | undefined): number | null {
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

// Changes -------------------------------------------------------------------------------------------------------------

const sameSlot = (a: Slot, b: Slot) => a.date === b.date && a.startMin === b.startMin && a.durationMin === b.durationMin;
const alreadySo = (name: string, text: string) => new Refusal(`${quoted(name)} już tak jest w planie: ${text}.`);
const NO_SLOT = { slot: null, clash: null };

export function deleteBlock(t: BlockTarget, scope: "this" | "following", { clock: { today } }: Context): PlannedChange {
  const rest = scope === "following" ? t.rest : null;
  const before: Slot = rest ? { date: rest.from, startMin: rest.startMin, durationMin: rest.durationMin } : t.slot;
  return {
    op: { kind: "delete_block", name: t.name, blockId: t.blockId, date: rest?.from ?? t.origDate, scope, ...(t.repeats !== null && { series: true }), before },
    title: rest ? "Seria usunięta" : "Blok usunięty",
    openTitle: rest ? "Usunąć serię?" : "Usunąć blok?",
    // Only a whole block goes to the Trash; one day of a series does not
    row: [t.name, rest ? `${t.repeats} ${time(before.startMin)}` : whenText(before, today), t.repeats === null ? "w Koszu" : "usunięte"],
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
    link: calendarLink(slot.date),
    key: `block:${t.blockId}:${t.origDate}`,
    slot,
    clash: firstClash(slot, c.busy, new Set([...c.moved, `${t.blockId}:${t.origDate}`, ...seriesDays.map((d) => `${t.blockId}:${d}`)])),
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
    link: sportLink(slot.date),
    key: `workout:${t.key}`,
    slot,
    clash: durationMin > t.slot.durationMin ? firstClash(slot, c.busy, new Set([...c.moved, t.key])) : null,
  };
}

function moveWorkout(o: Operation, t: WorkoutTarget, c: Context): PlannedChange {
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
    link: sportLink(slot.date),
    key: `workout:${t.key}`,
    slot,
    clash: firstClash(slot, c.busy, new Set([...c.moved, t.key])),
  };
}

// The place of a new block, run or workout from a template
function newSlot(o: Operation, name: string, defaults: { startMin: number | null; durationMin: number }, block: boolean, c: Context) {
  const { today } = c.clock;
  const startMin = readStart(o.start) ?? defaults.startMin;
  if (startMin === null) throw new Refusal(`Podaj godzinę dla: ${quoted(name)}.`);
  const slot: Slot = { date: readDate(o.date, today) ?? today, startMin, durationMin: readMinutes(o.minutes) ?? defaults.durationMin };
  checkSlot(slot, c, { block });
  return {
    slot,
    clash: firstClash(slot, c.busy, c.moved),
  };
}

function addBlock(o: Operation, c: Context): PlannedChange {
  const { today } = c.clock;
  const name = readTitle(o.title, 120, "bloku");
  const place = newSlot(o, name, { startMin: null, durationMin: DEFAULT_MINUTES }, true, c);
  const category = categoryNamed(o.category, c.categories);
  const when = [spanText(place.slot, today), category?.name].filter(Boolean).join(" · ");
  return {
    op: { kind: "add_block", name, after: place.slot, ...(category && { categoryId: category.id }) },
    title: "Blok dodany",
    openTitle: "Dodać blok?",
    row: [name, "", when],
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
    link: sportLink(place.slot.date),
    key: null,
    ...place,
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
    link: sportLink(place.slot.date),
    key: `template:${t.templateId}:${place.slot.date}`,
    ...place,
  };
}

const pauseHabit = (t: HabitTarget): PlannedChange => ({
  op: { kind: "pause_habit", name: t.name, habitId: t.habitId, before: t.schedule },
  title: "Nawyk wstrzymany",
  openTitle: "Wstrzymać nawyk?",
  row: [t.name, scheduleText(t.schedule), "archiwum"],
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
    link: HABITS_LINK,
    key: `habit:${t.habitId}`,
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
    link: HABITS_LINK,
    key: `habit:${t.habitId}:${date}`,
    ...NO_SLOT,
  };
}

const completeTask = (t: TaskTarget): PlannedChange => ({
  op: { kind: "complete_task", name: t.name, projectId: t.projectId, taskId: t.taskId, before: t.status },
  title: "Zadanie zrobione",
  openTitle: "Oznaczyć zadanie jako zrobione?",
  row: [t.name, t.status === "doing" ? "w toku" : "do zrobienia", "zrobione"],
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
  if (o.kind === "add_task") {
    const name = readTitle(o.title, 200, "zadania");
    return {
      op: { kind: "add_task", name, projectId: t.projectId, due },
      title: "Zadanie dodane",
      openTitle: "Dodać zadanie?",
      row: [name, "", `${t.name}, ${dueText(due)}`],
      link: projectLink(t.projectId),
      key: null,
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
    link: projectLink(t.projectId),
    key: t.type === "task" ? `task:${t.taskId}` : `project:${t.projectId}`,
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
      return o.kind === "pause_habit" ? pauseHabit(t) : o.kind === "change_habit" ? changeHabit(o, t) : checkHabit(o, t, c);
    case "task":
      return o.kind === "complete_task" ? completeTask(t) : changeDue(o, t, c);
    case "project":
      return changeDue(o, t, c);
  }
}
