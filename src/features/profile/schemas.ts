import { z } from "zod";
import {
  CATEGORY_NAMES,
  DAY_FROM,
  DAY_TO,
  FREQUENCIES,
  GOAL_KEYS,
  MAX_BLOCKS,
  QUARTER,
  SPORTS,
} from "@/features/onboarding/model";
import { safeTimezone } from "@/lib/time/timezones";

// "72,5" -> 72.5, "" -> null, "abc" -> NaN
export function parseDecimal(raw: string): number | null {
  const text = raw.trim().replace(",", ".");
  if (text === "") return null;
  return Number(text);
}

const hasNoDuplicates = (list: string[]) => new Set(list).size === list.length;

const displayName = z
  .string()
  .trim()
  .min(1, "Nazwa nie może być pusta.")
  .max(40, "Nazwa może mieć maksymalnie 40 znaków.");

// Must be a real IANA zone: only then does safeTimezone return it unchanged
const timezone = z
  .string()
  .refine((tz) => safeTimezone(tz) === tz, "Nieznana strefa czasowa.");

const weekStart = z.enum(["mon", "sun"]);
const sleepGoal = z
  .number()
  .int()
  .min(300)
  .max(660)
  .refine((m) => m % 15 === 0, "Cel snu musi być wielokrotnością 15 minut.");

// Takes text with a comma or a number; empty text gives null or an error
function formNumber(
  min: number,
  max: number,
  message: string,
  optional: boolean,
) {
  return z.union([z.string(), z.number()]).transform((raw, ctx) => {
    const value = typeof raw === "number" ? raw : parseDecimal(raw);
    if (value === null && optional) return null;
    if (
      value === null ||
      !Number.isFinite(value) ||
      value < min ||
      value > max
    ) {
      ctx.addIssue({ code: "custom", message });
      return z.NEVER;
    }
    return value;
  });
}


const weeklyWorkouts = formNumber(1, 14, "Podaj liczbę 1–14.", false).refine(
  (n) => Number.isInteger(n),
  "Podaj liczbę 1–14.",
);

export const profileSchema = z.object({
  display_name: displayName,
  timezone,
  weight_kg: formNumber(30, 250, "Podaj liczbę 30–250.", true),
  height_cm: formNumber(120, 230, "Podaj liczbę 120–230.", true),
});

// Settings save only the changed fields
export const profilePatchSchema = profileSchema.partial().strict();
export type ProfilePatch = z.input<typeof profilePatchSchema>;

export const goalsPatchSchema = z
  .object({
    sleep_goal_min: sleepGoal,
    sleep_bedtime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Podaj porę snu w formacie GG:MM."),
    // Two workout goals: switching one off keeps its number
    workouts_goal_on: z.boolean(),
    km_goal_on: z.boolean(),
    weekly_workouts_goal: weeklyWorkouts,
    weekly_km_goal: formNumber(1, 300, "Podaj liczbę 1–300.", false),
    currency: z.enum(["PLN", "EUR", "USD", "GBP"]),
    week_start: weekStart,
    // Study hours per week
    learn_goal_hours: z.number().int().min(1).max(40),
  })
  .partial()
  .strict();
export type GoalsPatch = z.input<typeof goalsPatchSchema>;

// Day axis in onboarding: 7:00–23:00, every quarter of an hour
const axisMinute = z.number().int().min(DAY_FROM).max(DAY_TO).multipleOf(QUARTER);

// The client sends JSON (arrays, numbers)
export const onboardingStepSchemas = {
  1: z.object({
    display_name: displayName,
    goals: z.array(z.enum(GOAL_KEYS)).min(1, "Wybierz co najmniej jedną rzecz.").refine(hasNoDuplicates, "Cele nie mogą się powtarzać."),
    sports: z.array(z.enum(SPORTS)).refine(hasNoDuplicates, "Sporty nie mogą się powtarzać."),
    // From the browser; can be changed in Settings
    timezone,
    week_start: weekStart,
    clock: z.enum(["24", "12"]),
  }),
  2: z.object({
    // Today or (in the evening) tomorrow; the action checks the range in the profile's time zone
    date: z.iso.date(),
    blocks: z
      .array(
        z
          .object({
            title: z.string().trim().min(1, "Podaj nazwę bloku.").max(120),
            category: z.enum(CATEGORY_NAMES),
            start: axisMinute,
            end: axisMinute,
          })
          .refine((b) => b.end > b.start, "Koniec musi być po początku."),
      )
      .max(MAX_BLOCKS, `Maksymalnie ${MAX_BLOCKS} bloków.`),
  }),
  // null = step skipped
  3: z.object({
    habit: z
      .object({
        name: z.string().trim().min(1, "Wybierz nawyk.").max(80, "Nazwa może mieć maksymalnie 80 znaków."),
        time: z.number().int().min(0).max(1439),
        frequency: z.enum(FREQUENCIES.map((f) => f.key)),
      })
      .nullable(),
  }),
};

export type ProfileInput = z.infer<typeof profileSchema>;
