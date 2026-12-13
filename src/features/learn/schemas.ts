// Walidacja zapisów Nauki (lustro reguł z migracji nauka.sql). Książki i gatunki, potem kursy, bloki i terminy.
import { z } from "zod";

import { idSchema, isoDateSchema } from "@/features/calendar/schemas";
import { BLAD_ZAPISU } from "@/features/pages/messages";
import { PLATFORMS } from "./model";

export { idSchema };

export const ZLA_DATA = "Data od 01.01.2000 do dziś.";

export const MAKS_TYTUL = 300;
export const MAKS_AUTOR = 200;

// Górną granicę „dziś” (strefa profilu), długość tytułu i autora oraz liczbę stron sprawdza akcja:
// przy edycji przejętej książki mogą zostać takie, jakie były
export const bookInputSchema = z
  .object({
    title: z.string().trim().min(1, "Podaj tytuł książki."),
    author: z.string().trim(),
    status: z.enum(["now", "want", "read", "drop"]),
    pages: z.number().int().min(1, "Liczba stron od 1 do 4999.").max(100_000, "Liczba stron od 1 do 4999.").nullable(),
    page: z.number().int().min(0, "Strona nie może być ujemna."),
    genreId: idSchema.nullable(),
    rating: z.number().int().min(0, "Ocena od 0 do 5.").max(5, "Ocena od 0 do 5."),
    // zakres (od 2000 do dziś) sprawdza akcja: zapisana data może zostać, jaka była
    finishedOn: isoDateSchema.nullable(),
    note: z.string().max(5000, "Notatka może mieć maksymalnie 5000 znaków."),
  })
  .superRefine((k, ctx) => {
    if (k.pages !== null && k.page > k.pages) ctx.addIssue({ code: "custom", message: "Strona nie może być większa niż liczba stron." });
  });

export const finishInputSchema = z.object({
  rating: z.number().int().min(0, "Ocena od 0 do 5.").max(5, "Ocena od 0 do 5."),
  finishedOn: isoDateSchema,
  note: z.string().max(5000, "Notatka może mieć maksymalnie 5000 znaków."),
});

// „Cofnij” wraca z przeglądarki: wszystkie pola książki sprzed zmiany
export const bookUndoSchema = z.object({
  id: idSchema,
  // bez przycinania: „Cofnij” oddaje tytuł co do znaku
  title: z.string().min(1, BLAD_ZAPISU),
  author: z.string(),
  status: z.enum(["now", "want", "read", "drop"]),
  pages: z.number().int().min(1).max(100_000).nullable(),
  page: z.number().int().min(0),
  pct: z.number().int().min(0).max(100).nullable(),
  genreId: idSchema.nullable(),
  rating: z.number().int().min(0).max(5),
  finishedOn: isoDateSchema.nullable(),
  note: z.string().max(5000),
});

export const bookGoalSchema = z.number().int("Cel to liczba całkowita.").min(1, "Cel od 1 do 60 książek.").max(60, "Cel od 1 do 60 książek.");

// PAL z makiety CMLearnBooks, ta sama lista co w bazie
export const GENRE_COLORS = [
  "#6b9a78", "#2f5239", "#7a8f3c", "#e2b53c", "#e9a46b", "#b4534b",
  "#d58bb0", "#c9b3e6", "#8ea3e0", "#4b86a6", "#a8a29e", "#52525b",
] as const;
export const genreInputSchema = z.object({
  id: idSchema.nullable(),
  name: z.string().trim().min(1, "Podaj nazwę gatunku.").max(40, "Nazwa może mieć maksymalnie 40 znaków."),
  color: z.enum(GENRE_COLORS, { error: "Wybierz kolor z listy." }),
});

// ---------- Kursy, bloki i terminy ----------

const calkowita = (min: number, max: number, blad: string) => z.number(blad).int(blad).min(min, blad).max(max, blad);

// Długości z listy w formularzu; blok zmieniony w Kalendarzu może mieć inną, wtedy wolno ją zostawić (sprawdza akcja)
export const BLOCK_MINUTES = [30, 45, 60, 90];
export const ZLA_DLUGOSC = "Blok może trwać 30, 45, 60 albo 90 minut.";
const ZLA_GODZINA = "Wpisz godzinę jako gg:mm. Blok musi skończyć się przed północą.";
const blockPlanSchema = z
  .object({
    days: z
      .array(calkowita(1, 7, BLAD_ZAPISU))
      .min(1, "Wybierz przynajmniej jeden dzień.")
      .max(7, BLAD_ZAPISU)
      .refine((d) => new Set(d).size === d.length, BLAD_ZAPISU),
    startMin: calkowita(0, 1439, ZLA_GODZINA),
    durationMin: calkowita(15, 1440, ZLA_DLUGOSC),
  })
  .refine((p) => p.startMin + p.durationMin <= 1440, ZLA_GODZINA);

const lekcje = z
  .array(z.string().trim().max(200, "Nazwa lekcji może mieć maksymalnie 200 znaków."))
  .min(1, "Wklej przynajmniej jedną lekcję.")
  .max(500, { error: (i) => `Lista ma ${(i.input as unknown[]).length} lekcji, limit to 500.` });
const szczegolyKursu = {
  title: z.string().trim().min(1, "Wpisz nazwę kursu.").max(120, "Nazwa kursu może mieć maksymalnie 120 znaków."),
  platform: z.enum(PLATFORMS, { error: "Wybierz platformę z listy." }),
  lessonMin: calkowita(5, 480, "Długość lekcji od 5 do 480 minut."),
  // Dolną granicę „dziś” (strefa profilu) sprawdza akcja
  due: isoDateSchema.nullable(),
};

export const courseInputSchema = z.object({
  ...szczegolyKursu,
  lessons: lekcje,
  status: z.enum(["plan", "active"]),
  plan: blockPlanSchema.refine((p) => BLOCK_MINUTES.includes(p.durationMin), ZLA_DLUGOSC).nullable(),
});

// Lustro CourseChange z course-model.ts
export const courseChangeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("progress"), to: calkowita(0, 500, BLAD_ZAPISU) }),
  z.object({ kind: z.literal("status"), to: z.enum(["plan", "active", "fin"]) }),
  z.object({ kind: z.literal("lessons"), lessons: lekcje }),
  z.object({ kind: z.literal("removeLesson"), index: calkowita(0, 499, BLAD_ZAPISU) }),
  z.object({ kind: z.literal("details"), ...szczegolyKursu }),
  z.object({ kind: z.literal("plan"), plan: blockPlanSchema.nullable() }),
  z.object({ kind: z.literal("delete") }),
]);

// „Cofnij” kursu to wynik save_learn_course, który był w przeglądarce. Daty zostają tekstem (mikrosekundy).
const chwila = z.iso.datetime({ offset: true });
const wiersze = z.array(z.looseObject({}));
export const courseUndoSchema = z
  .looseObject({
    id: idSchema,
    created: z.boolean(),
    saved_at: chwila,
    before: z
      .looseObject({
        id: idSchema,
        title: z.string(),
        platform: z.string(),
        lessons: z.array(z.string()),
        done: z.number().int(),
        lesson_min: z.number().int(),
        due: isoDateSchema.nullable(),
        status: z.string(),
        finished_on: isoDateSchema.nullable(),
        created_at: chwila,
        updated_at: chwila,
        deleted_at: chwila.nullable(),
      })
      .nullable(),
    log: wiersze,
    log_ids: z.array(idSchema),
    blocks_before: z.array(
      z.looseObject({ block: z.looseObject({ id: idSchema }), exceptions: wiersze, tasks: wiersze, statuses: wiersze, habit_blocks: wiersze }),
    ),
    block_created: idSchema.nullable(),
    titles_before: z.record(idSchema, z.string()),
  })
  .refine((u) => u.created === (u.before === null));

export const logIdsSchema = z.array(idSchema).min(1).max(500);
export const learnGoalSchema = calkowita(1, 20, "Cel od 1 do 20 godzin.");

export const termInputSchema = z.object({
  id: idSchema.nullable(),
  courseId: idSchema,
  name: z.string().trim().min(1, "Wpisz nazwę terminu.").max(80, "Nazwa terminu może mieć maksymalnie 80 znaków."),
  date: isoDateSchema,
  startMin: calkowita(0, 1439, "Wpisz godzinę jako gg:mm albo zostaw puste.").nullable(),
});
