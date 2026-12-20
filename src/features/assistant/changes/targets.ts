import type { SupabaseClient } from "@supabase/supabase-js";

import type { IsoDate } from "@/components/controls/calendar-math";
import { loadCalendar } from "@/features/calendar/load-calendar";
import { expandOccurrences, recurrenceDays, startMinutes, type Recurrence } from "@/features/calendar/occurrences";
import { WEEKDAYS, WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { loadHabitsPage, type HabitsPageData } from "@/features/habits/load-habits";
import { archivedSince, canCheck, scheduleOn, type ScheduleType } from "@/features/habits/model";
import { describeSchedule } from "@/features/habits/text";
import { loadProjects } from "@/features/projects/load-projects";
import type { ProjectsData } from "@/features/projects/model";
import { estimateMinutes, formatKm, sportStatus, type SportClock, type SportItem, type TemplateItemRow, type TemplateRow } from "@/features/sport/model";
import type { SportTarget } from "@/features/sport/session-actions";
import { buildTodayBlocks } from "@/features/today/status-model";
import { loadTripProfile } from "@/features/travel/load-travel";
import type { Database } from "@/types/database";
import type { CalendarInput } from "../context/calendar";
import { checksOf } from "../context/habits";
import { clean, time } from "../context/facts";
import { SourceError } from "../context/load-context";
import type { ChangeModule, SourceKey } from "../sources";

// How far the list goes, and how far a change may go
const LISTED_DAYS = 14;
export const HORIZON_DAYS = 60;
// Of a list that the model gets whole with the question. The simple agent gets only the part that it reads about.
// others: things without a day, per kind, so that a full calendar leaves them room
const SHORT = { lines: 60, chars: 6000, others: 8, otherChars: 2500 };
const LONG = { lines: 400, chars: 60_000, others: 80, otherChars: 25_000 };

export type Slot = { date: IsoDate; startMin: number; durationMin: number };
export type Schedule = { type: ScheduleType; weekdays: number[]; timesPerWeek: number | null };

// The rest of a series. from: the original date from which every occurrence is still ahead, so that a change of "the
// whole series" leaves the history alone; left: null = more than the calendar was read for
type SeriesRest = { from: IsoDate; startMin: number; durationMin: number; left: number | null };

// id: the number the model sees; the rest stays on the server
export type BlockTarget = { type: "block"; id: string; name: string; blockId: string; origDate: IsoDate; slot: Slot; repeats: string | null; rest: SeriesRest | null; running: boolean };
export type WorkoutTarget = {
  type: "workout";
  id: string;
  name: string;
  workout: SportItem["kind"];
  // The key of the Busy item
  key: string;
  target: SportTarget;
  templateId: string | null;
  // The template day it was planned for
  planDay: IsoDate | null;
  slot: Slot;
  km: number | null;
  // Only with a saved end does the length follow the distance (extendRun)
  hasEnd: boolean;
  running: boolean;
};
export type TemplateTarget = { type: "template"; id: string; name: string; templateId: string; startMin: number; durationMin: number };
export type HabitTarget = { type: "habit"; id: string; name: string; habitId: string; schedule: Schedule; days: { date: IsoDate; checked: boolean; canCheck: boolean }[] };
export type TaskTarget = { type: "task"; id: string; name: string; taskId: string; projectId: string; project: string; projectStart: IsoDate | null; due: IsoDate | null; status: "todo" | "doing" };
export type ProjectTarget = { type: "project"; id: string; name: string; projectId: string; start: IsoDate | null; due: IsoDate | null };
export type Target = BlockTarget | WorkoutTarget | TemplateTarget | HabitTarget | TaskTarget | ProjectTarget;
export type TargetType = Target["type"];

// name: null = its source is not attached, so the assistant must not say it. key: "<blockId>:<original date>" of a
// block, the key of SportItem of a workout
export type Busy = Slot & { key: string; name: string | null; source: "calendar" | "sport" };

// Today's things that were missed or ended without a decision: they cannot be changed, but the message may be about them
export type Past = { type: "block" | "workout"; name: string; slot: Slot };

export type TargetList = { targets: Target[]; past: Past[]; lines: string[]; busy: Busy[]; clock: SportClock };

// Letters other than those of the facts
const LETTER: Record<TargetType, string> = { block: "B", workout: "W", template: "G", habit: "R", task: "Z", project: "Q" };

// An undecided occurrence that has not ended yet can be changed
const isAhead = (status: string) => status === "planned" || status === "running";

function occurrencesOf(c: CalendarInput, clock: SportClock) {
  const occurrences = expandOccurrences(c.blocks, c.exceptions, addDays(clock.today, -1), addDays(clock.today, HORIZON_DAYS + 1));
  // As in context/calendar: an old block without a decision is not done by itself
  return buildTodayBlocks({ occurrences, tasks: c.tasks, statuses: c.statuses, ...clock, since: "0000-01-01" });
}

// What takes time from yesterday (it can cross midnight) to the horizon. A missed thing takes none.
export function busyTime(c: CalendarInput, clock: SportClock, sources: readonly SourceKey[]): Busy[] {
  const show = (source: Busy["source"], name: string) => (sources.includes(source) ? clean(name) : null);
  return [
    ...occurrencesOf(c, clock)
      .filter((b) => b.status !== "missed")
      .map((b): Busy => ({ key: b.key, date: b.day, startMin: b.startMin, durationMin: b.durationMin, name: show("calendar", b.title), source: "calendar" })),
    ...c.sport
      .filter((i) => sportStatus(i, clock) !== "missed")
      .map((i): Busy => ({ key: i.key, date: i.date, startMin: i.startMin, durationMin: i.durationMin, name: show("sport", workoutName(i)), source: "sport" })),
  ];
}

// A run is called only by its type ("Spokojny")
const workoutName = (i: SportItem) => clean(i.kind === "run" && !/bieg/i.test(i.title) ? `Bieg · ${i.title}` : i.title);

function repeatsText(r: Recurrence, startLocal: string): string {
  const days = recurrenceDays(r, startLocal);
  return days.length === 7 ? "codziennie" : r.freq === "weekdays" ? "w dni robocze" : `co tydzień: ${days.map((d) => WEEKDAYS_SHORT[d]).join(", ")}`;
}

function blockTargets(c: CalendarInput, clock: SportClock): Omit<BlockTarget, "id">[] {
  const all = occurrencesOf(c, clock);
  const rows = new Map(c.blocks.map((b) => [b.id, b]));
  const rests = new Map<string, SeriesRest | null>();
  const restOf = (blockId: string): SeriesRest | null => {
    const row = rows.get(blockId)!;
    const until = (row.recurrence as Recurrence).until;
    const own = all.filter((b) => b.blockId === blockId);
    // Started, ended and decided occurrences stay as they are
    const last = own.filter((b) => b.status !== "planned").reduce((a, b) => (b.origDate > a ? b.origDate : a), "");
    const ahead = own.filter((b) => b.status === "planned" && b.origDate > last);
    if (ahead.length === 0) return null;
    const from = ahead.reduce((a, b) => (b.origDate < a ? b.origDate : a), ahead[0].origDate);
    const counted = until !== undefined && until <= addDays(clock.today, HORIZON_DAYS);
    return { from, startMin: startMinutes(row.start_local), durationMin: row.duration_min, left: counted ? ahead.length : null };
  };
  return all
    .filter((b) => b.day >= clock.today && b.day <= addDays(clock.today, LISTED_DAYS) && isAhead(b.status))
    .map((b) => {
      const row = rows.get(b.blockId)!;
      const recurrence = row.recurrence as Recurrence | null;
      if (recurrence && !rests.has(b.blockId)) rests.set(b.blockId, restOf(b.blockId));
      return {
        type: "block",
        name: clean(b.title),
        blockId: b.blockId,
        origDate: b.origDate,
        slot: { date: b.day, startMin: b.startMin, durationMin: b.durationMin },
        repeats: recurrence && repeatsText(recurrence, row.start_local),
        rest: rests.get(b.blockId) ?? null,
        running: b.status === "running",
      };
    });
}

const workoutTargets = (c: CalendarInput, clock: SportClock): Omit<WorkoutTarget, "id">[] =>
  c.sport
    .filter((i) => ["planned", "live"].includes(sportStatus(i, clock)) && i.date >= clock.today && i.date <= addDays(clock.today, LISTED_DAYS))
    .map((i) => ({
      type: "workout",
      name: workoutName(i),
      workout: i.kind,
      key: i.key,
      target: i.sessionId ? { sessionId: i.sessionId } : { templateId: i.templateId!, date: i.date },
      templateId: i.templateId,
      planDay: i.sessionId ? (i.templateDate ?? null) : i.date,
      slot: { date: i.date, startMin: i.startMin, durationMin: i.durationMin },
      km: i.distanceKm,
      hasEnd: i.endLocal !== null,
      running: sportStatus(i, clock) === "live",
    }));

function pastToday({ blocks, workouts }: Pick<TargetInput, "blocks" | "workouts">, clock: SportClock): Past[] {
  return [
    ...(blocks ? occurrencesOf(blocks, clock) : []).filter((b) => b.day === clock.today && (b.status === "missed" || b.status === "pending")).map((b): Past => ({ type: "block", name: clean(b.title), slot: { date: b.day, startMin: b.startMin, durationMin: b.durationMin } })),
    ...(workouts?.sport ?? [])
      .filter((i) => i.date === clock.today && ["missed", "toConfirm"].includes(sportStatus(i, clock)))
      .map((i): Past => ({ type: "workout", name: workoutName(i), slot: { date: i.date, startMin: i.startMin, durationMin: i.durationMin } })),
  ];
}

export type TemplateInput = Pick<TemplateRow, "id" | "name" | "start_time"> & { workout_template_items: Pick<TemplateItemRow, "sets_count" | "rest_s">[] };

const templateTargets = (templates: TemplateInput[]): Omit<TemplateTarget, "id">[] =>
  templates.map((t) => ({
    type: "template",
    name: clean(t.name),
    templateId: t.id,
    startMin: Number(t.start_time.slice(0, 2)) * 60 + Number(t.start_time.slice(3, 5)),
    durationMin: estimateMinutes(t.workout_template_items),
  }));

function habitTargets(d: Pick<HabitsPageData, "habits" | "checks">, today: IsoDate): Omit<HabitTarget, "id">[] {
  const checks = checksOf(d);
  return d.habits.flatMap((h) => {
    const schedule = scheduleOn(h, today);
    if (schedule === null || archivedSince(h, today) !== null) return [];
    const days = [today, addDays(today, -1)].map((date) => ({ date, checked: checks.get(h.id)?.has(date) ?? false, canCheck: canCheck(h, date, today) }));
    return [{ type: "habit", name: clean(h.name), habitId: h.id, schedule: { type: schedule.type, weekdays: schedule.weekdays, timesPerWeek: schedule.timesPerWeek }, days }];
  });
}

const byDue = (a: { due: IsoDate | null }, b: { due: IsoDate | null }) => (a.due ?? "9999").localeCompare(b.due ?? "9999");

function projectTargets(d: ProjectsData): { tasks: Omit<TaskTarget, "id">[]; projects: Omit<ProjectTarget, "id">[] } {
  const active = d.projects.filter((p) => p.status === "wip").sort(byDue);
  return {
    tasks: active
      .flatMap((p) =>
        p.tasks.flatMap((t) =>
          t.status === "done"
            ? []
            : [{ type: "task" as const, name: clean(t.title), taskId: t.id, projectId: p.id, project: clean(p.title), projectStart: p.start, due: t.due, status: t.status }],
        ),
      )
      .sort(byDue),
    projects: active.map((p) => ({ type: "project", name: clean(p.title), projectId: p.id, start: p.start, due: p.due })),
  };
}

// 1440 → "24:00", 1500 → "1:00" of the next day
export const endTime = (min: number) => time(min > 1440 ? min % 1440 : min);

type TargetInput = {
  // null = the module may not be changed or its source is not attached
  blocks: CalendarInput | null;
  workouts: CalendarInput | null;
  templates: TemplateInput[];
  habits: Pick<HabitsPageData, "habits" | "checks"> | null;
  projects: ProjectsData | null;
};
type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;

function lineOf(t: WithoutId<Target>, today: IsoDate): string {
  const on = (date: IsoDate) => `${date === today ? "dziś, " : date === addDays(today, 1) ? "jutro, " : ""}${WEEKDAYS[weekdayOf(date)].toLowerCase()} ${date}`;
  const at = ({ date, startMin, durationMin }: Slot) => `${on(date)}, ${time(startMin)}–${endTime(startMin + durationMin)}`;
  const due = (date: IsoDate | null) => (date ? `termin ${on(date)}` : "bez terminu");
  switch (t.type) {
    case "block":
      return `blok ${t.name}: ${at(t.slot)}${t.repeats ? `, seria ${t.repeats}` : ""}${t.running ? ", trwa" : ""}`;
    case "workout":
      return `${t.workout === "run" ? "bieg" : t.workout === "gym" ? "siłownia" : "trening"} ${t.name}: ${at(t.slot)}${t.km === null ? "" : `, ${formatKm(t.km)} km`}${t.running ? ", trwa" : ""}`;
    case "template":
      return `szablon siłowni ${t.name}: ${t.durationMin} min, zwykle o ${time(t.startMin)}`;
    case "habit":
      return `nawyk ${t.name}: ${describeSchedule({ ...t.schedule, validFrom: today })}, dziś ${t.days[0].checked ? "odhaczony" : "nieodhaczony"}, wczoraj ${t.days[1].checked ? "odhaczony" : "nieodhaczony"}`;
    case "task":
      return `zadanie ${t.name} (projekt ${t.project}): ${due(t.due)}`;
    case "project":
      return `projekt ${t.name}: ${due(t.due)}`;
  }
}

// The lines for the model, the nearest days first. What does not fit has no number, so it cannot be changed.
export function buildTargets(d: TargetInput, clock: SportClock, isLong = false): Pick<TargetList, "targets" | "past" | "lines"> {
  const max = isLong ? LONG : SHORT;
  const dated: WithoutId<BlockTarget | WorkoutTarget>[] = [...(d.blocks ? blockTargets(d.blocks, clock) : []), ...(d.workouts ? workoutTargets(d.workouts, clock) : [])].sort(
    (a, b) => a.slot.date.localeCompare(b.slot.date) || a.slot.startMin - b.slot.startMin,
  );
  const { tasks, projects } = d.projects ? projectTargets(d.projects) : { tasks: [], projects: [] };
  const groups: WithoutId<Target>[][] = [templateTargets(d.templates), d.habits ? habitTargets(d.habits, clock.today) : [], tasks, projects];
  const others = groups.flatMap((g) => g.slice(0, max.others));

  const counts = new Map<TargetType, number>();
  const numberOf = (t: WithoutId<Target>) => {
    const n = (counts.get(t.type) ?? 0) + 1;
    counts.set(t.type, n);
    return { ...t, id: `${LETTER[t.type]}${n}` } as Target;
  };
  const listed = (list: WithoutId<Target>[]) => list.map(numberOf).map((target) => ({ target, line: `[${target.id}] ${lineOf(target, clock.today)}` }));
  let otherChars = 0;
  const kept = listed(others).filter((x) => (otherChars += x.line.length) <= max.otherChars);
  // Room for the line about what is missing
  let chars = kept.reduce((a, x) => a + x.line.length, 0) + 60;
  const ahead: typeof kept = [];
  for (const x of listed(dated)) {
    if (kept.length + ahead.length >= max.lines - 1 || chars + x.line.length > max.chars) break;
    chars += x.line.length;
    ahead.push(x);
  }
  const missing = dated.length - ahead.length + groups.flat().length - kept.length;
  const all = [...ahead, ...kept];
  return {
    targets: all.map((x) => x.target),
    past: pastToday(d, clock),
    lines: [...all.map((x) => x.line), ...(missing > 0 ? [`Ta lista służy tylko do zmian i nie jest pełna (brakuje: ${missing}). Na pytania odpowiadaj z faktów.`] : [])],
  };
}

// The things the assistant may change now, from attached sources only, and the time already taken. A failed read throws
// SourceError. The clock is the one the decision has to use too. Everything is read once, so a later call with more
// sources gives the same things the same numbers.
export function startTargets(supabase: SupabaseClient<Database>, userId: string, { changeModules, now, isLong = false }: { changeModules: ChangeModule[]; now: Date; isLong?: boolean }) {
  const once = <T>(source: ChangeModule, load: () => Promise<T>) => {
    let started: Promise<T> | null = null;
    return () =>
      (started ??= load().catch((cause) => {
        throw new SourceError(source, cause);
      }));
  };
  let started: ReturnType<typeof loadTripProfile> | null = null;
  const readProfile = () => (started ??= loadTripProfile(supabase, userId, now));
  const readCalendar = (source: ChangeModule) =>
    once(source, async () => {
      const profile = await readProfile();
      const range = { from: addDays(profile.today, -1), to: addDays(profile.today, HORIZON_DAYS + 1) };
      return loadCalendar(supabase, userId, range, profile, profile.today, { allWorkouts: true, withStatuses: true });
    });
  let calendarOnce: ReturnType<typeof readCalendar> | null = null;
  const readTemplates = once("sport", async () => {
    const { data, error } = await supabase.from("workout_templates").select("id, name, start_time, workout_template_items(sets_count, rest_s)").eq("user_id", userId).order("last_used_at", { ascending: false, nullsFirst: false });
    if (error) throw new Error(error.message);
    return data as TemplateInput[];
  });
  const readHabits = once("habits", () => loadHabitsPage(supabase, userId));
  const readProjects = once("projects", () => loadProjects(supabase, userId));

  return async (sources: SourceKey[]): Promise<TargetList> => {
    const can = (module: ChangeModule) => changeModules.includes(module) && sources.includes(module);
    const { today, nowMin } = await readProfile();
    const clock: SportClock = { today, nowMin };
    const [calendar, templates, habits, projects] = await Promise.all([
      // Both sources take up time, so either needs both
      can("calendar") || can("sport") ? (calendarOnce ??= readCalendar(can("calendar") ? "calendar" : "sport"))() : null,
      can("sport") ? readTemplates() : null,
      can("habits") ? readHabits() : null,
      can("projects") ? readProjects() : null,
    ]);
    return {
      ...buildTargets({ blocks: can("calendar") ? calendar : null, workouts: can("sport") ? calendar : null, templates: templates ?? [], habits, projects }, clock, isLong),
      busy: calendar ? busyTime(calendar, clock, sources) : [],
      clock,
    };
  };
}

export const loadTargets = (supabase: SupabaseClient<Database>, userId: string, { sources, ...options }: { sources: SourceKey[]; changeModules: ChangeModule[]; now: Date }): Promise<TargetList> =>
  startTargets(supabase, userId, options)(sources);
