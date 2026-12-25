// Test data from the mockups CMProjects and CMProject (today = Tuesday 17.11.2026, 16:20)
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { BusySlot } from "@/features/learn/course-model";
import type { Area, Project, ProjectsData, Task } from "./model";

export const TODAY = "2026-11-17";

// id = name
export const AREAS: Area[] = ["Studia", "Własne", "Klient", "Praca"].map((name) => ({ id: name, name }));

// day (0 = Monday), from, to, title; repeated for 14 days from today
export const BUSY: BusySlot[] = Array.from({ length: 14 }, (_, i) => addDays(TODAY, i)).flatMap((day) =>
  (
    [
      [0, 8, 10, "Matematyka — ćwiczenia"], [0, 13, 15, "Systemy operacyjne"], [0, 17, 18.5, "Siłownia — plecy"],
      [0, 19, 20.5, "Bazy danych — projekt"], [1, 7, 7.5, "Poranna rutyna"], [1, 10, 12.5, "rhytm — kod"],
      [1, 13, 14.5, "Wykład — Systemy operacyjne"], [1, 16, 17, "Bieg 10 km"], [1, 18.5, 20, "Nauka do kolokwium"],
      [1, 21.5, 22, "Czytanie"], [2, 7, 7.5, "Poranna rutyna"], [2, 9, 11, "rhytm — kod"], [2, 12, 13.5, "Bazy danych — wykład"],
      [2, 15, 17, "Framer — strona klienta"], [2, 18.5, 20, "Siłownia — nogi"], [3, 7, 7.75, "Bieg regeneracyjny 6 km"],
      [3, 10, 12, "Wykład — Matematyka"], [3, 14, 16, "Nauka C#"], [3, 19, 20, "Sprzątanie"], [4, 9, 12, "rhytm — kod"],
      [4, 13, 15, "Framer — strona klienta"], [4, 17, 18.5, "Siłownia — klatka"], [5, 9, 10.5, "Długi bieg 15 km"],
      [5, 12, 13, "Zakupy"], [5, 14, 16, "rhytm — landing"], [6, 19, 19.5, "Planowanie tygodnia"], [6, 20, 21, "Czytanie"],
    ] as const
  )
    .filter(([weekday]) => weekday + 1 === weekdayOf(day))
    .map(([, from, to, title]) => ({ day, startMin: from * 60, endMin: to * 60, title })),
);

export const makeTask = (o: Partial<Task> = {}): Task => ({
  id: "z",
  title: "Zadanie",
  milestoneId: null,
  status: o.doneOn ? "done" : "todo",
  priority: "mid",
  due: null,
  doneOn: null,
  note: "",
  updatedAt: "2026-11-01T12:00:00+00:00",
  block: null,
  future: o.block ? [o.block] : [],
  ...o,
});

export const makeTasks = (n: number, o: Partial<Task> = {}): Task[] =>
  Array.from({ length: n }, (_, i) => makeTask({ id: `${o.doneOn ?? "otwarte"}-${i}`, title: `Zadanie ${i + 1}`, ...o }));

// 6 weeks from Monday, ascending; the last one is the current week
const weeks = (...minutes: number[]) => Array.from({ length: 6 }, (_, i) => ({ from: addDays("2026-10-12", i * 7), done: minutes[i] ?? 0 }));

export const makeProject = (o: Partial<Project> = {}): Project => ({
  id: "p",
  title: "Projekt",
  areaId: "Własne",
  status: "wip",
  start: null,
  due: null,
  finishedOn: null,
  resumedOn: null,
  repo: "",
  description: "",
  planHours: 3,
  planHistory: [],
  series: null,
  plan: null,
  color: 0,
  updatedAt: "2026-11-01T12:00:00+00:00",
  milestones: [],
  tasks: [],
  future: [],
  seriesDays: [],
  doneWeek: [],
  weeks: weeks(),
  log: [],
  logCount: 0,
  ...o,
});

// name, milestone, status, priority, due date, done on
const TASKS_V3: Task[] = (
  [
    ["Dziś", "m1", "done", "mid", null, "2026-11-03"], ["Kalendarz", "m1", "done", "mid", null, "2026-11-05"],
    ["Sport", "m1", "done", "mid", null, "2026-11-09"], ["Nawyki i sen", "m1", "done", "mid", null, "2026-11-12"],
    ["Pieniądze", "m1", "done", "mid", null, "2026-11-14"], ["Nauka", "m1", "done", "mid", null, "2026-11-16"],
    ["Projekty", "m1", "doing", "hi", "2026-11-18", null], ["Ustawienia i kosz", "m1", "todo", "mid", "2026-11-22", null],
    ["Tokeny shadcn", "m2", "done", "hi", null, "2026-11-02"], ["Pasek boczny", "m2", "done", "mid", null, "2026-11-04"],
    ["Readout", "m2", "done", "mid", null, "2026-11-06"], ["Panele", "m2", "done", "mid", null, "2026-11-07"],
    ["Tabela", "m2", "done", "mid", null, "2026-11-10"], ["Okna", "m2", "done", "mid", null, "2026-11-13"],
    ["Wykresy", "m2", "todo", "hi", "2026-11-30", null], ["Migracja Dziś", "m2", "todo", "mid", "2026-12-03", null],
    ["Migracja Sport", "m2", "todo", "mid", "2026-12-05", null], ["Konfiguracja Expo", "m3", "done", "mid", null, "2026-11-06"],
    ["Ikona aplikacji", "m3", "done", "lo", null, "2026-11-08"], ["Nawigacja dolna", "m3", "todo", "mid", "2026-12-08", null],
    ["Dziś mobile", "m3", "todo", "mid", "2026-12-10", null], ["Sport mobile", "m3", "todo", "lo", "2026-12-12", null],
    ["Testy e2e", "m3", "todo", "mid", "2026-12-14", null], ["Wydanie TestFlight", "m3", "todo", "hi", "2026-12-15", null],
  ] as const
).map(([title, milestoneId, status, priority, due, doneOn], i) =>
  makeTask({
    id: `t${i + 1}`,
    title,
    milestoneId,
    status,
    priority,
    due,
    doneOn,
    note: title === "Projekty" ? "Portfel i strona projektu w stylu Data Design; kondycja liczona z tempa zadań." : "",
    block:
      title === "Projekty"
        ? { blockId: "b1", rowId: "w1", date: "2026-11-18", startMin: 540, endMin: 660, own: true }
        : title === "Ustawienia i kosz"
          ? { blockId: "b2", rowId: "w2", date: "2026-11-20", startMin: 540, endMin: 720, own: true }
          : null,
  }),
);

// The mockup holds only numbers; the tasks are chosen so that they give the same ones
export const PROJECTS: Project[] = [
  makeProject({
    id: "v3",
    title: "rhytm v3",
    start: "2026-11-01",
    due: "2026-12-15",
    repo: "rhytm-v3",
    description: "Redesign makiet w stylu Data Design, przeniesienie do kodu i wydanie na telefon.",
    planHours: 8,
    planHistory: [{ from: "2026-11-02", h: 8 }],
    color: 0,
    milestones: [
      { id: "m1", name: "Makiety Data Design", from: "2026-11-01", to: "2026-11-24" },
      { id: "m2", name: "Komponenty w kodzie", from: "2026-11-25", to: "2026-12-05" },
      { id: "m3", name: "Telefon i wydanie", from: "2026-12-06", to: "2026-12-15" },
    ],
    tasks: TASKS_V3,
    future: [
      { blockId: "b1", day: "2026-11-18", title: "rhytm — kod", taskTitle: "Projekty", date: "2026-11-18", startMin: 540, endMin: 660, origin: "project", foreign: false },
      { blockId: "b2", day: "2026-11-20", title: "rhytm — kod", taskTitle: "Ustawienia i kosz", date: "2026-11-20", startMin: 540, endMin: 720, origin: "project", foreign: false },
      { blockId: "b3", day: "2026-11-21", title: "rhytm — landing", taskTitle: null, date: "2026-11-21", startMin: 840, endMin: 960, origin: "calendar", foreign: false },
    ],
    doneWeek: [{ key: "r:2026-11-17", title: "rhytm — kod", date: "2026-11-17", startMin: 600, endMin: 750 }],
    weeks: weeks(0, 0, 90, 420, 570, 150),
    log: [
      { day: "2026-11-16", text: "zrobione: Nauka" },
      { day: "2026-11-14", text: "zrobione: Pieniądze" },
      { day: "2026-11-13", text: "zrobione: Okna" },
      { day: "2026-11-12", text: "termin Komponentów → 05.12" },
      { day: "2026-11-12", text: "zrobione: Nawyki i sen" },
      { day: "2026-11-10", text: "zrobione: Tabela" },
    ],
    logCount: 6,
  }),
  makeProject({
    id: "dr",
    title: "Projekt z baz danych — drony",
    areaId: "Studia",
    start: "2026-10-20",
    due: "2026-11-20",
    planHours: 4,
    planHistory: [{ from: "2026-11-16", h: 4 }],
    color: 1,
    milestones: [{ id: "dr1", name: "Implementacja", from: "2026-11-03", to: "2026-11-20" }],
    tasks: [
      makeTask({ id: "dr-1", title: "Model danych", doneOn: "2026-10-28" }),
      makeTask({ id: "dr-2", title: "Schemat SQL", doneOn: "2026-11-10" }),
      makeTask({ id: "dr-3", title: "Dane testowe", milestoneId: "dr1", doneOn: "2026-11-16" }),
      makeTask({ id: "dr-4", title: "Procedury i wyzwalacze", milestoneId: "dr1", due: "2026-11-13" }),
      makeTask({ id: "dr-5", title: "Raport końcowy", milestoneId: "dr1", due: "2026-11-15" }),
    ],
    doneWeek: [{ key: "bd:2026-11-16", title: "Bazy danych — projekt", date: "2026-11-16", startMin: 1140, endMin: 1230 }],
    weeks: weeks(0, 0, 0, 0, 0, 90),
  }),
  makeProject({
    id: "fb",
    title: "Strona Fanaberia",
    areaId: "Klient",
    start: "2026-11-03",
    due: "2026-11-30",
    // The mockup has 3 closed in the window with 2 done; resuming on 8.11 gives its forecast of 26.11 from two
    resumedOn: "2026-11-08",
    repo: "framer.com/fanaberia",
    planHistory: [{ from: "2026-11-16", h: 3 }],
    color: 2,
    milestones: [{ id: "fb1", name: "Podstrony", from: "2026-11-10", to: "2026-11-30" }],
    tasks: [
      makeTask({ id: "fb-1", title: "Strona główna", doneOn: "2026-11-16" }),
      makeTask({ id: "fb-2", title: "Menu i stopka", doneOn: "2026-11-17" }),
      makeTask({ id: "fb-3", title: "Oferta", milestoneId: "fb1", due: "2026-11-15" }),
      makeTask({ id: "fb-4", title: "Kontakt", milestoneId: "fb1" }),
    ],
    future: [
      { blockId: "b4", day: "2026-11-18", title: "Framer — strona klienta", taskTitle: null, date: "2026-11-18", startMin: 900, endMin: 1020, origin: "calendar", foreign: false },
      { blockId: "b5", day: "2026-11-20", title: "Framer — strona klienta", taskTitle: null, date: "2026-11-20", startMin: 780, endMin: 900, origin: "calendar", foreign: false },
    ],
  }),
  makeProject({
    id: "lr",
    title: "LeetRepeat",
    status: "hold",
    start: "2026-09-01",
    repo: "leetrepeat",
    color: 4,
    tasks: [...makeTasks(2, { doneOn: "2026-09-20" }), makeTask({ id: "lr-3", title: "Powtórki" })],
  }),
  makeProject({
    id: "pm",
    title: "Password Manager",
    status: "hold",
    start: "2026-08-15",
    repo: "password_manager_dev",
    color: 5,
    tasks: [makeTask({ id: "pm-1", title: "Szyfrowanie", doneOn: "2026-08-30" }), makeTask({ id: "pm-2", title: "Import haseł" })],
  }),
  makeProject({ id: "ns", title: "NetScope", status: "plan", start: "2027-01-05", due: "2027-02-15", repo: "netscope", tasks: makeTasks(2) }),
  makeProject({
    id: "cl",
    title: "Chainlock",
    start: "2026-11-14",
    due: "2027-01-10",
    repo: "chainlock",
    planHours: 1,
    planHistory: [{ from: "2026-11-09", h: 1 }],
    color: 3,
    milestones: [{ id: "cl1", name: "Model zagrożeń", from: "2026-11-14", to: "2027-01-10" }],
    tasks: [makeTask({ id: "cl-1", title: "Zakres", milestoneId: "cl1", doneOn: "2026-11-15" }), ...makeTasks(5, { milestoneId: "cl1" })],
  }),
  makeProject({
    id: "v2",
    title: "rhytm v2",
    status: "done",
    start: "2026-10-01",
    due: "2026-11-13",
    finishedOn: "2026-11-13",
    repo: "rhytm",
    color: 1,
    tasks: [makeTask({ id: "v2-1", title: "Wydanie web", doneOn: "2026-11-11" }), makeTask({ id: "v2-2", title: "Poprawki", doneOn: "2026-11-13" })],
  }),
];

export const projectsData = (o: Partial<ProjectsData> = {}): ProjectsData => ({
  today: TODAY,
  nowMin: 980,
  timezone: "Europe/Warsaw",
  clock: "24",
  weekStart: "mon",
  areas: AREAS,
  projects: PROJECTS,
  lastAreaId: null,
  ...o,
});
