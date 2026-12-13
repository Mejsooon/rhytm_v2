// Walidacja danych nawyków i snu (lustro reguł z migracji habits_sleep.sql).
import { z } from "zod";
import { idSchema, isoDateSchema } from "@/features/calendar/schemas";
import { addDays } from "@/features/calendar/view-range";

export { idSchema, isoDateSchema };

// Jedyne dozwolone tagi snu
export const SLEEP_TAGS = [
  "Kawa po 16",
  "Ekran w łóżku",
  "Trening",
  "Alkohol",
  "Stres",
  "Późny posiłek",
] as const;

// Podpisy tagów na ekranie; w bazie zostają wartości z SLEEP_TAGS
export const TAG_LABELS: Record<(typeof SLEEP_TAGS)[number], string> = {
  "Kawa po 16": "Kawa po 16:00",
  "Ekran w łóżku": "Ekran w łóżku",
  Trening: "Trening wieczorem",
  Alkohol: "Alkohol",
  Stres: "Stres",
  "Późny posiłek": "Późny posiłek",
};

export const godzina = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Podaj godzinę w formacie GG:MM.");

export const habitInputSchema = z.object({
  // Cel ilościowy; brak = „Zrobione / nie”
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
    // Normalizacja do postaci zgodnej z checkami w bazie: dni tylko przy weekdays, X tylko przy times_per_week,
    // a komplet 7 dni to po prostu daily
    .transform((s) => {
      if (s.type === "weekdays") {
        const dni = [...new Set(s.weekdays)].sort((a, b) => a - b);
        if (dni.length === 7)
          return {
            type: "daily" as const,
            weekdays: [] as number[],
            timesPerWeek: null,
          };
        return { type: "weekdays" as const, weekdays: dni, timesPerWeek: null };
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
  remindAt: godzina.nullable(),
  showOnToday: z.boolean(),
  // Pominięte = nie ruszaj; blockId null = bez bloku
  icon: z
    .enum(["act", "water", "book", "pill", "phone", "cookie", "moon", "leaf", "pen", "sun"])
    .optional(),
  color: z.enum(["szalwia", "oliwka", "piasek", "grafit", "lupek"]).optional(),
  blockId: idSchema.nullish(),
});

// Ładunek „Cofnij” po edycji przychodzi od klienta, a baza nie pilnuje nakładania się powiązań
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
      const rosnaco = [...links].sort((a, b) => (a.from < b.from ? -1 : 1));
      return rosnaco.every((l, i) => {
        const nastepne = rosnaco[i + 1];
        if (l.to !== null && l.to < l.from) return false;
        return !nastepne || (l.to !== null && l.to < nastepne.from);
      });
    })
    // Pominięte = edycja nie zmieniła bloku, więc „Cofnij” też go nie rusza
    .optional(),
});

// „Cofnij” po archiwizacji i po przywróceniu: wersje od dnia przed zmianą, te same reguły co check-i w bazie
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
    sleptAt: godzina,
    wokeAt: godzina,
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
    // Pominięte = nie ruszaj, null = nie podano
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
  // Minuty oddawane przez „Cofnij”
  minutes: z.number().positive().max(100000).optional(),
});
