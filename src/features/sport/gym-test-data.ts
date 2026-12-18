// Thu 19.11.2026 15:00, from the "Push" template
import type { WorkoutData } from "./load-sport";
import type { GymSetRow } from "./model";
import {
  DIPS,
  SESSION_PUSH,
  TEMPLATE_PUSH,
  BENCH_PRESS,
} from "./sport-test-data";

export const TEMPLATE_PULL = "c1000000-0000-4000-8000-000000000002";
export const SESSION = "a1000000-0000-4000-8000-000000000019";

export const workoutSet = (
  id: string,
  sessionId: string,
  exerciseId: string,
  position: number,
  setNo: number,
  kg: number | null,
  reps: number | null,
  done: boolean,
): GymSetRow => ({
  id,
  user_id: "u1",
  session_id: sessionId,
  exercise_id: exerciseId,
  exercise_position: position,
  set_no: setNo,
  weight_kg: kg,
  reps,
  done,
  set_type: "N",
  duration_s: null,
  distance_km: null,
});

// Bench press: 70×6, 70×6, 72.5×5 and an empty one; dips: two empty ones. Earlier (Thu 12.11) bench press max 70 kg → a
// record at 72.5 and "+2,5 kg vs ostatnio".
export function workoutData(changes: Partial<WorkoutData> = {}): WorkoutData {
  const sets = [
    workoutSet("w1", SESSION, BENCH_PRESS, 1, 1, 70, 6, true),
    workoutSet("w2", SESSION, BENCH_PRESS, 1, 2, 70, 6, true),
    workoutSet("w3", SESSION, BENCH_PRESS, 1, 3, 72.5, 5, true),
    workoutSet("w4", SESSION, BENCH_PRESS, 1, 4, null, null, false),
    workoutSet("p1", SESSION, DIPS, 2, 1, null, null, false),
    workoutSet("p2", SESSION, DIPS, 2, 2, null, null, false),
  ];
  return {
    today: "2026-11-19",
    profile: {
      timezone: "Europe/Warsaw",
      weekStart: "mon",
      clock: "24",
      weightKg: 72,
      workoutsGoalOn: true,
      weeklyWorkoutsGoal: 3,
      kmGoalOn: true,
      weeklyKmGoal: 25,
    },
    session: {
      id: SESSION,
      user_id: "u1",
      type: "gym",
      title: "Push",
      start_local: "2026-11-19T15:00:00",
      end_local: null,
      note: null,
      completed: false,
      show_in_calendar: true,
      template_id: TEMPLATE_PUSH,
      template_date: "2026-11-19",
      created_at: null,
      difficulty: null,
      started_at: null,
      skipped_at: null,
      skip_reason: null,
      draft: false,
      kcal: null,
    },
    templateName: "Push",
    templates: [
      { id: TEMPLATE_PUSH, name: "Push" },
      { id: TEMPLATE_PULL, name: "Pull" },
    ],
    templateItems: [],
    sets,
    exercises: [
      {
        id: DIPS,
        user_id: "u1",
        name: "Pompki na poręczach",
        muscle_group: "triceps",
        created_at: null,
        bodyweight: false,
        kind: null,
        equipment: null,
        note: null,
        rest_s: null,
        hidden: false,
      },
      {
        id: BENCH_PRESS,
        user_id: "u1",
        name: "Wyciskanie na ławce",
        muscle_group: "klatka",
        created_at: null,
        bodyweight: false,
        kind: null,
        equipment: null,
        note: null,
        rest_s: null,
        hidden: false,
      },
    ],
    history: [
      {
        sessionId: SESSION_PUSH,
        startLocal: "2026-11-12T16:00:00",
        title: "Push",
        templateId: TEMPLATE_PUSH,
        completed: true,
        sets: [
          workoutSet("h1", SESSION_PUSH, BENCH_PRESS, 1, 1, 70, 6, true),
          workoutSet("h2", SESSION_PUSH, BENCH_PRESS, 1, 2, 70, 5, true),
        ],
      },
      {
        sessionId: SESSION,
        startLocal: "2026-11-19T15:00:00",
        title: "Push",
        templateId: TEMPLATE_PUSH,
        completed: false,
        sets,
      },
    ],
    next: null,
    ...changes,
  };
}
