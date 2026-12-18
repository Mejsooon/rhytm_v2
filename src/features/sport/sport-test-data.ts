// November 2026, week from Monday, today = Tue 17.11
import type { SportData } from "./load-sport";
import type { GymSetRow, SportItem } from "./model";

export const BENCH_PRESS = "e1000000-0000-4000-8000-000000000001";
export const DIPS = "e1000000-0000-4000-8000-000000000002";
export const TEMPLATE_PUSH = "c1000000-0000-4000-8000-000000000001";
export const SESSION_PULL = "a1000000-0000-4000-8000-000000000006";
export const SESSION_PUSH = "a1000000-0000-4000-8000-000000000012";

const emptyItem: SportItem = {
  key: "",
  kind: "run",
  sessionId: null,
  templateId: null,
  date: "2026-11-01",
  startMin: 0,
  durationMin: 60,
  title: "",
  planned: false,
  showInCalendar: true,
  distanceKm: null,
  durationS: null,
  kcal: null,
  difficulty: null,
  runKind: null,
  note: null,
  startLocal: null,
  endLocal: null,
  skipReason: null,
  feeling: null,
};

export function run(
  id: string,
  date: string,
  changes: Partial<SportItem> = {},
): SportItem {
  return {
    ...emptyItem,
    key: `s:${id}`,
    sessionId: id,
    date,
    title: "Spokojny",
    runKind: "easy",
    ...changes,
  };
}

const set = (
  id: string,
  sessionId: string,
  exerciseId: string,
  position: number,
  setNo: number,
  kg: number | null,
  reps: number,
): GymSetRow => ({
  id,
  user_id: "u1",
  session_id: sessionId,
  exercise_id: exerciseId,
  exercise_position: position,
  set_no: setNo,
  weight_kg: kg,
  reps,
  done: true,
  set_type: "N",
  duration_s: null,
  distance_km: null,
});

export function sportData(
  changes: Partial<SportData> = {},
): SportData {
  const items: SportItem[] = [
    {
      ...emptyItem,
      key: `s:${SESSION_PULL}`,
      kind: "gym",
      sessionId: SESSION_PULL,
      date: "2026-11-06",
      startMin: 16 * 60,
      durationMin: 90,
      title: "Pull",
      difficulty: 7,
    },
    run("a1000000-0000-4000-8000-000000000010", "2026-11-10", {
      title: "Interwały",
      runKind: "intervals",
      startMin: 17 * 60,
      durationMin: 34,
      distanceKm: 6.4,
      durationS: 2035,
      kcal: 520,
      difficulty: 9,
    }),
    {
      ...emptyItem,
      key: `s:${SESSION_PUSH}`,
      kind: "gym",
      sessionId: SESSION_PUSH,
      date: "2026-11-12",
      startMin: 16 * 60,
      durationMin: 90,
      title: "Push",
      difficulty: 8,
      note: "Nowy rekord w wyciskaniu: 72,5 × 5.",
    },
    run("a1000000-0000-4000-8000-000000000015", "2026-11-15", {
      title: "Długi bieg",
      runKind: "long",
      startMin: 9 * 60,
      durationMin: 70,
      distanceKm: 12,
      durationS: 4212,
      kcal: 912,
      difficulty: 7,
      note: "Ostatnie 2 km mocniej, nogi dobrze.",
    }),
    run("a1000000-0000-4000-8000-000000000017", "2026-11-17", {
      title: "Spokojny",
      startMin: 16 * 60,
      durationMin: 60,
      planned: true,
      distanceKm: 10,
    }),
    {
      ...emptyItem,
      key: `t:${TEMPLATE_PUSH}:2026-11-19`,
      kind: "gym",
      templateId: TEMPLATE_PUSH,
      date: "2026-11-19",
      startMin: 15 * 60,
      // Estimated duration of the template: 5 + 4 × 2.75 + 3 × 2.25
      durationMin: 23,
      title: "Push",
      planned: true,
    },
    run("a1000000-0000-4000-8000-000000000029", "2026-11-29", {
      title: "Spokojny",
      startMin: 10 * 60,
      durationMin: 50,
      distanceKm: 8,
      durationS: 2896,
      kcal: 610,
      difficulty: 5,
    }),
  ];
  return {
    today: "2026-11-17",
    nowMin: 12 * 60,
    month: "2026-11",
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
    items,
    exercises: [
      {
        id: DIPS,
        user_id: "u1",
        name: "Pompki na poręczach",
        muscle_group: "Klatka",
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
        muscle_group: "Klatka",
        created_at: null,
        bodyweight: false,
        kind: null,
        equipment: null,
        note: null,
        rest_s: null,
        hidden: false,
      },
    ],
    setsHistory: [
      {
        sessionId: SESSION_PULL,
        startLocal: "2026-11-06T16:00:00",
        title: "Pull",
        completed: true,
        sets: [set("s01", SESSION_PULL, BENCH_PRESS, 1, 1, 70, 5)],
      },
      {
        sessionId: SESSION_PUSH,
        startLocal: "2026-11-12T16:00:00",
        title: "Push",
        completed: true,
        sets: [
          set("s11", SESSION_PUSH, BENCH_PRESS, 1, 1, 72.5, 5),
          set("s12", SESSION_PUSH, BENCH_PRESS, 1, 2, 72.5, 4),
          set("s13", SESSION_PUSH, DIPS, 2, 1, null, 10),
        ],
      },
    ],
    activityKinds: [],
    draft: null,
    templates: [
      {
        id: TEMPLATE_PUSH,
        user_id: "u1",
        name: "Push",
        weekdays: [4],
        start_time: "15:00:00",
        last_used_at: null,
        created_at: null,
        plan_since: "2026-01-01",
        items: [
          {
            id: "ti1",
            user_id: "u1",
            template_id: TEMPLATE_PUSH,
            exercise_id: BENCH_PRESS,
            position: 1,
            sets_count: 4,
            reps_text: "5",
            rest_s: 120,
            exerciseName: "Wyciskanie na ławce",
          },
          {
            id: "ti2",
            user_id: "u1",
            template_id: TEMPLATE_PUSH,
            exercise_id: DIPS,
            position: 2,
            sets_count: 3,
            reps_text: "8–10",
            rest_s: 90,
            exerciseName: "Pompki na poręczach",
          },
        ],
      },
    ],
    ...changes,
  };
}
