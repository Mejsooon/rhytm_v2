// Walidacja zapisów Nauki (lustro reguł z migracji nauka.sql). Książki i gatunki; kursy dołoży kolejne zadanie.
import { z } from "zod";

import { idSchema, isoDateSchema } from "@/features/calendar/schemas";
import { BLAD_ZAPISU } from "@/features/pages/messages";

export { idSchema };

export const ZLA_DATA = "Data od 01.01.2000 do dziś.";
const data = isoDateSchema.refine((d) => d >= "2000-01-01", ZLA_DATA);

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
    finishedOn: data.nullable(),
    note: z.string().max(5000, "Notatka może mieć maksymalnie 5000 znaków."),
  })
  .superRefine((k, ctx) => {
    if (k.pages !== null && k.page > k.pages) ctx.addIssue({ code: "custom", message: "Strona nie może być większa niż liczba stron." });
  });

export const finishInputSchema = z.object({
  rating: z.number().int().min(0, "Ocena od 0 do 5.").max(5, "Ocena od 0 do 5."),
  finishedOn: data,
  note: z.string().max(5000, "Notatka może mieć maksymalnie 5000 znaków."),
});

// „Cofnij” wraca z przeglądarki: wszystkie pola książki sprzed zmiany
export const bookUndoSchema = z.object({
  id: idSchema,
  title: z.string().trim().min(1, BLAD_ZAPISU),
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
