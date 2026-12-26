import { formatDatePl, type IsoDate } from "@/components/controls/calendar-math";
import { addDays, viewRange, weekdayOf } from "@/features/calendar/view-range";
import { SAVE_ERROR } from "@/features/pages/messages";
import { plPlural } from "@/features/sport/model";
import { formatClockTime } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import { firstSeriesDay, seriesLabel, seriesLength, seriesValid } from "./blocks-model";
import { dm, milestoneLabel, PROJECT_STATUS, type BlockItem, type Project, type ProjectsData, type ProjectStatus, type SeriesPlan, type Task } from "./model";
import { BAD_REPO, BAD_TIME, repoOk } from "./schemas";
import type { TaskInput } from "./task-actions";

type Row<T extends "projects" | "project_tasks"> = Omit<Database["public"]["Tables"][T]["Update"], "id" | "user_id">;
export type BlockOp =
  | { op: "end"; now: string; origins: BlockItem["origin"][]; keep_foreign: boolean; after?: IsoDate | null }
  | {
      op: "series";
      start_local: string;
      duration_min: number;
      days: number[];
      until: IsoDate | null;
      timezone: string;
      skip: IsoDate[];
      // the old series ended in the same save: the new one takes over its tasks and settings
      from: string | null;
    }
  | { op: "until"; block: string; until: IsoDate | null }
  | { op: "add"; task_id: string | null; start_local: string; duration_min: number; timezone: string }
  | { op: "move"; block: string; start_local: string; duration_min: number }
  | { op: "delete"; block: string }
  | { op: "detach"; task_row: string };
// The shape of p_change from the migration `20261223100000_projekty.sql`
export type SaveChange = {
  project?: Row<"projects">;
  milestones?: { id: string | null; name: string; start_on: IsoDate; end_on: IsoDate; position: number }[];
  tasks?: (Row<"project_tasks"> & { id: string | null })[];
  delete_tasks?: string[];
  close_open?: true;
  blocks?: BlockOp[];
  log?: string[];
};

// closeOpen: open tasks become done today, only when finishing; removeCalendar: also delete those pinned in the
// calendar
export type LeaveChoice = { closeOpen: boolean; removeCalendar: boolean };
export type ProjectInput = Pick<Project, "title" | "areaId" | "status" | "start" | "due" | "repo" | "description" | "planHours"> & {
  series: SeriesPlan | null;
  milestones: { id: string | null; name: string; from: IsoDate; to: IsoDate }[];
};
export type ProjectChange =
  | { kind: "status"; to: ProjectStatus; leave?: LeaveChoice }
  | { kind: "edit"; values: ProjectInput; leave?: LeaveChoice }
  | { kind: "delete"; leave?: LeaveChoice };
// The log when nothing in it says what has changed
export const NOTHING_NAMED = "zapisano dane projektu";
export type ChangeTime = Pick<ProjectsData, "today" | "nowMin" | "timezone" | "weekStart">;

const localTime = (date: IsoDate, min: number) => `${date}T${formatClockTime(Math.floor(min / 60), min % 60, "24")}`;
const inOrder = (days: number[]) => [...days].sort((a, b) => a - b);
const toPlan = (s: SeriesPlan | null) => s && { days: inOrder(s.days), startMin: s.startMin };
const columns = (v: ProjectInput) => ({
  title: v.title,
  area_id: v.areaId,
  start_on: v.start,
  due_on: v.due,
  repo: v.repo,
  description: v.description,
  plan_hours: v.planHours,
});
const milestoneRows = (v: ProjectInput) => v.milestones.map((m, position) => ({ id: m.id, name: m.name, start_on: m.from, end_on: m.to, position }));

// Whether a status change frees future blocks. A planned project may have them, one on hold or finished has only those
// left behind.
const releasesBlocks = (p: Project, to: ProjectStatus | "delete") =>
  to === "delete" || (to !== p.status && (to === "done" || p.status === "wip" || (p.status === "plan" && to === "hold")));

const endBlocks = (t: ChangeTime, origins: BlockItem["origin"][], keep_foreign: boolean): BlockOp => ({ op: "end", now: localTime(t.today, t.nowMin), origins, keep_foreign });
const leaveBlocks = (t: ChangeTime, leave: LeaveChoice | undefined) =>
  leave?.removeCalendar ? endBlocks(t, ["series", "project", "calendar"], false) : endBlocks(t, ["series", "project"], true);

// null when there is no room for it any more
function newSeries(s: SeriesPlan, v: Pick<Project, "start" | "due" | "planHours">, skip: IsoDate[], from: string | null, t: ChangeTime) {
  let day = firstSeriesDay(s, v.start, t.today, t.nowMin);
  while (skip.includes(day)) day = firstSeriesDay(s, addDays(day, 1), t.today, t.nowMin);
  if (v.due !== null && v.due < day) return null;
  return {
    op: "series" as const,
    start_local: localTime(day, s.startMin),
    duration_min: seriesLength(v.planHours, s.days.length),
    days: inOrder(s.days),
    until: v.due,
    timezone: t.timezone,
    skip,
    from,
  };
}

// What to ask about before leaving: open tasks (only when finishing) and future calendar blocks, also those with a
// foreign task. own and series disappear without a question. null = no dialog.
export function leaveQuestion(p: Project, to: "done" | "hold" | "plan" | "delete"): { open: number; calendar: number; own: number; series: boolean } | null {
  if (!releasesBlocks(p, to)) return null;
  const open = to === "done" ? p.tasks.filter((t) => t.status !== "done").length : 0;
  const calendar = p.future.filter((b) => b.origin === "calendar" || b.foreign).length;
  if (open === 0 && calendar === 0) return null;
  return { open, calendar, own: p.future.filter((b) => b.origin === "project" && !b.foreign).length, series: p.series !== null && !p.series.ended };
}

// lostTasks: tasks from outside the project that will be lost; notice: there is no room for the series before the due
// date
export function projectChange(p: Project, ch: ProjectChange, t: ChangeTime): { change: SaveChange; lostTasks: number; notice: "due-passed" | null } {
  // Postgres turns "now" into the moment of the save
  if (ch.kind === "delete") return { change: { project: { deleted_at: "now" }, blocks: [leaveBlocks(t, ch.leave)] }, lostTasks: 0, notice: null };

  const v = ch.kind === "edit" ? ch.values : null;
  const to = ch.kind === "edit" ? ch.values.status : ch.to;
  if (!v && to === p.status) return { change: {}, lostTasks: 0, notice: null };

  const starting = to === "wip" && p.status !== "wip";
  const finishing = to === "done" && p.status !== "done";
  // For "W toku" what counts is what is in the calendar; a restored project does not recreate blocks
  const oldSeries = p.status === "wip" ? p.series : p.status === "done" ? null : p.plan;
  const series = v ? v.series : oldSeries;
  const { due, planHours } = v ?? p;
  const start = !v && starting && p.start !== null && p.start > t.today ? t.today : (v ?? p).start;

  const blocks: BlockOp[] = [];
  let lostTasks = 0;
  let notice: "due-passed" | null = null;
  const liveSeries = p.series?.ended ? null : p.series;
  if (releasesBlocks(p, to)) {
    blocks.push(leaveBlocks(t, ch.leave));
  } else if (to === "wip") {
    // The length is compared with the plan, not the calendar: there it may have been changed by hand
    const unchanged =
      p.series !== null &&
      series !== null &&
      seriesLabel(p.series) === seriesLabel(series) &&
      seriesLength(p.planHours, p.series.days.length) === seriesLength(planHours, series.days.length);
    const longer = p.due !== null && (due === null || due > p.due);
    // `until` alone would add blocks in the past to a finished series, so a later due date creates a new one
    if (unchanged && !(p.series?.ended && longer)) {
      if (liveSeries && due !== p.due && (liveSeries.until === p.due || (due !== null && (liveSeries.until === null || liveSeries.until > due)))) {
        blocks.push({ op: "until", block: liveSeries.blockId, until: due });
        for (const d of p.seriesDays) if (d.blockId === liveSeries.blockId && !d.settled && due !== null && d.day > due) lostTasks += d.foreign;
        // The whole series lies after the new due date, so the save will delete it
        if (due !== null && due < liveSeries.firstDay && !p.seriesDays.some((d) => d.blockId === liveSeries.blockId && d.settled)) notice = "due-passed";
      }
    } else {
      // Switching off leaves occurrences with foreign tasks, a replacement moves the tasks to the new series
      if (liveSeries) blocks.push(endBlocks(t, ["series"], series === null));
      if (series) {
        const keptDays = p.seriesDays.filter((d) => !liveSeries || d.settled);
        const skip = [...new Set(keptDays.flatMap((d) => [d.day, d.date]))].sort();
        const created = newSeries(series, { start, due, planHours }, skip, liveSeries?.blockId ?? null, t);
        if (created) blocks.push(created);
        else notice = "due-passed";
        for (const d of p.seriesDays) {
          const carriedOver =
            created &&
            d.blockId === created.from &&
            created.days.includes(weekdayOf(d.day)) &&
            d.day >= created.start_local.slice(0, 10) &&
            (due === null || d.day <= due) &&
            !skip.includes(d.day);
          if (liveSeries && !d.settled && !carriedOver) lostTasks += d.foreign;
        }
      }
    }
  }

  // For "W toku" a remembered plan means "switched on", also when there was no room before the due date. Saving other
  // fields does not switch off a series deleted in the calendar.
  const planChanged = (starting || series !== null || p.series !== null) && (series && seriesLabel(series)) !== (p.plan && seriesLabel(p.plan));

  const log: string[] = [];
  if (due !== p.due) log.push(`termin projektu → ${due ? dm(due) : "brak"}`);
  if (start !== p.start) log.push(`start projektu → ${start ? dm(start) : "brak"}`);
  if (v && v.title !== p.title) log.push(`nazwa → ${v.title}`);
  if (to !== p.status && !finishing) log.push(`stan → ${PROJECT_STATUS[to].toLowerCase()}`);
  if (planHours !== p.planHours) log.push(`plan czasu → ${planHours} h/tydz.`);
  if (!notice && to !== "done" && (series && seriesLabel(series)) !== (oldSeries && seriesLabel(oldSeries))) log.push(series ? `stałe bloki → ${seriesLabel(series)}` : "stałe bloki wyłączone");
  if (v) {
    const savedMilestones = new Map(p.milestones.map((m) => [m.id as string | null, m]));
    log.push(...v.milestones.filter((m) => !savedMilestones.has(m.id)).map((m) => `nowy kamień: ${m.name}`));
    log.push(...p.milestones.filter((o) => !v.milestones.some((m) => m.id === o.id)).map((o) => `usunięto kamień: ${o.name}`));
    for (const m of v.milestones) {
      const o = savedMilestones.get(m.id);
      if (o && (o.from !== m.from || o.to !== m.to)) log.push(`kamień ${milestoneLabel(m, v.milestones)} → ${dm(m.from)}–${dm(m.to)}`);
    }
  }
  const close = finishing && ch.leave?.closeOpen === true;
  if (finishing) {
    const total = p.tasks.length;
    const skipped = close ? 0 : p.tasks.filter((x) => x.status !== "done").length;
    log.push(`projekt zakończony${total > 0 ? ` · ${total - skipped}/${total}` : ""}${skipped > 0 ? ` · pominięto ${skipped}` : ""}`);
  }
  if (log.length === 0) log.push(NOTHING_NAMED);

  const week = viewRange("tydzien", t.today, t.weekStart).from;
  return {
    change: {
      project: {
        ...(v && columns(v)),
        ...(start !== p.start && { start_on: start }),
        ...(planHours !== p.planHours && { plan_history: [...p.planHistory.filter((x) => x.from < week), { from: week, h: planHours }] }),
        ...(to !== p.status && { status: to, finished_on: finishing ? t.today : null }),
        ...(starting && { resumed_on: t.today }),
        ...((to !== "wip" || planChanged) && { block_plan: to === "done" ? null : toPlan(series) }),
      },
      ...(v && { milestones: milestoneRows(v) }),
      ...(close && { close_open: true as const }),
      blocks,
      log,
    },
    lostTasks,
    notice,
  };
}

export function newProjectChange(i: ProjectInput, t: ChangeTime): { change: SaveChange; notice: "due-passed" | null } {
  const withSeries = i.status === "wip" && i.series !== null;
  const series = withSeries ? newSeries(i.series!, i, [], null, t) : null;
  return {
    change: {
      project: {
        ...columns(i),
        status: i.status,
        plan_history: [{ from: viewRange("tydzien", t.today, t.weekStart).from, h: i.planHours }],
        ...(i.status === "wip" && { resumed_on: t.today }),
        ...(i.status === "done" ? { finished_on: t.today } : { block_plan: toPlan(i.series) }),
      },
      milestones: milestoneRows(i),
      blocks: series ? [series] : [],
    },
    notice: withSeries && !series ? "due-passed" : null,
  };
}

// In "Dodaj projekt" a milestone has only an end: it starts the day after the previous one, the first on the start day
export function milestoneStarts(ends: { name: string; to: IsoDate }[], start: IsoDate | null): { name: string; from: IsoDate; to: IsoDate }[] {
  return ends.map((m, i) => {
    const from = i > 0 ? addDays(ends[i - 1].to, 1) : (start ?? m.to);
    return { name: m.name, from: from > m.to ? m.to : from, to: m.to };
  });
}

// Shared by adding and editing. `p` (when editing) allows keeping what is already saved: a long name, a past due date,
// an imported repo, a series moved in the calendar.
export function projectError(i: ProjectInput, p: Project | null, today: IsoDate): string | null {
  if (i.title.length > 120 && i.title !== p?.title) return "Nazwa projektu może mieć maksymalnie 120 znaków.";
  if (i.start !== null && i.due !== null && i.due < i.start) return "Termin nie może być przed startem.";
  if (i.due !== null && i.due !== p?.due && i.due < today) return `Termin nie może być w przeszłości (dziś ${formatDatePl(today)}).`;
  if (i.repo !== "" && i.repo !== p?.repo) {
    if (i.repo.length > 500) return "Repozytorium może mieć maksymalnie 500 znaków.";
    if (p) {
      if (/\s/.test(i.repo)) return "Bez spacji, np. blog-gotowanie.";
    } else if (!repoOk(i.repo)) {
      return BAD_REPO;
    }
  }

  if (!p) {
    if (i.milestones.some((m) => m.name === "")) return "Każdy kamień z datą potrzebuje nazwy.";
    if (i.milestones.some((m) => m.from > m.to || (i.start !== null && m.from < i.start) || (i.due !== null && m.to > i.due)))
      return "Kamienie muszą mieścić się między startem a terminem.";
  } else {
    for (const [index, m] of i.milestones.entries()) {
      if (m.name === "") return `Kamień ${index + 1}: wpisz nazwę.`;
      if (m.to < m.from) return `Kamień ${index + 1}: „do” jest przed „od”.`;
      if (i.start !== null && m.from < i.start) return `Kamień ${index + 1}: zaczyna się przed startem projektu.`;
    }
    for (const m of p.milestones) {
      const n = p.tasks.filter((task) => task.milestoneId === m.id).length;
      if (n > 0 && !i.milestones.some((x) => x.id === m.id)) return `Kamień „${m.name}” ma ${plPlural(n, "zadanie", "zadania", "zadań")}. Przenieś je do innego kamienia, zanim go usuniesz.`;
    }
  }
  // The database would silently skip a milestone of another project
  if (i.milestones.some((m) => m.id !== null && !p?.milestones.some((x) => x.id === m.id))) return SAVE_ERROR;

  const seriesMinutes = (s: SeriesPlan, h: number) => seriesLength(h, s.days.length);
  const unchanged = (s: SeriesPlan | null | undefined) =>
    p && s && i.series && seriesLabel(s) === seriesLabel(i.series) && seriesMinutes(s, p.planHours) === seriesMinutes(i.series, i.planHours);
  if (i.series && !unchanged(p?.series) && !unchanged(p?.plan) && !seriesValid(i.series, i.planHours).time) return BAD_TIME;
  return null;
}

// What the schema does not know: a milestone of this project, the start and "now". `task`: the task before the change,
// its due date may stay.
export function taskError(i: Omit<TaskInput, "block">, newBlock: TaskInput["block"], p: Pick<Project, "start" | "milestones">, data: Pick<ProjectsData, "today" | "nowMin">, task: Task | null): string | null {
  if (i.milestoneId !== null && !p.milestones.some((m) => m.id === i.milestoneId)) return "Nie znaleziono kamienia. Odśwież stronę.";
  if (i.due !== null && i.due !== task?.due && p.start !== null && i.due < p.start) return `Termin zadania nie może być przed startem projektu (${formatDatePl(p.start)}).`;
  if (newBlock && (newBlock.date < data.today || (newBlock.date === data.today && newBlock.startMin <= data.nowMin)))
    return `Blok w przeszłości: teraz jest ${dm(data.today)}, ${localTime(data.today, data.nowMin).slice(11)}.`;
  return null;
}
