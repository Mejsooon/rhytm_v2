import { formatDatePl, type IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { condition, conditionTip, currentMilestone, daysBetween, dm, milestoneState, planFor, relDays, type Project, type ProjectsData, type ProjectStatus } from "@/features/projects/model";
import { plPlural } from "@/features/sport/model";
import type { TodayBlock } from "@/features/today/status-model";
import { isDone } from "./calendar";
import { clean, hours, listed, periodDays, sourceContext, WITH_PARTIAL, type Budget, type SourceContext } from "./facts";

const byDue = (a: { due: IsoDate | null }, b: { due: IsoDate | null }) => (a.due ?? "9999").localeCompare(b.due ?? "9999");

// blocks: from calendarBlocks; projectOf: the project id of a linked block
export function projectsContext(d: ProjectsData, o: Budget & { blocks: TodayBlock[]; projectOf: Map<string, string> }): SourceContext {
  const { today } = d;
  const days = periodDays(o.deep);
  const active = d.projects.filter((p) => p.status === "wip").sort(byDue);
  const count = (status: ProjectStatus) => d.projects.filter((p) => p.status === status).length;
  const due = (date: IsoDate) => `${formatDatePl(date)} (${relDays(daysBetween(today, date))})`;

  const state = (p: Project) => {
    const c = condition(p, today);
    const milestone = currentMilestone(p, today);
    const progress = milestone && milestoneState(p, milestone, today);
    return [
      `Projekt „${clean(p.title)}”${c.key === "none" ? "" : `, ocena: ${c.label}`}.`,
      `${p.due ? `Termin ${due(p.due)}` : "Bez terminu"}, zadania zrobione ${c.done} z ${c.total}.`,
      ...(milestone && progress ? [`Kamień „${clean(milestone.name)}”: zadania ${progress.done} z ${progress.total}, koniec ${dm(milestone.to)}.`] : []),
      conditionTip(c, p, today),
    ].join(" ");
  };
  const worked = (p: Project) => {
    const list = o.blocks.filter((b) => o.projectOf.get(b.blockId) === p.id && isDone(b) && b.day > addDays(today, -days) && b.day <= today);
    // The plan is weekly. Its sum is known only when the project ran and had a remembered plan on all these days.
    const started = condition(p, today).from;
    const plans = Array.from({ length: days }, (_, i) => (started !== null && started <= addDays(today, -i) ? planFor(p, addDays(today, -i)) : null));
    const plan = plans.every((x) => x !== null) ? ` z ${hours(plans.reduce((a, x) => a + x, 0) / 7)} planu (${p.planHours} h tygodniowo)` : `, plan ${p.planHours} h tygodniowo`;
    return `Projekt „${clean(p.title)}”: w ostatnich ${days} dniach ${hours(list.reduce((a, b) => a + b.durationMin, 0))} w zrobionych blokach ${WITH_PARTIAL}${plan}.`;
  };
  const names = (list: typeof tasks) => listed(list.map((t) => `„${clean(t.title, 40)}” (${clean(t.project, 40)})`), 6);
  const tasks = active.flatMap((p) => p.tasks.filter((t) => t.status !== "done").map((t) => ({ ...t, project: p.title }))).sort(byDue);
  const late = tasks.filter((t) => t.due !== null && t.due < today);
  const undated = tasks.filter((t) => t.due === null);

  return sourceContext("projects", { today, deep: o.deep, maxChars: o.maxChars }, plPlural(active.length, "projekt", "projekty", "projektów"), [
    `Projekty w toku: ${active.length}. Planowane: ${count("plan")}, wstrzymane: ${count("hold")}, zrobione: ${count("done")}.`,
    `Otwarte zadania w projektach w toku: ${tasks.length}, po terminie: ${late.length}, bez terminu: ${undated.length}.`,
    ...(late.length > 0 ? [`Zadania po terminie: ${names(late)}.`] : []),
    ...(undated.length > 0 ? [`Zadania bez terminu: ${names(undated)}.`] : []),
    ...active.flatMap((p) => [state(p), worked(p)]),
    ...tasks.map((t) => `Zadanie „${clean(t.title)}” (${clean(t.project)}): ${t.due ? `termin ${due(t.due)}` : "bez terminu"}${t.status === "doing" ? ", w trakcie" : ""}.`),
  ]);
}
