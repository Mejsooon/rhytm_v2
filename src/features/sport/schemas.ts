// Mirrors the rules of the migration "20261119120000_sport.sql"
import { z } from "zod";
import { idSchema, isoDateSchema } from "@/features/calendar/schemas";
import { MUSCLE_GROUPS, EQUIPMENT } from "./library";

export { idSchema, isoDateSchema };

const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Podaj godzinę w formacie GG:MM.");

const noteSchema = z
  .string()
  .max(1000, "Notatka może mieć maksymalnie 1000 znaków.")
  .transform((n) => (n.trim() === "" ? null : n));

const difficultySchema = z
  .number()
  .int("Trudność to liczba od 1 do 10.")
  .min(1, "Trudność to liczba od 1 do 10.")
  .max(10, "Trudność to liczba od 1 do 10.");

// With a duration the run is completed (needs a distance > 0 and ≤ 300 and a duration > 0 and ≤ 24 h), without it a
// plan (the distance is optional, but within the same limits)
export const runInputSchema = z
  .object({
    id: idSchema.optional(),
    kind: z.enum(["easy", "tempo", "intervals", "long", "race"], {
      error: "Wybierz rodzaj biegu.",
    }),
    date: isoDateSchema,
    start: timeSchema,
    distanceKm: z.number().nullable(),
    durationS: z.number().int("Czas to pełne sekundy.").nullable(),
    difficulty: difficultySchema.nullable(),
    note: noteSchema,
    showInCalendar: z.boolean(),
    plannedMin: z
      .number()
      .int()
      .min(1, "Bieg musi trwać co najmniej minutę.")
      .max(1440, "Bieg może trwać maksymalnie 24 godziny.")
      .nullable(),
    feeling: z.enum(["great", "good", "hard", "pain"]).nullable(),
  })
  .superRefine((b, ctx) => {
    if (b.durationS !== null && (b.durationS <= 0 || b.durationS > 86400)) {
      ctx.addIssue({
        code: "custom",
        message: "Czas musi być dłuższy od 0 i krótszy niż 24 h.",
        path: ["durationS"],
      });
    }
    if (b.durationS !== null && b.distanceKm === null) {
      ctx.addIssue({
        code: "custom",
        message: "Podaj dystans.",
        path: ["distanceKm"],
      });
    }
    if (b.distanceKm !== null && (b.distanceKm <= 0 || b.distanceKm > 300)) {
      ctx.addIssue({
        code: "custom",
        message: "Dystans musi być większy od 0 i nie większy niż 300 km.",
        path: ["distanceKm"],
      });
    }
  });

// occurrenceDate = day of the template occurrence
export const gymLogInputSchema = z
  .object({
    date: isoDateSchema,
    start: timeSchema.optional(),
    templateId: idSchema.optional(),
    occurrenceDate: isoDateSchema.optional(),
  })
  .refine((v) => !v.occurrenceDate || v.templateId, "Wybierz szablon.");

export const gymLogSaveSchema = z.object({
  date: isoDateSchema,
  start: timeSchema,
  durationMin: z
    .number()
    .int("Czas trwania to pełne minuty.")
    .min(1, "Trening musi trwać co najmniej minutę.")
    .max(1440, "Trening może trwać maksymalnie 24 godziny."),
  difficulty: difficultySchema.nullable(),
  note: noteSchema.nullable(),
  updateTemplate: z.boolean(),
});

export const gymPlanSchema = z
  .object({
    sessionId: idSchema.optional(),
    templateId: idSchema.optional(),
    // Day of the template occurrence being moved (there is no session yet)
    originalDate: isoDateSchema.optional(),
    date: isoDateSchema,
    start: timeSchema,
    end: timeSchema,
    // End day when the workout ends past midnight; missing = the start day
    endDate: isoDateSchema.optional(),
    showInCalendar: z.boolean(),
    // Change of workout together with the schedule: template id or null = empty; missing = no change
    newTemplateId: idSchema.nullable().optional(),
  })
  .refine((v) => `${v.endDate ?? v.date}T${v.end}` > `${v.date}T${v.start}`, { message: "Koniec musi być po początku.", path: ["end"] });

// Target of the "missed" and "move" actions: a session or a template occurrence
export const sportTargetSchema = z.union([
  z.object({ sessionId: idSchema }),
  z.object({ templateId: idSchema, date: isoDateSchema }),
]);

export const deleteItemsSchema = z
  .object({
    sessionIds: z.array(idSchema),
    occurrences: z.array(z.object({ templateId: idSchema, date: isoDateSchema })),
  })
  .refine((v) => v.sessionIds.length + v.occurrences.length <= 500);

export const skipReasonSchema = z.enum(["no_time", "tired", "injury", "weather", "unexpected"]);

export const moveSchema = z.object({
  date: isoDateSchema,
  start: timeSchema.optional(),
  end: timeSchema.optional(),
  // End day when the workout ends past midnight; missing = the start day
  endDate: isoDateSchema.optional(),
  showInCalendar: z.boolean().optional(),
});

export const runDistanceSchema = z
  .number()
  .positive("Dystans musi być większy od 0 i nie większy niż 300 km.")
  .max(300, "Dystans musi być większy od 0 i nie większy niż 300 km.");

// The undo state comes back from the browser, so check it like a form (mirrors the checks in the database)
export const sessionBeforeSchema = z
  .object({
    startLocal: z.iso.datetime({ local: true }),
    endLocal: z.iso.datetime({ local: true }).nullable(),
    showInCalendar: z.boolean(),
    skippedAt: z.iso.datetime({ offset: true }).nullable(),
    skipReason: skipReasonSchema.nullable(),
    distanceKm: runDistanceSchema.nullable().optional(),
    draft: z.boolean().optional(),
  })
  .refine((b) => b.endLocal === null || b.endLocal > b.startLocal)
  .refine((b) => b.skipReason === null || b.skippedAt !== null)
  .nullable();

export const exerciseNameSchema = z
  .string()
  .trim()
  .min(1, "Podaj nazwę ćwiczenia.")
  .max(60, "Nazwa może mieć maksymalnie 60 znaków.");

export const setIdsSchema = z.array(idSchema).min(1).max(500);

export const setPatchSchema = z.object({
  weight_kg: z
    .number()
    .min(0, "Ciężar od 0 do 1000 kg.")
    .max(1000, "Ciężar od 0 do 1000 kg.")
    .nullable()
    .optional(),
  reps: z
    .number()
    .int("Powtórzenia to liczba całkowita.")
    .min(0, "Powtórzenia od 0 do 999.")
    .max(999, "Powtórzenia od 0 do 999.")
    .nullable()
    .optional(),
  set_type: z.enum(["N", "W", "D", "F"]).optional(),
  duration_s: z.number().int().min(1, "Czas od 1 s do 24 h.").max(86400, "Czas od 1 s do 24 h.").nullable().optional(),
  distance_km: z.number().positive("Dystans od 0 do 300 km.").max(300, "Dystans od 0 do 300 km.").nullable().optional(),
});

export const templateInputSchema = z.object({
  id: idSchema.optional(),
  name: z
    .string()
    .trim()
    .min(1, "Podaj nazwę.")
    .max(60, "Nazwa może mieć maksymalnie 60 znaków."),
  weekdays: z
    .array(
      z
        .number()
        .int()
        .min(1, "Nieprawidłowy dzień tygodnia.")
        .max(7, "Nieprawidłowy dzień tygodnia."),
    )
    .transform((d) => [...new Set(d)].sort((a, b) => a - b)),
  startTime: timeSchema,
  items: z
    .array(
      z.object({
        exerciseName: exerciseNameSchema,
        setsCount: z
          .number()
          .int()
          .min(1, "Serie od 1 do 10.")
          .max(10, "Serie od 1 do 10."),
        repsText: z
          .string()
          .trim()
          .max(20, "Powtórzenia mogą mieć maksymalnie 20 znaków."),
        restS: z
          .number()
          .int()
          .min(0, "Przerwa od 0 do 30 minut.")
          .max(1800, "Przerwa od 0 do 30 minut."),
      }),
    )
    .min(1, "Dodaj przynajmniej jedno ćwiczenie.")
    .max(50, "Szablon może mieć maksymalnie 50 ćwiczeń."),
});

export const templateNameSchema = templateInputSchema.shape.name;

// For built-in exercises only the rest and note count
export const exerciseInputSchema = z.object({
  id: idSchema.optional(),
  name: exerciseNameSchema,
  kind: z.enum(["wr", "bw", "wbw", "dur", "dist"]),
  group: z.enum(MUSCLE_GROUPS, { error: "Wybierz partię mięśni." }),
  equipment: z.enum(["", ...EQUIPMENT]),
  restS: z.number().int().min(0).max(1800).nullable().optional(),
  note: z.string().max(500, "Notatka może mieć maksymalnie 500 znaków.").optional(),
  // Undo of a change of measurement: the former set targets of template items
  targets: z.array(z.object({ id: idSchema, repsText: z.string().max(20) })).max(1000).optional(),
});

// The user's row or a built-in exercise that is not in the table yet
export const exerciseTargetSchema = z.union([z.object({ id: idSchema }), z.object({ name: exerciseNameSchema })]);

export const exerciseMetaSchema = z.object({
  note: z.string().max(500, "Notatka może mieć maksymalnie 500 znaków.").optional(),
  rest_s: z.number().int().min(0).max(1800).optional(),
});

// Workouts other than running and gym
export const activityColorSchema = z.object({
  kind: z.string().trim().min(1, "Wybierz rodzaj aktywności.").max(40, "Nazwa może mieć maksymalnie 40 znaków."),
  color: z.string().regex(/^#[0-9a-f]{6}$/),
});

export const activityInputSchema = activityColorSchema
  .extend({
    id: idSchema.optional(),
    hasDistance: z.boolean(),
    done: z.boolean(),
    date: isoDateSchema,
    start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Podaj godzinę w formacie GG:MM."),
    durationS: z.number().int().min(60, "Podaj czas trwania.").max(86400, "Czas musi być krótszy niż 24 h.").nullable(),
    distanceKm: z.number().positive("Dystans musi być większy od 0.").max(1000, "Za duży dystans.").nullable(),
    difficulty: z.number().int().min(1).max(10).nullable(),
    note: z
      .string()
      .max(1000, "Notatka może mieć maksymalnie 1000 znaków.")
      .transform((n) => (n.trim() === "" ? null : n)),
    showInCalendar: z.boolean(),
  })
  .refine((a) => !a.done || a.durationS !== null, { message: "Podaj czas trwania.", path: ["durationS"] });
