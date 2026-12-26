import { formatDatePl, MONTHS, type IsoDate } from "@/components/controls/calendar-math";
import { addDays, viewRange, weekdayOf } from "@/features/calendar/view-range";
import { plPlural } from "@/features/sport/model";
import { APP_NAME } from "@/lib/brand";
import { formatClockTime } from "@/lib/time/timezones";

export type ProjectStatus = "plan" | "wip" | "hold" | "done";
export type TaskStatus = "todo" | "doing" | "done";
export type Priority = "hi" | "mid" | "lo";
export const PROJECT_STATUS: Record<ProjectStatus, string> = { plan: "Planowany", wip: "W toku", hold: "Wstrzymany", done: "Zrobiony" };

export type Area = { id: string; name: string };
export type Milestone = { id: string; name: string; from: IsoDate; to: IsoDate };
// own: a one-off block added from the project with only this task; the task dialog may change or delete it
export type TaskBlock = { blockId: string; rowId: string; date: IsoDate; startMin: number; endMin: number; own: boolean };
export type Task = {
  id: string;
  title: string;
  milestoneId: string | null;
  status: TaskStatus;
  priority: Priority;
  due: IsoDate | null;
  doneOn: IsoDate | null;
  note: string;
  updatedAt: string;
  // the nearest future occurrence that has this task on its list
  block: TaskBlock | null;
  future: TaskBlock[];
};
// foreign: the occurrence's list has a task from outside the project
export type BlockItem = {
  blockId: string;
  // the ORIGINAL date of the occurrence, also after a move
  day: IsoDate;
  title: string;
  taskTitle: string | null;
  date: IsoDate;
  startMin: number;
  endMin: number;
  origin: "series" | "project" | "calendar";
  foreign: boolean;
};
// days: 1 = Monday … 7 = Sunday
export type SeriesPlan = { days: number[]; startMin: number };
// day: the day in the series, date: the day the occurrence really falls on (different after a move). settled: has a
// decision or has already started, so it stays with every change; foreign: the number of tasks from outside the project
export type SeriesDay = { blockId: string; day: IsoDate; date: IsoDate; settled: boolean; foreign: number };
export type Project = {
  id: string;
  title: string;
  areaId: string;
  status: ProjectStatus;
  start: IsoDate | null;
  due: IsoDate | null;
  // empty for "Zrobiony" = imported from the old table
  finishedOn: IsoDate | null;
  // the last time the project entered "W toku"
  resumedOn: IsoDate | null;
  repo: string;
  description: string;
  planHours: number;
  // ascending: which plan applied from when
  planHistory: { from: IsoDate; h: number }[];
  // a series from the calendar, only for "wip"; ended: it reached the project due date and has no future occurrences
  series: (SeriesPlan & { blockId: string; durationMin: number; until: IsoDate | null; ended: boolean; firstDay: IsoDate }) | null;
  // the remembered series; for "wip" a non-empty one means "switched on"
  plan: SeriesPlan | null;
  color: number;
  updatedAt: string;
  milestones: Milestone[];
  tasks: Task[];
  future: BlockItem[];
  // occurrences of all `series` blocks, also old ones, with day or date from today on and without a day limit: only
  // settled, started or with a task from outside the project
  seriesDays: SeriesDay[];
  doneWeek: { key: string; title: string; date: IsoDate; startMin: number; endMin: number }[];
  // 6 weeks ascending, in minutes; the last one is the current week
  weeks: { from: IsoDate; done: number }[];
  // empty in the portfolio
  log: { day: IsoDate; text: string }[];
  logCount: number;
};
export type ProjectsData = {
  today: IsoDate;
  nowMin: number;
  timezone: string;
  clock: "24" | "12";
  weekStart: "mon" | "sun";
  areas: Area[];
  projects: Project[];
  lastAreaId: string | null;
};

export const PROJECT_COLORS = [
  { col: "#3f7350", tint: "#d5e4d9" },
  { col: "#2643a8", tint: "#d9e0f7" },
  { col: "#a16207", tint: "#f1e2c4" },
  { col: "#0e7490", tint: "#cfe4ea" },
  { col: "#5b3b8c", tint: "#e2daf0" },
  { col: "#be185d", tint: "#f6d9e6" },
];
// index: 1 = Monday … 7 = Sunday
export const DAYS = ["", "pn.", "wt.", "śr.", "czw.", "pt.", "sob.", "nd."];

export const daysBetween = (from: IsoDate, to: IsoDate) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const later = (a: IsoDate | null, b: IsoDate | null) => ((a ?? "") > (b ?? "") ? a : b);
export const dm = (d: IsoDate) => formatDatePl(d).slice(0, 5);
const daysText = (n: number) => plPlural(n, "dzień", "dni", "dni");
const tasksText = (n: number) => plPlural(n, "zadanie", "zadania", "zadań");
const leftText = (n: number) => `${plPlural(n, "zostało", "zostały", "zostało").split(" ")[1]} ${n}`;
export const decimal = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
export const relDays = (n: number) => (n === 0 ? "dziś" : n === 1 ? "jutro" : n < 0 ? `${daysText(-n)} po terminie` : `za ${daysText(n)}`);
const byDue = (a: { due: IsoDate | null }, b: { due: IsoDate | null }) => (a.due ?? "9999").localeCompare(b.due ?? "9999");

export type Condition = {
  key: "late" | "risk" | "ok" | "new" | "all" | "done" | "none";
  label: string;
  pace: number;
  closed: number;
  span: number;
  // the start of counting: the later of the start day and entering "W toku"
  from: IsoDate | null;
  open: number;
  done: number;
  total: number;
  forecast: IsoDate | null;
  slack: number | null;
  // when the pace gets its verdict; only for "Za wcześnie"
  evalOn: IsoDate | null;
};

export const windowStart = (c: Pick<Condition, "from" | "span">, today: IsoDate): IsoDate => later(c.from, addDays(today, -c.span))!;

export function condition(p: Project, today: IsoDate): Condition {
  const total = p.tasks.length;
  const done = p.tasks.filter((t) => t.status === "done").length;
  const open = total - done;
  const from = later(p.start, p.resumedOn);
  const age = from ? Math.max(0, daysBetween(from, today)) : 14;
  const span = Math.max(1, Math.min(14, age));
  const windowFrom = windowStart({ from, span }, today);
  const closed = p.tasks.filter((t) => t.doneOn !== null && t.doneOn >= windowFrom).length;
  const pace = (closed * 7) / span;
  const base = { pace, closed, span, from, open, done, total, forecast: null, slack: null, evalOn: null };

  if (p.status === "done") return { ...base, key: "done", label: open > 0 ? `Oddany · ${done}/${total}` : "Oddany" };
  if (p.status !== "wip" || !p.due || total === 0) return { ...base, key: "none", label: "—" };
  if (open === 0) return { ...base, key: "all", label: "Gotowy" };
  const late = today > p.due;
  if (from && age < 7 && !late) return { ...base, key: "new", label: "Za wcześnie", evalOn: addDays(from, 7) };

  const forecast = pace > 0 ? addDays(today, Math.round((open / pace) * 7)) : null;
  const slack = forecast ? daysBetween(forecast, p.due) : null;
  const verdict = late
    ? { key: "late" as const, label: "Po terminie" }
    : slack !== null && slack >= 3
      ? { key: "ok" as const, label: "Na czas" }
      : { key: "risk" as const, label: "Zagrożony" };
  return { ...base, ...verdict, forecast, slack };
}

export function conditionTip(c: Condition, p: Project, today: IsoDate): string {
  if (c.key === "done") {
    const when = p.finishedOn ? ` ${dm(p.finishedOn)}` : "";
    return `Oddany${when}${c.total ? ` · ${c.done}/${c.total} zadań zamkniętych` : ""}${c.open ? `, pominięte: ${c.open}` : ""}.`;
  }
  if (p.status === "hold") return "Wstrzymany — kondycji nie liczymy, bloki w Kalendarzu są zwolnione.";
  if (p.status === "plan") {
    if (!p.start) return "Planowany, bez dat — dodaj start i termin.";
    // the start day does not start the project by itself
    return `Planowany — kondycję policzymy ${p.start > today ? `od startu ${dm(p.start)}` : "po „Zacznij teraz”"}.`;
  }
  if (!p.due) return `Bez terminu — dodaj termin, żeby ${APP_NAME} policzył kondycję.`;
  if (c.total === 0) return "Brak zadań — dodaj je na stronie projektu, żeby policzyć tempo.";
  if (c.key === "all") return "Wszystkie zadania zrobione. Zakończ projekt z menu albo dopisz kolejne.";
  if (c.key === "new") {
    // A new project started today has both days equal, and that is still a start
    return `Za mało dni, żeby ocenić tempo. Kondycję policzymy ${dm(c.evalOn!)}, 7 dni po ${c.from === p.start ? "starcie" : "wznowieniu"}. Zostało ${c.open} · termin ${dm(p.due)}.`;
  }
  const slackText = c.slack === null ? "bez prognozy" : c.slack >= 0 ? `zapas ${daysText(c.slack)}` : `brakuje ${daysText(-c.slack)}`;
  return `Tempo z ostatnich ${daysText(c.span)}: ${decimal(c.pace)} zad./tydz. · zostało ${c.open} · prognoza ${
    c.forecast ? dm(c.forecast) : "brak (tempo 0)"
  } · termin ${dm(p.due)} · ${slackText}`;
}

// Done this week out of (done + open ones due by the end of the week, together with overdue ones)
export function weekTasks(p: Project, today: IsoDate, weekStart: "mon" | "sun"): { done: number; planned: number } {
  const { from, to } = viewRange("tydzien", today, weekStart);
  const done = p.tasks.filter((t) => t.doneOn !== null && t.doneOn >= from && t.doneOn <= to).length;
  return { done, planned: done + p.tasks.filter((t) => t.status !== "done" && t.due !== null && t.due <= to).length };
}

export function currentMilestone(p: Project, today: IsoDate): Milestone | null {
  return (
    p.milestones.find((m) => {
      const tasks = p.tasks.filter((t) => t.milestoneId === m.id);
      return tasks.length > 0 ? tasks.some((t) => t.status !== "done") : m.to >= today;
    }) ?? null
  );
}

export function milestoneState(
  p: Project,
  m: Milestone,
  today: IsoDate,
): { done: number; total: number; label: "zrobiony" | "niepełny" | "po terminie" | "w toku" | "zaczęty" | "planowany" } {
  const tasks = p.tasks.filter((t) => t.milestoneId === m.id);
  const total = tasks.length;
  const done = tasks.filter((t) => t.status === "done").length;
  const label =
    total > 0 && done === total
      ? "zrobiony"
      : p.status === "done"
        ? "niepełny"
        : today > m.to
          ? "po terminie"
          : today >= m.from
            ? "w toku"
            : total > 0 && done / total >= 0.5
              ? "zaczęty"
              : "planowany";
  return { done, total, label };
}

const milestoneShort = (m: Pick<Milestone, "name">) => m.name.trim().split(/\s+/)[0];
// Where milestones have to be told apart: "Etap 1" and "Etap 2" stay whole
export const milestoneLabel = <T extends { id: string | null; name: string }>(m: T, all: T[]) => (all.some((x) => x.id !== m.id && milestoneShort(x) === milestoneShort(m)) ? m.name : milestoneShort(m));

export function planFor(p: Project, weekFrom: IsoDate): number | null {
  const plan = p.planHistory.filter((x) => x.from <= weekFrom).at(-1);
  return plan ? plan.h * 60 : null;
}

export function deadlines(d: ProjectsData): { date: IsoDate; title: string; sub: string; days: number; projectId: string }[] {
  const active = d.projects.filter((p) => p.status === "wip");
  const blockText = (b: TaskBlock) => {
    const day = daysBetween(d.today, b.date) <= 1 ? relDays(daysBetween(d.today, b.date)) : `${DAYS[weekdayOf(b.date)]} ${dm(b.date)}`;
    return ` · blok ${day} ${formatClockTime(Math.floor(b.startMin / 60), b.startMin % 60, d.clock).replace(/^0/, "")}`;
  };
  return [
    ...active.map((p) => {
      const open = p.tasks.filter((t) => t.status !== "done").length;
      const status = open > 0 ? `${leftText(open)} ${tasksText(open).split(" ")[1]}` : p.tasks.length > 0 ? "wszystko zamknięte" : "bez zadań";
      return { date: p.due, title: p.title, sub: `termin projektu · ${status}`, projectId: p.id };
    }),
    ...active.flatMap((p) =>
      p.tasks
        .filter((t) => t.status !== "done")
        .map((t) => ({ date: t.due, title: t.title, sub: `zadanie · ${p.title}${t.block ? blockText(t.block) : ""}`, projectId: p.id })),
    ),
    ...active.flatMap((p) =>
      p.milestones
        // a milestone ending together with the project would repeat its due date
        .filter((m) => m.to !== p.due)
        .map((m) => ({ m, s: milestoneState(p, m, d.today) }))
        .filter(({ s }) => s.label !== "zrobiony")
        .map(({ m, s }) => ({ date: m.to, title: m.name, sub: `kamień · ${p.title}${s.total ? ` · ${s.done}/${s.total}` : ""}`, projectId: p.id })),
    ),
  ]
    .flatMap((x) => (x.date !== null && x.date >= d.today ? [{ ...x, date: x.date, days: daysBetween(d.today, x.date) }] : []))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 5);
}

// From the start of day `from` to the end of day `to`
export type Axis = { from: IsoDate; to: IsoDate };
// The place on the axis in %, clamped to its ends; shift: part of a day (0.5 = noon, 1 = end of the day)
export const axisPct = (a: Axis, date: IsoDate, shift = 0): number =>
  Math.max(0, Math.min(100, ((daysBetween(a.from, date) + shift) / (daysBetween(a.from, a.to) + 1)) * 100));

const firstOfMonth = (date: IsoDate, months: number): IsoDate => {
  const [year, month] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 10);
};
export const timelineAxis = (today: IsoDate): Axis => ({ from: firstOfMonth(today, 0), to: addDays(firstOfMonth(today, 4), -1) });
export const timelineMonths = (today: IsoDate): { label: string; left: number }[] =>
  [0, 1, 2, 3].map((i) => {
    const day = firstOfMonth(today, i);
    const [year, month] = day.split("-").map(Number);
    return { label: MONTHS[month - 1].slice(0, 3) + (month === 1 ? ` ${year}` : ""), left: axisPct(timelineAxis(today), day) };
  });

// Up to the due date or the end of the last milestone, if that is later; null when all of it is before the start
export function projectAxis(p: Project): Axis | null {
  if (!p.start || !p.due) return null;
  const to = p.milestones.reduce((a, m) => (m.to > a ? m.to : a), p.due);
  return to >= p.start ? { from: p.start, to } : null;
}

export type TimelineRow = {
  project: Project;
  condition: Condition;
  bar: { left: number; width: number; cutStart: boolean; cutEnd: boolean } | null;
  // why there is no bar; empty when there is one
  none: string;
  fill: number;
  milestones: { id: string; left: number; current: boolean }[];
  forecast: number | null;
  // from the due date to the forecast, when that is later
  over: { left: number; width: number } | null;
  tip: string;
};

export function timeline(d: ProjectsData, areaId: string | null): TimelineRow[] {
  const axis = timelineAxis(d.today);
  return d.projects
    .filter((p) => (p.status === "wip" || p.status === "plan") && (areaId === null || p.areaId === areaId))
    .sort((a, b) => Number(a.status === "plan") - Number(b.status === "plan") || byDue(a, b))
    .map((p) => {
      const c = condition(p, d.today);
      const fill = p.status === "plan" || c.total === 0 ? 0 : Math.round((c.done / c.total) * 100);
      if (!p.start || !p.due) {
        const none = p.status === "wip" && !p.due ? "bez terminu" : p.due ? "bez startu" : "bez dat · dodaj start i termin";
        return { project: p, condition: c, bar: null, none, fill, milestones: [], forecast: null, over: null, tip: "Brak dat — nie ma paska na osi." };
      }
      // The bar always has at least 1% and does not leave the axis
      const left = Math.min(99, axisPct(axis, p.start));
      const end = axisPct(axis, p.due, 1);
      const forecast = c.forecast ? axisPct(axis, c.forecast, 0.5) : null;
      const current = currentMilestone(p, d.today);
      const verdict = c.forecast
        ? ` · prognoza ${dm(c.forecast)} · ${c.label.toLowerCase()}`
        : c.key === "new"
          ? " · za wcześnie na ocenę"
          : p.status === "plan"
            ? " · planowany"
            : "";
      const milestonesText = p.milestones.length > 0 ? ` · kamienie: ${p.milestones.map((m) => dm(m.to)).join(", ")}` : "";
      return {
        project: p,
        condition: c,
        bar: { left, width: Math.max(1, end - left), cutStart: p.start < axis.from, cutEnd: p.due > axis.to },
        none: "",
        fill,
        milestones: p.milestones
          .filter((m) => m.to >= axis.from && m.to <= axis.to)
          .map((m) => ({ id: m.id, left: axisPct(axis, m.to, 0.5), current: m === current })),
        forecast,
        over: forecast !== null && c.forecast! > p.due ? { left: end, width: Math.max(0, forecast - end) } : null,
        tip: `${dm(p.start)} → ${dm(p.due)} · ${c.done}/${c.total} zadań${verdict}${milestonesText}`,
      };
    });
}

// How many tasks are left at the end of a day: the start, days on which the number changes, and today (in a finished
// project: the finish day)
export function burndown(p: Project, today: IsoDate): { actual: [IsoDate, number][]; forecastEnd: IsoDate | null } | null {
  if (!p.start || !p.due) return null;
  const end = p.finishedOn ?? today;
  const actual: [IsoDate, number][] = [];
  if (p.start <= end) {
    let remaining = p.tasks.length;
    actual.push([p.start, remaining]);
    for (const doneOn of p.tasks.flatMap((t) => t.doneOn ?? []).sort()) {
      if (doneOn > end) break;
      remaining -= 1;
      const last = actual[actual.length - 1];
      // several on one day and those done before the start are one point
      if (doneOn <= last[0]) last[1] = remaining;
      else actual.push([doneOn, remaining]);
    }
    if (actual[actual.length - 1][0] < end) actual.push([end, remaining]);
  }
  return { actual, forecastEnd: condition(p, today).forecast };
}

// Only areas with projects; from the fifth on the rest is under "Więcej", the selected one always on top
export function filterAreas(d: ProjectsData, selected: string | null): { top: Area[]; rest: Area[] } {
  const nonEmpty = d.areas.filter((a) => d.projects.some((p) => p.areaId === a.id));
  const top = nonEmpty.slice(0, 4);
  const selectedArea = nonEmpty.find((a) => a.id === selected);
  if (selectedArea && !top.includes(selectedArea)) top[3] = selectedArea;
  return { top, rest: nonEmpty.filter((a) => !top.includes(a)) };
}
