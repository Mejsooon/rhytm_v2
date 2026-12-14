// Walidacja zapisów Pieniędzy (lustro reguł z migracji pieniadze.sql). Kwoty w groszach.
import { z } from "zod";

import { idSchema, isoDateSchema } from "@/features/calendar/schemas";
import { BLAD_ZAPISU } from "@/features/pages/messages";
import { rowIdsSchema } from "@/features/pages/schemas";
import { MAX_WIERSZY, rowKey } from "./statement";

export { idSchema, rowIdsSchema };

const MAKS = 999_999_999;

// Górną granicę „dziś” (strefa profilu) sprawdza akcja
export const ZLA_DATA = "Data od 01.01.2000 do dziś.";
export const ZLA_KWOTA = "Wpisz kwotę większą od zera, np. 24,50.";
const data = isoDateSchema.refine((d) => d >= "2000-01-01", ZLA_DATA);

export const txInputSchema = z
  .object({
    kind: z.enum(["expense", "income", "transfer"]),
    // Ujemna tylko przy zwrocie z wyjazdu; że edytowany wpis nim jest, sprawdza akcja
    amount: z.number().int().min(-MAKS, "Za duża kwota.").max(MAKS, "Za duża kwota.").refine((a) => a !== 0, ZLA_KWOTA),
    date: data,
    description: z.string().trim().max(200, "Opis może mieć maksymalnie 200 znaków."),
    categoryId: idSchema.nullable(),
    incomeOther: z.boolean(),
    accountId: idSchema,
    toAccountId: idSchema.nullable(),
    tripId: idSchema.nullable(),
  })
  .superRefine((t, ctx) => {
    if (t.kind !== "transfer" && t.description === "") {
      ctx.addIssue({ code: "custom", message: "Dodaj krótki opis, np. nazwę sklepu." });
    }
    if (t.kind === "expense" && t.categoryId === null) ctx.addIssue({ code: "custom", message: "Wybierz kategorię." });
    if (t.kind === "transfer" && (t.toAccountId === null || t.toAccountId === t.accountId)) {
      ctx.addIssue({ code: "custom", message: "Wybierz dwa różne konta." });
    }
  })
  // Pola innych rodzajów mogą zostać w oknie po przełączeniu; baza ich nie przyjmuje
  .transform((t) => ({
    ...t,
    categoryId: t.kind === "expense" ? t.categoryId : null,
    incomeOther: t.kind === "income" && t.incomeOther,
    toAccountId: t.kind === "transfer" ? t.toAccountId : null,
    tripId: t.kind === "expense" ? t.tripId : null,
  }));

export const limitSchema = z.number().int().min(1000, "Podaj kwotę od 10 zł.").max(MAKS, "Za duża kwota.").nullable();
export const limitUndoSchema = z.object({
  month: z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/),
  entry: z.object({ amount: limitSchema }).nullable(),
});

export const accountInputSchema = z.object({
  id: idSchema.optional(),
  name: z.string().trim().min(1, "Podaj nazwę konta.").max(60, "Nazwa może mieć maksymalnie 60 znaków."),
  kind: z.enum(["own", "card", "cash", "savings"]),
  bank: z.string().trim().max(60, "Nazwa banku może mieć maksymalnie 60 znaków."),
  isDefault: z.boolean(),
  balance: z.number().int().min(-MAKS, "Za duża kwota.").max(MAKS, "Za duża kwota.").nullable(),
  startDate: data.nullable(),
});

export const categoryInputSchema = z.object({
  id: idSchema.optional(),
  name: z.string().trim().min(1, "Podaj nazwę kategorii.").max(40, "Nazwa może mieć maksymalnie 40 znaków."),
  // PAL z makiety CMMoney, ta sama lista co w bazie
  color: z.enum(
    ["#3f7350", "#2643a8", "#0e7490", "#6366f1", "#7c3aed", "#be185d", "#c2410c", "#b45309", "#a16207", "#4d7c0f", "#475569", "#71717a"],
    { error: "Wybierz kolor z listy." },
  ),
  limit: limitSchema,
});

const chwila = z.string().datetime({ offset: true });

// Obiekty „Cofnij” wracają z przeglądarki. Tu są pola, które czytają undo_money_account i undo_money_category.
export const accountUndoSchema = z
  .object({
    id: idSchema,
    created: z.boolean(),
    before: z
      .object({
        name: z.string(),
        kind: z.string(),
        bank: z.string(),
        start_amount: z.number().nullable(),
        start_date: isoDateSchema.nullable(),
        start_set_at: chwila.nullable(),
        position: z.number().int(),
        archived_at: chwila.nullable(),
        deleted_at: chwila.nullable(),
        created_at: chwila,
      })
      .nullable(),
    correction_id: idSchema.nullable(),
    default_before: idSchema.nullable(),
  })
  .refine((u) => u.created === (u.before === null));
export const categoryUndoSchema = z
  .object({
    id: idSchema,
    created: z.boolean(),
    before: z.object({ name: z.string(), color: z.string() }).nullable(),
    month: isoDateSchema,
    limit_before: z.object({ amount: z.number().nullable() }).nullable(),
  })
  .refine((u) => u.created === (u.before === null));

// Wiersze wyciągu z podglądu: kwota ze znakiem, klucz policzony z tych samych danych co na ekranie
export const importRowsSchema = z
  .array(
    z
      .object({
        date: data,
        amount: z.number().int().min(-MAKS, "Za duża kwota.").max(MAKS, "Za duża kwota.").refine((a) => a !== 0, "Kwota nie może być zerem."),
        description: z.string().trim().min(1, "Brak opisu.").max(200, "Opis może mieć maksymalnie 200 znaków."),
        key: z.string(),
        categoryId: idSchema.nullable(),
        transferAccountId: idSchema.nullable(),
      })
      .refine((w) => w.key === rowKey(w.date, w.amount, w.description), BLAD_ZAPISU)
      .refine((w) => w.amount > 0 || w.categoryId !== null || w.transferAccountId !== null, "Wybierz kategorię."),
  )
  .min(1, "Zaznacz co najmniej jedną transakcję.")
  .max(MAX_WIERSZY, "Wyciąg może mieć maksymalnie 2 000 wierszy.");
export const importRangeSchema = z.object({ from: isoDateSchema, to: isoDateSchema });

export const subInputSchema = z.object({
  // Nazwa trafia do opisu transakcji, a ten ma do 200 znaków
  name: z.string().trim().min(1, "Podaj nazwę, np. Netflix.").max(200, "Nazwa może mieć maksymalnie 200 znaków."),
  price: z.number().int().min(1, "Podaj cenę większą od zera, np. 29,99.").max(MAKS, "Za duża kwota."),
  cycle: z.enum(["month", "year"]),
  next: isoDateSchema,
  // id opcji pola Kategoria, nie wiersza
  kindId: z.string().nullable(),
  remind: z.boolean(),
  accountId: idSchema.nullable(),
});

export const subUndoSchema = z.object({
  rowId: idSchema,
  at: chwila,
  values: z.record(z.string(), z.unknown()),
  remind: z.boolean(),
  accountId: idSchema.nullable(),
});
