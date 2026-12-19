// One invented plan for the tests of changes: Tuesday 17.11.2026, 16:00, close to the mockup CMChatDo
import type { BlockRow, ExceptionRow, Recurrence } from "@/features/calendar/occurrences";
import { makeProject, makeTask, projectsData } from "@/features/projects/test-data";
import { run } from "@/features/sport/sport-test-data";
import type { SportClock, SportItem } from "@/features/sport/model";
import type { BlockStatusRow } from "@/features/today/status-model";
import type { CalendarInput } from "../context/calendar";
import { calendarInput, habit, habitsData } from "../context/test-data";
import type { ChangeModule, SourceKey } from "../sources";
import type { DecisionInput } from "./decide";
import { buildTargets, busyTime, type Target, type TemplateInput } from "./targets";

export const CLOCK: SportClock = { today: "2026-11-17", nowMin: 960 };
export const ALL: (SourceKey & ChangeModule)[] = ["calendar", "sport", "habits", "projects"];

export const block = (id: string, title: string, start: string, duration_min: number, recurrence: Recurrence | null = null): BlockRow => ({
  id, title, duration_min, recurrence, start_local: `${start}:00`, category_id: null, note: null, remind: false, timezone: "Europe/Warsaw", user_id: "u1", created_at: null, updated_at: null,
});
export const moved = (block_id: string, occurrence_date: string, start: string, duration_min: number, title: string): ExceptionRow => ({
  block_id, occurrence_date, kind: "modified", new_start_local: `${start}:00`, new_duration_min: duration_min, new_title: title, user_id: "u1", trip_id: null,
});
export const status = (blockId: string, date: string, value: BlockStatusRow["status"]): BlockStatusRow => ({ blockId, date, status: value, reason: null, moves: 0, movedAt: null, decidedAt: null });

export const BLOCKS: BlockRow[] = [
  block("kolokwium", "Nauka do kolokwium", "2026-11-17T15:00", 120),
  block("obiad", "Obiad i zakupy", "2026-11-17T18:00", 60),
  block("kod", "rhytm — kod", "2026-11-18T09:00", 180),
  block("spacer-sr", "Spacer", "2026-11-18T14:00", 30),
  block("spacer-czw", "Spacer", "2026-11-19T14:00", 30),
  block("fryzjer", "Fryzjer", "2026-11-20T15:30", 45),
  block("rozciaganie", "Rozciąganie", "2026-11-02T06:45", 15, { freq: "daily", until: "2026-11-30" }),
  block("joga", "Joga", "2026-11-02T20:00", 60, { freq: "custom", byWeekday: [1, 3] }),
];

export const workout = (key: string, date: string, startMin: number, o: Partial<SportItem> = {}): SportItem => {
  const [type, id, day] = key.split(":");
  return { ...run(id, date), key, startMin, planned: true, ...(type === "t" && { sessionId: null, templateId: id, kind: "gym", runKind: null, date: day }), ...o };
};
export const WORKOUTS: SportItem[] = [
  workout("s:bieg", "2026-11-19", 420, { title: "Bieg regeneracyjny", durationMin: 40, distanceKm: 6, startLocal: "2026-11-19T07:00:00", endLocal: "2026-11-19T07:40:00" }),
  workout("t:klatka:2026-11-20", "2026-11-20", 1020, { title: "Siłownia — klatka", durationMin: 90 }),
];
const TEMPLATES: TemplateInput[] = [
  { id: "klatka", name: "Siłownia — klatka", start_time: "17:00:00", workout_template_items: [] },
  { id: "nogi", name: "Siłownia — nogi", start_time: "18:00:00", workout_template_items: [] },
];

export const calendar = (o: Partial<CalendarInput> = {}) => calendarInput([], { blocks: BLOCKS, sport: WORKOUTS, ...o });

export const HABITS = habitsData({
  habits: [habit("medytacja", "Medytacja"), habit("telefon", "Bez telefonu po 23:00"), habit("kurs", "Angielski", { type: "weekdays", weekdays: [1, 3, 5] })],
  checks: [{ habitId: "medytacja", date: "2026-11-16" }],
});
export const PROJECTS = projectsData({
  projects: [
    makeProject({ id: "fanaberia", title: "Fanaberia", start: "2026-11-01", due: "2026-11-30", tasks: [makeTask({ id: "makieta", title: "Makieta strony", due: "2026-11-20" }), makeTask({ id: "umowa", title: "Umowa", status: "doing" }), makeTask({ id: "stare", title: "Logo", status: "done" })] }),
    makeProject({ id: "v3", title: "rhytm v3" }),
    makeProject({ id: "hold", title: "Odłożony", status: "hold" }),
  ],
});

// What loadTargets gives, from the data above
export function plan(c: CalendarInput = calendar(), clock = CLOCK, sources: SourceKey[] = ALL, projects = PROJECTS) {
  return { ...buildTargets({ blocks: c, workouts: c, templates: TEMPLATES, habits: HABITS, projects }, clock), busy: busyTime(c, clock, sources), clock };
}

// find: part of the name, and the day when several have it
export function idOf(targets: Target[], name: string, date?: string): string {
  const found = targets.find((t) => t.name.includes(name) && (date === undefined || ("slot" in t && t.slot.date === date)));
  if (!found) throw new Error(`No target: ${name} ${date ?? ""}`);
  return found.id;
}

export const decisionInput = (question: string, operations: unknown, o: Partial<DecisionInput> = {}): DecisionInput => ({
  ...plan(),
  question,
  operations,
  afterCard: false,
  sources: ALL,
  changeModules: ALL,
  ...o,
});
