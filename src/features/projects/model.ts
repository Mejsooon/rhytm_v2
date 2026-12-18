import { formatDatePl, MONTHS, type IsoDate } from "@/components/controls/calendar-math";
import { addDays, viewRange, weekdayOf } from "@/features/calendar/view-range";
import { hm, weekLabel, type Readout } from "@/features/learn/model";
import { plPlural } from "@/features/sport/model";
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

const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);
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
  if (!p.due) return "Bez terminu — dodaj termin, żeby rhytm policzył kondycję.";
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

export function portfolioReadout(d: ProjectsData): Readout[] {
  const year = d.today.slice(0, 4);
  const active = d.projects.filter((p) => p.status === "wip").map((p) => ({ p, c: condition(p, d.today), t: weekTasks(p, d.today, d.weekStart) }));
  const count = (s: ProjectStatus) => d.projects.filter((p) => p.status === s).length;
  const withDue = active.filter((x) => x.p.due).sort((a, b) => byDue(a.p, b.p));
  const atRisk = withDue.filter((x) => x.c.key === "risk" || x.c.key === "late");
  const first = atRisk[0];
  const next = withDue.find((x) => x.p.due! >= d.today);
  const daysToDue = next ? daysBetween(d.today, next.p.due!) : 0;
  const doneCount = sum(active.map((x) => x.t.done));
  const plannedCount = sum(active.map((x) => x.t.planned));
  const worked = sum(active.map((x) => x.p.weeks.at(-1)?.done ?? 0));
  const plan = sum(active.map((x) => x.p.planHours)) * 60;
  const percent = plan ? Math.round((worked / plan) * 100) : 0;
  const finishedProjects = d.projects.filter((p) => p.status === "done" && p.finishedOn?.slice(0, 4) === year).sort((a, b) => b.finishedOn!.localeCompare(a.finishedOn!));
  const last = finishedProjects[0];

  return [
    {
      k: "W toku",
      v: String(active.length),
      u: `z ${d.projects.length}`,
      bar: null,
      d: `${active.filter((x) => x.c.key === "ok").length} na czas`,
      tone: null,
      sub: `${count("plan")} planowane · ${count("hold")} wstrz.`,
      rows: [
        { k: "Kondycja z", v: "tempa i dni do terminu" },
        { k: "Tempo z", v: "ostatnich 14 dni" },
      ],
      note: "Projekty w stanie W toku. Przez pierwszy tydzień po starcie albo wznowieniu kondycja to „Za wcześnie”.",
    },
    {
      k: "Zagrożone",
      v: String(atRisk.length),
      u: "",
      bar: null,
      d: first ? first.p.title : "wszystko na czas",
      dEnd: first && ` · ${first.c.forecast ? `prognoza ${dm(first.c.forecast)}` : "bez prognozy"}`,
      tone: first ? "dn" : "up",
      sub: first
        ? `termin ${dm(first.p.due!)} · ${
            first.c.slack === null ? "brak tempa" : first.c.slack < 0 ? `+${daysText(-first.c.slack)}` : `zapas ${daysText(first.c.slack)}`
          }`
        : "",
      rows: first ? [{ k: "Projekt", v: first.p.title }] : [],
      note: "Zagrożony: prognoza końca wypada później niż 3 dni przed terminem. Po terminie: termin minął, a zadania są otwarte.",
    },
    {
      k: "Najbliższy termin",
      v: next ? String(daysToDue) : "—",
      u: next ? daysText(daysToDue).split(" ")[1] : "",
      bar: null,
      d: next ? next.p.title : "brak terminów",
      dEnd: next && ` · ${dm(next.p.due!)}`,
      tone: null,
      sub: !next ? "" : next.c.total ? `${leftText(next.c.open)} · ${next.c.label.toLowerCase()}` : "bez zadań",
      rows: next
        ? [
            { k: "Projekt", v: next.p.title },
            { k: "Termin", v: formatDatePl(next.p.due!) },
            { k: "Kiedy", v: relDays(daysToDue) },
          ]
        : [],
      note: next ? "" : "Żaden projekt w toku nie ma terminu.",
    },
    {
      k: "Zadania w tygodniu",
      v: String(doneCount),
      u: `/ ${plannedCount}`,
      bar: null,
      d: `${plannedCount ? Math.round((doneCount / plannedCount) * 100) : 0}% planu tygodnia`,
      tone: null,
      sub: `zostało ${plannedCount - doneCount} do ${d.weekStart === "mon" ? "niedzieli" : "soboty"}`,
      rows: active.map((x) => ({ k: x.p.title, v: `${x.t.done}/${x.t.planned}` })),
      note: `Zamknięte od ${d.weekStart === "mon" ? "poniedziałku" : "niedzieli"} z zaplanowanych na tydzień.`,
    },
    {
      k: "Czas w tygodniu",
      v: hm(worked),
      u: `/ ${plan / 60} h`,
      bar: Math.min(100, percent),
      d: `${percent}% · zostało ${hm(Math.max(0, plan - worked))}`,
      tone: null,
      sub: "",
      rows: active.map((x) => ({ k: x.p.title, v: `${hm(x.p.weeks.at(-1)?.done ?? 0)}/${hm(x.p.planHours * 60)}` })),
      note: "Ze zrobionych bloków w Kalendarzu przypiętych do projektów.",
    },
    {
      k: `Oddane w ${year}`,
      v: String(finishedProjects.length),
      u: "",
      bar: null,
      d: last ? last.title : "jeszcze żaden",
      dEnd: last && ` · ${dm(last.finishedOn!)}`,
      tone: null,
      sub: last?.tasks.length ? `${last.tasks.filter((t) => t.status === "done").length}/${last.tasks.length} zadań` : "",
      rows: last ? [{ k: "Projekt", v: last.title }] : [],
      note: `Projekty oznaczone jako zrobione w ${year} roku.`,
    },
  ];
}

// The rows and the note of "Kondycja" are also the tooltip next to the milestone bar
export function projectReadout(p: Project, d: ProjectsData): Readout[] {
  const c = condition(p, d.today);
  const finished = c.key === "done" || c.key === "all";
  const percent = c.total ? Math.round((c.done / c.total) * 100) : 0;
  const milestone = currentMilestone(p, d.today);
  const state = milestone && milestoneState(p, milestone, d.today);
  const daysLeft = p.due ? daysBetween(d.today, p.due) : 0;
  const clock = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, d.clock);

  const slackText = c.slack === null ? "brak tempa" : daysText(Math.abs(c.slack));
  const conditionRows = finished
    ? [
        { k: "Zadania", v: c.open || !c.total ? `${c.done}/${c.total}` : "wszystkie zamknięte" },
        ...(c.open ? [{ k: "Pominięte", v: String(c.open) }] : []),
        ...(p.finishedOn ? [{ k: "Oddany", v: dm(p.finishedOn) }] : []),
        ...(p.due ? [{ k: "Termin", v: dm(p.due) }] : []),
      ]
    : c.key === "none"
      ? []
      : c.key === "new"
        ? [
            { k: "Zostało", v: String(c.open) },
            { k: "Ocena od", v: dm(c.evalOn!) },
            { k: "Termin", v: dm(p.due!) },
          ]
        : [
            { k: "Tempo", v: `${decimal(c.pace)} zad./tydz.` },
            { k: "Zostało", v: String(c.open) },
            { k: "Prognoza", v: c.forecast ? dm(c.forecast) : "—" },
            { k: "Termin", v: dm(p.due!) },
            { k: c.slack !== null && c.slack < 0 ? "Spóźnienie" : "Zapas", v: slackText },
          ];
  const conditionNote =
    c.key === "new"
      ? "Za mało dni, żeby ocenić tempo. Kondycję policzymy 7 dni po starcie albo wznowieniu. "
      : c.key !== "none"
        ? ""
        : p.status === "wip"
          ? `${conditionTip(c, p, d.today)} `
          : `Projekt ${PROJECT_STATUS[p.status].toLowerCase()} — rhytm nie ocenia kondycji. `;
  const conditionSummary =
    c.key === "done"
      ? { d: c.open ? `pominięto ${tasksText(c.open)}` : c.total ? "wszystko zrobione" : "bez zadań", sub: `oddany${p.finishedOn ? ` ${dm(p.finishedOn)}` : ""}` }
      : c.key === "all"
        ? { d: "wszystko zrobione", sub: "można zakończyć" }
        : c.key === "none"
          ? { d: "bez oceny", sub: p.status !== "wip" ? PROJECT_STATUS[p.status].toLowerCase() : p.due ? "bez zadań" : "bez terminu" }
          : c.key === "new"
            ? { d: "bez oceny", sub: `ocena od ${dm(c.evalOn!)}` }
            : {
                d: c.forecast ? `prognoza ${dm(c.forecast)}` : "bez prognozy",
                sub: c.slack === null ? slackText : c.slack < 0 ? `spóźnienie ${slackText}` : `zapas ${slackText} do ${dm(p.due!)}`,
              };

  const daysEarly = p.due && p.finishedOn ? daysBetween(p.finishedOn, p.due) : null;
  const dueText = !p.due
    ? "bez terminu"
    : c.key !== "done"
      ? relDays(daysLeft)
      : daysEarly === null
        ? "oddany"
        : daysEarly > 0
          ? `${daysText(daysEarly)} przed czasem`
          : daysEarly < 0
            ? `${daysText(-daysEarly)} po terminie`
            : "oddany w terminie";
  const day = p.start && p.due && p.due >= p.start && p.start <= d.today && c.key !== "done" ? { number: daysBetween(p.start, d.today) + 1, of: daysBetween(p.start, p.due) + 1 } : null;

  const windowFrom = windowStart(c, d.today);
  const needed = p.due && c.open > 0 && !finished ? `potrzeba ${decimal(daysLeft > 0 ? c.open / (daysLeft / 7) : c.open)}/tydz.` : "";

  const week = viewRange("tydzien", d.today, d.weekStart);
  const worked = p.weeks.at(-1)?.done ?? 0;
  const plan = p.planHours * 60;
  const workedPct = Math.round((worked / plan) * 100);
  const blocks = [...p.future].sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);
  const block = blocks[0];
  const daysUntil = block ? daysBetween(d.today, block.date) : 0;

  return [
    {
      k: "Postęp",
      v: c.total ? String(c.done) : "—",
      u: c.total ? `/ ${c.total}` : "",
      bar: percent,
      d: !c.total
        ? "brak zadań"
        : `${percent}% · ${c.key === "done" && c.open ? plPlural(c.open, "pominięte", "pominięte", "pominiętych") : plPlural(c.open, "otwarte", "otwarte", "otwartych")}`,
      tone: null,
      sub: milestone && state ? `${milestoneLabel(milestone, p.milestones)} ${state.done}/${state.total}` : p.milestones.length ? `kamienie ${p.milestones.length}/${p.milestones.length}` : "",
      rows: [],
      note: `Zamknięte zadania ${
        p.milestones.length > 1 ? `ze wszystkich ${p.milestones.length} kamieni milowych` : "projektu"
      }. Przeniesienie karty do „Zrobione” od razu zmienia postęp, tempo i prognozę.`,
    },
    {
      k: "Kondycja",
      // the "14/24" score stands next to it, in "Postęp"
      v: c.label.split(" · ")[0],
      u: "",
      name: true,
      bar: null,
      ...conditionSummary,
      tone: finished || c.key === "ok" ? "up" : c.key === "risk" || c.key === "late" ? "dn" : null,
      rows: conditionRows,
      note: `${conditionNote}Na czas, gdy prognoza wypada co najmniej 3 dni przed terminem.`,
    },
    {
      k: "Termin",
      v: p.due ? dm(p.due) : "—",
      u: "",
      bar: null,
      d: dueText,
      tone: p.due && c.key !== "done" && daysLeft < 0 ? "dn" : null,
      sub: p.start ? `start ${dm(p.start)}${day ? ` · dzień ${day.number} z ${day.of}` : ""}` : "",
      rows: [
        ...(p.due ? [{ k: "Termin projektu", v: formatDatePl(p.due) }] : []),
        ...(p.start ? [{ k: "Start", v: formatDatePl(p.start) }] : []),
        ...(day ? [{ k: "Dziś", v: `${day.number}. dzień z ${day.of}` }] : []),
      ],
      note: p.due ? "" : "Start i termin dodasz w „Edytuj”.",
    },
    // Under 7 days the pace says nothing; it is there for "Po terminie", because the forecast is based on it
    !c.total || (c.span < 7 && c.key !== "new" && c.key !== "late")
      ? { k: "Tempo", v: "—", u: "", bar: null, d: c.total ? "bez oceny" : "brak zadań", tone: null, sub: needed, rows: [], note: "Tempo to zadania zamknięte w ostatnich 14 dniach, przeliczone na tydzień." }
      : c.key === "new"
        ? {
            k: "Tempo",
            v: "—",
            u: "",
            bar: null,
            d: "za wcześnie",
            tone: null,
            sub: needed,
            rows: [
              { k: `Zamknięte od ${dm(windowFrom)}`, v: String(c.closed) },
              { k: "Ocena od", v: dm(c.evalOn!) },
            ],
            note: "Tempo policzymy 7 dni po starcie albo wznowieniu.",
          }
        : {
            k: "Tempo",
            v: decimal(c.pace),
            u: "zad./tydz.",
            bar: null,
            d: `${tasksText(c.closed)} w ${daysText(c.span)}`,
            tone: null,
            sub: needed,
            rows: [
              { k: "Okres", v: windowFrom < d.today ? `${dm(windowFrom)}–${dm(addDays(d.today, -1))} i dziś` : "dziś" },
              { k: "Zamknięte", v: String(c.closed) },
              { k: "Podzielone przez", v: `${decimal(c.span / 7)} tyg.` },
            ],
            note: "Okno przesuwa się codziennie. Dzisiejszy dzień dolicza zadania, ale nie obniża tempa.",
          },
    {
      k: "Czas w tygodniu",
      v: hm(worked),
      u: `/ ${p.planHours} h`,
      bar: Math.min(100, workedPct),
      d: `${workedPct}% · ${worked >= plan ? "plan osiągnięty" : `zostało ${hm(plan - worked)}`}`,
      tone: null,
      sub: `tydz. ${weekLabel(week.days.map((date) => ({ date })))}`,
      rows: [
        { k: "Wykonane", v: hm(worked) },
        { k: "Zaplanowane", v: hm(sum(blocks.filter((b) => b.date <= week.to).map((b) => b.endMin - b.startMin))) },
        { k: "Plan", v: hm(plan) },
      ],
      note: `Wykonane to zrobione bloki z Kalendarza przypięte do ${p.title}. Zaplanowane jeszcze się nie liczą.`,
    },
    block
      ? {
          k: "Następny blok",
          v: clock(block.startMin),
          u: daysUntil <= 1 ? relDays(daysUntil) : DAYS[weekdayOf(block.date)],
          bar: null,
          d: `${p.title} · ${block.taskTitle ?? block.title}`,
          tone: "up",
          sub: `${dm(block.date)}, ${clock(block.startMin)}–${clock(block.endMin)} · ${decimal((block.endMin - block.startMin) / 60)} h`,
          rows: [
            { k: block.taskTitle ? "Zadanie" : "Blok", v: block.taskTitle ?? block.title },
            ...(blocks.length > 1
              ? [
                  {
                    k: "Kolejne",
                    v: blocks
                      .slice(1, 3)
                      .map((b) => `${b.date === d.today ? "dziś" : `${DAYS[weekdayOf(b.date)]} ${dm(b.date)}`} ${clock(b.startMin)}`)
                      .join(", "),
                  },
                ]
              : []),
          ],
          note: "Blok w Kalendarzu przypięty do projektu.",
        }
      : { k: "Następny blok", v: "—", u: "", bar: null, d: "brak bloków", tone: null, sub: "", rows: [], note: "Zaplanuj blok w karcie 05 albo w oknie zadania." },
  ];
}

// Only areas with projects; from the fifth on the rest is under "Więcej", the selected one always on top
export function filterAreas(d: ProjectsData, selected: string | null): { top: Area[]; rest: Area[] } {
  const nonEmpty = d.areas.filter((a) => d.projects.some((p) => p.areaId === a.id));
  const top = nonEmpty.slice(0, 4);
  const selectedArea = nonEmpty.find((a) => a.id === selected);
  if (selectedArea && !top.includes(selectedArea)) top[3] = selectedArea;
  return { top, rest: nonEmpty.filter((a) => !top.includes(a)) };
}
