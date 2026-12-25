import type { PhoneSport } from "@/features/phone/contract";
import type { SportItem } from "@/features/sport/model";

// Tuesday 17.11.2026, 16:20 in Warsaw
export const NOW = new Date("2026-11-17T15:20:00Z");

export function workout(over: Partial<SportItem> & Pick<SportItem, "date" | "kind" | "title">): SportItem {
  const id = over.sessionId === undefined ? `${over.kind}-${over.date}` : over.sessionId;
  return {
    key: `s:${id}`, sessionId: id, templateId: null, startMin: 1020, durationMin: 60, planned: false, showInCalendar: true, startLocal: `${over.date}T17:00:00`, endLocal: `${over.date}T18:00:00`,
    distanceKm: null, durationS: null, kcal: null, difficulty: null, runKind: null, note: null, skipReason: null, feeling: null, ...over,
  };
}
export const run = (date: string, distanceKm: number, over: Partial<SportItem> = {}) => workout({ date, kind: "run", title: "Bieg", distanceKm, durationS: distanceKm * 345, runKind: "easy", ...over });
const plan = { planned: true, durationS: null } as const;

const set = (id: string, weight_kg: number, reps: number) => ({ id, exercise_id: "bench", weight_kg, reps, done: true, set_type: "N", exercise_position: 0, set_no: 1 });

export const sport = {
  hasHealth: true,
  lastMonth: "2027-02",
  plan: "free",
  profile: { timezone: "Europe/Warsaw", weekStart: "mon", clock: "24", weightKg: 72, workoutsGoalOn: true, weeklyWorkoutsGoal: 4, kmGoalOn: true, weeklyKmGoal: 25 },
  items: [
    run("2026-10-20", 36.3, { title: "Bieg" }),
    run("2026-11-10", 6.4, { durationS: 2035, title: "Interwały", runKind: "intervals", difficulty: 9 }),
    workout({ date: "2026-11-13", kind: "other", title: "Tenis", durationS: 4500, difficulty: 6, color: "#2f5fd0", note: "Serwis do poprawy." }),
    workout({ date: "2026-11-14", kind: "gym", title: "Pull", planned: true, skippedAt: "2026-11-14T20:00:00Z", skipReason: "unexpected" }),
    run("2026-11-15", 12, { durationS: 4212, title: "Długi bieg", runKind: "long", difficulty: 7 }),
    workout({ date: "2026-11-16", kind: "gym", title: "Pull", durationMin: 90, difficulty: 7 }),
    run("2026-11-17", 10, { ...plan, title: "Bieg 10 km", startMin: 960, durationMin: 60 }),
    workout({ date: "2026-11-18", kind: "gym", title: "Nogi", planned: true, sessionId: null, templateId: "legs", key: "t:legs:2026-11-18", startMin: 1110, durationMin: 60, startLocal: null, endLocal: null }),
    run("2026-11-21", 14, { ...plan, title: "Długi bieg", runKind: "long", startMin: 450, durationMin: 85 }),
  ],
  exercises: [{ id: "bench", name: "Wyciskanie na ławce", bodyweight: false, kind: "wr", hidden: false }],
  setsHistory: [{ sessionId: "gym-2026-11-16", startLocal: "2026-11-16T17:00:00", title: "Pull", completed: true, sets: [set("1", 72.5, 5), set("2", 60, 8)] }],
  templates: [{ id: "legs", name: "Nogi", start_time: "18:30:00", weekdays: [3], items: [{ exercise_id: "squat", exerciseName: "Przysiad ze sztangą", sets_count: 3, reps_text: "5–6", rest_s: 180, position: 0 }] }],
  activityKinds: [],
  draft: null,
} as unknown as PhoneSport;
