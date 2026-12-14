// Walidacja danych sportu (lustro reguł z migracji 20261119120000_sport.sql).
import { z } from "zod";
import { idSchema, isoDateSchema } from "@/features/calendar/schemas";
import { PARTIE, SPRZET } from "./library";

export { idSchema, isoDateSchema };

const godzina = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Podaj godzinę w formacie GG:MM.");

const notatka = z
  .string()
  .max(1000, "Notatka może mieć maksymalnie 1000 znaków.")
  .transform((n) => (n.trim() === "" ? null : n));

const trudnosc = z
  .number()
  .int("Trudność to liczba od 1 do 10.")
  .min(1, "Trudność to liczba od 1 do 10.")
  .max(10, "Trudność to liczba od 1 do 10.");

// Bieg: z czasem jest wykonany (wymaga dystansu > 0 i ≤ 300 oraz czasu > 0 i ≤ 24 h),
// bez czasu to plan (dystans opcjonalny, ale jeśli jest, to w tych samych granicach)
export const runInputSchema = z
  .object({
    id: idSchema.optional(),
    kind: z.enum(["easy", "tempo", "intervals", "long", "race"], {
      error: "Wybierz rodzaj biegu.",
    }),
    date: isoDateSchema,
    start: godzina,
    distanceKm: z.number().nullable(),
    durationS: z.number().int("Czas to pełne sekundy.").nullable(),
    difficulty: trudnosc.nullable(),
    note: notatka,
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

// Otwarcie wpisu siłowni; occurrenceDate = dzień wystąpienia szablonu
export const gymLogInputSchema = z
  .object({
    date: isoDateSchema,
    start: godzina.optional(),
    templateId: idSchema.optional(),
    occurrenceDate: isoDateSchema.optional(),
  })
  .refine((v) => !v.occurrenceDate || v.templateId, "Wybierz szablon.");

// Okno „Zapisać trening?”
export const gymLogSaveSchema = z.object({
  date: isoDateSchema,
  start: godzina,
  durationMin: z
    .number()
    .int("Czas trwania to pełne minuty.")
    .min(1, "Trening musi trwać co najmniej minutę.")
    .max(1440, "Trening może trwać maksymalnie 24 godziny."),
  difficulty: trudnosc.nullable(),
  note: notatka.nullable(),
  updateTemplate: z.boolean(),
});

// Okno „Zaplanuj trening siłowy”: nowy plan albo nowy termin
export const gymPlanSchema = z
  .object({
    sessionId: idSchema.optional(),
    templateId: idSchema.optional(),
    // Dzień wystąpienia szablonu, które przenosimy (nie ma jeszcze sesji)
    originalDate: isoDateSchema.optional(),
    date: isoDateSchema,
    start: godzina,
    end: godzina,
    // Dzień końca, gdy trening kończy się po północy; brak = dzień startu
    endDate: isoDateSchema.optional(),
    showInCalendar: z.boolean(),
    // Zmiana treningu przy zmianie terminu: id szablonu albo null = pusty; brak = bez zmian
    newTemplateId: idSchema.nullable().optional(),
  })
  .refine((v) => `${v.endDate ?? v.date}T${v.end}` > `${v.date}T${v.start}`, { message: "Koniec musi być po początku.", path: ["end"] });

// Cel akcji „niezrobiony” i „przenieś”: sesja albo wystąpienie szablonu
export const sportTargetSchema = z.union([
  z.object({ sessionId: idSchema }),
  z.object({ templateId: idSchema, date: isoDateSchema }),
]);

// „Usuń” w historii: sesje i wystąpienia szablonów naraz
export const deleteItemsSchema = z
  .object({
    sessionIds: z.array(idSchema),
    occurrences: z.array(z.object({ templateId: idSchema, date: isoDateSchema })),
  })
  .refine((v) => v.sessionIds.length + v.occurrences.length <= 500);

export const skipReasonSchema = z.enum(["no_time", "tired", "injury", "weather", "unexpected"]);

export const moveSchema = z.object({
  date: isoDateSchema,
  start: godzina.optional(),
  end: godzina.optional(),
  // Dzień końca, gdy trening kończy się po północy; brak = dzień startu
  endDate: isoDateSchema.optional(),
  showInCalendar: z.boolean().optional(),
});

export const runDistanceSchema = z
  .number()
  .positive("Dystans musi być większy od 0 i nie większy niż 300 km.")
  .max(300, "Dystans musi być większy od 0 i nie większy niż 300 km.");

// Stan do „Cofnij” wraca z przeglądarki, więc sprawdzamy go jak formularz (lustro check-ów w bazie)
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
  startTime: godzina,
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
    .min(1, "Dodaj przynajmniej jedno ćwiczenie."),
});

export const templateNameSchema = templateInputSchema.shape.name;

// Okno ćwiczenia: nowe, własne i gotowe (wtedy liczą się tylko przerwa i notatka)
export const exerciseInputSchema = z.object({
  id: idSchema.optional(),
  name: exerciseNameSchema,
  kind: z.enum(["wr", "bw", "wbw", "dur", "dist"]),
  group: z.enum(PARTIE, { error: "Wybierz partię mięśni." }),
  equipment: z.enum(["", ...SPRZET]),
  restS: z.number().int().min(0).max(1800).nullable().optional(),
  note: z.string().max(500, "Notatka może mieć maksymalnie 500 znaków.").optional(),
  // „Cofnij” zmiany pomiaru: dawne cele serii pozycji szablonów
  targets: z.array(z.object({ id: idSchema, repsText: z.string().max(20) })).max(1000).optional(),
});

// Ukrycie: wiersz użytkownika albo gotowe ćwiczenie, którego jeszcze nie ma w tabeli
export const exerciseTargetSchema = z.union([z.object({ id: idSchema }), z.object({ name: exerciseNameSchema })]);

// Notatka i przerwa ćwiczenia
export const exerciseMetaSchema = z.object({
  note: z.string().max(500, "Notatka może mieć maksymalnie 500 znaków.").optional(),
  rest_s: z.number().int().min(0).max(1800).optional(),
});
