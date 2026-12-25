import type { IsoDate } from "@/components/controls/calendar-math";
import type { BlockPatch } from "@/features/calendar/scope";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { BusySlot } from "@/features/learn/course-model";
import { foldText } from "@/features/pages/table-model";
import type { PhoneFunctions } from "@/features/phone/contract";
import { firstSeriesDay, seriesLength, suggestSeries } from "@/features/projects/blocks-model";
import type { Area, BlockItem, Milestone, Priority, Project, ProjectsData, ProjectStatus, SeriesPlan, Task, TaskStatus } from "@/features/projects/model";
import { leaveQuestion, type ProjectChange, type ProjectInput } from "@/features/projects/project-change";
import { plPlural } from "@/features/sport/model";
import { hoursText } from "@/features/travel/model";

import { clashText, dateText } from "~/screens/learn/model";
import { blocksText, capital, spanText, tasksText, weekdayShortOf } from "~/screens/today/words";

import { blockAt, daysJoined, keyOf, stateOf, tasksIn } from "./model";

// Every form has one button, which says what is still missing
export type Read<Input> = { problem: string; input: Input };
const DAY_MIN = 1440;
export const MAX_DUE_DAYS = 1095;
export const MAX_PLAN = 40;

export type MilestoneRow = { key: string; id: string | null; name: string; from: IsoDate | null; to: IsoDate };
// `series`: null until the user changes the suggested one
export type ProjectDraft = Pick<Project, "title" | "areaId" | "status" | "start" | "due" | "planHours" | "repo" | "description"> & { edit: Project | null; milestones: MilestoneRow[]; hasSeries: boolean; series: SeriesPlan | null };

// The area comes from the filter, the last project or the one that everybody has
export const newProject = ({ areas, today, lastAreaId }: ProjectsData, areaId: string | null): ProjectDraft => ({
  edit: null,
  title: "",
  areaId: [areaId, lastAreaId, areas.find(({ name }) => name === "Własne")?.id].find((id) => areas.some((area) => area.id === id)) ?? areas[0]?.id ?? "",
  status: "plan",
  start: today,
  due: null,
  milestones: [],
  planHours: 3,
  hasSeries: false,
  series: null,
  repo: "",
  description: "",
});
export function projectDraft(p: Project): ProjectDraft {
  const { title, areaId, status, start, due, planHours, repo, description } = p;
  const saved = p.series ?? p.plan;
  return {
    edit: p,
    ...{ title, areaId, status, start, due, planHours, repo, description },
    milestones: p.milestones.map((m) => ({ ...m, key: m.id })),
    // For "W toku" the switch shows what is in the calendar; otherwise the remembered plan
    hasSeries: status !== "done" && (status === "wip" ? p.series : p.plan) !== null,
    series: saved && { days: saved.days, startMin: saved.startMin },
  };
}
export const seriesOf = ({ series, planHours }: ProjectDraft, busy: BusySlot[] | null, today: IsoDate) => series ?? (busy && suggestSeries(planHours, busy, today));

const isSameSeries = (a: SeriesPlan, b: SeriesPlan) => a.startMin === b.startMin && [...a.days].sort().join() === [...b.days].sort().join();
// In the calendar the block could have been made longer by hand, and that stays as long as the plan does
function lengthOf({ edit, planHours }: ProjectDraft, series: SeriesPlan) {
  const saved = edit?.series;
  return saved && edit.planHours === planHours && isSameSeries(saved, series) ? saved.durationMin : seriesLength(planHours, series.days.length);
}

export function readProject(draft: ProjectDraft, series: SeriesPlan | null): Read<ProjectInput> {
  const { edit, start, due, milestones, hasSeries, planHours, areaId, status } = draft;
  const [title, repo, description] = [draft.title.trim(), draft.repo.trim(), draft.description.trim()];
  const stray = milestones.find((m) => (start !== null && (m.to < start || (m.from !== null && m.from < start))) || (!edit && due !== null && m.to > due));
  const problem = !title
    ? "Wpisz nazwę projektu"
    : stray
      ? `Kamień „${stray.name}” jest ${edit ? "przed startem" : "poza terminem"}`
      : /\s/.test(repo) && repo !== edit?.repo
        ? "Wpisz link bez spacji"
        : hasSeries && !series
          ? "Sprawdzam Kalendarz"
          : hasSeries && series!.days.length === 0
            ? "Wybierz dzień bloku"
            : hasSeries && series!.startMin + lengthOf(draft, series!) > DAY_MIN
              ? "Blok kończy się po północy"
              : "";
  return { problem, input: { title, areaId, status, start, due, repo, description, planHours, series: hasSeries ? series : null, milestones: milestones.map(({ id, name, from, to }) => ({ id, name, from: from ?? to, to })) } };
}

export function seriesText(draft: ProjectDraft, series: SeriesPlan, busy: BusySlot[], data: ProjectsData) {
  const durationMin = lengthOf(draft, series);
  const { today, nowMin, clock } = data;
  const first = firstSeriesDay(series, draft.start, today, nowMin);
  return {
    text: `${capital(daysJoined(series.days))}, ${spanText(series.startMin, durationMin, clock)}, razem ${hoursText(durationMin * series.days.length)}`,
    clash: clashText({ ...series, durationMin }, busy, { today: first, clock }),
  };
}
// What the project has in the calendar already
export function seriesDetail({ hasSeries, edit }: ProjectDraft): string {
  const blocks = (edit?.future ?? []).filter(({ origin }) => !hasSeries || origin !== "series");
  const has = blocks.length > 0 && `${blocksText(blocks.length)}, ${hoursText(blocks.reduce((all, b) => all + b.endMin - b.startMin, 0))}`;
  if (hasSeries) return `co tydzień w Kalendarzu${has ? `, a do tego ${has}` : ""}`;
  return has ? `teraz w Kalendarzu: ${has}` : "zaplanuj stałe godziny";
}

// `at`: null for a new one
export type MilestoneDraft = { at: string | null; name: string; from: IsoDate | null; to: IsoDate | null };
export const newMilestone = ({ milestones, start }: ProjectDraft): MilestoneDraft => ({ at: null, name: "", from: milestones.length ? addDays(milestones.at(-1)!.to, 1) : start, to: null });
export const milestoneDraft = ({ key, name, from, to }: MilestoneRow): MilestoneDraft => ({ at: key, name, from, to });
export const milestoneTasks = ({ edit }: ProjectDraft, at: string | null) => (at === null ? 0 : (edit?.tasks.filter(({ milestoneId }) => milestoneId === at).length ?? 0));
export const milestoneProblem = ({ name, to }: MilestoneDraft) => (!name.trim() ? "Wpisz nazwę kamienia" : !to ? "Wybierz dzień" : "");
let nextKey = 1;
export function withMilestone(project: ProjectDraft, { at, name, from, to }: MilestoneDraft): ProjectDraft {
  const old = project.milestones.find(({ key }) => key === at);
  const row = { key: old?.key ?? `new${nextKey++}`, id: old?.id ?? null, name: name.trim(), from: from && from > to! ? to : from, to: to! };
  const rows = old ? project.milestones.map((m) => (m === old ? row : m)) : [...project.milestones, row];
  return { ...project, milestones: rows.sort((a, b) => a.to.localeCompare(b.to)) };
}
export const withoutMilestone = (project: ProjectDraft, at: string | null): ProjectDraft => ({ ...project, milestones: project.milestones.filter(({ key }) => key !== at) });

export type Slot = { date: IsoDate; startMin: number; endMin: number };
// `place`: "same" is the block it has now, "none", "new" or the key of an upcoming block
export type TaskDraft = { edit: Task | null; projectId: string; isFixed: boolean; title: string; milestoneId: string | null; status: TaskStatus; priority: Priority; due: IsoDate | null; place: string; slot: Slot | null; note: string };
export const newTask = (p: Project, today: IsoDate, isFixed: boolean, milestoneId?: string): TaskDraft => ({
  edit: null,
  projectId: p.id,
  isFixed,
  title: "",
  milestoneId: milestoneId ?? currentMilestone(p)?.id ?? null,
  status: "todo",
  priority: "mid",
  due: null,
  place: "none",
  slot: null,
  note: "",
});
const currentMilestone = ({ milestones, tasks }: Project): Milestone | undefined =>
  milestones.find(({ id }) => {
    const own = tasks.filter(({ milestoneId }) => milestoneId === id);
    return own.length === 0 || own.some(({ status }) => status !== "done");
  }) ?? milestones[0];
export const taskDraft = (task: Task, p: Project): TaskDraft => ({ edit: task, projectId: p.id, isFixed: true, title: task.title, milestoneId: task.milestoneId, status: task.status, priority: task.priority, due: task.due, place: task.block ? "same" : "none", slot: null, note: task.note });

// The current block first when it is not one of the project's
export function placesOf({ edit, slot }: TaskDraft, p: Project, data: ProjectsData): { value: string; label: string }[] {
  const now = edit?.block;
  const isNow = (b: BlockItem) => now && b.blockId === now.blockId && b.date === now.date;
  const blocks = p.future.map((b) => ({ value: isNow(b) ? "same" : keyOf(b), label: capital(blockAt(b, data)) }));
  return [
    { value: "none", label: "Bez bloku" },
    ...(now && !p.future.some(isNow) ? [{ value: "same", label: capital(blockAt(now, data)) }] : []),
    ...blocks,
    { value: "new", label: slot ? `Nowy: ${blockAt(slot, data)}` : "Nowy blok" },
  ];
}

type TaskInput = Parameters<PhoneFunctions["saveProjectTask"]>[0];
export function readTask(draft: TaskDraft, p: Project | undefined): Read<TaskInput> {
  const { edit, projectId, milestoneId, status, priority, due, place, slot } = draft;
  const title = draft.title.trim();
  const block = p?.future.find((b) => keyOf(b) === place);
  // It started, or was deleted elsewhere
  const isGone = status !== "done" && place !== "none" && place !== "same" && place !== "new" && !block;
  const seen = edit && { updatedAt: edit.updatedAt, block: edit.block && slotOf(edit.block) };
  return {
    problem: !title ? "Wpisz nazwę zadania" : !p ? "Wybierz projekt" : isGone ? "Wybierz blok" : "",
    input: {
      id: edit?.id ?? null,
      projectId,
      task: { title, milestoneId, status, priority, due, note: draft.note.trim() },
      seen,
      // A finished task shows no blocks to choose from
      place: status === "done" ? { kind: edit?.block ? "same" : "none" } : place === "new" && slot ? { kind: "new", slot } : place === "same" ? { kind: "same" } : block ? { kind: "pin", blockId: block.blockId, date: block.day } : { kind: "none" },
    },
  };
}
const slotOf = ({ date, startMin, endMin }: Slot): Slot => ({ date, startMin, endMin });

export type BlockDraft = Slot & { edit: BlockItem | null; projectId: string; taskIds: string[] };
const NEW_BLOCK = { startMin: 1080, endMin: 1200 };
export const newBlock = (p: Project, today: IsoDate, slot: Slot | null = null, daysAhead = 1): BlockDraft => {
  const day = addDays(today, daysAhead);
  // Not after the due date
  const date = p.due && p.due > today && p.due < day ? p.due : day;
  return { edit: null, projectId: p.id, taskIds: [], date, ...NEW_BLOCK, ...slot };
};
export const blockDraft = (b: BlockItem, p: Project): BlockDraft => ({ edit: b, projectId: p.id, taskIds: tasksIn(b, p).flatMap(({ id, status }) => (status === "done" ? [] : [id])), ...slotOf(b) });

export function blockProblem({ edit, date, startMin, endMin }: BlockDraft, { today, nowMin }: ProjectsData): string {
  const isMoved = !edit || edit.date !== date || edit.startMin !== startMin;
  if (isMoved && (date < today || (date === today && startMin <= nowMin))) return "Ta godzina już minęła";
  if (endMin <= startMin) return "Koniec jest przed początkiem";
  if (endMin - startMin < 15) return "Blok musi trwać co najmniej 15 minut";
  return endMin > DAY_MIN ? "Blok kończy się po północy" : "";
}
export function blockClash({ edit, date, startMin, endMin }: BlockDraft, busy: BusySlot[], clock: ProjectsData["clock"]): string | null {
  const yesterday = addDays(date, -1);
  const isOwn = (b: BusySlot) => edit && b.day === edit.date && b.startMin === edit.startMin && b.endMin === edit.endMin && b.title === edit.title;
  const hits = busy.filter((b) => {
    // A block from the previous day may cross midnight
    const shift = b.day === date ? 0 : b.day === yesterday ? DAY_MIN : null;
    return shift !== null && !isOwn(b) && b.startMin < endMin + shift && b.endMin > startMin + shift;
  });
  if (hits.length === 0) return null;
  return `${hits.map((b) => `${capital(weekdayShortOf(weekdayOf(b.day)))} ${spanText(b.startMin, b.endMin - b.startMin, clock)} zajmuje „${b.title}”.`).join(" ")} Możesz zapisać mimo to.`;
}
// `taskIds`: null when the list stays
export function blockChange(draft: BlockDraft, p: Project): { patch: BlockPatch; taskIds: string[] | null } {
  const { edit, date, startMin, endMin, taskIds } = draft;
  if (!edit) return { patch: {}, taskIds: taskIds.length ? taskIds : null };
  const before = blockDraft(edit, p);
  return {
    patch: { ...(date !== edit.date && { date }), ...(startMin !== edit.startMin && { startMin }), ...(endMin - startMin !== edit.endMin - edit.startMin && { durationMin: endMin - startMin }) },
    taskIds: [...taskIds].sort().join() === [...before.taskIds].sort().join() ? null : taskIds,
  };
}
// What takes the change back
export const blockBefore = ({ date, startMin, endMin }: BlockItem, patch: BlockPatch): BlockPatch => ({ ...("date" in patch && { date }), ...("startMin" in patch && { startMin }), ...("durationMin" in patch && { durationMin: endMin - startMin }) });

export type LeaveTo = "done" | "hold" | "plan" | "delete";
export type LeaveDraft = { project: Project; to: LeaveTo; closeOpen: boolean; removeCalendar: boolean };
export const changeOf = ({ to, closeOpen, removeCalendar }: Pick<LeaveDraft, "to" | "closeOpen" | "removeCalendar">): ProjectChange => (to === "delete" ? { kind: "delete", leave: { closeOpen, removeCalendar } } : { kind: "status", to, leave: { closeOpen, removeCalendar } });
// Blocks go away also without a question
export function leftText({ project, to, removeCalendar }: LeaveDraft): string {
  const isKept = project.status === "hold" && to === "plan";
  const own = project.future.filter((b) => b.origin === "project" && !b.foreign).length;
  const removed = isKept ? 0 : own + (removeCalendar ? project.future.filter((b) => b.origin === "calendar" || b.foreign).length : 0);
  const name = { done: "Oddany", hold: "Wstrzymany", plan: "Planowany", delete: "Usunięto projekt" }[to];
  return `${name}: ${project.title}${removed ? `, usunięto ${blocksText(removed)}` : ""}`;
}

export function leaveText({ project: p, to }: Pick<LeaveDraft, "project" | "to">, today: IsoDate) {
  const question = leaveQuestion(p, to);
  const { open, done, total } = stateOf(p, today);
  const { own = 0, series = false, calendar = 0 } = question ?? {};
  const back = !series ? "" : to === "hold" ? " Stałe godziny wrócą po wznowieniu." : to === "plan" ? " Stałe godziny wrócą, gdy zaczniesz projekt." : "";
  return {
    title: { done: `Zakończyć „${p.title}”?`, hold: `Wstrzymać „${p.title}”?`, plan: `Przenieść „${p.title}” do planowanych?`, delete: `Usunąć „${p.title}”?` }[to],
    subtitle: to === "done" ? (open ? `Zostało: ${tasksText(open)} z ${total}.` : "Wszystkie zadania są zrobione.") : to === "delete" ? "Projekt zniknie razem z zadaniami i kamieniami." : "Zadania zostają, a kondycja przestaje się liczyć.",
    button: { done: "Zakończ projekt", hold: "Wstrzymaj projekt", plan: "Przenieś projekt", delete: "Usuń projekt" }[to],
    asksTasks: to === "done" && open > 0,
    tasks: { keep: `postęp zostaje ${done} z ${total}`, close: `postęp ${total} z ${total}, z dzisiejszą datą` },
    calendar,
    keepCalendar: to === "delete" ? "jako bloki bez projektu" : "nadal przypięte do projektu",
    note: own ? `${plPlural(own, "Zniknie", "Znikną", "Zniknie").replace(/^\d+ /, "")} też ${blocksText(own)} z tego projektu${series ? " i stałe godziny" : ""}.${back}` : series ? `Znikną też stałe godziny.${back}` : "",
  };
}
export const dueLimits = ({ start, edit }: Pick<ProjectDraft, "start" | "edit">, today: IsoDate) => ({ from: start && start > today ? start : today, to: addDays(today, MAX_DUE_DAYS), saved: edit?.due ?? null });

export type AreaDraft = { edit: Area | null; name: string };
const RESERVED = ["wszystkie", "kazdy obszar"];
export function areaProblem({ edit, name }: AreaDraft, areas: Area[]): string {
  const folded = foldText(name.trim());
  if (!folded) return "Wpisz nazwę obszaru";
  return RESERVED.includes(folded) || areas.some((area) => area.id !== edit?.id && foldText(area.name) === folded) ? "Taki obszar już jest" : "";
}

// The server adds no tasks to the blocks of the others
export const takesTasks = (status: ProjectStatus) => status === "wip" || status === "plan";
export const canPlanBlock = (status: ProjectStatus) => status === "wip";
export const milestoneText = ({ to }: MilestoneRow, today: IsoDate) => `do ${dateText(to, today)}`;
