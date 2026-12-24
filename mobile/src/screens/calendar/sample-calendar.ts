// The week from the mockup, for tests and for comparing screenshots with it
import { addDays } from "@/features/calendar/view-range";
import type { PhoneCalendar } from "@/features/phone/contract";

import { status } from "~/screens/today/sample-day";

import { rangeOf } from "./model";

export const MONDAY = "2026-11-16";
export const TODAY = "2026-11-17";

type Occurrence = PhoneCalendar["occurrences"][number];
type Sport = PhoneCalendar["sport"][number];
type Status = PhoneCalendar["statuses"][number]["status"];
type Extra = { once?: boolean; note?: string };

const CATEGORIES = [
  ["home", "Dom", "#a16207"],
  ["projects", "Projekty", "#7c3aed"],
  ["studies", "Studia", "#1d4ed8"],
  ["sport", "Sport", "#c2410c"],
];

// id, day (0 = Monday, November 16), from, to, title, category, its status this week
const BLOCKS: [string, number, number, number, string, string, Status, Extra?][] = [
  ["a1", 0, 8, 10, "Matematyka — ćwiczenia", "studies", null],
  ["a2", 0, 13, 15, "Systemy operacyjne", "studies", "done"],
  ["a3", 0, 19, 20.5, "Bazy danych — projekt", "projects", "partial"],
  ["b1", 1, 7, 7.5, "Poranna rutyna", "home", "done"],
  ["b2", 1, 10, 12.5, "rhytm — kod", "projects", "done"],
  ["b3", 1, 13, 14.5, "Wykład — Systemy operacyjne", "studies", null],
  ["b4", 1, 16, 17, "Bieg 10 km", "sport", null],
  ["b5", 1, 18.5, 20, "Nauka do kolokwium", "studies", null, { note: "Rozdziały 3 i 4 oraz zadania z ostatnich ćwiczeń." }],
  ["b6", 1, 21.5, 22, "Czytanie", "home", null],
  ["c1", 2, 7, 7.5, "Poranna rutyna", "home", null],
  ["c2", 2, 9, 11, "rhytm — kod", "projects", null, { once: true }],
  ["c3", 2, 12, 13.5, "Bazy danych — wykład", "studies", null],
  ["c4", 2, 15, 17, "Framer — strona klienta", "projects", null],
  ["d1", 3, 7, 7.75, "Bieg regeneracyjny 6 km", "sport", null],
  ["d2", 3, 10, 12, "Wykład — Matematyka", "studies", null],
  ["d3", 3, 14, 16, "Nauka C#", "studies", null],
  ["d4", 3, 19, 20, "Sprzątanie", "home", null],
  ["e1", 4, 9, 12, "rhytm — kod", "projects", null, { once: true }],
  ["e2", 4, 13, 15, "Framer — strona klienta", "projects", null],
  ["f3", 4, 15.5, 16.25, "Fryzjer", "home", null, { once: true }],
  ["f1", 5, 12, 13, "Zakupy", "home", null],
  ["f2", 5, 14, 16, "rhytm — landing", "projects", null],
  ["g1", 6, 19, 19.5, "Planowanie tygodnia", "home", null],
  ["g2", 6, 20, 21, "Czytanie", "home", null],
];

const WORKOUTS: [string, number, number, number, string, "gym" | "run"][] = [
  ["w1", 0, 17, 18.5, "Siłownia — plecy", "gym"],
  ["w2", 2, 18.5, 20, "Siłownia — nogi", "gym"],
  ["w3", 4, 17, 18.5, "Siłownia — klatka", "gym"],
  ["w4", 5, 9, 10.5, "Długi bieg 14 km", "run"],
];

const task = (id: string, blockId: string, date: string, title: string, done: boolean, projectTaskId: string | null = null) =>
  ({ id, block_id: blockId, occurrence_date: date, title, done, done_at: null, due_date: date, position: Number(id.slice(1)), project_task_id: projectTaskId }) as PhoneCalendar["tasks"][number];

// The way a past week went, the same every time
function pastStatus(date: string, from: number): "missed" | "done" {
  const day = Number(date.slice(8));
  const isMissed = from >= 17 ? (day + Math.round(from)) % 5 < 2 : (day * 3 + Math.round(from)) % 13 === 0;
  return isMissed ? "missed" : "done";
}

export function sampleCalendar(change: Partial<PhoneCalendar> = {}): PhoneCalendar {
  const range = change.range ?? rangeOf(TODAY);
  const weeks = Array.from({ length: 40 }, (_, i) => (i - 8) * 7);
  const isIn = (date: string) => date >= range.from && date <= range.to;

  const occurrences: Occurrence[] = [];
  const statuses: PhoneCalendar["statuses"] = [];
  for (const [blockId, day, from, to, title, categoryId, now, extra] of BLOCKS) {
    for (const shift of extra?.once ? [0] : weeks) {
      const date = addDays(MONDAY, day + shift);
      if (!isIn(date)) continue;
      const recurrence = extra?.once ? null : { freq: "weekly" as const };
      occurrences.push({ key: `${blockId}:${date}`, blockId, date, startMin: from * 60, durationMin: (to - from) * 60, title, categoryId, note: extra?.note ?? null, remind: true, recurring: recurrence !== null, recurrence, modified: false });
      const value = shift < 0 ? pastStatus(date, from) : shift === 0 ? now : null;
      if (value) statuses.push(status(blockId, date, value));
    }
  }
  const sport = WORKOUTS.flatMap(([id, day, from, to, title, kind]) =>
    weeks.map((shift): Sport => {
      const date = addDays(MONDAY, day + shift);
      const isDone = date < TODAY;
      return { key: `t:${id}:${date}`, kind, sessionId: isDone ? `${id}-${date}` : null, templateId: kind === "gym" ? id : null, date, startMin: from * 60, durationMin: (to - from) * 60, title, planned: !isDone, showInCalendar: true, startLocal: null, endLocal: null, distanceKm: kind === "run" ? 14 : null, durationS: isDone ? 5050 : null, kcal: null, difficulty: null, runKind: null, note: null } as Sport;
    }),
  ).filter((item) => isIn(item.date) && !(change.trips && item.date >= "2027-02-12" && item.date <= "2027-02-16"));

  const project = { id: "p3", title: "rhytm v3", status: "wip" as const, color: 0, origin: "project" as const };
  return {
    profile: { timezone: "Europe/Warsaw", weekStart: "mon", clock: "24", currency: "zł", autoRoutines: true },
    layers: { showSport: true, showRenewals: true, showPages: true },
    hasHealth: true,
    hasBlocks: true,
    range,
    today: TODAY,
    categories: CATEGORIES.map(([id, name, color], position) => ({ id, name, color, position }) as unknown as PhoneCalendar["categories"][number]),
    occurrences,
    statuses,
    statusSince: "2026-09-01",
    tasks: [
      task("t1", "a1", MONDAY, "Zadania 1–5", true),
      task("t2", "a1", MONDAY, "Całki — przykłady", false),
      task("t3", "a1", MONDAY, "Notatki na czysto", false),
      task("t4", "b4", TODAY, "Rozgrzewka 10 min", true),
      task("t5", "b4", TODAY, "8 km w tempie 5:30", false),
      task("t6", "b4", TODAY, "Rozciąganie po biegu", false),
      task("t7", "b5", TODAY, "Procesy i wątki", false),
      task("t8", "b5", TODAY, "Szeregowanie", false),
      task("t9", "b5", TODAY, "Pamięć wirtualna", false),
      task("t10", "b5", TODAY, "Test próbny", false),
      task("t11", "c2", addDays(MONDAY, 2), "Projekty", false, "pt7"),
    ],
    taskProjects: { pt7: "rhytm v3" },
    projects: [project, { id: "p4", title: "Framer — strona klienta", status: "wip", color: 1, origin: "project" }],
    projectCategoryId: "projects",
    seriesStarts: Object.fromEntries(BLOCKS.filter(([, , , , , , , extra]) => !extra?.once).map(([id, day]) => [id, addDays(MONDAY, day - 56)])),
    blockProjects: { b2: project, c2: project, e1: project, f2: project },
    habits: [],
    checks: [],
    progress: [],
    sport,
    renewals: [
      { key: "r1", rowId: "r1", fieldId: "f", pageId: "p", pageTitle: "Subskrypcje", date: "2026-11-18", next: "2026-12-18", title: "Netflix", amount: 43, cycle: "month" as const, categoryName: "Kategoria", categoryLabel: "Rozrywka" },
      { key: "r2", rowId: "r2", fieldId: "f", pageId: "p", pageTitle: "Subskrypcje", date: "2026-11-21", next: "2026-12-21", title: "Spotify", amount: 23.99, cycle: "month" as const, categoryName: "Kategoria", categoryLabel: "Muzyka" },
    ].filter((item) => isIn(item.date)),
    terms: [{ key: "term:1", id: "1", courseId: "k1", courseTitle: "Sieci komputerowe — CCNA 1", name: "Test modułu 7", date: "2026-11-19", startMin: 1020, done: false }].filter((item) => isIn(item.date)),
    pageDates: [{ key: "page:1", rowId: "1", pageId: "z", pageTitle: "Zakupy", fieldId: "f2", fieldName: "Termin", title: "Krzesło", date: "2026-11-20" }].filter((item) => isIn(item.date)),
    trips: null,
    busy: occurrences.filter((o) => o.date >= TODAY && o.date <= addDays(TODAY, 8)).map((o) => ({ day: o.date, startMin: o.startMin, endMin: o.startMin + o.durationMin })),
    ...change,
  };
}

const LISBON = "2027-02-12";
const point = (id: string, day: number, startMin: number, endMin: number | null, title: string, cost: number, place: string, atStay = false) => ({ id, day, startMin, endMin, title, cost, inCalendar: true, place, address: "", at: null, kind: "place", atStay, createdAt: "2026-11-01T08:00:00Z" });

// "Lizbona", February 12–16, with the regular blocks of those days skipped
export function sampleTrip(): NonNullable<PhoneCalendar["trips"]> {
  return {
    context: { timezone: "Europe/Warsaw", currency: "zł", clock: "24" },
    trips: [
      {
        trip: { id: "lis", title: "Lizbona", country: "Portugalia", route: "WAW → LIS", at: null, tz: "Europe/Lisbon", start: LISBON, end: "2027-02-16", people: 1, budget: 0, stay: "Casa Alfama", stayAddress: "", stayAt: null, template: null, color: "#0e7490", inCalendar: true, inMoney: true, keep: ["Czytanie"], restored: [], createdAt: "2026-11-01T08:00:00Z" },
        points: [point("p1", 1, 900, null, "Zameldowanie, spacer po Alfamie", 0, "", true), point("p2", 3, 600, null, "Pociąg do Sintry", 1800, "Dworzec Rossio"), point("p3", 3, 720, 900, "Pałac Pena", 19000, "Sintra")],
        bookings: [
          { id: "f1", kind: "flight", title: "WAW → LIS", details: "", code: "QX7R2M", price: 0, per: "group", date: LISBON, startMin: 395, endMin: 620, date2: "2027-02-16", start2: 1180, end2: 35, inCalendar: true, dueDate: null, createdAt: "2026-11-01T08:00:00Z" },
          { id: "s1", kind: "stay", title: "Casa Alfama", details: "", code: "", price: 62000, per: "group", date: null, startMin: null, endMin: null, date2: null, start2: null, end2: null, inCalendar: true, dueDate: LISBON, createdAt: "2026-11-01T08:00:00Z" },
        ],
        items: [],
        payments: [],
      } as unknown as NonNullable<PhoneCalendar["trips"]>["trips"][number],
    ],
    skips: [
      { key: "b:c2:2027-02-12", tripId: "lis", categoryId: "projects", date: LISBON, startMin: 540, endMin: 720, title: "rhytm — kod", color: null },
      { key: "t:w3:2027-02-12", tripId: "lis", categoryId: null, date: LISBON, startMin: 1020, endMin: 1110, title: "Siłownia — klatka", color: null },
    ],
  };
}
