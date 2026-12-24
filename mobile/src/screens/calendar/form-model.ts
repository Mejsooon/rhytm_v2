// The form of a block and the question which blocks of a series a change is about. The rules are those of the web's
// block dialog and of planScopeChange on the server.
import type { IsoDate } from "@/components/controls/calendar-math";
import type { BlockProject, CalendarData } from "@/features/calendar/load-calendar";
import type { Occurrence, Recurrence } from "@/features/calendar/occurrences";
import { WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { type BlockPatch, DAY_CHANGE_NOT_FOLLOWING, DAY_CHANGE_WEEKLY_ONLY, type Scope } from "@/features/calendar/scope";
import { weekdayOf } from "@/features/calendar/view-range";
import type { StartInsight } from "@/features/today/insight-model";
import { dm } from "@/features/travel/model";

import { type Clock, clockText, dayText } from "~/screens/today/words";

import type { LoadedCalendar } from "./model";

export const DAY_MIN = 1440;
const HOUR = 60;
const EVENING = 18 * HOUR;
const SHORTEST = 15;

export type Project = NonNullable<CalendarData["projects"]>[number];
export type Repeat = "none" | Recurrence["freq"];
export const REPEATS: { value: Repeat; label: string }[] = [
  { value: "none", label: "Nie powtarza się" },
  { value: "daily", label: "Codziennie" },
  { value: "weekdays", label: "W dni robocze" },
  { value: "weekly", label: "Co tydzień" },
  { value: "custom", label: "W wybrane dni" },
];

export type Draft = {
  title: string;
  categoryId: string | null;
  project: Project | null;
  date: IsoDate;
  startMin: number;
  endMin: number;
  repeat: Repeat;
  // For "custom" only
  weekdays: number[];
  until: IsoDate | null;
  note: string;
  remind: boolean;
  // Tasks of the project. null: not touched, so the ones the block already has
  tasks: string[] | null;
};

// The edited block as it was when the form opened
export type Original = { occurrence: Occurrence; date: IsoDate; project: BlockProject | null; isFirst: boolean };

export function newDraft(start: Pick<Draft, "date" | "startMin"> & Partial<Draft>, lengthMin = HOUR): Draft {
  return { title: "", categoryId: null, project: null, endMin: Math.min(DAY_MIN, start.startMin + lengthMin), repeat: "none", weekdays: [], until: null, note: "", remind: true, tasks: null, ...start };
}

export function originalOf(data: Pick<LoadedCalendar, "blockProjects" | "seriesStarts">, occurrence: Occurrence): Original {
  // The key holds the original day, also of a block moved to another one
  const date = occurrence.key.slice(-10);
  return { occurrence, date, project: data.blockProjects[occurrence.blockId] ?? null, isFirst: data.seriesStarts?.[occurrence.blockId] === date };
}

export function draftOf({ occurrence: o, project }: Original): Draft {
  return {
    title: o.title,
    categoryId: o.categoryId,
    project,
    date: o.date,
    startMin: o.startMin,
    endMin: o.startMin + o.durationMin,
    repeat: o.recurrence?.freq ?? "none",
    weekdays: o.recurrence?.byWeekday ?? [],
    until: o.recurrence?.until ?? null,
    note: o.note ?? "",
    remind: o.remind,
    tasks: null,
  };
}

const sorted = (weekdays: number[]) => [...weekdays].sort((a, b) => a - b);
export function recurrenceOf({ repeat, weekdays, until }: Draft): Recurrence | null {
  if (repeat === "none") return null;
  return { freq: repeat, ...(repeat === "custom" && { byWeekday: sorted(weekdays) }), ...(until && { until }) };
}

// The category that has the field "Projekt"
export function projectsCategoryId({ categories, projectCategoryId }: Pick<LoadedCalendar, "categories" | "projectCategoryId">): string | undefined {
  return (categories.find(({ id }) => id === projectCategoryId) ?? categories.find(({ name }) => name.trim().toLowerCase() === "projekty"))?.id;
}

export function projectChoices(data: Pick<LoadedCalendar, "projects">, original: Original | null): Project[] {
  const projects = data.projects ?? [];
  const own = original?.project;
  // Also a finished one, or the block would lose it
  return own && !projects.some(({ id }) => id === own.id) ? [...projects, own] : projects;
}

// An older block can have a project in another category: the field stays until the category changes. Without a category
// for projects it is always there, or nothing could be linked.
export function hasProjectField(data: Pick<LoadedCalendar, "categories" | "projectCategoryId" | "projects">, original: Original | null, categoryId: string | null): boolean {
  const own = projectsCategoryId(data);
  return projectChoices(data, original).length > 0 && (own === undefined || categoryId === own || (original?.project != null && categoryId === original.occurrence.categoryId));
}

export function errorOf({ startMin, endMin }: Pick<Draft, "startMin" | "endMin">): string | null {
  if (endMin <= startMin) return "Koniec musi być później niż początek.";
  return endMin - startMin < SHORTEST ? "Koniec musi być co najmniej 15 minut po początku." : null;
}
// A day moved past the end of its series earlier can still be edited
export const hasEarlyEnd = ({ date, until }: Pick<Draft, "date" | "until">, original: Original | null) =>
  until !== null && until < date && !(original?.occurrence.date === date && original.occurrence.recurrence?.until === until);
export const canSave = (draft: Draft, original: Original | null = null) => draft.title.trim() !== "" && errorOf(draft) === null && !hasEarlyEnd(draft, original) && !(draft.repeat === "custom" && draft.weekdays.length === 0);

const sameRepeat = (a: Recurrence | null, b: Recurrence | null) =>
  a?.freq === b?.freq && a?.until === b?.until && (a?.freq !== "custom" || sorted(a.byWeekday ?? []).join() === sorted(b?.byWeekday ?? []).join());

// Only what changed. `project`: the one the form really has, null when its field is gone.
export function patchOf(original: Original, draft: Draft, project: Project | null): BlockPatch {
  const o = original.occurrence;
  const title = draft.title.trim();
  const durationMin = draft.endMin - draft.startMin;
  const recurrence = recurrenceOf(draft);
  return {
    ...(title !== o.title && { title }),
    ...(draft.categoryId !== o.categoryId && { categoryId: draft.categoryId }),
    // An unchanged project is not sent, so that it keeps its origin
    ...(project?.id !== original.project?.id && { project: project && { id: project.id, origin: "calendar" as const } }),
    ...(draft.note !== (o.note ?? "") && { note: draft.note }),
    ...(draft.remind !== o.remind && { remind: draft.remind }),
    ...(draft.date !== o.date && { date: draft.date }),
    ...(draft.startMin !== o.startMin && { startMin: draft.startMin }),
    ...(durationMin !== o.durationMin && { durationMin }),
    ...(!sameRepeat(recurrence, o.recurrence) && { recurrence }),
  };
}

// The same fields with what they were before
export function undoPatchOf({ occurrence: o, project }: Original, patch: BlockPatch): BlockPatch {
  const before: Required<BlockPatch> = {
    title: o.title,
    categoryId: o.categoryId,
    project: project && { id: project.id, origin: project.origin },
    note: o.note ?? "",
    remind: o.remind,
    date: o.date,
    startMin: o.startMin,
    durationMin: o.durationMin,
    recurrence: o.recurrence,
  };
  return Object.fromEntries(Object.entries(before).filter(([field]) => field in patch));
}

// Only where the reverse is simple: a split series or the lost tasks of other days would not come back
export const canUndo = ({ occurrence }: Original, patch: BlockPatch, scope: Scope) => (occurrence.recurring ? scope === "this" : !("recurrence" in patch));

export const SCOPES: Scope[] = ["this", "following", "all"];
// Why a choice cannot be made
export type Limits = Partial<Record<Scope, string>>;

export function limitsOf({ occurrence, isFirst }: Original, patch: BlockPatch): Limits {
  const limits: Limits = {};
  // An exception for one day keeps only its title and time
  if ("project" in patch) limits.this = "Kategoria, projekt, notatka i przypomnienie zmieniają się dla całej serii.";
  else if ("categoryId" in patch || "note" in patch || "remind" in patch) limits.this = "Kategoria, notatka i przypomnienie zmieniają się dla całej serii.";
  else if ("recurrence" in patch) limits.this = "Powtarzanie zmienia się dla całej serii.";
  if (!patch.date) return limits;
  const { freq } = (patch.recurrence === undefined ? occurrence.recurrence : patch.recurrence) ?? {};
  if (freq === "daily" || freq === "weekdays") limits.following = limits.all = DAY_CHANGE_WEEKLY_ONLY;
  else if (!isFirst) limits.following = DAY_CHANGE_NOT_FOLLOWING;
  return limits;
}

export const repeatName = (repeat: Repeat) => REPEATS.find(({ value }) => value === repeat)!.label;

// "nowy dzień śr 18.11, nowa godzina 11:00–13:30"
export function changesText({ occurrence: o }: Original, patch: BlockPatch, names: { category?: string; project?: string }, today: IsoDate, clock: Clock): string {
  const startMin = patch.startMin ?? o.startMin;
  const endMin = startMin + (patch.durationMin ?? o.durationMin);
  return [
    patch.date && `nowy dzień ${dayText(patch.date, today)}`,
    ("startMin" in patch || "durationMin" in patch) && `nowa godzina ${clockText(startMin, clock)}–${endText(endMin, clock)}`,
    "title" in patch && "nowy tytuł",
    "categoryId" in patch && (names.category ? `kategoria ${names.category}` : "bez kategorii"),
    "project" in patch && (names.project ? `projekt: ${names.project}` : "bez projektu"),
    "recurrence" in patch && (patch.recurrence ? `powtarzanie: ${repeatName(patch.recurrence.freq).toLowerCase()}` : "bez powtarzania"),
  ]
    .filter(Boolean)
    .join(", ");
}

export const endText = (min: number, clock: Clock) => (min === DAY_MIN && clock === "24" ? "24:00" : clockText(min, clock));

// "pn, śr, do 23.12"
export function repeatText({ repeat, weekdays, until }: Pick<Draft, "repeat" | "weekdays" | "until">): string {
  const name = repeat === "custom" ? sorted(weekdays).map((day) => WEEKDAYS_SHORT[day]).join(", ") || "Wybierz dni" : repeatName(repeat);
  return repeat !== "none" && until ? `${name}, do ${dm(until)}` : name;
}

export const withRepeat = (draft: Draft, repeat: Repeat): Draft => ({ ...draft, repeat, until: repeat === "none" ? null : draft.until, weekdays: repeat === "custom" && draft.weekdays.length === 0 ? [weekdayOf(draft.date)] : draft.weekdays });
// Another start keeps the length. The wheel reports every hour it passes, so the length is the one from before it moved.
export const withStart = (draft: Draft, startMin: number, lengthMin: number): Draft => ({ ...draft, startMin, endMin: Math.min(DAY_MIN, startMin + Math.max(SHORTEST, lengthMin)) });

// Another day or repetition deletes the lists of days that fall out, so the tasks have to be known first
export const needsTasks = (original: Original | null, patch: BlockPatch, project: Project | null) =>
  original?.project != null && project?.id === original.project.id && ("recurrence" in patch || (original.occurrence.recurring && "date" in patch));

export type Hint = { text: string; fix: { startMin: number; endMin: number } | null };
export function hintOf(insight: StartInsight | null, { startMin, endMin }: Pick<Draft, "startMin" | "endMin">): Hint | null {
  if (!insight?.ready || !insight.best || endMin - startMin < SHORTEST) return null;
  const { best, evening } = insight;
  if (startMin >= EVENING && evening && evening.rate < best.rate) {
    const from = best.from * HOUR;
    return { text: `Po 18:00 kończysz ${evening.rate}% bloków, a między\u00a0${best.from} a\u00a0${best.to} aż ${best.rate}%.`, fix: { startMin: from, endMin: Math.min(DAY_MIN, from + endMin - startMin) } };
  }
  return startMin >= best.from * HOUR && startMin < best.to * HOUR ? { text: `Dobra pora: między\u00a0${best.from} a\u00a0${best.to} kończysz ${best.rate}% bloków.`, fix: null } : null;
}

export type TaskList = { ids: string[]; pinned: string[]; today: IsoDate; nowMin: number };
// What the list of the project's tasks in the block becomes, null: nothing to save there. A new day or repetition
// deletes the lists of days that fell out, so also tasks that were not touched go to the new occurrence.
export function tasksToSet(original: Original | null, draft: Draft, patch: BlockPatch, list: TaskList | null): string[] | null {
  const pinned = list?.pinned ?? [];
  const wanted = draft.tasks?.filter((id) => list?.ids.includes(id)) ?? pinned;
  // A past block remembers its tasks
  const isOver = list !== null && (draft.date < list.today || (draft.date === list.today && draft.endMin <= list.nowMin));
  const isChanged = list !== null && (wanted.length !== pinned.length || wanted.some((id) => !pinned.includes(id)));
  const wouldLose = pinned.length > 0 && original !== null && ("recurrence" in patch || (original.occurrence.recurring && "date" in patch));
  if (!isOver && (isChanged || wouldLose)) return wanted;
  // Tasks of the former project leave the block
  return original?.project && "project" in patch ? pinned : null;
}
