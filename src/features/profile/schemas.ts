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
  const tekst = raw.trim().replace(",", ".");
  if (tekst === "") return null;
  return Number(tekst);
}

const bezDuplikatow = (lista: string[]) => new Set(lista).size === lista.length;

const displayName = z
  .string()
  .trim()
  .min(1, "Nazwa nie może być pusta.")
  .max(40, "Nazwa może mieć maksymalnie 40 znaków.");

// Strefa musi być prawdziwą strefą IANA (safeTimezone oddaje ją bez zmian tylko wtedy)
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

// Liczba z formularza (tekst z przecinkiem lub liczba); pusty tekst -> null albo błąd
function formNumber(
  min: number,
  max: number,
  message: string,
  optional: boolean,
) {
  return z.union([z.string(), z.number()]).transform((raw, ctx) => {
    const wartosc = typeof raw === "number" ? raw : parseDecimal(raw);
    if (wartosc === null && optional) return null;
    if (
      wartosc === null ||
      !Number.isFinite(wartosc) ||
      wartosc < min ||
      wartosc > max
    ) {
      ctx.addIssue({ code: "custom", message });
      return z.NEVER;
    }
    return wartosc;
  });
}

// Rodzaj tygodniowego celu treningowego: liczba treningów albo kilometrów

// Treningi w tygodniu: tylko liczby całkowite 1–14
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

// Ustawienia zapisują tylko zmienione pola
export const profilePatchSchema = profileSchema.partial().strict();
export type ProfilePatch = z.input<typeof profilePatchSchema>;

export const goalsPatchSchema = z
  .object({
    sleep_goal_min: sleepGoal,
    sleep_bedtime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Podaj porę snu w formacie GG:MM."),
    // Dwa cele treningowe: wyłączony zachowuje liczbę
    workouts_goal_on: z.boolean(),
    km_goal_on: z.boolean(),
    weekly_workouts_goal: weeklyWorkouts,
    weekly_km_goal: formNumber(1, 300, "Podaj liczbę 1–300.", false),
    currency: z.enum(["PLN", "EUR", "USD", "GBP"]),
    week_start: weekStart,
    // Godziny nauki w tygodniu
    learn_goal_hours: z.number().int().min(1).max(40),
  })
  .partial()
  .strict();
export type GoalsPatch = z.input<typeof goalsPatchSchema>;

// Minuta osi dnia z onboardingu: 7:00–23:00 co kwadrans
const minutaOsi = z.number().int().min(DAY_FROM).max(DAY_TO).multipleOf(QUARTER);

// Kroki onboardingu dostają JSON z klienta (tablice, liczby)
export const onboardingStepSchemas = {
  1: z.object({
    display_name: displayName,
    goals: z.array(z.enum(GOAL_KEYS)).min(1, "Wybierz co najmniej jedną rzecz.").refine(bezDuplikatow, "Cele nie mogą się powtarzać."),
    sports: z.array(z.enum(SPORTS)).refine(bezDuplikatow, "Sporty nie mogą się powtarzać."),
    // Z przeglądarki; do zmiany w Ustawieniach
    timezone,
    week_start: weekStart,
    clock: z.enum(["24", "12"]),
  }),
  2: z.object({
    // Dziś albo (wieczorem) jutro; zakres sprawdza akcja w strefie profilu
    date: z.iso.date(),
    blocks: z
      .array(
        z
          .object({
            title: z.string().trim().min(1, "Podaj nazwę bloku.").max(120),
            category: z.enum(CATEGORY_NAMES),
            start: minutaOsi,
            end: minutaOsi,
          })
          .refine((b) => b.end > b.start, "Koniec musi być po początku."),
      )
      .max(MAX_BLOCKS, `Maksymalnie ${MAX_BLOCKS} bloków.`),
  }),
  // null = krok pominięty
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
