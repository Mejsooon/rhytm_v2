// The four tiles at the top of the portfolio and of a project page (CMProjects, CMProject)
import type { Kpi } from "@/components/kpi-row";
import { formatDatePl } from "@/components/controls/calendar-math";
import { viewRange } from "@/features/calendar/view-range";
import { hm } from "@/features/learn/model";
import { plPlural } from "@/features/sport/model";
import { formatClockTime } from "@/lib/time/timezones";
import {
  condition,
  currentMilestone,
  daysBetween,
  decimal,
  dm,
  milestoneLabel,
  milestoneState,
  PROJECT_STATUS,
  weekTasks,
  type Project,
  type ProjectsData,
} from "./model";

const daysText = (n: number) => plPlural(n, "dzień", "dni", "dni");
const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);

export function portfolioKpis(d: ProjectsData): Kpi[] {
  const year = d.today.slice(0, 4);
  const count = (s: Project["status"]) => d.projects.filter((p) => p.status === s).length;
  const active = d.projects
    .filter((p) => p.status === "wip")
    .map((p) => ({
      p,
      c: condition(p, d.today),
      t: weekTasks(p, d.today, d.weekStart),
    }));
  const withDue = active.filter((x) => x.p.due).sort((a, b) => a.p.due!.localeCompare(b.p.due!));
  const atRisk = withDue.filter((x) => x.c.key === "risk" || x.c.key === "late");
  const first = atRisk[0];
  const next = withDue.find((x) => x.p.due! >= d.today);
  const daysToDue = next ? daysBetween(d.today, next.p.due!) : 0;
  const done = sum(active.map((x) => x.t.done));
  const planned = sum(active.map((x) => x.t.planned));
  const worked = sum(active.map((x) => x.p.weeks.at(-1)?.done ?? 0));
  const plan = sum(active.map((x) => x.p.planHours));
  const finished = d.projects.filter((p) => p.status === "done" && p.finishedOn?.slice(0, 4) === year).length;
  const slack = (s: number | null) => (s === null ? "brak tempa" : s < 0 ? `opóźnienie ${daysText(-s)}` : `zapas ${daysText(s)}`);

  return [
    {
      name: "Projekty w toku",
      value: String(active.length),
      text: `${active.filter((x) => x.c.key === "ok").length} na czas`,
      tip: {
        rows: [
          ["Wszystkie projekty", String(d.projects.length)],
          ["Planowane", String(count("plan"))],
          ["Wstrzymane", String(count("hold"))],
          [`Oddane w ${year}`, String(finished)],
        ],
        note: "Przez pierwszy tydzień po starcie albo wznowieniu kondycja to „Za wcześnie”.",
      },
    },
    {
      name: "Zagrożone projekty",
      value: String(atRisk.length),
      bad: atRisk.length > 0,
      text: first ? first.p.title : "wszystko na czas",
      textEnd: first && `, ${slack(first.c.slack)}`,
      tip: {
        rows: atRisk.map((x) => [x.p.title, `${x.c.forecast ? `prognoza ${dm(x.c.forecast)}` : "bez prognozy"}, termin ${dm(x.p.due!)}`]),
        note: "Zagrożony: prognoza końca wypada później niż 3 dni przed terminem. Po terminie: termin minął, a zadania są otwarte.",
      },
    },
    {
      name: "Najbliższy termin",
      value: !next ? "—" : daysToDue === 0 ? "dziś" : daysText(daysToDue),
      text: next ? next.p.title : "brak terminów",
      textEnd: next && `, ${dm(next.p.due!)}`,
      tip: next
        ? {
            rows: [
              ["Projekt", next.p.title],
              ["Termin", formatDatePl(next.p.due!)],
              ["Zostało zadań", String(next.c.open)],
            ],
          }
        : { rows: [], note: "Żaden projekt w toku nie ma terminu." },
    },
    {
      name: "Zadania w tym tygodniu",
      value: `${done} z ${planned}`,
      text: !planned ? "nic na ten tydzień" : planned > done ? `zostało ${planned - done} do ${d.weekStart === "mon" ? "niedzieli" : "soboty"}` : "plan tygodnia zrobiony",
      tip: {
        rows: [...active.map((x): [string, string] => [x.p.title, `${x.t.done} z ${x.t.planned}`]), ["Czas w blokach", `${hm(worked)} z ${plan} h`]],
        note: `Zamknięte od ${d.weekStart === "mon" ? "poniedziałku" : "niedzieli"} z zaplanowanych na tydzień.`,
      },
    },
  ];
}

export function projectKpis(p: Project, d: ProjectsData): Kpi[] {
  const c = condition(p, d.today);
  const milestone = currentMilestone(p, d.today);
  const state = milestone && milestoneState(p, milestone, d.today);
  const daysLeft = p.due ? daysBetween(d.today, p.due) : 0;
  const worked = p.weeks.at(-1)?.done ?? 0;
  const plan = p.planHours * 60;
  const weekEnd = viewRange("tydzien", d.today, d.weekStart).to;
  const blocks = [...p.future].sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);
  const block = blocks[0];
  const clock = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, d.clock);
  const early = p.due && p.finishedOn ? daysBetween(p.finishedOn, p.due) : null;
  const rated = c.key === "ok" || c.key === "risk" || c.key === "late";

  return [
    {
      name: "Zrobione zadania",
      value: `${c.done} z ${c.total}`,
      text:
        c.key === "done" && c.open
          ? plPlural(c.open, "pominięte", "pominięte", "pominiętych")
          : c.open
            ? `${plPlural(c.open, "zostało", "zostały", "zostało").split(" ")[1]} ${c.open}`
            : c.total
              ? "wszystkie zamknięte"
              : "brak zadań",
      tip: {
        rows: milestone && state ? [[`Kamień ${milestoneLabel(milestone, p.milestones)}`, `${state.done} z ${state.total}`]] : [],
        note: "Zadania ze wszystkich kamieni milowych.",
      },
    },
    {
      name: "Kondycja",
      value: c.key === "none" ? "—" : c.label.split(" · ")[0],
      bad: c.key === "risk" || c.key === "late",
      text:
        c.key === "done"
          ? `oddany${p.finishedOn ? ` ${dm(p.finishedOn)}` : ""}`
          : c.key === "all"
            ? "można zakończyć"
            : c.key === "none"
              ? p.status === "wip"
                ? p.due
                  ? "bez zadań"
                  : "bez terminu"
                : `projekt ${PROJECT_STATUS[p.status].toLowerCase()}`
              : c.key === "new"
                ? `ocena od ${dm(c.evalOn!)}`
                : c.forecast
                  ? `prognoza końca ${dm(c.forecast)}`
                  : "brak tempa",
      tip: {
        rows: rated
          ? [
              ["Tempo", `${decimal(c.pace)} zad./tydz.`],
              ["Zostało", String(c.open)],
              ["Prognoza", c.forecast ? dm(c.forecast) : "—"],
            ]
          : [],
        note: "Na czas, gdy prognoza wypada co najmniej 3 dni przed terminem.",
      },
    },
    {
      name: "Termin",
      value: p.due ? dm(p.due) : "—",
      text: !p.due
        ? "bez terminu"
        : c.key === "done"
          ? early === null
            ? "oddany"
            : early > 0
              ? `${daysText(early)} przed czasem`
              : early < 0
                ? `${daysText(-early)} po terminie`
                : "oddany w terminie"
          : daysLeft === 0
            ? "dziś"
            : daysLeft > 0
              ? `za ${daysText(daysLeft)}`
              : `${daysText(-daysLeft)} po terminie`,
      tip: {
        rows: [
          ...(p.start ? [["Start", formatDatePl(p.start)] as [string, string]] : []),
          ...(p.due ? [["Termin", formatDatePl(p.due)] as [string, string]] : []),
        ],
        note: p.due ? undefined : "Start i termin dodasz w „Edytuj”.",
      },
    },
    {
      name: "Czas w tym tygodniu",
      value: `${hm(worked)} z ${p.planHours} h`,
      text: worked >= plan ? "plan osiągnięty" : `zostało ${hm(plan - worked)} h`,
      tip: {
        rows: [
          ["Zaplanowane w tym tygodniu", `${hm(sum(blocks.filter((b) => b.date <= weekEnd).map((b) => b.endMin - b.startMin)))} h`],
          ...(block ? [["Następny blok", `${block.date === d.today ? "dziś" : dm(block.date)} ${clock(block.startMin)}`] as [string, string]] : []),
        ],
        note: `Liczą się zrobione bloki z Kalendarza przypięte do ${p.title}.`,
      },
    },
  ];
}
