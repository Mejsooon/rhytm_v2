// Dane testowe ekranu treningu siłowego (czw 19.11.2026 15:00, z szablonu „Push”).
import type { WorkoutData } from "./load-sport";
import type { GymSetRow } from "./model";
import {
  POMPKI,
  SESJA_PUSH,
  SZABLON_PUSH,
  WYCISKANIE,
} from "./sport-test-data";

export const SZABLON_PULL = "c1000000-0000-4000-8000-000000000002";
export const SESJA = "a1000000-0000-4000-8000-000000000019";

export const seriaTreningu = (
  id: string,
  sesja: string,
  cwiczenie: string,
  pozycja: number,
  nr: number,
  kg: number | null,
  powt: number | null,
  done: boolean,
): GymSetRow => ({
  id,
  user_id: "u1",
  session_id: sesja,
  exercise_id: cwiczenie,
  exercise_position: pozycja,
  set_no: nr,
  weight_kg: kg,
  reps: powt,
  done,
  set_type: "N",
  duration_s: null,
  distance_km: null,
});

// Wyciskanie: 70×6, 70×6, 72,5×5 i pusta; pompki na poręczach: dwie puste.
// Poprzednio (czw 12.11) wyciskanie maks. 70 kg → REKORD na 72,5 i „+2,5 kg vs ostatnio”.
export function daneTreningu(zmiany: Partial<WorkoutData> = {}): WorkoutData {
  const sets = [
    seriaTreningu("w1", SESJA, WYCISKANIE, 1, 1, 70, 6, true),
    seriaTreningu("w2", SESJA, WYCISKANIE, 1, 2, 70, 6, true),
    seriaTreningu("w3", SESJA, WYCISKANIE, 1, 3, 72.5, 5, true),
    seriaTreningu("w4", SESJA, WYCISKANIE, 1, 4, null, null, false),
    seriaTreningu("p1", SESJA, POMPKI, 2, 1, null, null, false),
    seriaTreningu("p2", SESJA, POMPKI, 2, 2, null, null, false),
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
      id: SESJA,
      user_id: "u1",
      type: "gym",
      title: "Push",
      start_local: "2026-11-19T15:00:00",
      end_local: null,
      note: null,
      completed: false,
      show_in_calendar: true,
      template_id: SZABLON_PUSH,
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
      { id: SZABLON_PUSH, name: "Push" },
      { id: SZABLON_PULL, name: "Pull" },
    ],
    templateItems: [],
    sets,
    exercises: [
      {
        id: POMPKI,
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
        id: WYCISKANIE,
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
        sessionId: SESJA_PUSH,
        startLocal: "2026-11-12T16:00:00",
        title: "Push",
        templateId: SZABLON_PUSH,
        completed: true,
        sets: [
          seriaTreningu("h1", SESJA_PUSH, WYCISKANIE, 1, 1, 70, 6, true),
          seriaTreningu("h2", SESJA_PUSH, WYCISKANIE, 1, 2, 70, 5, true),
        ],
      },
      {
        sessionId: SESJA,
        startLocal: "2026-11-19T15:00:00",
        title: "Push",
        templateId: SZABLON_PUSH,
        completed: false,
        sets,
      },
    ],
    next: null,
    ...zmiany,
  };
}
