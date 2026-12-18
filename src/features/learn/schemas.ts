// Mirrors the rules of the learn tables migration
import { z } from "zod";

import { idSchema, isoDateSchema } from "@/features/calendar/schemas";
import { BLAD_ZAPISU } from "@/features/pages/messages";
import { PLATFORMS } from "./model";

export { idSchema };

export const BAD_DATE = "Data od 01.01.2000 do dziś.";

export const MAX_TITLE = 300;
export const MAX_AUTHOR = 200;

// The action checks the upper limit of today (the profile time zone), the length of the title and author and the number
// of pages: when editing an imported book they may stay as they were
export const bookInputSchema = z
  .object({
    title: z.string().trim().min(1, "Podaj tytuł książki."),
    author: z.string().trim(),
    status: z.enum(["now", "want", "read", "drop"]),
    pages: z.number().int().min(1, "Liczba stron od 1 do 4999.").max(100_000, "Liczba stron od 1 do 4999.").nullable(),
    page: z.number().int().min(0, "Strona nie może być ujemna."),
    genreId: idSchema.nullable(),
    rating: z.number().int().min(0, "Ocena od 0 do 5.").max(5, "Ocena od 0 do 5."),
    // The action checks the range (from 2000 until today): a saved date may stay as it was
    finishedOn: isoDateSchema.nullable(),
    note: z.string().max(5000, "Notatka może mieć maksymalnie 5000 znaków."),
  })
  .superRefine((book, ctx) => {
    if (book.pages !== null && book.page > book.pages) ctx.addIssue({ code: "custom", message: "Strona nie może być większa niż liczba stron." });
  });

export const finishInputSchema = z.object({
  rating: z.number().int().min(0, "Ocena od 0 do 5.").max(5, "Ocena od 0 do 5."),
  finishedOn: isoDateSchema,
  note: z.string().max(5000, "Notatka może mieć maksymalnie 5000 znaków."),
});

// "Cofnij" comes back from the browser: all fields of the book from before the change
export const bookUndoSchema = z.object({
  id: idSchema,
  // Untrimmed: "Cofnij" returns the title to the letter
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

// The same list as in the database
export const GENRE_COLORS = [
  "#6b9a78", "#2f5239", "#7a8f3c", "#e2b53c", "#e9a46b", "#b4534b",
  "#d58bb0", "#c9b3e6", "#8ea3e0", "#4b86a6", "#a8a29e", "#52525b",
] as const;
export const genreInputSchema = z.object({
  id: idSchema.nullable(),
  name: z.string().trim().min(1, "Podaj nazwę gatunku.").max(40, "Nazwa może mieć maksymalnie 40 znaków."),
  color: z.enum(GENRE_COLORS, { error: "Wybierz kolor z listy." }),
});


const integer = (min: number, max: number, error: string) => z.number(error).int(error).min(min, error).max(max, error);

// Lengths offered by the form; a block changed in the Calendar may have another one, and then it may stay (the action
// checks)
export const BLOCK_MINUTES = [30, 45, 60, 90];
export const BAD_LENGTH = "Blok może trwać 30, 45, 60 albo 90 minut.";
const BAD_TIME = "Wpisz godzinę jako gg:mm. Blok musi skończyć się przed północą.";
const blockPlanSchema = z
  .object({
    days: z
      .array(integer(1, 7, BLAD_ZAPISU))
      .min(1, "Wybierz przynajmniej jeden dzień.")
      .max(7, BLAD_ZAPISU)
      .refine((d) => new Set(d).size === d.length, BLAD_ZAPISU),
    startMin: integer(0, 1439, BAD_TIME),
    durationMin: integer(15, 1440, BAD_LENGTH),
  })
  .refine((p) => p.startMin + p.durationMin <= 1440, BAD_TIME);

const lessons = z
  .array(z.string().trim().max(200, "Nazwa lekcji może mieć maksymalnie 200 znaków."))
  .min(1, "Wklej przynajmniej jedną lekcję.")
  .max(500, { error: (i) => `Lista ma ${(i.input as unknown[]).length} lekcji, limit to 500.` });
const courseDetails = {
  title: z.string().trim().min(1, "Wpisz nazwę kursu.").max(120, "Nazwa kursu może mieć maksymalnie 120 znaków."),
  platform: z.enum(PLATFORMS, { error: "Wybierz platformę z listy." }),
  lessonMin: integer(5, 480, "Długość lekcji od 5 do 480 minut."),
  // The action checks the lower limit of today (the profile time zone)
  due: isoDateSchema.nullable(),
};

export const courseInputSchema = z.object({
  ...courseDetails,
  lessons,
  status: z.enum(["plan", "active"]),
  plan: blockPlanSchema.refine((p) => BLOCK_MINUTES.includes(p.durationMin), BAD_LENGTH).nullable(),
});

// Mirrors CourseChange in course-model.ts
export const courseChangeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("progress"), to: integer(0, 500, BLAD_ZAPISU) }),
  z.object({ kind: z.literal("status"), to: z.enum(["plan", "active", "fin"]) }),
  z.object({ kind: z.literal("lessons"), lessons }),
  z.object({ kind: z.literal("removeLesson"), index: integer(0, 499, BLAD_ZAPISU) }),
  z.object({ kind: z.literal("details"), ...courseDetails }),
  z.object({ kind: z.literal("plan"), plan: blockPlanSchema.nullable() }),
  z.object({ kind: z.literal("delete") }),
]);

// "Cofnij" of a course is the result of save_learn_course that went through the browser. Dates stay as text
// (microseconds).
const moment = z.iso.datetime({ offset: true });
const rows = z.array(z.looseObject({}));
export const courseUndoSchema = z
  .looseObject({
    id: idSchema,
    created: z.boolean(),
    saved_at: moment,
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
        created_at: moment,
        updated_at: moment,
        deleted_at: moment.nullable(),
      })
      .nullable(),
    log: rows,
    log_ids: z.array(idSchema),
    blocks_before: z.array(
      z.looseObject({ block: z.looseObject({ id: idSchema }), exceptions: rows, tasks: rows, statuses: rows, habit_blocks: rows }),
    ),
    block_created: idSchema.nullable(),
    titles_before: z.record(idSchema, z.string()),
  })
  .refine((u) => u.created === (u.before === null));

export const logIdsSchema = z.array(idSchema).min(1).max(500);
export const learnGoalSchema = integer(1, 40, "Cel od 1 do 40 godzin.");

export const termInputSchema = z.object({
  id: idSchema.nullable(),
  courseId: idSchema,
  name: z.string().trim().min(1, "Wpisz nazwę terminu.").max(80, "Nazwa terminu może mieć maksymalnie 80 znaków."),
  date: isoDateSchema,
  startMin: integer(0, 1439, "Wpisz godzinę jako gg:mm albo zostaw puste.").nullable(),
});
