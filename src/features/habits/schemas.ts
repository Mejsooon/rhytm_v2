// Mirrors the rules from the migration habits_sleep.sql
import { z } from "zod";
import { idSchema, isoDateSchema } from "@/features/calendar/schemas";
import { addDays } from "@/features/calendar/view-range";

export { idSchema, isoDateSchema };

export const SLEEP_TAGS = [
  "Kawa po 16",
  "Ekran w łóżku",
  "Trening",
  "Alkohol",
  "Stres",
  "Późny posiłek",
] as const;

// Labels on the screen; the database keeps the SLEEP_TAGS values
export const TAG_LABELS: Record<(typeof SLEEP_TAGS)[number], string> = {
  "Kawa po 16": "Kawa po 16:00",
  "Ekran w łóżku": "Ekran w łóżku",
  Trening: "Trening wieczorem",
  Alkohol: "Alkohol",
  Stres: "Stres",
  "Późny posiłek": "Późny posiłek",
};

export const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Podaj godzinę w formacie GG:MM.");

export const habitInputSchema = z.object({
  // An amount goal; missing = done or not
  goal: z
    .object({
      qty: z
        .number({ error: "Podaj ilość." })
        .positive("Ilość musi być większa od 0.")
        .max(100000, "Za duża ilość."),
      unit: z
        .string()
        .trim()
        .min(1, "Podaj jednostkę.")
        .max(12, "Jednostka może mieć maksymalnie 12 znaków."),
    })
    .nullish(),
  countsReading: z.boolean().optional(),
  name: z
    .string()
    .trim()
    .min(1, "Podaj nazwę nawyku.")
    .max(80, "Nazwa może mieć maksymalnie 80 znaków."),
  schedule: z
    .object({
      type: z.enum(["daily", "weekdays", "times_per_week"]),
      weekdays: z.array(
        z
          .number()
          .int()
          .min(1, "Nieprawidłowy dzień tygodnia.")
          .max(7, "Nieprawidłowy dzień tygodnia."),
      ),
      timesPerWeek: z.number().int().nullable(),
    })
    .superRefine((s, ctx) => {
      if (s.type === "weekdays" && s.weekdays.length === 0) {
        ctx.addIssue({
          code: "custom",
          message: "Wybierz przynajmniej jeden dzień.",
          path: ["weekdays"],
        });
      }
      if (
        s.type === "times_per_week" &&
        (s.timesPerWeek === null || s.timesPerWeek < 1 || s.timesPerWeek > 7)
      ) {
        ctx.addIssue({
          code: "custom",
          message: "Podaj od 1 do 7 razy w tygodniu.",
          path: ["timesPerWeek"],
        });
      }
    })
    // Matches the database checks: days only with weekdays, X only with times_per_week, and all 7 days are simply daily
    .transform((s) => {
      if (s.type === "weekdays") {
        const weekdays = [...new Set(s.weekdays)].sort((a, b) => a - b);
        if (weekdays.length === 7)
          return {
            type: "daily" as const,
            weekdays: [] as number[],
            timesPerWeek: null,
          };
        return { type: "weekdays" as const, weekdays, timesPerWeek: null };
      }
      if (s.type === "times_per_week") {
        return {
          type: "times_per_week" as const,
          weekdays: [] as number[],
          timesPerWeek: s.timesPerWeek,
        };
      }
      return {
        type: "daily" as const,
        weekdays: [] as number[],
        timesPerWeek: null,
      };
    }),
  remindAt: timeSchema.nullable(),
  showOnToday: z.boolean(),
  // Omitted = leave as is; blockId null = no block
  icon: z
    .enum(["act", "water", "book", "pill", "phone", "cookie", "moon", "leaf", "pen", "sun"])
    .optional(),
  color: z.enum(["szalwia", "oliwka", "piasek", "grafit", "lupek"]).optional(),
  blockId: idSchema.nullish(),
});

// The undo payload of an edit comes from the client, and the database does not guard overlapping links
export const habitUndoSchema = z.object({
  input: habitInputSchema,
  links: z
    .array(
      z.object({
        blockId: idSchema,
        from: isoDateSchema,
        to: isoDateSchema.nullable(),
      }),
    )
    .max(200)
    .refine((links) => {
      const sorted = [...links].sort((a, b) => (a.from < b.from ? -1 : 1));
      return sorted.every((l, i) => {
        const following = sorted[i + 1];
        if (l.to !== null && l.to < l.from) return false;
        return !following || (l.to !== null && l.to < following.from);
      });
    })
    // Omitted = the edit did not change the block, so the undo leaves it alone too
    .optional(),
});

// The undo of archiving and restoring: versions from the day before the change, the same rules as the database checks
export const habitArchiveUndoSchema = z
  .object({
    day: isoDateSchema,
    schedules: z
      .array(
        z
          .object({
            validFrom: isoDateSchema,
            type: z.enum(["daily", "weekdays", "times_per_week", "paused"]),
            weekdays: z.array(z.number().int().min(1).max(7)).max(7),
            timesPerWeek: z.number().int().min(1).max(7).nullable(),
          })
          .refine(
            (v) =>
              (v.type === "weekdays") === v.weekdays.length > 0 &&
              (v.type === "times_per_week") === (v.timesPerWeek !== null),
          ),
      )
      .max(50),
    showOnToday: z.boolean(),
  })
  .refine(
    (u) =>
      new Set(u.schedules.map((v) => v.validFrom)).size ===
        u.schedules.length &&
      u.schedules.every((v) => v.validFrom >= addDays(u.day, -1)),
  );

export const sleepInputSchema = z
  .object({
    date: isoDateSchema,
    sleptAt: timeSchema,
    wokeAt: timeSchema,
    feeling: z
      .union([
        z.literal(1),
        z.literal(2),
        z.literal(3),
        z.literal(4),
        z.literal(5),
      ])
      .nullable(),
    tags: z
      .array(z.enum(SLEEP_TAGS, { error: "Nieznany tag." }))
      .transform((t) => [...new Set(t)]),
    note: z
      .string()
      .max(1000, "Notatka może mieć maksymalnie 1000 znaków.")
      .nullable()
      .transform((n) => (n === null || n.trim() === "" ? null : n)),
    // Omitted = leave as is, null = not given
    wakeups: z.number().int().min(0).max(9).nullish(),
  })
  .refine((s) => s.sleptAt !== s.wokeAt, {
    message: "Godziny zaśnięcia i pobudki muszą się różnić.",
    path: ["wokeAt"],
  });

export const noteTextSchema = z
  .string()
  .trim()
  .min(1, "Wpisz treść notatki.")
  .max(500, "Notatka może mieć maksymalnie 500 znaków.");

export const checkInputSchema = z.object({
  habitId: idSchema,
  date: isoDateSchema,
  done: z.boolean(),
  // Minutes given back by the undo
  minutes: z.number().positive().max(100000).optional(),
});
