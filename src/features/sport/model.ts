// Pure functions. Dates are 'YYYY-MM-DD', times are wall clock time without a zone.
import {
  buildMonthGrid,
  type IsoDate,
} from "@/components/controls/calendar-math";
import { addDays, clampDay, FIRST_DAY, weekdayOf } from "@/features/calendar/view-range";
import type { Database } from "@/types/database";
import type { RunInput } from "./actions";
import { ACTIVITY_COLORS, activityKinds, type ActivityKindRow } from "./activities";

export type { IsoDate };

type Tables = Database["public"]["Tables"];
export type SessionRow = Tables["sport_sessions"]["Row"];
export type RunRow = Tables["runs"]["Row"];
export type GymSetRow = Tables["gym_sets"]["Row"];
export type TemplateRow = Tables["workout_templates"]["Row"];
export type TemplateItemRow = Tables["workout_template_items"]["Row"];
export type SkipRow = Tables["template_skips"]["Row"];
export type ExerciseRow = Tables["exercises"]["Row"];
export type ActivityRow = Tables["activities"]["Row"];

export type RunKind = "easy" | "tempo" | "intervals" | "long" | "race";

export const RUN_KIND_LABEL: Record<RunKind, string> = {
  easy: "Spokojny",
  tempo: "Tempo",
  intervals: "Interwały",
  long: "Długi bieg",
  race: "Zawody",
};

// Reasons and feelings mirror the checks in the database
export type SkipReason = "no_time" | "tired" | "injury" | "weather" | "unexpected";

export const SKIP_REASONS: Record<SkipReason, string> = {
  no_time: "Brak czasu",
  tired: "Zmęczenie",
  injury: "Kontuzja",
  weather: "Pogoda",
  unexpected: "Coś wypadło",
};

export type Feeling = "great" | "good" | "hard" | "pain";

export const FEELINGS: Record<Feeling, string> = {
  great: "Świetnie",
  good: "Dobrze",
  hard: "Ciężko",
  pain: "Coś bolało",
};

export type SportItem = {
  key: string; // s:{id} for a session, t:{templateId}:{date} for a template occurrence
  kind: "run" | "gym" | "other";
  color?: string;
  sessionId: string | null;
  templateId: string | null;
  // Plan day of a session from a template; after a move it differs from `date`
  templateDate?: IsoDate | null;
  date: IsoDate;
  startMin: number;
  durationMin: number;
  title: string;
  planned: boolean;
  showInCalendar: boolean;
  // Weight at the time of a completed run: its kcal are counted from it
  weightKg?: number | null;
  // Exact times of the session; null for template occurrences and a session without an end
  startLocal: string | null;
  endLocal: string | null;
  distanceKm: number | null;
  durationS: number | null;
  kcal: number | null;
  difficulty: number | null;
  runKind: RunKind | null;
  note: string | null;
  skipReason: SkipReason | null;
  feeling: Feeling | null;
  // Marks from sport_sessions (missing for template occurrences); sportStatus counts the status
  startedAt?: string | null;
  skippedAt?: string | null;
};

export type SportStatus = "planned" | "live" | "toConfirm" | "done" | "missed";
// "Now" in the profile time zone: the day and minutes from midnight
export type SportClock = { today: IsoDate; nowMin: number };

// The only status of a workout (Sport, Calendar, Today, sidebar, Ctrl K). `startedAt` has no effect.
export function sportStatus(i: SportItem, c: SportClock): SportStatus {
  if (!i.planned) return "done";
  if (i.skippedAt) return "missed";
  const end = i.startMin + i.durationMin; // exceeds 1440 past midnight
  if (i.date > c.today) return "planned";
  if (i.date === c.today) {
    if (c.nowMin < i.startMin) return "planned";
    return c.nowMin < end ? "live" : "toConfirm";
  }
  return i.date === addDays(c.today, -1) && c.nowMin < end - 1440 ? "live" : "missed";
}

// Status in the accessible name of a workout (Calendar), the same words as for blocks
export const SPORT_STATUS_LABEL: Record<SportStatus, string> = {
  planned: "Zaplanowane",
  live: "Trwa",
  toConfirm: "Do potwierdzenia",
  done: "Zrobione",
  missed: "Niezrobione",
};

// State of a session for undo; null = the session was created by this action, so undo deletes it (without
// template_skips)
export type SessionBefore = {
  startLocal: string;
  endLocal: string | null;
  showInCalendar: boolean;
  skippedAt: string | null;
  skipReason: SkipReason | null;
  distanceKm?: number | null;
  // The move took over an unfinished log: undo gives it back as a draft together with its sets
  draft?: boolean;
} | null;

export function sessionBefore(
  s: Pick<SessionRow, "start_local" | "end_local" | "show_in_calendar" | "skipped_at" | "skip_reason" | "draft">,
): NonNullable<SessionBefore> {
  return {
    startLocal: s.start_local,
    endLocal: s.end_local,
    showInCalendar: s.show_in_calendar,
    skippedAt: s.skipped_at,
    skipReason: s.skip_reason as SkipReason | null,
    ...(s.draft && { draft: true }),
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

// 990 -> "16:30"
export const hhmm = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

// 348 -> "5:48"
export function formatPace(s: number): string {
  const total = Math.round(s);
  return `${Math.floor(total / 60)}:${pad(total % 60)}`;
}

// 277 -> "4 h 37 min", 45 -> "45 min"
export function formatMinutes(min: number): string {
  return min >= 60 ? `${Math.floor(min / 60)} h ${pad(min % 60)} min` : `${min} min`;
}

// 3725 -> "1:02:05", 2700 -> "45:00"
export function formatDuration(s: number): string {
  const total = Math.round(s);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

// "58:00" (mm:ss), "1:02:05" (h:mm:ss) -> seconds; bad text -> null
export function parseDuration(text: string): number | null {
  const m = text
    .trim()
    .match(/^(?:(\d{1,2}):([0-5]\d)|(\d{1,3}):([0-5]\d):([0-5]\d))$/);
  if (!m) return null;
  if (m[1] !== undefined) return Number(m[1]) * 60 + Number(m[2]);
  return Number(m[3]) * 3600 + Number(m[4]) * 60 + Number(m[5]);
}

// "10,5" or "10.5" -> 10.5; bad text -> null
export function parseKm(text: string): number | null {
  const t = text.trim().replace(",", ".");
  return /^\d+(\.\d{1,3})?$/.test(t) ? Number(t) : null;
}

// 8 -> "8,0"
export function formatKm(km: number): string {
  return km.toFixed(1).replace(".", ",");
}

// 72.5 -> "72,5", null (bodyweight) -> "mc". Bodyweight exercise: kg is the added weight, null/0 -> "mc", 5 -> "mc + 5"
export function formatKg(kg: number | null, bodyweight = false): string {
  if (bodyweight) {
    if (kg === null || kg === 0) return "mc";
    return `mc + ${String(kg).replace(".", ",")}`;
  }
  if (kg === null) return "mc";
  return String(kg).replace(".", ",");
}

// Effective weight of a set. Regular exercise: the entered weight (null = none). Bodyweight exercise: profile weight +
// added weight (null/0 = none); without a weight in the profile -> null (the set does not count for volume, 1RM or
// records).
export function effectiveKg(
  weightKg: number | null,
  bodyweight: boolean,
  profileWeight: number | null,
): number | null {
  if (!bodyweight) return weightKg;
  if (profileWeight === null) return null;
  return profileWeight + (weightKg ?? 0);
}

// 5640 -> "5 640", 652.5 -> "652,5" (to 0.1, thousands space as in the mockups)
export function formatVolume(kg: number): string {
  const [whole, fraction] = String(Math.round(kg * 10) / 10).split(".");
  const spaced = whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return fraction ? `${spaced},${fraction}` : spaced;
}

// "7:30" -> 450; bad text -> null
export function parseHour(text: string): number | null {
  const m = text.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

// Distance range in the run dialogs (mockup); the server accepts up to 300 km
export const DISTANCE_ERROR = "Dystans musi być między 0,1 a 100 km.";
export const isRunKm = (km: number | null): km is number => km !== null && km >= 0.1 && km <= 100;

// A completed workout is dated today at the latest (dialogs and save actions)
export const FUTURE_ERROR = "Zrobiony trening nie może być w przyszłości.";

// The change of template failed halfway: only then does the screen allow picking the same template again
export const INTERRUPTED_CHANGE = "Szablon nie zmienił się do końca. Wybierz go jeszcze raz.";

// An empty field is null (a run without a duration is a plan); saveRun checks a duration over 24 h
export function runFormInput(form: {
  id: string | null; // null = new run
  kind: RunKind;
  date: IsoDate;
  start: string;
  distanceText: string;
  durationText: string;
  difficulty: number | null;
  note: string;
  showInCalendar: boolean;
  plannedMin: number | null;
  feeling: Feeling | null;
  // Distance of the edited run: unchanged, it passes also outside the dialog range
  savedKm?: number | null;
}):
  | { ok: true; input: RunInput }
  | { ok: false; errors: Partial<Record<keyof RunInput, string>> } {
  const noDistance = form.distanceText.trim() === "";
  const noDuration = form.durationText.trim() === "";
  const km = parseKm(form.distanceText);
  const seconds = parseDuration(form.durationText);

  const start = parseHour(form.start);

  const errors: Partial<Record<keyof RunInput, string>> = {};
  if (start === null) errors.start = "Podaj godzinę w formacie GG:MM.";
  if (!noDuration && !seconds)
    errors.durationS = "Czas wpisz jako mm:ss albo g:mm:ss, np. 45:52.";
  // The distance is required with a duration, a plan may have none
  if (!isRunKm(km) && (km === null || km !== form.savedKm) && !(noDistance && noDuration)) errors.distanceKm = DISTANCE_ERROR;
  if (start === null || Object.keys(errors).length > 0)
    return { ok: false, errors };

  const input: RunInput = {
    kind: form.kind,
    date: form.date,
    start: hhmm(start),
    distanceKm: noDistance ? null : km,
    durationS: noDuration ? null : seconds,
    difficulty: form.difficulty,
    note: form.note,
    showInCalendar: form.showInCalendar,
    plannedMin: form.plannedMin,
    feeling: form.feeling,
  };
  if (form.id !== null) input.id = form.id;
  return { ok: true, input };
}

// Epley: kg × (1 + reps/30), rounded to 0.5
export function epley1rm(weightKg: number, reps: number): number {
  return Math.round(weightKg * (1 + reps / 30) * 2) / 2;
}

// Σ effective weight × reps of completed sets; a set without a weight is 0. bodyweightIds: ids of bodyweight exercises;
// profileWeight: weight from the profile (null = none)
export function sessionVolume(
  sets: {
    exercise_id: string;
    weight_kg: number | null;
    reps: number | null;
    done: boolean;
    set_type?: string;
  }[],
  bodyweightIds: ReadonlySet<string>,
  profileWeight: number | null,
): number {
  let sum = 0;
  for (const s of sets) {
    const kg = effectiveKg(
      s.weight_kg,
      bodyweightIds.has(s.exercise_id),
      profileWeight,
    );
    // A warm-up set does not count for volume (a drop set does)
    if (s.done && s.set_type !== "W" && kg !== null && s.reps !== null) {
      sum += kg * s.reps;
    }
  }
  return sum;
}

// Exercise history (records, comparisons, exercise details) counts only finished workouts (completed): a future or
// unfinished workout with a completed set is not an earlier session. The workout screen passes its own workout as
// finished (live preview).
export type HistorySession = {
  sessionId: string;
  startLocal: string;
  completed: boolean;
  sets: GymSetRow[];
};

// startLocal, on a tie sessionId (the same in every view)
export function historyOrder(
  a: Pick<HistorySession, "startLocal" | "sessionId">,
  b: Pick<HistorySession, "startLocal" | "sessionId">,
): number {
  if (a.startLocal !== b.startLocal)
    return a.startLocal < b.startLocal ? -1 : 1;
  if (a.sessionId !== b.sessionId) return a.sessionId < b.sessionId ? -1 : 1;
  return 0;
}

// Records and comparisons count completed working sets (N and F), without warm-ups (W) and drop sets (D)
const countsForRecord = (s: { done: boolean; set_type?: string }) =>
  s.done && s.set_type !== "W" && s.set_type !== "D";

// Record: a completed set with an (effective) weight above the maximum of completed sets of this exercise in earlier
// finished sessions. The first session gives no record; within one session only the heaviest set gets the badge (on a
// tie the first by set_no).
export function recordSetIds(
  history: HistorySession[],
  exerciseId: string,
  bodyweight: boolean,
  profileWeight: number | null,
): Set<string> {
  const result = new Set<string>();
  const sorted = history.filter((h) => h.completed).sort(historyOrder);
  let previousMax: number | null = null;

  for (const session of sorted) {
    const doneSets = session.sets
      .filter(
        (s) =>
          s.exercise_id === exerciseId &&
          countsForRecord(s) &&
          effectiveKg(s.weight_kg, bodyweight, profileWeight) !== null,
      )
      .sort((a, b) => a.set_no - b.set_no);
    if (doneSets.length === 0) continue;

    let heaviest = doneSets[0];
    let max = effectiveKg(
      heaviest.weight_kg,
      bodyweight,
      profileWeight,
    ) as number;
    for (const s of doneSets) {
      const kg = effectiveKg(s.weight_kg, bodyweight, profileWeight) as number;
      if (kg > max) {
        heaviest = s;
        max = kg;
      }
    }
    if (previousMax !== null && max > previousMax) result.add(heaviest.id);
    previousMax = previousMax === null ? max : Math.max(previousMax, max);
  }
  return result;
}

// "72,5" / "72.5" -> 72.5; empty or "mc" -> null (bodyweight); bad text or outside 0–1000 (to 0.01) -> undefined
export function parseKgInput(text: string): number | null | undefined {
  const t = text.trim().replace(",", ".");
  if (t === "" || t.toLowerCase() === "mc") return null;
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(t)) return undefined;
  const kg = Number(t);
  return kg <= 1000 ? kg : undefined;
}

// Integer 0–999; empty -> null; bad text -> undefined
export function parseRepsInput(text: string): number | null | undefined {
  const t = text.trim();
  if (t === "") return null;
  return /^\d{1,3}$/.test(t) ? Number(t) : undefined;
}

// "18:30:00" or "18:30" -> minutes from midnight
const minutesFromTime = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

// Template occurrences since plan_since (also past ones), on days from weekdays, without template_skips and without
// dates that already have a session of this template. A draft log does not replace an occurrence. The duration is
// estimated from template items (`items` of all given templates).
export function templateOccurrences(
  templates: TemplateRow[],
  items: Pick<TemplateItemRow, "template_id" | "sets_count" | "rest_s">[],
  skips: SkipRow[],
  sessions: SessionRow[],
  from: IsoDate,
  to: IsoDate,
): SportItem[] {
  const result: SportItem[] = [];
  const takenDates = new Set([
    ...skips.map((s) => `${s.template_id}:${s.date}`),
    ...sessions.filter((s) => !s.draft).map((s) => `${s.template_id}:${s.template_date}`),
  ]);

  const durations = new Map(templates.map((t) => [t.id, estimateMinutes(items.filter((i) => i.template_id === t.id))]));

  const lastDay = clampDay(to);
  for (let date = from < FIRST_DAY ? FIRST_DAY : from; date <= lastDay; date = addDays(date, 1)) {
    const weekday = weekdayOf(date);
    for (const t of templates) {
      if (date < t.plan_since || !t.weekdays.includes(weekday)) continue;
      if (takenDates.has(`${t.id}:${date}`)) continue;
      result.push({
        key: `t:${t.id}:${date}`,
        kind: "gym",
        sessionId: null,
        templateId: t.id,
        date,
        startMin: minutesFromTime(t.start_time),
        durationMin: durations.get(t.id) ?? 0,
        title: t.name,
        planned: true,
        showInCalendar: true,
        startLocal: null,
        endLocal: null,
        distanceKm: null,
        durationS: null,
        kcal: null,
        difficulty: null,
        runKind: null,
        note: null,
        skipReason: null,
        feeling: null,
      });
    }
  }
  return result;
}

// Mockup CMWorkoutTemplates: 5 min + sets × (45 s + rest)
export function estimateMinutes(items: { sets_count: number; rest_s: number }[]): number {
  if (items.length === 0) return 60;
  return Math.round(items.reduce((sum, i) => sum + i.sets_count * (0.75 + i.rest_s / 60), 5));
}

// A run without duration_s and a gym workout without completed are plans
export function sessionItems(
  sessions: SessionRow[],
  runs: RunRow[],
  activities: ActivityRow[] = [],
  customKinds: ActivityKindRow[] = [],
): SportItem[] {
  const runsById = new Map(runs.map((r) => [r.session_id, r]));
  const others = new Map(activities.map((a) => [a.session_id, a]));
  const colors = new Map(activityKinds(customKinds).map((k) => [k.name.toLowerCase(), k.color]));

  return sessions.map((s) => {
    const run = s.type === "run" ? (runsById.get(s.id) ?? null) : null;
    const kind: SportItem["kind"] = s.type === "run" ? "run" : s.type === "other" ? "other" : "gym";
    const activity = kind === "other" ? (others.get(s.id) ?? null) : null;
    const planned =
      kind === "run" ? !run || run.duration_s === null : !s.completed;
    const startMin = minutesFromTime(s.start_local.slice(11, 16));

    let durationMin: number;
    if (s.end_local) {
      const end = minutesFromTime(s.end_local.slice(11, 16));
      const days =
        (Date.parse(s.end_local.slice(0, 10)) -
          Date.parse(s.start_local.slice(0, 10))) /
        86400000;
      durationMin = days * 1440 + end - startMin;
    } else if (kind === "run") {
      durationMin =
        run && run.duration_s !== null
          ? Math.round(run.duration_s / 60)
          : 60;
    } else if (kind === "other") {
      durationMin = activity?.duration_s != null ? Math.round(activity.duration_s / 60) : 60;
    } else {
      durationMin = 90;
    }

    return {
      key: `s:${s.id}`,
      kind,
      sessionId: s.id,
      templateId: s.template_id,
      templateDate: s.template_date,
      date: s.start_local.slice(0, 10),
      startMin,
      durationMin,
      title: s.title,
      planned,
      showInCalendar: s.show_in_calendar,
      startLocal: s.start_local,
      endLocal: s.end_local,
      distanceKm: (run ?? activity)?.distance_km ?? null,
      durationS: (run ?? activity)?.duration_s ?? null,
      kcal: kind === "gym" ? s.kcal : ((run ?? activity)?.kcal ?? null),
      difficulty: kind === "gym" ? s.difficulty : ((run ?? activity)?.difficulty ?? null),
      ...(kind === "other" && { color: colors.get(s.title.toLowerCase()) ?? ACTIVITY_COLORS[0] }),
      ...(run && { weightKg: run.weight_kg_snapshot }),
      runKind: run ? (run.kind as RunKind) : null,
      note: s.note,
      skipReason: s.skip_reason as SkipReason | null,
      feeling: (run?.feeling ?? null) as Feeling | null,
      startedAt: s.started_at,
      skippedAt: s.skipped_at,
    };
  });
}

export const SPORT_COLOR = "#c2410c";

// { date: "2026-11-19", key: "t:t1:2026-11-19" } -> "/sport?miesiac=2026-11&wybrany=t:t1:2026-11-19"
export function sportItemHref(item: Pick<SportItem, "date" | "key">): string {
  return `/sport?miesiac=${item.date.slice(0, 7)}&wybrany=${item.key}`;
}

// Km only from completed runs, pace = Σ time / Σ km, done = completed sessions of both kinds
export function weekStats(
  items: SportItem[],
  weekStartDate: IsoDate,
): { km: number; paceS: number | null; done: number } {
  const weekEnd = addDays(weekStartDate, 6);
  let km = 0;
  let seconds = 0;
  let done = 0;

  for (const i of items) {
    if (i.date < weekStartDate || i.date > weekEnd || i.planned) continue;
    done += 1;
    if (i.kind === "run") {
      // pace only from runs with both distance and duration
      if (i.distanceKm !== null && i.durationS !== null) {
        km += i.distanceKm;
        seconds += i.durationS;
      }
    }
  }
  return { km, paceS: km > 0 ? seconds / km : null, done };
}

export function monthGrid(
  month: string,
  weekStart: "mon" | "sun",
): IsoDate[][] {
  const [r, m] = month.split("-").map(Number);
  const days = buildMonthGrid(r, m - 1, weekStart).map((c) => c.date);
  return Array.from({ length: 6 }, (_, w) => days.slice(w * 7, w * 7 + 7));
}

// "8–10" -> 8, "AMRAP" -> null
export function firstReps(repsText: string): number | null {
  const match = repsText.match(/\d+/);
  return match ? Number(match[0]) : null;
}

// "2:00" -> 120, "0:45" -> 45; up to 30:00, bad text -> null
export function parseRest(text: string): number | null {
  const m = text.trim().match(/^(\d{1,2}):([0-5]\d)$/);
  if (!m) return null;
  const s = Number(m[1]) * 60 + Number(m[2]);
  return s <= 1800 ? s : null;
}

// Rest of a new exercise in a template (1:30), also when a workout is saved as a template
export const DEFAULT_REST_S = 90;

// 120 -> "2:00", 45 -> "0:45"
export function formatRest(s: number): string {
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

// Polish plural with a number: "1 ćwiczenie", "2–4 ćwiczenia" (without 12–14), "5 ćwiczeń"
export function plPlural(
  n: number,
  one: string,
  few: string,
  many: string,
): string {
  if (n === 1) return `${n} ${one}`;
  const j = n % 10;
  const d = n % 100;
  return `${n} ${j >= 2 && j <= 4 && (d < 12 || d > 14) ? few : many}`;
}

const SHORT_DAYS = ["", "pon", "wt", "śr", "czw", "pt", "sob", "nd"];

// last_used_at as a day in the profile time zone; none -> "—"
export function formatLastUsed(iso: string | null, timeZone: string): string {
  if (!iso) return "—";
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
  return `${SHORT_DAYS[weekdayOf(day)]} ${day.slice(8, 10)}.${day.slice(5, 7)}`;
}

export type ExerciseKind = "wr" | "bw" | "wbw" | "dur" | "dist";

// Name, example, column headers (a = null: one column) and the set target in a template
export const EXERCISE_KINDS: Record<
  ExerciseKind,
  { label: string; hint: string; a: string | null; b: string; target: string; targetStart: string }
> = {
  wr: { label: "Ciężar i powtórzenia", hint: "np. wyciskanie, przysiad", a: "kg", b: "Powt.", target: "powt.", targetStart: "8–10" },
  bw: { label: "Masa ciała", hint: "np. pompki, podciąganie", a: null, b: "Powt.", target: "powt.", targetStart: "8–10" },
  wbw: { label: "Masa ciała z obciążeniem", hint: "np. podciąganie z talerzem", a: "+kg", b: "Powt.", target: "powt.", targetStart: "8–10" },
  dur: { label: "Czas", hint: "np. deska, rozciąganie", a: null, b: "Czas", target: "czas", targetStart: "45 s" },
  dist: { label: "Dystans i czas", hint: "np. wioślarz, spacer farmera", a: "km", b: "Czas", target: "dystans", targetStart: "1 km" },
};

// Older exercises without kind: bodyweight ones have a +kg column (so added weights are not lost)
export function kindOf(e: { kind: string | null; bodyweight: boolean }): ExerciseKind {
  if (e.kind && e.kind in EXERCISE_KINDS) return e.kind as ExerciseKind;
  return e.bodyweight ? "wbw" : "wr";
}

export const isBodyweightKind = (k: ExerciseKind) => k === "bw" || k === "wbw";

// In the order a click on the number switches them
export const SET_TYPES = [
  { value: "N", label: null, name: "robocza" },
  { value: "W", label: "R", name: "rozgrzewkowa" },
  { value: "D", label: "D", name: "drop set" },
  { value: "F", label: "F", name: "do upadku" },
] as const;
export type SetType = (typeof SET_TYPES)[number]["value"];

// Working sets are numbered 1, 2, 3…, the rest use a letter
export function setLabels(sets: { set_type: string }[]): string[] {
  let number = 0;
  return sets.map((s) => SET_TYPES.find((t) => t.value === s.set_type)?.label ?? String(++number));
}

type SetResult = {
  weight_kg: number | null;
  reps: number | null;
  duration_s: number | null;
  distance_km: number | null;
};

// "72,5 × 5", "+10 × 10", "12 powt.", "1:00", "5,0 km · 25:00"; no result -> null
export function formatSet(s: SetResult, kind: ExerciseKind): string | null {
  if (kind === "dur") return s.duration_s === null ? null : formatDuration(s.duration_s);
  if (kind === "dist") {
    if (s.distance_km === null) return null;
    const km = `${formatKm(s.distance_km)} km`;
    return s.duration_s === null ? km : `${km} · ${formatDuration(s.duration_s)}`;
  }
  if (s.reps === null) return null;
  if (kind === "bw") return `${s.reps} powt.`;
  if (kind === "wbw") return s.weight_kg ? `+${formatKg(s.weight_kg)} × ${s.reps}` : `${s.reps} powt.`;
  return s.weight_kg === null ? `${s.reps} powt.` : `${formatKg(s.weight_kg)} × ${s.reps}`;
}

// "2,5 km", "45 s", "1:30" or reps
export function seriesTarget(s: Omit<SetResult, "weight_kg">): string {
  if (s.distance_km) return `${formatKg(s.distance_km)} km`;
  if (s.duration_s) return s.duration_s < 60 ? `${s.duration_s} s` : formatRest(s.duration_s);
  return s.reps ? String(s.reps) : "8–10";
}

// Completed sets of the exercise from the last earlier finished session (by number)
export function previousSets(
  history: HistorySession[],
  sessionId: string,
  exerciseId: string,
): GymSetRow[] {
  const current = history.find((h) => h.sessionId === sessionId);
  let latest: { h: HistorySession; sets: GymSetRow[] } | null = null;
  for (const h of history) {
    if (!h.completed || h.sessionId === sessionId) continue;
    if (current && historyOrder(h, current) >= 0) continue;
    const doneSets = h.sets.filter((s) => s.exercise_id === exerciseId && s.done);
    if (doneSets.length === 0) continue;
    if (latest === null || historyOrder(h, latest.h) > 0) latest = { h, sets: doneSets };
  }
  return latest ? [...latest.sets].sort((a, b) => a.set_no - b.set_no) : [];
}
