// Habits and sleep for the agent: habits with their days and notes, and the nights
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { isoDateSchema } from "@/features/calendar/schemas";
import { addDays } from "@/features/calendar/view-range";
import { plain } from "@/features/food/library";
import { addHabitNote, createHabit, deleteHabit, deleteHabitNote, deleteSleepLog, discardHabit, saveSleepLog, setHabitArchived, setHabitCheck, setHabitPinned, setHabitProgress, updateHabit, type HabitInput } from "@/features/habits/actions";
import { checkedQty, loadChecks, loadHabitsPage, loadProgress, mapSleepLogs } from "@/features/habits/load-habits";
import { activeVersion, archivedSince, canCheck, isMinutes, linkOn, scheduleOn, TODAY_LIMIT, type Habit } from "@/features/habits/model";
import { habitInputSchema, sleepInputSchema } from "@/features/habits/schemas";
import { SLEEP_TAGS } from "@/features/habits/sleep";
import { sleepMinutes, type SleepLog } from "@/features/habits/sleep";
import { describeSchedule } from "@/features/habits/text";
import { formatNumber, shortDay } from "@/features/sport/week-model";
import { dayText, Refusal, scheduleText } from "../changes/planned-change";
import { clean, hours } from "../context/facts";
import { action, byRef, hasRef, refOf, refSchema, type AppModule, type Env, type Part } from "./core";

const NONE = "none";
const date = isoDateSchema;
const hour = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Godzina ma postać GG:MM.");
const link = { href: "/nawyki", label: "Pokaż w Nawykach" };
const linkTo = (id: string) => ({ href: `/nawyki/${id}`, label: "Pokaż nawyk" });
const FUTURE = "Tego dnia jeszcze nie było.";

const load = ({ supabase, userId }: Env) => loadHabitsPage(supabase, userId);
function habitBy(habits: Habit[], ref: string): Habit {
  const habit = habits.find((h) => hasRef(h.id, ref));
  if (!habit) throw new Refusal(`Nie ma takiego nawyku: ${ref}. Numery są w wyniku read.`);
  return habit;
}
const goalText = (h: Pick<Habit, "goalQty" | "goalUnit">) => (h.goalQty ? `${formatNumber(h.goalQty)} ${clean(h.goalUnit ?? "")}` : "");

// Habits --------------------------------------------------------------------------------------------------------------

const habitParts = (id: string | undefined): Part[] => [
  { table: "habits", column: "id", values: [id] },
  { table: "habit_schedules", column: "habit_id", values: [id], key: ["habit_id", "valid_from"] },
  { table: "habit_blocks", column: "habit_id", values: [id], key: ["habit_id", "valid_from"] },
];

const saveHabit = action({
  signature:
    'save_habit { id?: "#…", name?: tekst, days?: [1–7] (1 = poniedziałek, wszystkie = codziennie), timesPerWeek?: 1–7 (zamiast days: ile razy w tygodniu), goal?: { amount: liczba, unit: tekst, np. "min", "l", "str." }|"none" (cel ilościowy), remind?: "GG:MM"|"none", today?: true|false (czy widać go na Dziś), countsReading?: true|false (minuty liczą się do czytania w Nauce), icon?: act|water|book|pill|phone|cookie|moon|leaf|pen|sun, color?: szalwia|oliwka|piasek|grafit|lupek, block?: "#…"|"none" (powtarzalny blok z Kalendarza, w którym jest ten nawyk), pinned?: true|false (w menu bocznym) } dodaje nawyk albo, z id, zmienia istniejący; pominięte pola zostają. Nowy bez days jest codzienny',
  schema: z.object({
    id: refSchema.nullish(),
    name: z.string().trim().min(1).max(80).nullish(),
    days: z.array(z.number().int().min(1).max(7)).min(1).max(7).nullish(),
    timesPerWeek: z.number().int().min(1).max(7).nullish(),
    goal: z.union([z.object({ amount: z.number().positive().max(100_000), unit: z.string().trim().min(1).max(12) }), z.literal(NONE)]).nullish(),
    remind: z.union([hour, z.literal(NONE)]).nullish(),
    today: z.boolean().nullish(),
    countsReading: z.boolean().nullish(),
    icon: z.enum(["act", "water", "book", "pill", "phone", "cookie", "moon", "leaf", "pen", "sun"]).nullish(),
    color: z.enum(["szalwia", "oliwka", "piasek", "grafit", "lupek"]).nullish(),
    block: z.union([refSchema, z.literal(NONE)]).nullish(),
    pinned: z.boolean().nullish(),
  }),
  async plan(input, env) {
    const { today } = env.clock;
    const { habits: all } = await load(env);
    const found = input.id ? habitBy(all, input.id) : null;
    const name = input.name ?? found?.name;
    if (!name) throw new Refusal("Nowy nawyk potrzebuje name.");
    if (input.days && input.timesPerWeek) throw new Refusal("Podaj days albo timesPerWeek, nie oba.");
    const isArchived = found !== null && archivedSince(found, today) !== null;
    if (isArchived && (input.days || input.timesPerWeek)) throw new Refusal("Ten nawyk jest w archiwum. Najpierw przywróć go przez archive_habit z archived: false.");

    const others = all.filter((h) => h.id !== found?.id && h.showOnToday && archivedSince(h, today) === null).length;
    const isFull = others >= TODAY_LIMIT;
    if (input.today && isFull && !found?.showOnToday) throw new Refusal(`Na Dziś jest już ${TODAY_LIMIT} nawyków, więcej się nie zmieści. Zapytaj, który zdjąć.`);

    const present = found && (activeVersion(found, today) ?? found.schedules[0]);
    const schedule: HabitInput["schedule"] = input.timesPerWeek
      ? { type: "times_per_week", weekdays: [], timesPerWeek: input.timesPerWeek }
      : input.days
        ? { type: "weekdays", weekdays: input.days, timesPerWeek: null }
        : present
          ? { type: present.type, weekdays: present.weekdays, timesPerWeek: present.timesPerWeek }
          : { type: "daily", weekdays: [], timesPerWeek: null };
    const oldGoal = found?.goalQty && found.goalUnit ? { qty: found.goalQty, unit: found.goalUnit } : null;
    const goal = input.goal === NONE ? null : input.goal ? { qty: input.goal.amount, unit: input.goal.unit } : oldGoal;
    if (input.countsReading && !isMinutes(goal?.unit ?? null)) throw new Refusal("Do czytania liczy się tylko nawyk z celem w minutach: podaj goal z unit „min”.");
    const block = input.block && input.block !== NONE ? await byRef(env, "blocks", input.block, "blok") : null;
    if (block && block.recurrence === null) throw new Refusal("Nawyk da się połączyć tylko z powtarzalnym blokiem z Kalendarza.");

    const values = habitInputSchema.safeParse({
      name,
      schedule,
      remindAt: input.remind === NONE ? null : (input.remind ?? found?.remindAt ?? null),
      showOnToday: input.today ?? found?.showOnToday ?? !isFull,
      goal,
      countsReading: isMinutes(goal?.unit ?? null) && (input.countsReading ?? found?.countsReading ?? false),
      icon: input.icon ?? found?.icon,
      color: input.color ?? found?.color,
      // Without it the link stays as it is
      ...(input.block && { blockId: block?.id ?? null }),
    });
    if (!values.success) throw new Refusal(values.error.issues[0].message);
    const next = values.data;
    const pinned = input.pinned ?? found?.pinned ?? false;

    const details = (h: HabitInput, isPinned: boolean) => ({
      name: clean(h.name),
      schedule: scheduleText(h.schedule),
      goal: h.goal ? `cel ${formatNumber(h.goal.qty)} ${clean(h.goal.unit)}` : "bez celu ilościowego",
      remind: h.remindAt ? `przypomnienie ${h.remindAt}` : "bez przypomnienia",
      today: h.showOnToday ? "widać na Dziś" : "nie widać na Dziś",
      reading: h.countsReading ? "liczy się do czytania" : "nie liczy się do czytania",
      look: `ikona ${h.icon ?? "act"}, kolor ${h.color ?? "szalwia"}`,
      pinned: isPinned ? "w menu bocznym" : "poza menu bocznym",
    });
    const after = details(next, pinned);
    const before = found && present && details({ name: found.name, schedule: present, remindAt: found.remindAt, showOnToday: found.showOnToday, goal: oldGoal, countsReading: found.countsReading, icon: found.icon, color: found.color }, found.pinned ?? false);
    const linked = input.block ? (block ? (env.mayUse?.("calendar") ? `w bloku „${clean(block.title)}”` : "w bloku z Kalendarza") : "bez bloku") : null;
    const changed = (Object.keys(after) as (keyof typeof after)[]).filter((key) => before && before[key] !== after[key]);
    if (before && changed.length === 0 && (!input.block || (linkOn(found, today)?.blockId ?? null) === (block?.id ?? null))) throw new Refusal("Nawyk już tak wygląda.");
    return {
      input: { id: found?.id ?? null, values: next, pinned: pinned === (found?.pinned ?? false) ? null : pinned },
      name: clean(found?.name ?? name),
      before: before ? changed.map((key) => before[key]).join(" · ") : "",
      after: [...(before ? changed.map((key) => after[key]) : [after.schedule, next.goal && after.goal, next.remindAt && after.remind, after.today]), linked].filter(Boolean).join(" · "),
      title: found ? "Nawyk zmieniony" : "Nawyk dodany",
      openTitle: found ? "Zmienić nawyk?" : "Dodać nawyk?",
      link: found ? linkTo(found.id) : link,
    };
  },
  scope: (h, id) => habitParts(h.id ?? id),
  async run({ id, values, pinned }) {
    const result = id ? { ...(await updateHabit(id, values)), id } : await createHabit(values);
    if (!result.ok || pinned === null) return result;
    const pin = await setHabitPinned(result.id!, pinned);
    if (pin.ok) return { ok: true, id: result.id };
    // Of an old one the rows go back by themselves
    if (!id) await discardHabit(result.id!);
    return pin;
  },
});

const archiveHabit = action({
  signature: 'archive_habit { id: "#…", archived?: true|false } wstrzymuje nawyk i przenosi go do archiwum z całą historią (archived = false: wznawia go z dawnym planem)',
  schema: z.object({ id: refSchema, archived: z.boolean().nullish() }),
  async plan({ id, archived }, env) {
    const { today } = env.clock;
    const { habits: all, todayCount } = await load(env);
    const habit = habitBy(all, id);
    const isArchived = archivedSince(habit, today) !== null;
    const willBe = archived !== false;
    if (isArchived === willBe) throw new Refusal(willBe ? "Ten nawyk jest już w archiwum." : "Ten nawyk nie jest w archiwum.");
    const version = activeVersion(habit, today) ?? habit.schedules[0];
    const texts = { true: "w archiwum", false: version ? describeSchedule(version) : "aktywny" };
    const isHidden = !willBe && habit.showOnToday && todayCount >= TODAY_LIMIT;
    return {
      input: { id: habit.id, archived: willBe },
      name: clean(habit.name),
      before: texts[`${isArchived}`],
      after: `${texts[`${willBe}`]}${isHidden ? " · nie widać go na Dziś, bo nie ma tam miejsca" : ""}`,
      title: willBe ? "Nawyk w archiwum" : "Nawyk wznowiony",
      openTitle: willBe ? "Przenieść nawyk do archiwum?" : "Wznowić nawyk?",
      link: linkTo(habit.id),
    };
  },
  scope: ({ id }) => habitParts(id),
  async run({ id, archived }) {
    const result = await setHabitArchived(id, archived, { fitToday: true });
    return result.ok ? { ok: true } : result;
  },
});

// readRows() refuses as many rows of one table
const MAX_HISTORY = 1000;
const deleteHabitAction = action({
  signature: 'delete_habit { id: "#…" } przenosi nawyk do Kosza razem z historią i notatkami; żeby tylko go przerwać, użyj archive_habit',
  schema: z.object({ id: refSchema }),
  isRemoval: true,
  async plan({ id }, env) {
    const habit = habitBy((await load(env)).habits, id);
    const counts = await Promise.all((["habit_checks", "habit_progress", "habit_notes"] as const).map((table) => env.supabase.from(table).select("habit_id", { count: "exact", head: true }).eq("user_id", env.userId).eq("habit_id", habit.id)));
    const failed = counts.find((x) => x.error)?.error;
    if (failed) throw new Error(`Assistant action: history ${failed.code}`);
    if (counts.some((x) => (x.count ?? 0) >= MAX_HISTORY)) throw new Refusal("Ten nawyk ma za długą historię, żeby dało się cofnąć jego usunięcie. Ta osoba może go usunąć sama w Nawykach, a archive_habit tylko go wstrzyma.");
    return { input: { id: habit.id }, name: clean(habit.name), before: `odhaczone dni: ${counts[0].count ?? 0}`, after: "w Koszu", title: "Nawyk usunięty", openTitle: "Usunąć nawyk?", link };
  },
  scope: ({ id }) => [
    ...habitParts(id),
    { table: "habit_checks", column: "habit_id", values: [id], key: ["habit_id", "date"] },
    { table: "habit_progress", column: "habit_id", values: [id], key: ["habit_id", "date"] },
    { table: "habit_notes", column: "habit_id", values: [id] },
    { table: "trash_items", column: "id", values: [id] },
  ],
  run: ({ id }) => deleteHabit(id),
});

// Days ----------------------------------------------------------------------------------------------------------------

const setHabitDay = action({
  signature: 'set_habit_day { id: "#…", date?: "RRRR-MM-DD" (domyślnie dziś), done?: true|false, amount?: liczba w jednostce celu (cały wynik tego dnia, 0 = nic) } odhacza nawyk, zdejmuje odhaczenie albo wpisuje ilość z danego dnia; kilka dni to kilka akcji',
  schema: z.object({ id: refSchema, date: date.nullish(), done: z.boolean().nullish(), amount: z.number().min(0).max(100_000).nullish() }),
  async plan(input, env) {
    const { today } = env.clock;
    const on = input.date ?? today;
    if (on > today) throw new Refusal(FUTURE);
    const habit = habitBy((await load(env)).habits, input.id);
    const amount = input.amount ?? null;
    if (amount !== null && typeof input.done === "boolean") throw new Refusal("Podaj done albo amount, nie oba.");
    if (amount !== null && !habit.goalQty) throw new Refusal("Ten nawyk nie ma celu ilościowego. Podaj done.");
    const isDone = input.done !== false;
    // A check can be taken off on any day, also when the plan has changed since
    if ((amount !== null || isDone) && !canCheck(habit, on, today)) {
      const version = scheduleOn(habit, on);
      throw new Refusal(`Tego dnia (${shortDay(on)}) nie można odhaczyć: ${version ? `plan to ${describeSchedule(version)}` : "nawyku jeszcze nie było"}.`);
    }
    const [checks, progress] = await Promise.all([loadChecks(env.supabase, env.userId, { habitIds: [habit.id], from: on, to: on }), loadProgress(env.supabase, env.userId, { from: on, to: on })]);
    const part = progress.find((x) => x.habitId === habit.id)?.qty;
    const unit = clean(habit.goalUnit ?? "");
    const before = checks.length > 0 ? `odhaczone${checks[0].minutes ? `, ${formatNumber(checks[0].minutes)} ${unit}` : ""}` : part ? `${formatNumber(part)} z ${goalText(habit)}` : "nieodhaczone";
    if (amount === null && isDone === checks.length > 0 && (isDone || !part)) throw new Refusal(`${shortDay(on)}: ten nawyk jest już w tym stanie.`);
    return {
      input: { id: habit.id, date: on, done: isDone, amount },
      name: `${clean(habit.name)}, ${dayText(on, today)}`,
      before,
      after: amount === null ? (isDone ? "odhaczone" : "nieodhaczone") : `${formatNumber(amount)} z ${goalText(habit)}${amount >= habit.goalQty! ? ", odhaczone" : ""}`,
      title: "Nawyk zapisany",
      openTitle: "Zapisać nawyk?",
      link: linkTo(habit.id),
    };
  },
  scope: ({ id, date: on }) => [
    { table: "habit_checks", column: "habit_id", values: [id], key: ["habit_id", "date"], also: { date: on } },
    { table: "habit_progress", column: "habit_id", values: [id], key: ["habit_id", "date"], also: { date: on } },
  ],
  async run({ id, date: on, done, amount }) {
    const result = amount === null ? await setHabitCheck(id, on, done) : await setHabitProgress(id, on, amount);
    return result.ok ? { ok: true } : result;
  },
});

const addNote = action({
  signature: 'add_habit_note { habit: "#…", date?: "RRRR-MM-DD" (domyślnie dziś), text: tekst do 500 znaków } dodaje notatkę do dnia nawyku. Zmiana notatki to delete_habit_note i nowa notatka',
  schema: z.object({ habit: refSchema, date: date.nullish(), text: z.string().trim().min(1).max(500) }),
  async plan({ habit: ref, date: day, text }, env) {
    const { today } = env.clock;
    const on = day ?? today;
    const habit = habitBy((await load(env)).habits, ref);
    const first = habit.schedules[0]?.validFrom;
    if (on > today) throw new Refusal(FUTURE);
    if (first && on < first) throw new Refusal(`Ten nawyk zaczyna się ${first}, wcześniej nie ma gdzie dodać notatki.`);
    return { input: { habit: habit.id, date: on, text }, name: `${clean(habit.name)}, ${dayText(on, today)}`, after: clean(text, 200), title: "Notatka dodana", openTitle: "Dodać notatkę?", link: linkTo(habit.id) };
  },
  scope: (_, id) => [{ table: "habit_notes", column: "id", values: [id] }],
  run: ({ habit, date: on, text }) => addHabitNote(habit, on, text),
});

const deleteNote = action({
  signature: 'delete_habit_note { id: "#…" } usuwa notatkę nawyku',
  schema: z.object({ id: refSchema }),
  isRemoval: true,
  async plan({ id }, env) {
    const note = await byRef(env, "habit_notes", id, "notatka");
    return { input: { id: note.id }, name: `Notatka, ${dayText(note.date, env.clock.today)}`, before: clean(note.text, 200), title: "Notatka usunięta", openTitle: "Usunąć notatkę?", link: linkTo(note.habit_id) };
  },
  scope: ({ id }) => [{ table: "habit_notes", column: "id", values: [id] }],
  run: ({ id }) => deleteHabitNote(id),
});

// Nights --------------------------------------------------------------------------------------------------------------

async function nightsBetween({ supabase, userId }: Env, from: IsoDate, to: IsoDate): Promise<SleepLog[]> {
  const { data, error } = await supabase.from("sleep_logs").select("*").eq("user_id", userId).gte("date", from).lte("date", to).order("date", { ascending: false });
  if (error) throw new Error(`Assistant action: nights ${error.code}`);
  return mapSleepLogs(data);
}
const nightText = (n: SleepLog) =>
  [`${n.sleptAt}–${n.wokeAt} (${hours(sleepMinutes(n.sleptAt, n.wokeAt) ?? 0)})`, n.feeling !== null && `samopoczucie ${n.feeling}/5`, n.wakeups !== null && `pobudki ${n.wakeups}`, n.tags.length > 0 && n.tags.map((t) => clean(t)).join(", "), n.note && `notatka: ${clean(n.note, 200)}`].filter(Boolean).join(", ");
// One night a day, so the day tells it apart
const nightParts = (on: string): Part[] => [{ table: "sleep_logs", column: "date", values: [on], key: ["user_id", "date"] }];
const nightName = (on: IsoDate, today: IsoDate) => `Sen, pobudka ${dayText(on, today)}`;

const saveNight = action({
  signature: `save_night { date?: "RRRR-MM-DD" (dzień pobudki, domyślnie dziś), slept?: "GG:MM" (zaśnięcie), woke?: "GG:MM" (pobudka), feeling?: 1–5, wakeups?: 0–9 (ile razy w nocy), tags?: [${SLEEP_TAGS.join("|")}], note?: tekst } wpisuje noc albo zmienia wpisaną; pominięte pola zostają, tags zastępuje wszystkie tagi`,
  schema: z.object({
    date: date.nullish(),
    slept: hour.nullish(),
    woke: hour.nullish(),
    feeling: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).nullish(),
    wakeups: z.number().int().min(0).max(9).nullish(),
    tags: z.array(z.enum(SLEEP_TAGS)).max(SLEEP_TAGS.length).nullish(),
    note: z.string().max(1000).nullish(),
  }),
  async plan(input, env) {
    const { today } = env.clock;
    const on = input.date ?? today;
    if (on > today) throw new Refusal(FUTURE);
    const [old] = await nightsBetween(env, on, on);
    const sleptAt = input.slept ?? old?.sleptAt;
    const wokeAt = input.woke ?? old?.wokeAt;
    if (!sleptAt || !wokeAt) throw new Refusal("Tej nocy nie ma jeszcze w aplikacji. Podaj slept i woke.");
    const values = sleepInputSchema.safeParse({ date: on, sleptAt, wokeAt, feeling: input.feeling ?? old?.feeling ?? null, tags: input.tags ?? old?.tags ?? [], note: input.note ?? old?.note ?? null, wakeups: input.wakeups ?? old?.wakeups ?? null });
    if (!values.success) throw new Refusal(values.error.issues[0].message);
    const before = old ? nightText(old) : "";
    const after = nightText({ ...values.data, wakeups: values.data.wakeups ?? null });
    if (before === after) throw new Refusal("Ta noc jest już tak wpisana.");
    return { input: values.data, name: nightName(on, today), before, after, title: "Sen zapisany", openTitle: "Zapisać sen?", link };
  },
  scope: (n) => nightParts(n.date),
  run: (n) => saveSleepLog(n),
});

const deleteNight = action({
  signature: 'delete_night { date: "RRRR-MM-DD" (dzień pobudki) } usuwa wpis o śnie',
  schema: z.object({ date }),
  isRemoval: true,
  async plan({ date: on }, env) {
    const [old] = await nightsBetween(env, on, on);
    if (!old) throw new Refusal(`Nie ma wpisu o śnie z pobudką ${on}.`);
    return { input: { date: on }, name: nightName(on, env.clock.today), before: nightText(old), title: "Wpis o śnie usunięty", openTitle: "Usunąć wpis o śnie?", link };
  },
  scope: ({ date: on }) => nightParts(on),
  run: ({ date: on }) => deleteSleepLog(on),
});

// List ----------------------------------------------------------------------------------------------------------------

const DAYS_BACK = 13;
const MAX_NOTES = 15;
export const habits: AppModule = {
  actions: { save_habit: saveHabit, archive_habit: archiveHabit, delete_habit: deleteHabitAction, set_habit_day: setHabitDay, add_habit_note: addNote, delete_habit_note: deleteNote, save_night: saveNight, delete_night: deleteNight },
  async list(env, { from, to, name }) {
    const { supabase, userId, clock: { today } } = env;
    const isFiltered = Boolean(from || to || name);
    const last = to && to < today ? to : today;
    const first = from ?? addDays(last, -DAYS_BACK);
    // A name is looked for in the whole history of notes and nights
    const oldest = from ?? (name ? "2000-01-01" : first);
    const [{ habits: all }, checks, partial, nights, notes] = await Promise.all([
      load(env),
      loadChecks(supabase, userId, { from: first, to: last }),
      loadProgress(supabase, userId, { from: first, to: last }),
      nightsBetween(env, oldest, last),
      supabase.from("habit_notes").select("id, habit_id, date, text").eq("user_id", userId).gte("date", oldest).lte("date", last).order("date", { ascending: false }).limit(isFiltered ? 200 : MAX_NOTES),
    ]);
    if (notes.error) throw new Error(`Assistant action: notes ${notes.error.code}`);
    const names = new Map(all.map((h) => [h.id, clean(h.name)]));
    const full = checkedQty(checks, all);
    const dayOf = (d: IsoDate) => `${Number(d.slice(8))}.${d.slice(5, 7)}`;

    const habitLine = (h: Habit) => {
      const since = archivedSince(h, today);
      const version = activeVersion(h, today) ?? h.schedules[0];
      const block = linkOn(h, today);
      const done = checks.filter((c) => c.habitId === h.id).map((c) => {
        const qty = full.find((x) => x.habitId === h.id && x.date === c.date)?.qty;
        return `${dayOf(c.date)}${qty ? ` (${formatNumber(qty)})` : ""}`;
      });
      const started = h.goalQty ? partial.filter((x) => x.habitId === h.id && !checks.some((c) => c.habitId === h.id && c.date === x.date)).map((x) => `${dayOf(x.date)} (${formatNumber(x.qty)})`) : [];
      return [
        `${refOf(h.id)} nawyk „${clean(h.name)}”`,
        version && describeSchedule(version),
        h.goalQty && `cel ${goalText(h)}`,
        h.remindAt && `przypomnienie ${h.remindAt}`,
        since ? `w archiwum od ${since}` : h.showOnToday && "widać na Dziś",
        h.countsReading && "liczy się do czytania",
        h.pinned && "w menu bocznym",
        block && `w bloku ${refOf(block.blockId)}`,
        `odhaczone ${dayOf(first)}–${dayOf(last)}: ${done.join(", ") || "nic"}`,
        started.length > 0 && `zaczęte: ${started.join(", ")}`,
      ].filter(Boolean).join(", ");
    };
    const lines = [
      ...[...all].sort((a, b) => Number(archivedSince(a, today) !== null) - Number(archivedSince(b, today) !== null)).map(habitLine),
      ...notes.data.map((n) => `${refOf(n.id)} notatka z ${n.date} do nawyku „${names.get(n.habit_id) ?? "usunięty"}”: ${clean(n.text, 300)}`),
      ...nights.map((n) => `Noc z pobudką ${n.date}: ${nightText(n)}`),
    ];
    return lines.filter((line) => plain(line).includes(plain(name ?? "")));
  },
};
