import { adminClient } from "./account";
import { warsawToday, shiftDate } from "./habits";

// Today is counted in the profile's time zone (Europe/Warsaw), because template occurrences start from today and the
// sport header shows the current month

// 1 = Monday … 7 = Sunday (like `weekdays` in the database)
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7;
}

// Day label in the sport calendar, for example "19 listopada" (button names are "{title}, {label}, {state}")
export function dayLabel(date: string): string {
  return new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

export async function seedExercise(
  userId: string,
  name: string,
  muscleGroup: string | null = null,
): Promise<string> {
  const { data, error } = await adminClient()
    .from("exercises")
    .insert({ user_id: userId, name, muscle_group: muscleGroup })
    .select("id")
    .single();
  if (error || !data)
    throw new Error(`Could not seed the exercise: ${error?.message}`);
  return data.id;
}

// Creates the exercises by name; returns the template id and exercise ids by name
export async function seedTemplate(
  userId: string,
  template: {
    name: string;
    weekdays: number[];
    startTime?: string;
    exercises: { name: string; sets: number; reps: string }[];
  },
): Promise<{ id: string; exercises: Record<string, string> }> {
  const admin = adminClient();
  const { data, error } = await admin
    .from("workout_templates")
    .insert({
      user_id: userId,
      name: template.name,
      weekdays: template.weekdays,
      start_time: `${template.startTime ?? "18:00"}:00`,
      // As in the app: today in the profile's time zone (the database default counts the day in UTC)
      plan_since: warsawToday(),
    })
    .select("id")
    .single();
  if (error || !data)
    throw new Error(`Could not seed the template: ${error?.message}`);

  const exercises: Record<string, string> = {};
  for (const exercise of template.exercises) {
    exercises[exercise.name] = await seedExercise(userId, exercise.name);
  }
  const { error: itemsError } = await admin
    .from("workout_template_items")
    .insert(
      template.exercises.map((exercise, i) => ({
        user_id: userId,
        template_id: data.id,
        exercise_id: exercises[exercise.name],
        position: i + 1,
        sets_count: exercise.sets,
        reps_text: exercise.reps,
        rest_s: 120,
      })),
    );
  if (itemsError)
    throw new Error(
      `Could not seed the template items: ${itemsError.message}`,
    );
  return { id: data.id, exercises };
}

// A completed run at 07:00; returns the session id
export async function seedRun(
  userId: string,
  run: { daysAgo: number; km: number; seconds: number; kind?: string },
): Promise<string> {
  const admin = adminClient();
  const date = shiftDate(warsawToday(), -run.daysAgo);
  const titles: Record<string, string> = {
    easy: "Spokojny",
    tempo: "Tempo",
    intervals: "Interwały",
    long: "Długi bieg",
    race: "Zawody",
  };
  const kind = run.kind ?? "easy";
  const { data: session, error } = await admin
    .from("sport_sessions")
    .insert({
      user_id: userId,
      type: "run",
      title: titles[kind],
      start_local: `${date}T07:00:00`,
      completed: true,
    })
    .select("id")
    .single();
  if (error || !session)
    throw new Error(`Could not seed the run: ${error?.message}`);
  const { error: runError } = await admin.from("runs").insert({
    session_id: session.id,
    user_id: userId,
    kind,
    distance_km: run.km,
    duration_s: run.seconds,
  });
  if (runError)
    throw new Error(`Could not seed the run: ${runError.message}`);
  return session.id;
}

// A completed gym workout at 18:00; returns the session id
export async function seedWorkout(
  userId: string,
  workout: {
    daysAgo: number;
    title: string;
    sets: { exerciseId: string; kg: number | null; reps: number }[][];
  },
): Promise<string> {
  const admin = adminClient();
  const date = shiftDate(warsawToday(), -workout.daysAgo);
  const { data: session, error } = await admin
    .from("sport_sessions")
    .insert({
      user_id: userId,
      type: "gym",
      title: workout.title,
      start_local: `${date}T18:00:00`,
      end_local: `${date}T19:15:00`,
      completed: true,
    })
    .select("id")
    .single();
  if (error || !session)
    throw new Error(`Could not seed the workout: ${error?.message}`);
  // Each list is one exercise (its position in the workout) with its sets
  const rows = workout.sets.flatMap((sets, exerciseIndex) =>
    sets.map((s, setIndex) => ({
      user_id: userId,
      session_id: session.id,
      exercise_id: s.exerciseId,
      exercise_position: exerciseIndex + 1,
      set_no: setIndex + 1,
      weight_kg: s.kg,
      reps: s.reps,
      done: true,
    })),
  );
  const { error: setsError } = await admin.from("gym_sets").insert(rows);
  if (setsError)
    throw new Error(`Could not seed the sets: ${setsError.message}`);
  return session.id;
}
