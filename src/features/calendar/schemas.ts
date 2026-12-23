// Mirrors the rules from the calendar.sql migration
import { z } from "zod";
import { clampDay } from "./view-range";

export const idSchema = z.string().uuid("Nieprawidłowy identyfikator.");

// A date that really exists (rejects for example 2026-13-45 and 2026-02-30), in the years the app works with
export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Nieprawidłowa data.")
  .refine((d) => {
    const parsed = new Date(`${d}T00:00:00Z`);
    return (
      !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === d
    );
  }, "Nieprawidłowa data.")
  .refine((d) => clampDay(d) === d, "Wybierz datę z lat 2000–2099.");

export const recurrenceSchema = z
  .object({
    freq: z.enum(["daily", "weekdays", "weekly", "custom"]),
    byWeekday: z.array(z.number().int().min(1).max(7)).optional(),
    until: isoDateSchema.optional(),
  })
  .refine(
    (r) =>
      r.freq !== "custom" ||
      (r.byWeekday !== undefined && r.byWeekday.length > 0),
    { message: "Wybierz przynajmniej jeden dzień tygodnia." },
  );

const title = z
  .string()
  .trim()
  .min(1, "Podaj tytuł.")
  .max(120, "Tytuł może mieć maksymalnie 120 znaków.");
const note = z
  .string()
  .max(2000, "Notatka może mieć maksymalnie 2000 znaków.")
  .transform((n) => (n.trim() === "" ? null : n));
const start = z.number().int().min(0).max(1439);
const durationMin = z
  .number()
  .int()
  .min(15, "Blok musi trwać co najmniej 15 minut.")
  .max(1440, "Blok może trwać maksymalnie 24 godziny.");
const categoryId = idSchema.nullable();

export const taskTitleSchema = z
  .string()
  .trim()
  .min(1, "Podaj tytuł zadania.")
  .max(200, "Tytuł zadania może mieć maksymalnie 200 znaków.");

export const createBlockSchema = z
  .object({
    title,
    categoryId,
    date: isoDateSchema,
    startMin: start,
    durationMin,
    recurrence: recurrenceSchema.nullable(),
    note,
    remind: z.boolean(),
    tasks: z.array(taskTitleSchema).max(50).optional(),
    // Only the Projects module creates "series"
    project: z.object({ id: idSchema, origin: z.enum(["project", "calendar"]) }).nullish(),
  })
  .refine((b) => b.startMin + b.durationMin <= 1440, {
    message: "Blok nie może przechodzić przez północ.",
    path: ["durationMin"],
  })
  .refine(
    (b) => b.recurrence?.until === undefined || b.recurrence.until >= b.date,
    {
      message: "Koniec powtarzania nie może być przed początkiem.",
      path: ["recurrence"],
    },
  );

export const blockPatchSchema = z.object({
  title: title.optional(),
  categoryId: categoryId.optional(),
  note: note.nullable().optional(),
  remind: z.boolean().optional(),
  date: isoDateSchema.optional(),
  startMin: start.optional(),
  durationMin: durationMin.optional(),
  recurrence: recurrenceSchema.nullable().optional(),
  // "series" comes back here through Undo
  project: z.object({ id: idSchema, origin: z.enum(["series", "project", "calendar"]) }).nullable().optional(),
});

export const changeOccurrenceSchema = z.object({
  blockId: idSchema,
  date: isoDateSchema,
  scope: z.enum(["this", "following", "all"]),
  patch: blockPatchSchema.optional(),
  delete: z.boolean().optional(),
  // Undo of a move: takes back its count of postponing
  undo: z.boolean().optional(),
  // Undo of an add: the whole block disappears and skips the Trash
  discard: z.boolean().optional(),
});
