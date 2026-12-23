// Sport for the agent: workouts with their sets, runs, other activities and templates
import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { isoDateSchema } from "@/features/calendar/schemas";
import { addDays } from "@/features/calendar/view-range";
import { plain } from "@/features/food/library";
import { deleteTemplate, saveRun, saveTemplate } from "@/features/sport/actions";
import { activityKinds } from "@/features/sport/activities";
import { saveActivity } from "@/features/sport/activity-actions";
import { cancelGymLog, openGymLog, saveGymLog } from "@/features/sport/gym-actions";
import { loadSport, type SportData } from "@/features/sport/load-sport";
import { FEELINGS, formatDuration, hhmm, plPlural, RUN_KIND_LABEL, SPORT_STATUS_LABEL, sportStatus, type Feeling, type RunKind, type SkipReason, type SportItem } from "@/features/sport/model";
import { replaceWorkoutSets, type WorkoutExercise } from "@/features/sport/replace-sets";
import { deleteItems, markMissed, type SportTarget } from "@/features/sport/session-actions";
import { formatNumber, shortDay } from "@/features/sport/week-model";
import { dayText, Refusal } from "../changes/planned-change";
import { clean, time } from "../context/facts";
import { action, byRef, hasRef, onCard, refOf, refSchema, type AppModule, type Env, type Part } from "./core";

const date = isoDateSchema;
const start = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Godzina ma postać GG:MM.");
const note = z.string().max(1000);
const difficulty = z.number().int().min(1).max(10);
const minutes = z.number().int().min(1).max(1440);
const minutesOf = (hour: string) => Number(hour.slice(0, 2)) * 60 + Number(hour.slice(3, 5));
const link = { href: "/sport", label: "Pokaż w Sporcie" };
const templatesLink = { href: "/sport/szablony", label: "Pokaż szablony" };
const DEFAULT_MINUTES = 60;
const EVENING = 18 * 60;

const load = ({ supabase, userId, clock }: Env, day: string = clock.today) => loadSport(supabase, userId, day.slice(0, 7));
const sessionParts = (id: string | undefined): Part[] => [
  { table: "sport_sessions", column: "id", values: [id] },
  { table: "runs", column: "session_id", values: [id], key: ["session_id"] },
  { table: "activities", column: "session_id", values: [id], key: ["session_id"] },
  { table: "gym_sets", column: "session_id", values: [id] },
];

// The thing that the reference or the day points to. A day of a template has no session until something happens to it.
function findItem(data: SportData, ref: string | null | undefined, day: IsoDate, kinds: SportItem["kind"][]): SportItem | null {
  const own = data.items.filter((i) => kinds.includes(i.kind));
  if (ref) {
    const found = own.find((i) => hasRef(i.sessionId, ref)) ?? own.find((i) => i.sessionId === null && hasRef(i.templateId, ref) && i.date === day);
    if (!found) throw new Refusal(`Nie ma takiego treningu: ${ref} (${day}). Numery są w wyniku read; dla dnia z szablonu podaj też date.`);
    return found;
  }
  const open = own.filter((i) => i.date === day && i.planned);
  if (open.length > 1) throw new Refusal(`Tego dnia są w planie: ${open.map((i) => `„${clean(i.title)}” ${refOf((i.sessionId ?? i.templateId)!)}`).join(", ")}. Podaj id.`);
  return open[0] ?? null;
}

// What was given besides the day and the result
const extras = (input: { start?: string | null; difficulty?: number | null; feeling?: Feeling | null; note?: string | null }) => [
  input.start && `godz. ${input.start}`,
  input.difficulty && `trudność ${input.difficulty}/10`,
  input.feeling && `samopoczucie: ${FEELINGS[input.feeling].toLowerCase()}`,
  input.note != null && onCard("notatka", input.note),
];

type Sets = WorkoutExercise["sets"];
const setText = (s: Sets[number]) =>
  [s.reps !== null && `${s.reps}`, s.kg !== null && `${formatNumber(s.kg)} kg`, s.seconds !== null && `${s.seconds} s`, s.km !== null && `${formatNumber(s.km)} km`].filter(Boolean).join(" × ");
const isSame = (list: unknown[]) => new Set(list).size === 1;
// "4 × 8 · 50 kg", "10, 10, 8 · 60 kg" or, when the weights differ, "8 × 80 kg, 6 × 90 kg"
function setsText(sets: Sets): string {
  if (!isSame(sets.map((s) => s.kg))) return sets.map(setText).join(", ");
  const amounts = sets.map((s) => setText({ ...s, kg: null }));
  const [{ kg }] = sets;
  // A planned workout may have no repetitions yet
  if (amounts.every((amount) => amount === "")) return `${sets.length} × ${kg === null ? "seria" : `${formatNumber(kg)} kg`}`;
  return [isSame(amounts) ? `${sets.length} × ${amounts[0]}` : amounts.map((amount) => amount || "–").join(", "), kg !== null && `${formatNumber(kg)} kg`].filter(Boolean).join(" · ");
}

// A workout that this person is writing down at the moment is hidden from the plan, and the log would be put into it
async function refuseOpenLog({ supabase, userId }: Env): Promise<void> {
  const { data, error } = await supabase.from("sport_sessions").select("id").eq("user_id", userId).eq("type", "gym").eq("draft", true);
  if (error) throw new Error(`Assistant action: drafts ${error.code}`);
  if (data.length === 0) return;
  const { data: sets, error: setsError } = await supabase.from("gym_sets").select("id").in("session_id", data.map((s) => s.id)).or("done.eq.true,reps.not.is.null").limit(1);
  if (setsError) throw new Error(`Assistant action: sets ${setsError.code}`);
  if (sets.length > 0) throw new Refusal("Ta osoba ma w Sporcie otwarty, niedokończony dziennik treningu. Poproś, żeby go najpierw zapisała albo odrzuciła.");
}

type Workout = {
  sessionId: string | null;
  templateId: string | null;
  // The day of the template that this workout takes
  occurrence: IsoDate | null;
  date: IsoDate;
  start: string;
  minutes: number;
  difficulty: number | null;
  note: string | null;
  exercises: WorkoutExercise[] | null;
  isDone: boolean;
};
const setFields = { reps: z.number().int().min(1).max(999).nullish(), kg: z.number().min(0).max(1000).nullish(), seconds: z.number().int().min(1).max(86_400).nullish(), km: z.number().min(0).max(1000).nullish() };

const logWorkout = action({
  signature:
    'log_workout { id?: "#…", date?: "RRRR-MM-DD", start?: "GG:MM", minutes?: liczba, difficulty?: 1–10, note?: tekst, exercises?: [{ name: tekst, sets: liczba serii, reps?: liczba, kg?: liczba, seconds?: liczba, km?: liczba, each?: [{ reps?, kg?, seconds?, km? }] gdy serie się różnią }], done?: true|false } wpisuje trening siłowy z seriami i oznacza go jako zrobiony (done = false: tylko zmienia ćwiczenia w planie). Bez id bierze trening z planu tego dnia, a gdy go nie ma, dodaje nowy. exercises zastępuje wszystkie ćwiczenia tego treningu. Ćwiczenie z masą ciała jest bez kg',
  schema: z.object({
    id: refSchema.nullish(),
    date: date.nullish(),
    start: start.nullish(),
    minutes: minutes.nullish(),
    difficulty: difficulty.nullish(),
    note: note.nullish(),
    exercises: z.array(z.object({ name: z.string().trim().min(1).max(80), sets: z.number().int().min(1).max(20).nullish(), ...setFields, each: z.array(z.object(setFields)).min(1).max(20).nullish() })).min(1).max(30).nullish(),
    done: z.boolean().nullish(),
  }),
  async plan(input, env) {
    const { today, nowMin } = env.clock;
    const isDone = input.done !== false;
    const day = (input.date ?? today) as IsoDate;
    const data = await load(env, day);
    const found = findItem(data, input.id, day, ["gym"]);
    const on = (input.date ?? found?.date ?? today) as IsoDate;
    if (!isDone && (input.minutes || input.difficulty || input.note)) throw new Refusal("minutes, difficulty i note ma tylko zrobiony trening.");
    if (!isDone && found) {
      if (!found.planned) throw new Refusal("Ten trening jest już zrobiony. Bez done: false zmienisz jego wyniki.");
      if (!input.exercises || input.start || on !== found.date) throw new Refusal("done: false zmienia tylko exercises. Dzień i godzinę zmienia narzędzie change.");
    }
    if (isDone && on > today) throw new Refusal("Treningu z przyszłości nie da się oznaczyć jako zrobiony.");
    const known = new Map(data.exercises.map((e) => [plain(e.name), e.name]));
    const exercises = input.exercises?.map(({ name, sets, each, ...one }): WorkoutExercise => {
      const list = (each ?? Array.from({ length: sets ?? 1 }, () => one)).map((s) => ({ reps: s.reps ?? null, kg: s.kg ?? null, seconds: s.seconds ?? null, km: s.km ?? null }));
      if (isDone && list.some((s) => s.reps === null && s.seconds === null && s.km === null)) throw new Refusal(`${name}: podaj reps, seconds albo km każdej serii.`);
      return { name: known.get(plain(name)) ?? name, sets: list };
    });
    if (exercises && new Set(exercises.map((e) => plain(e.name))).size < exercises.length) throw new Refusal("To samo ćwiczenie jest dwa razy. Podaj je raz, z seriami w each.");
    if (!exercises && !found) throw new Refusal("Nie ma takiego treningu w planie. Podaj exercises, żeby dodać nowy.");
    const hasSets = data.setsHistory.some((s) => s.sessionId === found?.sessionId && s.sets.some((x) => x.done));
    if (isDone && !exercises && !hasSets) throw new Refusal("Ten trening nie ma jeszcze wpisanych serii. Zapytaj, co było zrobione, i podaj exercises.");
    if (!found?.sessionId) await refuseOpenLog(env);
    const length = input.minutes ?? found?.durationMin ?? DEFAULT_MINUTES;
    // A new workout that is done today has just ended
    const usual = isDone && on === today ? Math.max(0, nowMin - length) : EVENING;
    const startMin = input.start ? minutesOf(input.start) : (found?.startMin ?? usual);
    const workout: Workout = {
      sessionId: found?.sessionId ?? null,
      templateId: found && !found.sessionId ? found.templateId : null,
      occurrence: found && !found.sessionId ? found.date : null,
      date: on,
      start: hhmm(startMin),
      minutes: length,
      difficulty: input.difficulty ?? found?.difficulty ?? null,
      note: input.note ?? found?.note ?? null,
      exercises: exercises ?? null,
      isDone,
    };
    return {
      input: workout,
      name: clean(found?.title ?? "Trening siłowy"),
      before: found ? `${dayText(found.date, today)}, ${SPORT_STATUS_LABEL[sportStatus(found, env.clock)].toLowerCase()}` : "",
      after: [`${dayText(on, today)}${isDone ? ", zrobiony" : ""}`, input.minutes && `${input.minutes} min`, ...extras(input)].filter(Boolean).join(" · "),
      details: exercises?.map(({ name, sets }) => [clean(name), "", setsText(sets)]),
      title: isDone ? "Trening zapisany" : "Trening zmieniony",
      openTitle: isDone ? "Zapisać trening?" : "Zmienić trening?",
      link,
    };
  },
  scope: (w, id) => sessionParts(w.sessionId ?? id),
  async run(w, { supabase, userId }) {
    let id = w.sessionId;
    const isNew = id === null;
    if (id === null) {
      const opened = await openGymLog({ date: w.date, start: w.start, ...(w.templateId && { templateId: w.templateId }), ...(w.occurrence && { occurrenceDate: w.occurrence }) });
      if (!opened.ok) return opened;
      id = opened.id!;
    }
    const failed = async (message?: string) => {
      // Of an old one the rows go back by themselves
      if (isNew) await cancelGymLog(id);
      return { ok: false, message };
    };
    if (w.exercises && !(await replaceWorkoutSets(supabase, userId, id, w.exercises, w.isDone))) return failed();
    if (w.isDone) {
      const saved = await saveGymLog(id, { date: w.date, start: w.start, durationMin: w.minutes, difficulty: w.difficulty, note: w.note, updateTemplate: false });
      if (!saved.ok) return failed(saved.message);
    } else if (isNew) {
      // A log that is not done yet is a draft; here it is a plan
      const { error } = await supabase.from("sport_sessions").update({ draft: false }).eq("id", id).eq("user_id", userId);
      if (error) return failed();
    }
    for (const path of ["/sport", "/kalendarz", "/dzis"]) revalidatePath(path);
    return { ok: true, id };
  },
});

// "47:30" or "1:52:00"
const secondsOf = (text: string) => text.split(":").reduce((a, part) => a * 60 + Number(part), 0);

const logRun = action({
  signature:
    'log_run { id?: "#…", date?: "RRRR-MM-DD", start?: "GG:MM", km?: liczba, time?: "MM:SS" albo "G:MM:SS", kind?: easy|tempo|intervals|long|race, difficulty?: 1–10, feeling?: great|good|hard|pain, note?: tekst, minutes?: długość planu } wpisuje bieg albo zmienia istniejący. Z time bieg jest zrobiony, bez time zaplanowany. Bez id bierze bieg z planu tego dnia, a gdy go nie ma, dodaje nowy',
  schema: z.object({
    id: refSchema.nullish(),
    date: date.nullish(),
    start: start.nullish(),
    km: z.number().min(0.1).max(300).nullish(),
    time: z.string().regex(/^\d{1,3}:[0-5]\d(:[0-5]\d)?$/, "Czas ma postać MM:SS albo G:MM:SS.").nullish(),
    kind: z.enum(["easy", "tempo", "intervals", "long", "race"]).nullish(),
    difficulty: difficulty.nullish(),
    feeling: z.enum(["great", "good", "hard", "pain"]).nullish(),
    note: note.nullish(),
    minutes: minutes.nullish(),
  }),
  async plan(input, env) {
    const { today, nowMin } = env.clock;
    const day = (input.date ?? today) as IsoDate;
    const found = findItem(await load(env, day), input.id, day, ["run"]);
    const durationS = input.time ? secondsOf(input.time) : (found?.durationS ?? null);
    const on = (input.date ?? found?.date ?? today) as IsoDate;
    if (durationS !== null && on > today) throw new Refusal("Bieg z przyszłości nie może mieć wyniku.");
    const km = input.km ?? found?.distanceKm ?? null;
    if (durationS !== null && km === null) throw new Refusal("Podaj km.");
    const usual = durationS !== null && on === today ? Math.max(0, nowMin - Math.ceil(durationS / 60)) : EVENING;
    const startMin = input.start ? minutesOf(input.start) : (found?.startMin ?? usual);
    const kind = input.kind ?? found?.runKind ?? "easy";
    const text = (d: IsoDate, distance: number | null, s: number | null) => [dayText(d, today), distance !== null && `${formatNumber(distance)} km`, s !== null && formatDuration(s)].filter(Boolean).join(" · ");
    return {
      input: {
        id: found?.sessionId ?? null,
        kind: kind as RunKind,
        date: on,
        start: hhmm(startMin),
        distanceKm: km,
        durationS,
        difficulty: input.difficulty ?? found?.difficulty ?? null,
        feeling: (input.feeling ?? found?.feeling ?? null) as Feeling | null,
        note: input.note ?? found?.note ?? "",
        plannedMin: durationS === null ? (input.minutes ?? found?.durationMin ?? DEFAULT_MINUTES) : null,
        showInCalendar: found?.showInCalendar ?? true,
      },
      name: `Bieg · ${RUN_KIND_LABEL[kind]}`,
      before: found ? text(found.date, found.distanceKm, found.durationS) : "",
      after: [text(on, km, durationS), durationS === null && input.minutes && `${input.minutes} min`, ...extras(input)].filter(Boolean).join(" · "),
      title: found ? "Bieg zmieniony" : "Bieg dodany",
      openTitle: found ? "Zmienić bieg?" : "Dodać bieg?",
      link,
    };
  },
  scope: (r, id) => sessionParts(r.id ?? id),
  run: ({ id, ...run }) => saveRun({ ...run, ...(id && { id }) }),
});

const logActivity = action({
  signature:
    'log_activity { id?: "#…", kind: nazwa, np. "Rower", date?: "RRRR-MM-DD", start?: "GG:MM", minutes?: liczba, km?: liczba, difficulty?: 1–10, note?: tekst, done?: true|false } wpisuje inną aktywność niż bieg i siłownia',
  schema: z.object({
    id: refSchema.nullish(),
    kind: z.string().trim().min(1).max(40),
    date: date.nullish(),
    start: start.nullish(),
    minutes: minutes.nullish(),
    km: z.number().min(0.1).max(1000).nullish(),
    difficulty: difficulty.nullish(),
    note: note.nullish(),
    done: z.boolean().nullish(),
  }),
  async plan(input, env) {
    const { today, nowMin } = env.clock;
    const day = (input.date ?? today) as IsoDate;
    const data = await load(env, day);
    const found = input.id ? findItem(data, input.id, day, ["other"]) : null;
    const on = (input.date ?? found?.date ?? today) as IsoDate;
    const isDone = input.done ?? (found ? !found.planned : on <= today);
    if (isDone && on > today) throw new Refusal("Aktywność z przyszłości może być tylko w planie.");
    const length = input.minutes ?? (found?.durationMin || null);
    if (isDone && length === null) throw new Refusal("Podaj minutes.");
    const known = activityKinds(data.activityKinds).find((k) => plain(k.name) === plain(input.kind));
    const usual = isDone && on === today ? Math.max(0, nowMin - (length ?? 0)) : EVENING;
    const km = input.km ?? found?.distanceKm ?? null;
    const name = known?.name ?? input.kind;
    return {
      input: {
        id: found?.sessionId ?? null,
        kind: name,
        color: known?.color ?? "#3f7350",
        hasDistance: known?.hasDistance ?? km !== null,
        done: isDone,
        date: on,
        start: hhmm(input.start ? minutesOf(input.start) : (found?.startMin ?? usual)),
        durationS: length === null ? null : length * 60,
        distanceKm: km,
        difficulty: input.difficulty ?? found?.difficulty ?? null,
        note: input.note ?? found?.note ?? "",
        showInCalendar: found?.showInCalendar ?? true,
      },
      name: clean(name),
      before: found ? dayText(found.date, today) : "",
      after: [dayText(on, today), length !== null && `${length} min`, km !== null && `${formatNumber(km)} km`, isDone && "zrobione", ...extras(input)].filter(Boolean).join(" · "),
      title: "Aktywność zapisana",
      openTitle: "Zapisać aktywność?",
      link,
    };
  },
  scope: (a, id) => sessionParts(a.id ?? id),
  run: ({ id, ...a }) => saveActivity({ ...a, ...(id && { id }) }),
});

const targetOf = (i: SportItem): SportTarget => (i.sessionId ? { sessionId: i.sessionId } : { templateId: i.templateId!, date: i.date });
const targetFields = { id: refSchema, date: date.nullish() };
async function needItem(env: Env, id: string, day: string | null | undefined): Promise<SportItem> {
  const on = (day ?? env.clock.today) as IsoDate;
  return findItem(await load(env, on), id, on, ["run", "gym", "other"])!;
}

const missWorkout = action({
  signature: 'miss_workout { id: "#…", date?: "RRRR-MM-DD" (dla dnia z szablonu), reason?: no_time|tired|injury|weather|unexpected } oznacza trening jako niezrobiony',
  schema: z.object({ ...targetFields, reason: z.enum(["no_time", "tired", "injury", "weather", "unexpected"]).nullish() }),
  async plan({ id, date: day, reason }, env) {
    const item = await needItem(env, id, day);
    if (!item.planned) throw new Refusal("Ten trening jest już zapisany jako zrobiony.");
    return { input: { target: targetOf(item), reason: (reason ?? null) as SkipReason | null }, name: clean(item.title), before: dayText(item.date, env.clock.today), after: "niezrobiony", title: "Trening niezrobiony", openTitle: "Oznaczyć jako niezrobiony?", link };
  },
  scope: ({ target }, id) => sessionParts("sessionId" in target ? target.sessionId : id),
  run: ({ target, reason }) => markMissed(target, reason),
});

const deleteWorkout = action({
  signature: 'delete_workout { id: "#…", date?: "RRRR-MM-DD" (dla dnia z szablonu) } usuwa bieg, trening albo aktywność',
  schema: z.object(targetFields),
  isRemoval: true,
  async plan({ id, date: day }, env) {
    const item = await needItem(env, id, day);
    // Deleting a workout of a template also takes its day out of the plan
    const planDay = item.sessionId ? item.templateDate : item.date;
    const skip = item.templateId && planDay ? { templateId: item.templateId, date: planDay } : null;
    return { input: { target: targetOf(item), skip }, name: clean(item.title), before: `${dayText(item.date, env.clock.today)} ${time(item.startMin)}`, title: "Trening usunięty", openTitle: "Usunąć trening?", link };
  },
  scope: ({ target, skip }) => [
    ...sessionParts("sessionId" in target ? target.sessionId : undefined),
    { table: "template_skips", column: "template_id", values: [skip?.templateId], key: ["template_id", "date"], also: { date: skip?.date ?? "" } },
  ],
  run: ({ target }) => deleteItems("sessionId" in target ? { sessionIds: [target.sessionId], occurrences: [] } : { sessionIds: [], occurrences: [target] }),
});

const saveTemplateAction = action({
  signature:
    'save_template { id?: "#…", name?: tekst, weekdays?: [1–7] (1 = poniedziałek, [] = bez stałych dni), start?: "GG:MM", exercises?: [{ name, sets: 1–10, reps?: "8–10", rest?: sekundy }] } tworzy szablon siłowni albo zmienia istniejący; exercises zastępuje wszystkie ćwiczenia szablonu',
  schema: z.object({
    id: refSchema.nullish(),
    name: z.string().trim().min(1).max(60).nullish(),
    weekdays: z.array(z.number().int().min(1).max(7)).max(7).nullish(),
    start: start.nullish(),
    exercises: z.array(z.object({ name: z.string().trim().min(1).max(80), sets: z.number().int().min(1).max(10), reps: z.string().max(20).nullish(), rest: z.number().int().min(0).max(600).nullish() })).min(1).max(30).nullish(),
  }),
  async plan(input, env) {
    const data = await load(env);
    const found = input.id ? data.templates.find((t) => hasRef(t.id, input.id!)) : undefined;
    if (input.id && !found) throw new Refusal(`Nie ma takiego szablonu: ${input.id}.`);
    const name = input.name ?? found?.name;
    if (!name || (!found && !input.exercises)) throw new Refusal("Nowy szablon potrzebuje name i exercises.");
    const known = new Map(data.exercises.map((e) => [plain(e.name), e.name]));
    const names = new Map(data.exercises.map((e) => [e.id, e.name]));
    const items =
      input.exercises?.map((e) => ({ exerciseName: known.get(plain(e.name)) ?? e.name, setsCount: e.sets, repsText: e.reps ?? "8–10", restS: e.rest ?? 90 })) ??
      found!.items.map((i) => ({ exerciseName: names.get(i.exercise_id) ?? "", setsCount: i.sets_count, repsText: i.reps_text, restS: i.rest_s }));
    const weekdays = input.weekdays ?? found?.weekdays ?? [];
    const days = weekdays.map((d) => WEEKDAYS_SHORT[d]).join(", ");
    return {
      input: { ...(found && { id: found.id }), name, weekdays, startTime: input.start ?? found?.start_time.slice(0, 5) ?? "18:00", items },
      name: clean(name),
      before: found ? plPlural(found.items.length, "ćwiczenie", "ćwiczenia", "ćwiczeń") : "",
      after: [days, items.map((i) => `${clean(i.exerciseName)} ${i.setsCount} × ${i.repsText}`).join("; ")].filter(Boolean).join(" · "),
      title: found ? "Szablon zmieniony" : "Szablon dodany",
      openTitle: found ? "Zmienić szablon?" : "Dodać szablon?",
      link: templatesLink,
    };
  },
  // New days of the week first write the missed workouts of the old ones into the history
  scope: (t, id) => [
    { table: "workout_templates", column: "id", values: [t.id ?? id] },
    { table: "sport_sessions", column: "template_id", values: [t.id ?? id] },
    { table: "workout_template_items", column: "template_id", values: [t.id ?? id] },
  ],
  run: (t) => saveTemplate(t),
});

const deleteTemplateAction = action({
  signature: 'delete_template { id: "#…" } usuwa szablon siłowni razem z jego dniami w planie',
  schema: z.object({ id: refSchema }),
  isRemoval: true,
  async plan({ id }, env) {
    const template = await byRef(env, "workout_templates", id, "szablon");
    const { data, error } = await env.supabase.from("sport_sessions").select("id").eq("user_id", env.userId).eq("template_id", template.id);
    if (error) throw new Error(`Assistant action: sessions ${error.code}`);
    return { input: { id: template.id, title: template.name, sessions: data.map((s) => s.id) }, name: clean(template.name), title: "Szablon usunięty", openTitle: "Usunąć szablon?", link: templatesLink };
  },
  // Its workouts stay, without the template, and the missed ones join them under its name
  scope: ({ id, title, sessions }) => [
    { table: "workout_templates", column: "id", values: [id] },
    { table: "workout_template_items", column: "template_id", values: [id] },
    { table: "template_skips", column: "template_id", values: [id], key: ["template_id", "date"] },
    { table: "sport_sessions", column: "id", values: sessions },
    { table: "sport_sessions", column: "title", values: [title], also: { type: "gym" } },
  ],
  run: ({ id }) => deleteTemplate(id),
});

const DAYS_AROUND = 14;

export const sport: AppModule = {
  actions: { log_workout: logWorkout, log_run: logRun, log_activity: logActivity, miss_workout: missWorkout, delete_workout: deleteWorkout, save_template: saveTemplateAction, delete_template: deleteTemplateAction },
  async list(env, { from, to, name }) {
    const { today } = env.clock;
    const data = await load(env, from);
    const first = from ?? (name ? "2000-01-01" : addDays(today, -DAYS_AROUND));
    const last = to ?? addDays(today, DAYS_AROUND);
    const exercises = new Map(data.exercises.map((e) => [e.id, clean(e.name)]));
    const setsOf = new Map(data.setsHistory.map((s) => [s.sessionId, s.sets]));
    const row = (i: SportItem) => {
      const own = (i.sessionId && setsOf.get(i.sessionId)) || [];
      const sets = [...new Set(own.map((s) => s.exercise_id))].map((id) => {
        const texts = own.filter((s) => s.exercise_id === id).map((s) => setText({ reps: s.reps, kg: s.weight_kg, seconds: s.duration_s ?? null, km: s.distance_km ?? null }) || "pusta");
        return `${exercises.get(id) ?? "ćwiczenie"}: ${texts.join(", ")}`;
      });
      const details = [i.distanceKm !== null && `${formatNumber(i.distanceKm)} km`, i.durationS !== null && formatDuration(i.durationS), i.difficulty !== null && `trudność ${i.difficulty}`, ...sets, i.note && `notatka: ${clean(i.note)}`].filter(Boolean);
      const kind = i.kind === "run" ? "bieg" : i.kind === "gym" ? "siłownia" : "aktywność";
      return `${refOf((i.sessionId ?? i.templateId)!)} ${shortDay(i.date)} (${i.date}) ${time(i.startMin)} ${kind} „${clean(i.title)}”, ${SPORT_STATUS_LABEL[sportStatus(i, env.clock)].toLowerCase()}${i.sessionId ? "" : ", dzień z szablonu"}${details.length > 0 ? `: ${details.join("; ")}` : ""}`;
    };
    const wanted = plain(name ?? "");
    const items = data.items.filter((i) => i.date >= first && i.date <= last).map(row).filter((line) => plain(line).includes(wanted));
    if (from || to || name) return items;
    return [
      ...items,
      ...data.templates.map((t) => {
        const days = t.weekdays.length > 0 ? ` (${t.weekdays.map((d) => WEEKDAYS_SHORT[d]).join(", ")}, ${t.start_time.slice(0, 5)})` : "";
        return `${refOf(t.id)} szablon „${clean(t.name)}”${days}: ${t.items.map((i) => `${exercises.get(i.exercise_id) ?? "ćwiczenie"} ${i.sets_count} × ${i.reps_text}`).join("; ")}`;
      }),
      ...(data.exercises.length > 0 ? [`Ćwiczenia w bazie: ${data.exercises.map((e) => clean(e.name)).join(", ")}`] : []),
    ];
  },
};
