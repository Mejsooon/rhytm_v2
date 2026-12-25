import { type IsoDate, MONTHS } from "@/components/controls/calendar-math";
import { MONTHS_GENITIVE } from "@/features/calendar/pl";
import { addDays, viewRange, weekdayOf } from "@/features/calendar/view-range";
import { foldText } from "@/features/pages/table-model";
import { freeSlots } from "@/features/projects/blocks-model";
import type { BusySlot } from "@/features/learn/course-model";
import {
  axisPct,
  type BlockItem,
  type Condition,
  condition,
  daysBetween,
  decimal,
  dm,
  milestoneState,
  planFor,
  type Project,
  PROJECT_COLORS,
  type ProjectsData,
  type ProjectStatus,
  type SeriesPlan,
  type Task,
  type TaskStatus,
  timelineAxis,
  timelineMonths,
  weekTasks,
} from "@/features/projects/model";
import { plPlural } from "@/features/sport/model";
import { hoursText, localClock } from "@/features/travel/model";

import { dateText } from "~/screens/learn/model";
import { dayName } from "~/screens/money/model";
import { blocksText, capital, type Clock, clockText, dayRange, joined, spanText, tasksText, weekdayLower, weekdayShortOf } from "~/screens/today/words";
import { colors } from "~/theme";

export const colorOf = (p: Pick<Project, "color">) => PROJECT_COLORS[p.color]?.col ?? "#52525b";
export const projectsText = (n: number) => plPlural(n, "projekt", "projekty", "projektów");
const daysText = (n: number) => plPlural(n, "dzień", "dni", "dni");
// "zostało 5 zadań", "zostały 2 zadania"
const leftText = (n: number) => `${plPlural(n, "zostało", "zostały", "zostało").replace(/^\d+ /, "")} ${tasksText(n)}`;
export const daysJoined = (days: number[]) => {
  const names = [...days].sort((a, b) => a - b).map(weekdayShortOf);
  return [names.slice(0, -1).join(", "), names.at(-1)].filter(Boolean).join(" i ");
};
export const seriesLine = (plan: SeriesPlan, clock: Clock) => `${daysJoined(plan.days)}, ${clockText(plan.startMin, clock)}`;
export const blockAt = (b: Pick<BlockItem, "date" | "startMin">, { today, clock }: Pick<ProjectsData, "today" | "clock">) => `${dayName(b.date, today)}, ${clockText(b.startMin, clock)}`;
export const keyOf = (b: Pick<BlockItem, "blockId" | "day">) => `${b.blockId}:${b.day}`;

// The saved copy can be from another day, and what has started is no longer ahead
export function atNow(loaded: ProjectsData, now: Date): ProjectsData {
  const { today, nowMin } = localClock(loaded.timezone, now);
  const { from } = viewRange("tydzien", today, loaded.weekStart);
  const isAhead = (b: { date: IsoDate; startMin: number }) => b.date > today || (b.date === today && b.startMin > nowMin);
  return {
    ...loaded,
    today,
    nowMin,
    projects: loaded.projects.map((p) => ({
      ...p,
      future: p.future.filter(isAhead),
      tasks: p.tasks.map((t) => withFuture(t, t.future.filter(isAhead))),
      doneWeek: p.doneWeek.filter(({ date }) => date >= from),
      weeks: p.weeks.at(-1)?.from === from ? p.weeks : [...p.weeks, { from, done: 0 }],
    })),
  };
}
const withFuture = (task: Task, future: Task["future"]): Task => ({ ...task, future, block: future[0] ?? null });

// Without the blocks being deleted
export const withoutBlocks = (data: ProjectsData, isGone: (key: string) => boolean): ProjectsData => ({
  ...data,
  projects: data.projects.map((p) => {
    const gone = p.future.filter((b) => isGone(keyOf(b)));
    if (gone.length === 0) return p;
    return { ...p, future: p.future.filter((b) => !gone.includes(b)), tasks: p.tasks.map((t) => withFuture(t, t.future.filter((at) => !gone.some((b) => b.blockId === at.blockId && b.date === at.date)))) };
  }),
});
export const withStatus = (p: Project, taskId: string, status: TaskStatus, today: IsoDate): Project => ({
  ...p,
  tasks: p.tasks.map((t) => (t.id === taskId ? { ...t, status, doneOn: status === "done" ? (t.doneOn ?? today) : null } : t)),
});

export type StateKey = "late" | "risk" | "ok" | "new" | "ready" | "noDue" | "empty" | "plan" | "hold" | "done";
const STATES: Record<StateKey, { label: string; color?: string; rank: number }> = {
  late: { label: "Po terminie", color: colors.danger, rank: 0 },
  risk: { label: "Zagrożony", color: colors.now, rank: 1 },
  ok: { label: "Na czas", color: colors.greenDark, rank: 2 },
  ready: { label: "Gotowy", color: colors.greenDark, rank: 2 },
  new: { label: "Za wcześnie", rank: 3 },
  noDue: { label: "Bez terminu", rank: 4 },
  empty: { label: "Bez zadań", rank: 4 },
  plan: { label: "Planowany", rank: 5 },
  hold: { label: "Wstrzymany", rank: 6 },
  done: { label: "Oddany", color: colors.greenDark, rank: 7 },
};

export type ProjectState = Omit<Condition, "key" | "label"> & { key: StateKey; label: string; color?: string; text: string };
export function stateOf(p: Project, today: IsoDate): ProjectState {
  const c = condition(p, today);
  const key: StateKey = p.status !== "wip" ? p.status : c.total === 0 ? "empty" : c.open === 0 ? "ready" : !p.due ? "noDue" : (c.key as "late" | "risk" | "ok" | "new");
  const { label, color } = STATES[key];
  return { ...c, key, label, color, text: stateText(p, c, key, today) };
}

function stateText(p: Project, c: Condition, key: StateKey, today: IsoDate): string {
  const end = c.forecast && `Koniec ok. ${dateText(c.forecast, today)}`;
  const slack = c.slack ?? 0;
  switch (key) {
    case "ok":
      return `${end}, ${daysText(slack)} przed terminem.`;
    case "risk":
      if (!end) return "Od dwóch tygodni nic nie jest zamknięte.";
      return slack < 0 ? `${end}, ${daysText(-slack)} po terminie.` : `${end}, tuż przed terminem.`;
    case "late":
      return `Termin minął ${dateText(p.due!, today)}, ${leftText(c.open)}.`;
    case "new":
      return `Tempo ocenimy ${dm(c.evalOn!)}, po tygodniu pracy.`;
    case "ready":
      return "Wszystkie zadania są zrobione.";
    case "noDue":
      return "Dodaj termin, a policzymy prognozę.";
    case "empty":
      return "Dodaj pierwsze zadanie.";
    case "hold":
      return "Zadania czekają, kondycja się nie liczy.";
    case "plan":
      return `${p.start ? `Start ${dateText(p.start, today)}` : "Bez daty startu"}${p.due ? `, termin ${dateText(p.due, today)}` : ""}.`;
    case "done": {
      const left = p.finishedOn && p.due ? daysBetween(p.finishedOn, p.due) : null;
      const when = left === null ? "" : left > 0 ? `, ${daysText(left)} przed terminem` : left < 0 ? `, ${daysText(-left)} po terminie` : ", w terminie";
      return `${p.finishedOn ? dateText(p.finishedOn, today) + when : "Projekt oddany"}.${c.open ? ` Pominięte: ${tasksText(c.open)}.` : ""}`;
    }
  }
}

const byDue = (a: { due: IsoDate | null }, b: { due: IsoDate | null }) => (a.due ?? "9999").localeCompare(b.due ?? "9999");
const byState = (today: IsoDate) => (a: Project, b: Project) => STATES[stateOf(a, today).key].rank - STATES[stateOf(b, today).key].rank || byDue(a, b);
const doneText = (c: Pick<Condition, "done" | "total">) => `${c.done} z ${c.total} zadań`;

export function rowOf(p: Project, today: IsoDate) {
  const { label, color, done, total } = stateOf(p, today);
  const right = p.status === "done" ? p.finishedOn && `oddany ${dateText(p.finishedOn, today)}` : p.status === "plan" && p.start ? `start ${dateText(p.start, today)}` : p.due && `do ${dateText(p.due, today)}`;
  const progress = total ? doneText({ done, total }) : "bez zadań";
  return { label, color: color ?? colors.secondary, part: total ? done / total : 0, progress, right: right || "", about: `${p.title}, ${label.toLowerCase()}, ${progress}` };
}

export function taskRow(t: Task, p: Project, data: Pick<ProjectsData, "today" | "clock">, isOwn: boolean) {
  const { today } = data;
  const isDone = t.status === "done";
  const isSkipped = p.status === "done" && !isDone;
  const left = t.due === null ? null : daysBetween(today, t.due);
  const isQuiet = isDone || isSkipped || left === null;
  const when = isDone ? (t.doneOn ? dateText(t.doneOn, today) : "") : isSkipped ? "pominięte" : left === null ? "" : left < 0 ? "po terminie" : left < 7 ? inDays(left) : dateText(t.due!, today);
  return {
    isDone,
    isDimmed: isDone || isSkipped,
    isHigh: t.priority === "hi" && !isDone,
    detail: isDone ? "" : joined(!isOwn && p.title, t.status === "doing" && "w toku", t.block && `blok ${blockAt(t.block, data)}`),
    when,
    isUrgent: !isQuiet && left <= 3,
    color: isQuiet || left > 3 ? colors.secondary : left < 0 ? colors.danger : colors.now,
  };
}
const inDays = (n: number) => (n === 0 ? "dziś" : n === 1 ? "jutro" : `za ${daysText(n)}`);

// What a check does to the project
export function checkText(p: Project, task: Task, status: TaskStatus, today: IsoDate): string {
  if (status !== "done") return `Znów otwarte: ${task.title}`;
  const next = withStatus(p, task.id, status, today);
  const c = stateOf(next, today);
  if (c.open === 0) return `Wszystkie zadania zrobione: ${p.title}`;
  const milestone = p.milestones.find(({ id }) => id === task.milestoneId);
  if (milestone && milestoneState(next, milestone, today).label === "zrobiony") return `Kamień zrobiony: ${milestone.name}`;
  return `Zrobione: ${task.title}${c.forecast && p.status === "wip" ? `, koniec ok. ${dateText(c.forecast, today)}` : ""}`;
}

const isOpen = (t: Task) => t.status !== "done";
// 2 h blocks before the due date, one for each open task that has none, like planAttention on the server
export function slotsOf(p: Project, busy: BusySlot[] | null, today: IsoDate) {
  const tasks = p.tasks.filter((t) => isOpen(t) && !t.block).sort(byDue);
  if (!busy || !p.due || p.status !== "wip") return [];
  return freeSlots(busy, today, p.due, tasks.length).map((slot, i) => ({ ...slot, endMin: slot.startMin + SLOT_MIN, title: tasks[i].title }));
}
const SLOT_MIN = 120;
export const needsHelp = ({ key }: ProjectState) => key === "risk" || key === "late";

const inProgress = ({ projects, today }: ProjectsData) => projects.filter(({ status }) => status === "wip").sort(byState(today));
export const isFull = ({ projects }: ProjectsData, limit: number) => projects.filter(({ status }) => status !== "done").length >= limit;

export function overview(data: ProjectsData, busy: BusySlot[] | null) {
  const { today } = data;
  const all = inProgress(data).map((project) => ({ project, state: stateOf(project, today) }));
  const alarms = all
    .filter(({ state }) => needsHelp(state))
    .map(({ project, state }) => {
      const { due, future } = project;
      const { forecast, open } = state;
      const slots = slotsOf(project, busy, today);
      // From today to the later of the two
      const days = forecast && due && state.key === "risk" ? Math.max(daysBetween(today, forecast), daysBetween(today, due)) + 1 : 0;
      return {
        project,
        state,
        slots,
        scale: days ? { due: `termin ${dateText(due!, today)}`, end: `koniec ${dateText(forecast!, today)}`, part: ((daysBetween(today, due!) + 1) / days) * 100 } : null,
        offer: slots.length ? `${capital(leftText(open))}. Znajdziemy na ${open === 1 ? "nie wolną godzinę" : "nie wolne godziny"} przed terminem.` : "",
        planned: busy && !slots.length && future.length ? `${blocksText(future.length)} w Kalendarzu: ${future.map(({ date }) => dayName(date, today)).join(", ")}` : "",
      };
    });
  return { alarms, others: all.filter(({ state }) => !needsHelp(state)).map(({ project }) => project), hasNone: all.length === 0 };
}

const NEAR_DAYS = 7;
export type NearRow = { key: string; project: Project; due: IsoDate; task: Task | null; title: string; detail: string };
export function nearRows(data: ProjectsData): NearRow[] {
  const last = addDays(data.today, NEAR_DAYS);
  const isNear = (day: IsoDate) => day >= data.today && day <= last;
  const wip = inProgress(data);
  return [
    ...wip.flatMap((project) => project.tasks.flatMap((task) => (isOpen(task) && task.due && task.due <= last ? [{ key: task.id, project, due: task.due, task, title: task.title, detail: "" }] : []))),
    ...wip.flatMap((project): NearRow[] => {
      const { done, open, total } = stateOf(project, data.today);
      const { due, id, title, milestones } = project;
      return [
        ...(due && isNear(due) && open ? [{ key: id, project, due, task: null, title, detail: `termin projektu, ${doneText({ done, total })}` }] : []),
        ...milestones.flatMap((m) => {
          const s = milestoneState(project, m, data.today);
          return isNear(m.to) && m.to !== due && s.done < s.total ? [{ key: m.id, project, due: m.to, task: null, title: m.name, detail: `kamień, ${title}, ${doneText(s)}` }] : [];
        }),
      ];
    }),
  ].sort((a, b) => a.due.localeCompare(b.due));
}
export const nearText = (due: IsoDate, today: IsoDate) => ({ when: inDays(daysBetween(today, due)), isUrgent: daysBetween(today, due) <= 3 });

const sum = (numbers: number[]) => numbers.reduce((all, one) => all + one, 0);
export const doneMinutes = (p: Project) => p.weeks.at(-1)?.done ?? 0;
export const weekOf = ({ today, weekStart }: Pick<ProjectsData, "today" | "weekStart">) => viewRange("tydzien", today, weekStart);
export function weekSummary(data: ProjectsData) {
  const { from, to } = weekOf(data);
  const wip = inProgress(data);
  const counts = wip.map((p) => weekTasks(p, data.today, data.weekStart));
  const [done, planned] = [sum(counts.map((c) => c.done)), sum(counts.map((c) => c.planned))];
  const rows = wip.flatMap((project) => {
    const plan = planFor(project, from);
    const minutes = doneMinutes(project);
    return plan ? [{ project, plan, minutes, part: Math.min(1, minutes / plan), text: `${hoursText(minutes)} z ${hoursText(plan)}` }] : [];
  });
  return {
    lead: `tydzień ${dayRange(from, to)}`,
    tasks: `${done} z ${planned}`,
    left: planned > done ? `zostało ${planned - done} do ${weekdayOf(to) === 7 ? "niedzieli" : "soboty"}` : planned ? "plan zrobiony" : "bez terminów w tym tygodniu",
    time: hoursText(sum(rows.map(({ minutes }) => minutes))),
    plan: `z ${hoursText(sum(rows.map(({ plan }) => plan)))} planu`,
    rows,
  };
}

export type Filter = { status: ProjectStatus; areaId: string | null; isByDue: boolean };
export const FILTERS: [ProjectStatus, string][] = [["wip", "W toku"], ["plan", "Planowane"], ["hold", "Wstrzymane"], ["done", "Oddane"]];
// Searching looks at every status
export function projectList({ projects, areas, today }: ProjectsData, { status, areaId, isByDue }: Filter, text: string) {
  const query = foldText(text.trim());
  const inArea = projects.filter((p) => areaId === null || p.areaId === areaId);
  const found = inArea.filter((p) => (query ? foldText([p.title, p.repo, areas.find(({ id }) => id === p.areaId)?.name].join(" ")).includes(query) : p.status === status));
  return { found: found.sort(isByDue ? byDue : byState(today)), counts: Object.fromEntries(FILTERS.map(([key]) => [key, inArea.filter((p) => p.status === key).length])) as Record<ProjectStatus, number> };
}
export const noProjectsText = (status: ProjectStatus, text: string) =>
  text.trim() ? `Nie ma projektu „${text.trim()}”.` : { wip: "Nie masz projektów w toku.", plan: "Nie masz planowanych projektów.", hold: "Nic nie jest wstrzymane.", done: "Jeszcze nic nie jest oddane." }[status];

const monthTitle = (day: IsoDate) => `${MONTHS[Number(day.slice(5, 7)) - 1].toLowerCase()} ${day.slice(0, 4)}`;
export function axisRows({ projects, today, nowMin }: ProjectsData) {
  const axis = timelineAxis(today);
  return {
    lead: `${monthTitle(axis.from)} do ${MONTHS_GENITIVE[Number(axis.to.slice(5, 7)) - 1]} ${axis.to.slice(0, 4)}`,
    months: timelineMonths(today).map(({ label, left }) => ({ label: label.slice(0, 3).toLowerCase(), left })),
    now: axisPct(axis, today, nowMin / 1440),
    rows: projects
      .filter(({ status }) => status === "wip" || status === "plan")
      .sort((a, b) => Number(a.status === "plan") - Number(b.status === "plan") || byDue(a, b))
      .map((project) => {
        const { start, due } = project;
        const state = stateOf(project, today);
        const left = start ? axisPct(axis, start) : 0;
        const end = due ? axisPct(axis, due, 1) : 0;
        const forecast = state.forecast && project.status === "wip" ? axisPct(axis, state.forecast, 0.5) : null;
        const isOver = state.key === "risk" && (state.slack ?? 0) < 0;
        return {
          project,
          when: due ? `${start ? `${dm(start)} ` : ""}do ${dm(due)}` : "bez terminu",
          bar: due ? { left: Math.min(98, left), width: Math.max(2, end - left), part: state.total ? state.done / state.total : 0 } : null,
          over: isOver && forecast !== null ? { left: end, width: Math.max(0, forecast - end) } : null,
          forecast: forecast === null ? null : { left: forecast, color: state.key === "risk" ? colors.now : colors.text },
          about: joined(project.title, state.label.toLowerCase(), state.forecast && `koniec ok. ${dateText(state.forecast, today)}`),
        };
      }),
  };
}

// The bar on the page: from the start to the due date or the forecast, whichever is later
export function projectBar(p: Project, state: ProjectState, { today, nowMin }: ProjectsData) {
  const { start, due, status, milestones } = p;
  if (!start || !due || start > today || status === "hold") return null;
  const forecast = status === "wip" ? state.forecast : null;
  const axis = { from: start, to: [due, forecast ?? due, addDays(start, 1)].sort().at(-1)! };
  const end = axisPct(axis, due, 1);
  const color = needsHelp(state) ? colors.now : colors.text;
  const parts = milestones.length ? milestones.map((m) => ({ from: m.from, to: m.to, ...milestoneState(p, m, today) })) : [{ from: start, to: due, done: state.done, total: state.total }];
  return {
    segments: parts.map(({ from, to, done, total }) => ({ left: axisPct(axis, from), width: Math.max(0, axisPct(axis, to, 1) - axisPct(axis, from)), part: total ? done / total : 0 })),
    now: status === "wip" ? axisPct(axis, today, nowMin / 1440) : null,
    due: axis.to > due ? end : null,
    forecast: forecast && { left: axisPct(axis, forecast, 0.5), color },
    // Beside each other only when there is room
    startText: end < 55 ? "" : dateText(start, today),
    dueText: `termin ${dateText(due, today)}`,
    dueAt: end < 30 ? null : 100 - end,
  };
}

export function statsOf(p: Project, state: ProjectState, data: ProjectsData) {
  const { key, done, total, open, pace } = state;
  const { today, clock } = data;
  const isUnknown = key === "new" || total === 0;
  const daysLeft = p.due ? daysBetween(today, p.due) : 0;
  const needed = open && daysLeft > 0 ? decimal(Math.ceil((open / daysLeft) * 70) / 10) : null;
  const plan = planFor(p, weekOf(data).from);
  const next = p.future[0];
  const nextDay = next && (daysBetween(today, next.date) < 7 ? dayName(next.date, today).split(" ")[0] : dm(next.date));
  return [
    { label: "Postęp", value: `${done} z ${total}`, detail: open ? leftText(open) : total ? "wszystko zrobione" : "bez zadań" },
    { label: "Tempo", value: isUnknown ? "–" : decimal(pace), detail: isUnknown ? (needed ? `trzeba ${needed} na tydzień` : "") : joined("na tydzień", needed && `trzeba ${needed}`) },
    { label: "Czas w tygodniu", value: hoursText(doneMinutes(p)), detail: plan ? `z ${hoursText(plan)} planu` : "bez planu" },
    { label: "Następny blok", value: next ? `${capital(nextDay)} ${clockText(next.startMin, clock)}` : "–", detail: next ? blockTitle(next, p) : "brak bloków" },
  ];
}

const isIn = (b: BlockItem) => (at: Task["future"][number]) => at.blockId === b.blockId && at.date === b.date && at.startMin === b.startMin;
export const tasksIn = (b: BlockItem, p: Project) => p.tasks.filter((t) => t.future.some(isIn(b)));
// The block of a task, as the project knows it; a block pinned to nothing is not there
export const blockOfTask = (t: Task, p: Project) => (t.block ? p.future.find((b) => isIn(b)(t.block!)) : undefined);
export const blockTitle = (b: BlockItem, p: Project) => tasksIn(b, p).map(({ title }) => title).join(", ") || b.title;
export const blockText = (b: { date: IsoDate; startMin: number; endMin: number }, { today, clock }: Pick<ProjectsData, "today" | "clock">) =>
  `${b.date <= addDays(today, 1) ? dayName(b.date, today) : weekdayLower(b.date)}, ${spanText(b.startMin, b.endMin - b.startMin, clock)}`;
// Those of a series are in one line above, unless they have a task
export const listedBlocks = (p: Project) => p.future.filter((b) => b.origin !== "series" || b.taskTitle !== null);

// How many tasks were left at the end of each day, and how many will be
export function chartOf(p: Project, state: ProjectState, today: IsoDate) {
  const { start, due } = p;
  const { total, open, forecast } = state;
  if (p.status !== "wip" || total === 0 || !start || !due || start >= today) return null;
  const end = [due, today, forecast ?? due].sort().at(-1)!;
  const count = daysBetween(start, end) + 1;
  const x = (day: IsoDate) => ((daysBetween(start, day) + 1) / count) * 100;
  const y = (left: number) => 100 - (left / total) * 94;
  const doneDays = p.tasks.flatMap(({ doneOn, status }) => (status === "done" ? [doneOn && doneOn > start ? doneOn : start] : [])).sort();
  const leftOn = (day: IsoDate) => total - doneDays.filter((done) => done <= day).length;
  const steps = [...new Set(doneDays)].filter((day) => day <= today).flatMap((day) => [[x(day), y(leftOn(day) + doneDays.filter((done) => done === day).length)], [x(day), y(leftOn(day))]]);
  const daysAhead = forecast ? daysBetween(today, forecast) : 0;
  const at = (index: number) => {
    const day = addDays(start, index);
    const ahead = daysBetween(today, day);
    const left = ahead <= 0 ? leftOn(day) : daysAhead ? Math.max(0, Math.round(open * (1 - ahead / daysAhead))) : open;
    return { left, label: `${capital(dayName(day, today))}${ahead > 0 ? ", prognoza" : ""}`, x: x(day) };
  };
  return {
    count,
    at,
    fact: [[0, y(total)], ...steps, [x(today), y(open)]] as [number, number][],
    forecast: forecast && ([[x(today), y(open)], [x(forecast), y(0)]] as [number, number][]),
    needed: [[0, y(total)], [x(due), y(0)]] as [number, number][],
    now: x(today),
    startText: x(today) < 22 ? "" : dateText(start, today),
    endText: x(today) > 80 ? "" : dateText(end, today),
    about: `Zostało ${tasksText(open)} z ${total}${forecast ? `, prognoza końca ${dateText(forecast, today)}` : ""}`,
  };
}

// `milestoneId`: "all" or one of them
export function taskGroups(p: Project, milestoneId: string, today: IsoDate) {
  const known = new Set(p.milestones.map(({ id }) => id));
  const groups = p.milestones.map((m) => {
    const { done, total } = milestoneState(p, m, today);
    return { id: m.id, name: m.name, count: done === total && total ? "zrobiony" : `${done} z ${total}, do ${dateText(m.to, today)}`, isLate: m.to < today && done < total && p.status === "wip", tasks: p.tasks.filter((t) => t.milestoneId === m.id) };
  });
  const rest = p.tasks.filter((t) => t.milestoneId === null || !known.has(t.milestoneId));
  const all = [...groups, { id: "none", name: known.size ? "Bez kamienia" : "", count: "", isLate: false, tasks: rest }];
  const shown = all.filter(({ id }) => milestoneId === "all" || id === milestoneId);
  return {
    groups: shown.map((group) => ({ ...group, tasks: group.tasks.filter(isOpen).sort(byDue) })).filter(({ tasks }) => tasks.length > 0),
    done: shown.flatMap(({ tasks }) => tasks.filter((t) => !isOpen(t))).sort((a, b) => (b.doneOn ?? "").localeCompare(a.doneOn ?? "")),
  };
}

export function timeRows(p: Project, weeks: Project["weeks"]) {
  const first = weeks.findIndex(({ from, done }) => done > 0 || planFor(p, from) !== null);
  return weeks
    .slice(first === -1 ? -1 : first)
    .map(({ from, done }, i, shown) => {
      const plan = planFor(p, from);
      return { from, title: i === shown.length - 1 ? "Ten tydzień" : `${dm(from)}–${dm(addDays(from, 6))}`, text: `${hoursText(done)}${plan ? ` z ${hoursText(plan)}` : ""}`, part: Math.min(1, done / (plan ?? p.planHours * 60)) };
    })
    .reverse();
}

// The web writes the log with its own signs
export const logText = (text: string) => text.replaceAll(" → ", ": ").replaceAll(" · ", ", ").replace(/\b(\d+)\/(\d+)\b/g, "$1 z $2").replaceAll("h/tydz.", "h na tydzień");
