import { z } from "zod";
import { SOURCES, USE_KEYS } from "@/features/onboarding/model";
import { safeTimezone } from "@/lib/time/timezones";

// "72,5" -> 72.5, "" -> null, "abc" -> NaN
export function parseDecimal(raw: string): number | null {
  const tekst = raw.trim().replace(",", ".");
  if (tekst === "") return null;
  return Number(tekst);
}

// Klucze z modelu onboardingu, żeby nie przepisywać ich drugi raz
const useKey = z.enum(USE_KEYS as [string, ...string[]]);
const sourceKey = z.enum(SOURCES.map(([k]) => k) as [string, ...string[]]);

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

const minutaDnia = z.number().int().min(0).max(1439);

// Kroki onboardingu dostają JSON z klienta (tablice, booleany, liczby).
// Prefiks avatar_path względem userId sprawdza akcja serwerowa.
export const onboardingStepSchemas = {
  1: z.object({
    display_name: displayName,
    timezone,
    week_start: weekStart,
    clock: z.enum(["24", "12"]),
    avatar_path: z.string().nullable(),
  }),
  2: z.object({
    uses: z.array(useKey).refine(bezDuplikatow, "Wybory nie mogą się powtarzać."),
    weekly_km_goal: z.number().min(1, "Podaj liczbę 1–300.").max(300, "Podaj liczbę 1–300."),
    weekly_workouts_goal: z
      .number()
      .int("Podaj liczbę 1–14.")
      .min(1, "Podaj liczbę 1–14.")
      .max(14, "Podaj liczbę 1–14."),
    // Inne sporty: nazwa jak w activity_kinds i kluczu tracked_sports (bez powtórzeń po małych literach)
    other_sports: z
      .array(
        z.object({
          name: z.string().trim().min(1, "Podaj nazwę sportu.").max(40, "Nazwa może mieć maksymalnie 40 znaków."),
          goal: z.number().int("Podaj liczbę 1–14.").min(1, "Podaj liczbę 1–14.").max(14, "Podaj liczbę 1–14."),
        }),
      )
      .max(20, "Maksymalnie 20 sportów.")
      .refine((l) => bezDuplikatow(l.map((s) => s.name.toLowerCase())), "Sporty nie mogą się powtarzać.")
      .default([]),
  }),
  // Kalendarz zapisuje tylko postęp; strict, żeby bloki ze starej karty kreatora nie zginęły po cichu
  3: z.object({}).strict(),
  4: z.object({
    blocks: z
      .array(
        z
          .object({
            title: z.string().trim().min(1, "Podaj nazwę bloku.").max(120),
            category: z.enum(["Studia", "Praca", "Projekty", "Sport", "Dom"]),
            start_min: minutaDnia,
            end_min: minutaDnia,
          })
          .refine((b) => b.end_min > b.start_min, "Koniec musi być po początku."),
      )
      .max(12, "Maksymalnie 12 bloków."),
  }),
  5: z.object({
    referral_source: sourceKey.nullable(),
    push_enabled: z.boolean(),
    before: z.boolean(),
    renew: z.boolean(),
    habits: z.boolean(),
  }),
};

export type ProfileInput = z.infer<typeof profileSchema>;
