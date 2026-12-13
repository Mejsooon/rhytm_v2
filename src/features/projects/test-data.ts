// Dane testowe Projektów z makiet CMProjects i CMProject (dziś = wtorek 17.11.2026, 16:20).
// Wspólne dla testów reguł i ekranów oraz stron podglądowych.
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { BusySlot } from "@/features/learn/course-model";
import type { Area, Project, ProjectsData, Task } from "./model";

export const DZIS = "2026-11-17";

// AR z makiety; id = nazwa
export const OBSZARY: Area[] = ["Studia", "Własne", "Klient", "Praca"].map((name) => ({ id: name, name }));

// BUSY z makiety: dzień (0 = pn), od, do, tytuł; powtórzone przez 14 dni od dziś
export const ZAJETE: BusySlot[] = Array.from({ length: 14 }, (_, i) => addDays(DZIS, i)).flatMap((day) =>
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
    .filter(([dzien]) => dzien + 1 === weekdayOf(day))
    .map(([, od, koniec, title]) => ({ day, startMin: od * 60, endMin: koniec * 60, title })),
);

export const zadanie = (o: Partial<Task> = {}): Task => ({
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

// n zadań o kolejnych id; wspólne dla zrobionych i otwartych
export const zadania = (n: number, o: Partial<Task> = {}): Task[] =>
  Array.from({ length: n }, (_, i) => zadanie({ id: `${o.doneOn ?? "otwarte"}-${i}`, title: `Zadanie ${i + 1}`, ...o }));

// 6 tygodni od poniedziałku, rosnąco; ostatni jest bieżący
const tygodnie = (...minuty: number[]) => Array.from({ length: 6 }, (_, i) => ({ from: addDays("2026-10-12", i * 7), done: minuty[i] ?? 0 }));

export const projekt = (o: Partial<Project> = {}): Project => ({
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
  weeks: tygodnie(),
  log: [],
  logCount: 0,
  ...o,
});

// T0 z makiety CMProject: nazwa, kamień, status, priorytet, termin, zrobione dnia
const ZADANIA_V3: Task[] = (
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
  zadanie({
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

// BASE z makiety CMProjects. Makieta trzyma same liczby; zadania są dobrane tak, żeby dały te same.
export const PROJEKTY: Project[] = [
  projekt({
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
    tasks: ZADANIA_V3,
    future: [
      { blockId: "b1", title: "rhytm — kod", taskTitle: "Projekty", date: "2026-11-18", startMin: 540, endMin: 660, origin: "project", foreign: false },
      { blockId: "b2", title: "rhytm — kod", taskTitle: "Ustawienia i kosz", date: "2026-11-20", startMin: 540, endMin: 720, origin: "project", foreign: false },
      { blockId: "b3", title: "rhytm — landing", taskTitle: null, date: "2026-11-21", startMin: 840, endMin: 960, origin: "calendar", foreign: false },
    ],
    doneWeek: [{ key: "r:2026-11-17", title: "rhytm — kod", date: "2026-11-17", startMin: 600, endMin: 750 }],
    weeks: tygodnie(0, 0, 90, 420, 570, 150),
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
  projekt({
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
      zadanie({ id: "dr-1", title: "Model danych", doneOn: "2026-10-28" }),
      zadanie({ id: "dr-2", title: "Schemat SQL", doneOn: "2026-11-10" }),
      zadanie({ id: "dr-3", title: "Dane testowe", milestoneId: "dr1", doneOn: "2026-11-16" }),
      zadanie({ id: "dr-4", title: "Procedury i wyzwalacze", milestoneId: "dr1", due: "2026-11-13" }),
      zadanie({ id: "dr-5", title: "Raport końcowy", milestoneId: "dr1", due: "2026-11-15" }),
    ],
    doneWeek: [{ key: "bd:2026-11-16", title: "Bazy danych — projekt", date: "2026-11-16", startMin: 1140, endMin: 1230 }],
    weeks: tygodnie(0, 0, 0, 0, 0, 90),
  }),
  projekt({
    id: "fb",
    title: "Strona Fanaberia",
    areaId: "Klient",
    start: "2026-11-03",
    due: "2026-11-30",
    // Makieta ma 3 zamknięte w oknie przy 2 zrobionych; wznowienie 8.11 daje jej prognozę 26.11 z dwóch
    resumedOn: "2026-11-08",
    repo: "framer.com/fanaberia",
    planHistory: [{ from: "2026-11-16", h: 3 }],
    color: 2,
    milestones: [{ id: "fb1", name: "Podstrony", from: "2026-11-10", to: "2026-11-30" }],
    tasks: [
      zadanie({ id: "fb-1", title: "Strona główna", doneOn: "2026-11-16" }),
      zadanie({ id: "fb-2", title: "Menu i stopka", doneOn: "2026-11-17" }),
      zadanie({ id: "fb-3", title: "Oferta", milestoneId: "fb1", due: "2026-11-15" }),
      zadanie({ id: "fb-4", title: "Kontakt", milestoneId: "fb1" }),
    ],
    future: [
      { blockId: "b4", title: "Framer — strona klienta", taskTitle: null, date: "2026-11-18", startMin: 900, endMin: 1020, origin: "calendar", foreign: false },
      { blockId: "b5", title: "Framer — strona klienta", taskTitle: null, date: "2026-11-20", startMin: 780, endMin: 900, origin: "calendar", foreign: false },
    ],
  }),
  projekt({
    id: "lr",
    title: "LeetRepeat",
    status: "hold",
    start: "2026-09-01",
    repo: "leetrepeat",
    color: 4,
    tasks: [...zadania(2, { doneOn: "2026-09-20" }), zadanie({ id: "lr-3", title: "Powtórki" })],
  }),
  projekt({
    id: "pm",
    title: "Password Manager",
    status: "hold",
    start: "2026-08-15",
    repo: "password_manager_dev",
    color: 5,
    tasks: [zadanie({ id: "pm-1", title: "Szyfrowanie", doneOn: "2026-08-30" }), zadanie({ id: "pm-2", title: "Import haseł" })],
  }),
  projekt({ id: "ns", title: "NetScope", status: "plan", start: "2027-01-05", due: "2027-02-15", repo: "netscope", tasks: zadania(2) }),
  projekt({
    id: "cl",
    title: "Chainlock",
    start: "2026-11-14",
    due: "2027-01-10",
    repo: "chainlock",
    planHours: 1,
    planHistory: [{ from: "2026-11-09", h: 1 }],
    color: 3,
    milestones: [{ id: "cl1", name: "Model zagrożeń", from: "2026-11-14", to: "2027-01-10" }],
    tasks: [zadanie({ id: "cl-1", title: "Zakres", milestoneId: "cl1", doneOn: "2026-11-15" }), ...zadania(5, { milestoneId: "cl1" })],
  }),
  projekt({
    id: "v2",
    title: "rhytm v2",
    status: "done",
    start: "2026-10-01",
    due: "2026-11-13",
    finishedOn: "2026-11-13",
    repo: "rhytm",
    color: 1,
    tasks: [zadanie({ id: "v2-1", title: "Wydanie web", doneOn: "2026-11-11" }), zadanie({ id: "v2-2", title: "Poprawki", doneOn: "2026-11-13" })],
  }),
];

export const projectsData = (o: Partial<ProjectsData> = {}): ProjectsData => ({
  today: DZIS,
  nowMin: 980,
  timezone: "Europe/Warsaw",
  clock: "24",
  weekStart: "mon",
  areas: OBSZARY,
  projects: PROJEKTY,
  lastAreaId: null,
  ...o,
});
