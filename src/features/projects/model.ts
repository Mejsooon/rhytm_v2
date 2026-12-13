// Projekty: portfel i strona projektu — typy, kondycja i liczby obu ekranów, czyste funkcje.
import { formatDatePl, MIESIACE, type IsoDate } from "@/components/controls/calendar-math";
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
// own: jednorazowy blok dodany z projektu tylko z tym zadaniem; okno zadania może go zmienić albo usunąć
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
  // najbliższe przyszłe wystąpienie, które ma to zadanie na liście
  block: TaskBlock | null;
  // wszystkie takie wystąpienia, od najbliższego
  future: TaskBlock[];
};
// foreign: na liście wystąpienia jest zadanie spoza projektu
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
// days: 1 = pn … 7 = nd
export type SeriesPlan = { days: number[]; startMin: number };
// day: dzień w serii, date: dzień, na którym wystąpienie naprawdę wypada (inny po przeniesieniu)
// settled: ma decyzję albo już się zaczęło, więc zostaje przy każdej zmianie; foreign: liczba zadań spoza projektu
export type SeriesDay = { blockId: string; day: IsoDate; date: IsoDate; settled: boolean; foreign: number };
export type Project = {
  id: string;
  title: string;
  areaId: string;
  status: ProjectStatus;
  start: IsoDate | null;
  due: IsoDate | null;
  // pusta przy „Zrobiony” = przejęty ze starej tabeli
  finishedOn: IsoDate | null;
  // ostatnie wejście w „W toku”
  resumedOn: IsoDate | null;
  repo: string;
  description: string;
  planHours: number;
  // od kiedy jaki plan, rosnąco
  planHistory: { from: IsoDate; h: number }[];
  // stały blok z Kalendarza, tylko przy „wip”; ended: dobiegł do terminu projektu i nie ma już przyszłych wystąpień;
  // firstDay: początek serii
  series: (SeriesPlan & { blockId: string; durationMin: number; until: IsoDate | null; ended: boolean; firstDay: IsoDate }) | null;
  // zapamiętany stały blok; przy „wip” niepusty znaczy „włączony”
  plan: SeriesPlan | null;
  color: number;
  updatedAt: string;
  milestones: Milestone[];
  tasks: Task[];
  future: BlockItem[];
  // wystąpienia wszystkich bloków `series`, też dawnych, z day albo date od dziś i bez limitu dni:
  // tylko rozliczone, zaczęte albo z zadaniem spoza projektu
  seriesDays: SeriesDay[];
  // key: wystąpienie bloku
  doneWeek: { key: string; title: string; date: IsoDate; startMin: number; endMin: number }[];
  // 6 tygodni rosnąco, minuty; ostatni = bieżący
  weeks: { from: IsoDate; done: number }[];
  // w portfelu pusty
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

// Kolor paska czasu i jego tło; pierwsze cztery z makiety CMProjects
export const PROJECT_COLORS = [
  { col: "#3f7350", tint: "#d5e4d9" },
  { col: "#2643a8", tint: "#d9e0f7" },
  { col: "#a16207", tint: "#f1e2c4" },
  { col: "#0e7490", tint: "#cfe4ea" },
  { col: "#5b3b8c", tint: "#e2daf0" },
  { col: "#be185d", tint: "#f6d9e6" },
];
// WD z makiet; indeks: 1 = pn … 7 = nd
export const DNI = ["", "pn.", "wt.", "śr.", "czw.", "pt.", "sob.", "nd."];

const suma = (n: number[]) => n.reduce((a, b) => a + b, 0);
export const dniOd = (od: IsoDate, data: IsoDate) => Math.round((Date.parse(data) - Date.parse(od)) / 86_400_000);
const pozniejszy = (a: IsoDate | null, b: IsoDate | null) => ((a ?? "") > (b ?? "") ? a : b);
export const dm = (d: IsoDate) => formatDatePl(d).slice(0, 5);
const dni = (n: number) => plPlural(n, "dzień", "dni", "dni");
const zadan = (n: number) => plPlural(n, "zadanie", "zadania", "zadań");
const zostalo = (n: number) => `${plPlural(n, "zostało", "zostały", "zostało").split(" ")[1]} ${n}`;
// 6.5 → „6,5”, 2 → „2”
export const ulamek = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
// „dziś”, „jutro”, „za 5 dni”, „3 dni po terminie”
export const relDays = (n: number) => (n === 0 ? "dziś" : n === 1 ? "jutro" : n < 0 ? `${dni(-n)} po terminie` : `za ${dni(n)}`);
const wgTerminu = (a: { due: IsoDate | null }, b: { due: IsoDate | null }) => (a.due ?? "9999").localeCompare(b.due ?? "9999");

export type Condition = {
  key: "late" | "risk" | "ok" | "new" | "all" | "done" | "none";
  label: string;
  // zadania na tydzień
  tempo: number;
  closed: number;
  span: number;
  // początek liczenia: późniejszy z dni start i wejście w „W toku”
  from: IsoDate | null;
  open: number;
  done: number;
  total: number;
  forecast: IsoDate | null;
  slack: number | null;
  // od kiedy ocenimy tempo; tylko przy „Za wcześnie”
  evalOn: IsoDate | null;
};

// Pierwszy dzień okna tempa
export const windowStart = (c: Pick<Condition, "from" | "span">, today: IsoDate): IsoDate => pozniejszy(c.from, addDays(today, -c.span))!;

export function condition(p: Project, today: IsoDate): Condition {
  const total = p.tasks.length;
  const done = p.tasks.filter((t) => t.status === "done").length;
  const open = total - done;
  const from = pozniejszy(p.start, p.resumedOn);
  const age = from ? Math.max(0, dniOd(from, today)) : 14;
  const span = Math.max(1, Math.min(14, age));
  const okno = windowStart({ from, span }, today);
  const closed = p.tasks.filter((t) => t.doneOn !== null && t.doneOn >= okno).length;
  const tempo = (closed * 7) / span;
  const wynik = { tempo, closed, span, from, open, done, total, forecast: null, slack: null, evalOn: null };

  if (p.status === "done") return { ...wynik, key: "done", label: open > 0 ? `Oddany · ${done}/${total}` : "Oddany" };
  if (p.status !== "wip" || !p.due || total === 0) return { ...wynik, key: "none", label: "—" };
  if (open === 0) return { ...wynik, key: "all", label: "Gotowy" };
  const late = today > p.due;
  if (from && age < 7 && !late) return { ...wynik, key: "new", label: "Za wcześnie", evalOn: addDays(from, 7) };

  const forecast = tempo > 0 ? addDays(today, Math.round((open / tempo) * 7)) : null;
  const slack = forecast ? dniOd(forecast, p.due) : null;
  const ocena = late
    ? { key: "late" as const, label: "Po terminie" }
    : slack !== null && slack >= 3
      ? { key: "ok" as const, label: "Na czas" }
      : { key: "risk" as const, label: "Zagrożony" };
  return { ...wynik, ...ocena, forecast, slack };
}

export function conditionTip(c: Condition, p: Project, today: IsoDate): string {
  if (c.key === "done") {
    const kiedy = p.finishedOn ? ` ${dm(p.finishedOn)}` : "";
    return `Oddany${kiedy}${c.total ? ` · ${c.done}/${c.total} zadań zamkniętych` : ""}${c.open ? `, pominięte: ${c.open}` : ""}.`;
  }
  if (p.status === "hold") return "Wstrzymany — kondycji nie liczymy, bloki w Kalendarzu są zwolnione.";
  if (p.status === "plan") {
    if (!p.start) return "Planowany, bez dat — dodaj start i termin.";
    // dzień startu nie zaczyna projektu sam
    return `Planowany — kondycję policzymy ${p.start > today ? `od startu ${dm(p.start)}` : "po „Zacznij teraz”"}.`;
  }
  if (!p.due) return "Bez terminu — dodaj termin, żeby rhytm policzył kondycję.";
  if (c.total === 0) return "Brak zadań — dodaj je na stronie projektu, żeby policzyć tempo.";
  if (c.key === "all") return "Wszystkie zadania zrobione. Zakończ projekt z menu albo dopisz kolejne.";
  if (c.key === "new") {
    // Nowy projekt zaczęty dziś ma oba dni równe i to wciąż start
    return `Za mało dni, żeby ocenić tempo. Kondycję policzymy ${dm(c.evalOn!)}, 7 dni po ${c.from === p.start ? "starcie" : "wznowieniu"}. Zostało ${c.open} · termin ${dm(p.due)}.`;
  }
  const zapas = c.slack === null ? "bez prognozy" : c.slack >= 0 ? `zapas ${dni(c.slack)}` : `brakuje ${dni(-c.slack)}`;
  return `Tempo z ostatnich ${dni(c.span)}: ${ulamek(c.tempo)} zad./tydz. · zostało ${c.open} · prognoza ${
    c.forecast ? dm(c.forecast) : "brak (tempo 0)"
  } · termin ${dm(p.due)} · ${zapas}`;
}

// Zrobione w tym tygodniu z (zrobione + otwarte z terminem do końca tygodnia, razem z zaległymi)
export function weekTasks(p: Project, today: IsoDate, weekStart: "mon" | "sun"): { done: number; planned: number } {
  const { from, to } = viewRange("tydzien", today, weekStart);
  const done = p.tasks.filter((t) => t.doneOn !== null && t.doneOn >= from && t.doneOn <= to).length;
  return { done, planned: done + p.tasks.filter((t) => t.status !== "done" && t.due !== null && t.due <= to).length };
}

export function currentMilestone(p: Project, today: IsoDate): Milestone | null {
  return (
    p.milestones.find((m) => {
      const zadania = p.tasks.filter((t) => t.milestoneId === m.id);
      return zadania.length > 0 ? zadania.some((t) => t.status !== "done") : m.to >= today;
    }) ?? null
  );
}

export function milestoneState(
  p: Project,
  m: Milestone,
  today: IsoDate,
): { done: number; total: number; label: "zrobiony" | "niepełny" | "po terminie" | "w toku" | "zaczęty" | "planowany" } {
  const zadania = p.tasks.filter((t) => t.milestoneId === m.id);
  const total = zadania.length;
  const done = zadania.filter((t) => t.status === "done").length;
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

// Krótka nazwa kamienia z makiety: pierwsze słowo
const milestoneShort = (m: Pick<Milestone, "name">) => m.name.trim().split(/\s+/)[0];
// To samo tam, gdzie kamienie trzeba rozróżnić: „Etap 1” i „Etap 2” zostają całe
export const milestoneLabel = <T extends { id: string | null; name: string }>(m: T, all: T[]) => (all.some((x) => x.id !== m.id && milestoneShort(x) === milestoneShort(m)) ? m.name : milestoneShort(m));

export function planFor(p: Project, weekFrom: IsoDate): number | null {
  const plan = p.planHistory.filter((x) => x.from <= weekFrom).at(-1);
  return plan ? plan.h * 60 : null;
}

// Pięć najbliższych: terminy projektów w toku oraz ich otwarte zadania i kamienie, bez minionych
export function deadlines(d: ProjectsData): { date: IsoDate; title: string; sub: string; days: number; projectId: string }[] {
  const wToku = d.projects.filter((p) => p.status === "wip");
  // „jutro 9:00”, „pt. 20.11 9:00”
  const blok = (b: TaskBlock) => {
    const dzien = dniOd(d.today, b.date) <= 1 ? relDays(dniOd(d.today, b.date)) : `${DNI[weekdayOf(b.date)]} ${dm(b.date)}`;
    return ` · blok ${dzien} ${formatClockTime(Math.floor(b.startMin / 60), b.startMin % 60, d.clock).replace(/^0/, "")}`;
  };
  return [
    ...wToku.map((p) => {
      const open = p.tasks.filter((t) => t.status !== "done").length;
      const ile = open > 0 ? `${zostalo(open)} ${zadan(open).split(" ")[1]}` : p.tasks.length > 0 ? "wszystko zamknięte" : "bez zadań";
      return { date: p.due, title: p.title, sub: `termin projektu · ${ile}`, projectId: p.id };
    }),
    ...wToku.flatMap((p) =>
      p.tasks
        .filter((t) => t.status !== "done")
        .map((t) => ({ date: t.due, title: t.title, sub: `zadanie · ${p.title}${t.block ? blok(t.block) : ""}`, projectId: p.id })),
    ),
    ...wToku.flatMap((p) =>
      p.milestones
        // kamień kończący się razem z projektem powtarzałby jego termin
        .filter((m) => m.to !== p.due)
        .map((m) => ({ m, s: milestoneState(p, m, d.today) }))
        .filter(({ s }) => s.label !== "zrobiony")
        .map(({ m, s }) => ({ date: m.to, title: m.name, sub: `kamień · ${p.title}${s.total ? ` · ${s.done}/${s.total}` : ""}`, projectId: p.id })),
    ),
  ]
    .flatMap((x) => (x.date !== null && x.date >= d.today ? [{ ...x, date: x.date, days: dniOd(d.today, x.date) }] : []))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 5);
}

// Oś od początku dnia `from` do końca dnia `to`
export type Axis = { from: IsoDate; to: IsoDate };
// Miejsce na osi w %, przycięte do jej końców; shift: część doby (0.5 = południe, 1 = koniec dnia)
export const axisPct = (a: Axis, date: IsoDate, shift = 0): number =>
  Math.max(0, Math.min(100, ((dniOd(a.from, date) + shift) / (dniOd(a.from, a.to) + 1)) * 100));

const pierwszyDzien = (date: IsoDate, miesiace: number): IsoDate => {
  const [r, m] = date.split("-").map(Number);
  return new Date(Date.UTC(r, m - 1 + miesiace, 1)).toISOString().slice(0, 10);
};
// Oś portfela: 4 miesiące od bieżącego
export const timelineAxis = (today: IsoDate): Axis => ({ from: pierwszyDzien(today, 0), to: addDays(pierwszyDzien(today, 4), -1) });
export const timelineMonths = (today: IsoDate): { label: string; left: number }[] =>
  [0, 1, 2, 3].map((i) => {
    const dzien = pierwszyDzien(today, i);
    const [rok, mies] = dzien.split("-").map(Number);
    return { label: MIESIACE[mies - 1].slice(0, 3) + (mies === 1 ? ` ${rok}` : ""), left: axisPct(timelineAxis(today), dzien) };
  });

// Oś strony projektu: do terminu albo do końca ostatniego kamienia, jeśli wypada później; nie ma jej, gdy wszystko jest przed startem
export function projectAxis(p: Project): Axis | null {
  if (!p.start || !p.due) return null;
  const to = p.milestones.reduce((a, m) => (m.to > a ? m.to : a), p.due);
  return to >= p.start ? { from: p.start, to } : null;
}

// Położenia i szerokości w % osi portfela
export type TimelineRow = {
  project: Project;
  condition: Condition;
  bar: { left: number; width: number; cutStart: boolean; cutEnd: boolean } | null;
  // dlaczego nie ma paska; pusty, gdy jest
  none: string;
  // zamknięte zadania, % paska
  fill: number;
  milestones: { id: string; left: number; current: boolean }[];
  forecast: number | null;
  // od terminu do prognozy, gdy wypada później
  over: { left: number; width: number } | null;
  tip: string;
};

export function timeline(d: ProjectsData, areaId: string | null): TimelineRow[] {
  const os = timelineAxis(d.today);
  return d.projects
    .filter((p) => (p.status === "wip" || p.status === "plan") && (areaId === null || p.areaId === areaId))
    .sort((a, b) => Number(a.status === "plan") - Number(b.status === "plan") || wgTerminu(a, b))
    .map((p) => {
      const c = condition(p, d.today);
      const fill = p.status === "plan" || c.total === 0 ? 0 : Math.round((c.done / c.total) * 100);
      if (!p.start || !p.due) {
        const none = p.status === "wip" && !p.due ? "bez terminu" : p.due ? "bez startu" : "bez dat · dodaj start i termin";
        return { project: p, condition: c, bar: null, none, fill, milestones: [], forecast: null, over: null, tip: "Brak dat — nie ma paska na osi." };
      }
      // Pasek ma zawsze choć 1% i nie wychodzi poza oś
      const left = Math.min(99, axisPct(os, p.start));
      const koniec = axisPct(os, p.due, 1);
      const forecast = c.forecast ? axisPct(os, c.forecast, 0.5) : null;
      const biezacy = currentMilestone(p, d.today);
      const ocena = c.forecast
        ? ` · prognoza ${dm(c.forecast)} · ${c.label.toLowerCase()}`
        : c.key === "new"
          ? " · za wcześnie na ocenę"
          : p.status === "plan"
            ? " · planowany"
            : "";
      const kamienie = p.milestones.length > 0 ? ` · kamienie: ${p.milestones.map((m) => dm(m.to)).join(", ")}` : "";
      return {
        project: p,
        condition: c,
        bar: { left, width: Math.max(1, koniec - left), cutStart: p.start < os.from, cutEnd: p.due > os.to },
        none: "",
        fill,
        milestones: p.milestones
          .filter((m) => m.to >= os.from && m.to <= os.to)
          .map((m) => ({ id: m.id, left: axisPct(os, m.to, 0.5), current: m === biezacy })),
        forecast,
        over: forecast !== null && c.forecast! > p.due ? { left: koniec, width: Math.max(0, forecast - koniec) } : null,
        tip: `${dm(p.start)} → ${dm(p.due)} · ${c.done}/${c.total} zadań${ocena}${kamienie}`,
      };
    });
}

// Ile zadań zostało na koniec dnia: start, dni, w których liczba się zmienia, i dziś (w oddanym projekcie: dzień oddania)
export function burndown(p: Project, today: IsoDate): { actual: [IsoDate, number][]; forecastEnd: IsoDate | null } | null {
  if (!p.start || !p.due) return null;
  const koniec = p.finishedOn ?? today;
  const actual: [IsoDate, number][] = [];
  if (p.start <= koniec) {
    let zostaje = p.tasks.length;
    actual.push([p.start, zostaje]);
    for (const doneOn of p.tasks.flatMap((t) => t.doneOn ?? []).sort()) {
      if (doneOn > koniec) break;
      zostaje -= 1;
      const ostatni = actual[actual.length - 1];
      // kilka jednego dnia i zrobione przed startem to jeden punkt
      if (doneOn <= ostatni[0]) ostatni[1] = zostaje;
      else actual.push([doneOn, zostaje]);
    }
    if (actual[actual.length - 1][0] < koniec) actual.push([koniec, zostaje]);
  }
  return { actual, forecastEnd: condition(p, today).forecast };
}

// Sześć liczb portfela (CMProjects, tablica ro)
export function portfolioReadout(d: ProjectsData): Readout[] {
  const rok = d.today.slice(0, 4);
  const wToku = d.projects.filter((p) => p.status === "wip").map((p) => ({ p, c: condition(p, d.today), t: weekTasks(p, d.today, d.weekStart) }));
  const ile = (s: ProjectStatus) => d.projects.filter((p) => p.status === s).length;
  const zTerminem = wToku.filter((x) => x.p.due).sort((a, b) => wgTerminu(a.p, b.p));
  const zagrozone = zTerminem.filter((x) => x.c.key === "risk" || x.c.key === "late");
  const pierwszy = zagrozone[0];
  const nastepny = zTerminem.find((x) => x.p.due! >= d.today);
  const dniDoTerminu = nastepny ? dniOd(d.today, nastepny.p.due!) : 0;
  const zrobione = suma(wToku.map((x) => x.t.done));
  const zaplanowane = suma(wToku.map((x) => x.t.planned));
  const czas = suma(wToku.map((x) => x.p.weeks.at(-1)?.done ?? 0));
  const plan = suma(wToku.map((x) => x.p.planHours)) * 60;
  const procent = plan ? Math.round((czas / plan) * 100) : 0;
  const oddane = d.projects.filter((p) => p.status === "done" && p.finishedOn?.slice(0, 4) === rok).sort((a, b) => b.finishedOn!.localeCompare(a.finishedOn!));
  const ostatni = oddane[0];

  return [
    {
      k: "W toku",
      v: String(wToku.length),
      u: `z ${d.projects.length}`,
      bar: null,
      d: `${wToku.filter((x) => x.c.key === "ok").length} na czas`,
      tone: null,
      sub: `${ile("plan")} planowane · ${ile("hold")} wstrz.`,
      rows: [
        { k: "Kondycja z", v: "tempa i dni do terminu" },
        { k: "Tempo z", v: "ostatnich 14 dni" },
      ],
      note: "Projekty w stanie W toku. Przez pierwszy tydzień po starcie albo wznowieniu kondycja to „Za wcześnie”.",
    },
    {
      k: "Zagrożone",
      v: String(zagrozone.length),
      u: "",
      bar: null,
      d: pierwszy ? pierwszy.p.title : "wszystko na czas",
      dEnd: pierwszy && ` · ${pierwszy.c.forecast ? `prognoza ${dm(pierwszy.c.forecast)}` : "bez prognozy"}`,
      tone: pierwszy ? "dn" : "up",
      sub: pierwszy
        ? `termin ${dm(pierwszy.p.due!)} · ${
            pierwszy.c.slack === null ? "brak tempa" : pierwszy.c.slack < 0 ? `+${dni(-pierwszy.c.slack)}` : `zapas ${dni(pierwszy.c.slack)}`
          }`
        : "",
      rows: pierwszy ? [{ k: "Projekt", v: pierwszy.p.title }] : [],
      note: "Zagrożony: prognoza końca wypada później niż 3 dni przed terminem. Po terminie: termin minął, a zadania są otwarte.",
    },
    {
      k: "Najbliższy termin",
      v: nastepny ? String(dniDoTerminu) : "—",
      u: nastepny ? dni(dniDoTerminu).split(" ")[1] : "",
      bar: null,
      d: nastepny ? nastepny.p.title : "brak terminów",
      dEnd: nastepny && ` · ${dm(nastepny.p.due!)}`,
      tone: null,
      sub: !nastepny ? "" : nastepny.c.total ? `${zostalo(nastepny.c.open)} · ${nastepny.c.label.toLowerCase()}` : "bez zadań",
      rows: nastepny
        ? [
            { k: "Projekt", v: nastepny.p.title },
            { k: "Termin", v: formatDatePl(nastepny.p.due!) },
            { k: "Kiedy", v: relDays(dniDoTerminu) },
          ]
        : [],
      note: nastepny ? "" : "Żaden projekt w toku nie ma terminu.",
    },
    {
      k: "Zadania w tygodniu",
      v: String(zrobione),
      u: `/ ${zaplanowane}`,
      bar: null,
      d: `${zaplanowane ? Math.round((zrobione / zaplanowane) * 100) : 0}% planu tygodnia`,
      tone: null,
      sub: `zostało ${zaplanowane - zrobione} do ${d.weekStart === "mon" ? "niedzieli" : "soboty"}`,
      rows: wToku.map((x) => ({ k: x.p.title, v: `${x.t.done}/${x.t.planned}` })),
      note: `Zamknięte od ${d.weekStart === "mon" ? "poniedziałku" : "niedzieli"} z zaplanowanych na tydzień.`,
    },
    {
      k: "Czas w tygodniu",
      v: hm(czas),
      u: `/ ${plan / 60} h`,
      bar: Math.min(100, procent),
      d: `${procent}% · zostało ${hm(Math.max(0, plan - czas))}`,
      tone: null,
      sub: "",
      rows: wToku.map((x) => ({ k: x.p.title, v: `${hm(x.p.weeks.at(-1)?.done ?? 0)}/${hm(x.p.planHours * 60)}` })),
      note: "Ze zrobionych bloków w Kalendarzu przypiętych do projektów.",
    },
    {
      k: `Oddane w ${rok}`,
      v: String(oddane.length),
      u: "",
      bar: null,
      d: ostatni ? ostatni.title : "jeszcze żaden",
      dEnd: ostatni && ` · ${dm(ostatni.finishedOn!)}`,
      tone: null,
      sub: ostatni?.tasks.length ? `${ostatni.tasks.filter((t) => t.status === "done").length}/${ostatni.tasks.length} zadań` : "",
      rows: ostatni ? [{ k: "Projekt", v: ostatni.title }] : [],
      note: `Projekty oznaczone jako zrobione w ${rok} roku.`,
    },
  ];
}

// Sześć liczb strony projektu (CMProject, tablica ro). Wiersze i opis „Kondycji” są też dymkiem przy pasku kamieni.
export function projectReadout(p: Project, d: ProjectsData): Readout[] {
  const c = condition(p, d.today);
  const koniec = c.key === "done" || c.key === "all";
  const procent = c.total ? Math.round((c.done / c.total) * 100) : 0;
  const kamien = currentMilestone(p, d.today);
  const stan = kamien && milestoneState(p, kamien, d.today);
  const doTerminu = p.due ? dniOd(d.today, p.due) : 0;
  const godzina = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, d.clock);

  // Kondycja
  const zapas = c.slack === null ? "brak tempa" : dni(Math.abs(c.slack));
  const kondycjaWiersze = koniec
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
            { k: "Tempo", v: `${ulamek(c.tempo)} zad./tydz.` },
            { k: "Zostało", v: String(c.open) },
            { k: "Prognoza", v: c.forecast ? dm(c.forecast) : "—" },
            { k: "Termin", v: dm(p.due!) },
            { k: c.slack !== null && c.slack < 0 ? "Spóźnienie" : "Zapas", v: zapas },
          ];
  const kondycjaOpis =
    c.key === "new"
      ? "Za mało dni, żeby ocenić tempo. Kondycję policzymy 7 dni po starcie albo wznowieniu. "
      : c.key !== "none"
        ? ""
        : p.status === "wip"
          ? `${conditionTip(c, p, d.today)} `
          : `Projekt ${PROJECT_STATUS[p.status].toLowerCase()} — rhytm nie ocenia kondycji. `;
  const kondycja =
    c.key === "done"
      ? { d: c.open ? `pominięto ${zadan(c.open)}` : c.total ? "wszystko zrobione" : "bez zadań", sub: `oddany${p.finishedOn ? ` ${dm(p.finishedOn)}` : ""}` }
      : c.key === "all"
        ? { d: "wszystko zrobione", sub: "można zakończyć" }
        : c.key === "none"
          ? { d: "bez oceny", sub: p.status !== "wip" ? PROJECT_STATUS[p.status].toLowerCase() : p.due ? "bez zadań" : "bez terminu" }
          : c.key === "new"
            ? { d: "bez oceny", sub: `ocena od ${dm(c.evalOn!)}` }
            : {
                d: c.forecast ? `prognoza ${dm(c.forecast)}` : "bez prognozy",
                sub: c.slack === null ? zapas : c.slack < 0 ? `spóźnienie ${zapas}` : `zapas ${zapas} do ${dm(p.due!)}`,
              };

  // Termin
  const oddanyPrzed = p.due && p.finishedOn ? dniOd(p.finishedOn, p.due) : null;
  const termin = !p.due
    ? "bez terminu"
    : c.key !== "done"
      ? relDays(doTerminu)
      : oddanyPrzed === null
        ? "oddany"
        : oddanyPrzed > 0
          ? `${dni(oddanyPrzed)} przed czasem`
          : oddanyPrzed < 0
            ? `${dni(-oddanyPrzed)} po terminie`
            : "oddany w terminie";
  const dzien = p.start && p.due && p.due >= p.start && p.start <= d.today && c.key !== "done" ? { nr: dniOd(p.start, d.today) + 1, z: dniOd(p.start, p.due) + 1 } : null;

  // Tempo
  const okno = windowStart(c, d.today);
  const potrzeba = p.due && c.open > 0 && !koniec ? `potrzeba ${ulamek(doTerminu > 0 ? c.open / (doTerminu / 7) : c.open)}/tydz.` : "";

  // Czas i bloki; ostatni z weeks to bieżący tydzień
  const tydzien = viewRange("tydzien", d.today, d.weekStart);
  const czas = p.weeks.at(-1)?.done ?? 0;
  const plan = p.planHours * 60;
  const czasPct = Math.round((czas / plan) * 100);
  const bloki = [...p.future].sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);
  const blok = bloki[0];
  const zaIle = blok ? dniOd(d.today, blok.date) : 0;

  return [
    {
      k: "Postęp",
      v: c.total ? String(c.done) : "—",
      u: c.total ? `/ ${c.total}` : "",
      bar: procent,
      d: !c.total
        ? "brak zadań"
        : `${procent}% · ${c.key === "done" && c.open ? plPlural(c.open, "pominięte", "pominięte", "pominiętych") : plPlural(c.open, "otwarte", "otwarte", "otwartych")}`,
      tone: null,
      sub: kamien && stan ? `${milestoneLabel(kamien, p.milestones)} ${stan.done}/${stan.total}` : p.milestones.length ? `kamienie ${p.milestones.length}/${p.milestones.length}` : "",
      rows: [],
      note: `Zamknięte zadania ${
        p.milestones.length > 1 ? `ze wszystkich ${p.milestones.length} kamieni milowych` : "projektu"
      }. Przeniesienie karty do „Zrobione” od razu zmienia postęp, tempo i prognozę.`,
    },
    {
      k: "Kondycja",
      // wynik „14/24” stoi obok, w „Postępie”
      v: c.label.split(" · ")[0],
      u: "",
      nazwa: true,
      bar: null,
      ...kondycja,
      tone: koniec || c.key === "ok" ? "up" : c.key === "risk" || c.key === "late" ? "dn" : null,
      rows: kondycjaWiersze,
      note: `${kondycjaOpis}Na czas, gdy prognoza wypada co najmniej 3 dni przed terminem.`,
    },
    {
      k: "Termin",
      v: p.due ? dm(p.due) : "—",
      u: "",
      bar: null,
      d: termin,
      tone: p.due && c.key !== "done" && doTerminu < 0 ? "dn" : null,
      sub: p.start ? `start ${dm(p.start)}${dzien ? ` · dzień ${dzien.nr} z ${dzien.z}` : ""}` : "",
      rows: [
        ...(p.due ? [{ k: "Termin projektu", v: formatDatePl(p.due) }] : []),
        ...(p.start ? [{ k: "Start", v: formatDatePl(p.start) }] : []),
        ...(dzien ? [{ k: "Dziś", v: `${dzien.nr}. dzień z ${dzien.z}` }] : []),
      ],
      note: p.due ? "" : "Start i termin dodasz w „Edytuj”.",
    },
    // Poniżej 7 dni tempo nic nie mówi; przy „Po terminie” jest, bo z niego liczy się prognoza
    !c.total || (c.span < 7 && c.key !== "new" && c.key !== "late")
      ? { k: "Tempo", v: "—", u: "", bar: null, d: c.total ? "bez oceny" : "brak zadań", tone: null, sub: potrzeba, rows: [], note: "Tempo to zadania zamknięte w ostatnich 14 dniach, przeliczone na tydzień." }
      : c.key === "new"
        ? {
            k: "Tempo",
            v: "—",
            u: "",
            bar: null,
            d: "za wcześnie",
            tone: null,
            sub: potrzeba,
            rows: [
              { k: `Zamknięte od ${dm(okno)}`, v: String(c.closed) },
              { k: "Ocena od", v: dm(c.evalOn!) },
            ],
            note: "Tempo policzymy 7 dni po starcie albo wznowieniu.",
          }
        : {
            k: "Tempo",
            v: ulamek(c.tempo),
            u: "zad./tydz.",
            bar: null,
            d: `${zadan(c.closed)} w ${dni(c.span)}`,
            tone: null,
            sub: potrzeba,
            rows: [
              { k: "Okres", v: okno < d.today ? `${dm(okno)}–${dm(addDays(d.today, -1))} i dziś` : "dziś" },
              { k: "Zamknięte", v: String(c.closed) },
              { k: "Podzielone przez", v: `${ulamek(c.span / 7)} tyg.` },
            ],
            note: "Okno przesuwa się codziennie. Dzisiejszy dzień dolicza zadania, ale nie obniża tempa.",
          },
    {
      k: "Czas w tygodniu",
      v: hm(czas),
      u: `/ ${p.planHours} h`,
      bar: Math.min(100, czasPct),
      d: `${czasPct}% · ${czas >= plan ? "plan osiągnięty" : `zostało ${hm(plan - czas)}`}`,
      tone: null,
      sub: `tydz. ${weekLabel(tydzien.days.map((date) => ({ date })))}`,
      rows: [
        { k: "Wykonane", v: hm(czas) },
        { k: "Zaplanowane", v: hm(suma(bloki.filter((b) => b.date <= tydzien.to).map((b) => b.endMin - b.startMin))) },
        { k: "Plan", v: hm(plan) },
      ],
      note: `Wykonane to zrobione bloki z Kalendarza przypięte do ${p.title}. Zaplanowane jeszcze się nie liczą.`,
    },
    blok
      ? {
          k: "Następny blok",
          v: godzina(blok.startMin),
          u: zaIle <= 1 ? relDays(zaIle) : DNI[weekdayOf(blok.date)],
          bar: null,
          d: `${p.title} · ${blok.taskTitle ?? blok.title}`,
          tone: "up",
          sub: `${dm(blok.date)}, ${godzina(blok.startMin)}–${godzina(blok.endMin)} · ${ulamek((blok.endMin - blok.startMin) / 60)} h`,
          rows: [
            { k: blok.taskTitle ? "Zadanie" : "Blok", v: blok.taskTitle ?? blok.title },
            ...(bloki.length > 1
              ? [
                  {
                    k: "Kolejne",
                    v: bloki
                      .slice(1, 3)
                      .map((b) => `${b.date === d.today ? "dziś" : `${DNI[weekdayOf(b.date)]} ${dm(b.date)}`} ${godzina(b.startMin)}`)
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

// Filtr pokazuje tylko obszary z projektami; od piątego reszta jest pod „Więcej”, wybrany zawsze na wierzchu
export function filterAreas(d: ProjectsData, selected: string | null): { top: Area[]; rest: Area[] } {
  const pelne = d.areas.filter((a) => d.projects.some((p) => p.areaId === a.id));
  const top = pelne.slice(0, 4);
  const wybrany = pelne.find((a) => a.id === selected);
  if (wybrany && !top.includes(wybrany)) top[3] = wybrany;
  return { top, rest: pelne.filter((a) => !top.includes(a)) };
}
