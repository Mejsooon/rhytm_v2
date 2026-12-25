// The Tuesday from the mockup, for tests and for comparing screenshots with it.
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { PhoneToday } from "@/features/phone/contract";

export const TUESDAY = "2026-11-17";
export const LOADED_AT = Date.parse("2026-11-17T06:00:00Z");
// Warsaw is an hour ahead of UTC in November
export const at = (time: string, day = TUESDAY) => new Date(`${day}T${time}:00+01:00`);

type Occurrence = PhoneToday["occurrences"][number];
type Status = PhoneToday["statuses"][number];
type Habit = PhoneToday["habits"][number];

export function occurrence(blockId: string, date: string, startMin: number, durationMin: number, title: string, categoryId: string | null, recurring = false): Occurrence {
  return { key: `${blockId}:${date}`, blockId, date, startMin, durationMin, title, categoryId, note: null, remind: true, recurring, recurrence: null, modified: false };
}

export const status = (blockId: string, date: string, value: Status["status"]): Status => ({ blockId, date, status: value, reason: null, decidedAt: `${date}T21:00:00Z`, moves: 0, movedAt: null });

const task = (id: string, blockId: string, title: string, done: boolean, projectTaskId: string | null = null) =>
  ({ id, block_id: blockId, occurrence_date: TUESDAY, title, done, position: Number(id.slice(1)), project_task_id: projectTaskId }) as PhoneToday["tasks"][number];

export const habit = (id: string, name: string, remindAt: string | null = null): Habit => ({
  id,
  name,
  remindAt,
  showOnToday: true,
  createdAt: "2026-09-01T08:00:00Z",
  schedules: [{ validFrom: "2026-09-01", type: "daily", weekdays: [], timesPerWeek: null }],
  goalQty: null,
  goalUnit: null,
  countsReading: false,
  icon: "check" as Habit["icon"],
  color: "green" as Habit["color"],
  links: [],
});

const lastDays = (n: number, withToday = false) => Array.from({ length: n }, (_, i) => addDays(TUESDAY, -i - (withToday ? 0 : 1)));

export function sampleDay(change: Partial<PhoneToday> = {}): PhoneToday {
  // Four weeks: 24 of 26 done in the morning, 8 of 13 in the evening
  const mornings = lastDays(25).map((date, i) => ({ date, id: `m${i}`, value: i % 13 === 5 ? ("missed" as const) : ("done" as const) }));
  const evenings = lastDays(26)
    .filter((_, i) => i % 2 === 0)
    .map((date, i) => ({ date, id: `e${i}`, value: i === 0 || i % 3 === 2 ? ("missed" as const) : ("done" as const) }));
  return {
    profile: { timezone: "Europe/Warsaw", weekStart: "mon", clock: "24", currency: "zł", displayName: "Mejson", sleepGoalMin: 480, sleepBedtime: "23:30", confirmAsk: true, eveningSummary: true, eveningSummaryMin: 1260, autoRoutines: true },
    hasHealth: true,
    today: TUESDAY,
    trip: null,
    firstSteps: { hidden: true, done: { blok: true, nawyk: true, sen: true, trening: true, push: true } },
    hasStats: true,
    categories: [
      ["home", "Dom", "#a16207"],
      ["projects", "Projekty", "#7c3aed"],
      ["studies", "Studia", "#1d4ed8"],
      ["sport", "Sport", "#c2410c"],
    ].map(([id, name, color], position) => ({ id, name, color, position }) as unknown as PhoneToday["categories"][number]),
    occurrences: [
      ...mornings.map(({ date, id }) => occurrence(id, date, 600, weekdayOf(date) > 5 ? 90 : 150, "rhytm — kod", "projects")),
      ...evenings.map(({ date, id }) => occurrence(id, date, 1110, 90, "Nauka", "studies")),
      occurrence("routine", TUESDAY, 420, 30, "Poranna rutyna", "home", true),
      occurrence("code", TUESDAY, 600, 150, "rhytm — kod", "projects"),
      occurrence("lecture", TUESDAY, 780, 90, "Wykład — SO", "studies"),
      occurrence("run", TUESDAY, 960, 60, "Bieg 10 km", "sport"),
      occurrence("exam", TUESDAY, 1110, 90, "Nauka do kolokwium", "studies"),
      occurrence("reading", TUESDAY, 1290, 30, "Czytanie", "home", true),
      occurrence("routine", addDays(TUESDAY, 1), 420, 30, "Poranna rutyna", "home", true),
      occurrence("gym", addDays(TUESDAY, 2), 1020, 60, "Siłownia", "sport"),
      occurrence("algo", addDays(TUESDAY, 3), 600, 120, "Algorytmy", "studies"),
    ],
    statuses: [...mornings, ...evenings].map(({ id, date, value }) => status(id, date, value)).concat(status("routine", TUESDAY, "done"), status("code", TUESDAY, "done")),
    statusSince: "2026-10-01",
    tasks: [
      task("t1", "run", "Rozgrzewka", true),
      task("t2", "run", "8 km spokojnie", false),
      task("t3", "run", "Rozciąganie", false),
      task("t4", "exam", "Zadania z macierzy", false),
      task("t5", "exam", "Wykład 6, notatki", false, "p1"),
    ],
    taskProjects: { p1: "Algebra" },
    habits: [habit("water", "Woda 2 l"), habit("read", "Czytanie 20 min", "21:30"), habit("phone", "Bez telefonu po 23:00", "22:45"), habit("pills", "Suplementy"), habit("sweets", "Bez słodyczy")],
    checks: [
      ["water", lastDays(12, true)],
      ["read", lastDays(6)],
      ["phone", [addDays(TUESDAY, -2), addDays(TUESDAY, -5)]],
      ["pills", lastDays(21, true)],
      ["sweets", lastDays(2, true)],
    ],
    progress: [],
    sleepLogs: [{ date: TUESDAY, sleptAt: "23:40", wokeAt: "07:20", feeling: null, tags: [], note: null, wakeups: null }],
    busy: [],
    renewals: [{ rowId: "s1", name: "Netflix", price: 43, cycle: "month", next: addDays(TUESDAY, 1) } as PhoneToday["renewals"][number]],
    meals: 2,
    ...change,
  };
}
