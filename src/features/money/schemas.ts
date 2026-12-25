// Mirrors the rules from the "pieniadze.sql" migration. Amounts in cents.
import { z } from "zod";

import { idSchema, isoDateSchema } from "@/features/calendar/schemas";
import { SAVE_ERROR } from "@/features/pages/messages";
import { rowIdsSchema } from "@/features/pages/schemas";
import { MAX_ROWS, rowKey } from "./statement";

export { idSchema, rowIdsSchema };

const MAX_CENTS = 999_999_999;

// The action checks the upper bound "today" (the profile's time zone)
export const INVALID_DATE = "Data od 01.01.2000 do dziś.";
export const INVALID_AMOUNT = "Wpisz kwotę większą od zera, np. 24,50.";
const dateSchema = isoDateSchema.refine((d) => d >= "2000-01-01", INVALID_DATE);

export const txInputSchema = z
  .object({
    kind: z.enum(["expense", "income", "transfer"]),
    // Negative only for a trip refund; the action checks that the edited entry is one
    amount: z.number().int().min(-MAX_CENTS, "Za duża kwota.").max(MAX_CENTS, "Za duża kwota.").refine((a) => a !== 0, INVALID_AMOUNT),
    date: dateSchema,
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
  // Fields of other kinds may stay in the dialog after switching; the database does not accept them
  .transform((t) => ({
    ...t,
    categoryId: t.kind === "expense" ? t.categoryId : null,
    incomeOther: t.kind === "income" && t.incomeOther,
    toAccountId: t.kind === "transfer" ? t.toAccountId : null,
    tripId: t.kind === "expense" ? t.tripId : null,
  }));

export const limitSchema = z.number().int().min(1000, "Podaj kwotę od 10 zł.").max(MAX_CENTS, "Za duża kwota.").nullable();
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
  balance: z.number().int().min(-MAX_CENTS, "Za duża kwota.").max(MAX_CENTS, "Za duża kwota.").nullable(),
  startDate: dateSchema.nullable(),
});

export const categoryInputSchema = z.object({
  id: idSchema.optional(),
  name: z.string().trim().min(1, "Podaj nazwę kategorii.").max(40, "Nazwa może mieć maksymalnie 40 znaków."),
  // PAL from the CMMoney mockup, the same list as in the database
  color: z.enum(
    ["#3f7350", "#2643a8", "#0e7490", "#6366f1", "#7c3aed", "#be185d", "#c2410c", "#b45309", "#a16207", "#4d7c0f", "#475569", "#71717a"],
    { error: "Wybierz kolor z listy." },
  ),
  limit: limitSchema,
});

const instant = z.string().datetime({ offset: true });

// Undo objects come back from the browser. Here are the fields read by undo_money_account and undo_money_category.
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
        start_set_at: instant.nullable(),
        position: z.number().int(),
        archived_at: instant.nullable(),
        deleted_at: instant.nullable(),
        created_at: instant,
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

// Signed amount, the key computed from the same data as on screen
export const importRowsSchema = z
  .array(
    z
      .object({
        date: dateSchema,
        amount: z.number().int().min(-MAX_CENTS, "Za duża kwota.").max(MAX_CENTS, "Za duża kwota.").refine((a) => a !== 0, "Kwota nie może być zerem."),
        description: z.string().trim().min(1, "Brak opisu.").max(200, "Opis może mieć maksymalnie 200 znaków."),
        key: z.string(),
        categoryId: idSchema.nullable(),
        transferAccountId: idSchema.nullable(),
        // Income only: "Inne", outside the income of the month. The web does not ask about it.
        incomeOther: z.boolean().optional(),
      })
      .refine((r) => r.key === rowKey(r.date, r.amount, r.description), SAVE_ERROR)
      .refine((r) => r.amount > 0 || r.categoryId !== null || r.transferAccountId !== null, "Wybierz kategorię."),
  )
  .min(1, "Zaznacz co najmniej jedną transakcję.")
  .max(MAX_ROWS, "Wyciąg może mieć maksymalnie 2 000 wierszy.");
export const importRangeSchema = z.object({ from: isoDateSchema, to: isoDateSchema });

export const subInputSchema = z.object({
  // The name goes to a transaction's description, which has up to 200 characters
  name: z.string().trim().min(1, "Podaj nazwę, np. Netflix.").max(200, "Nazwa może mieć maksymalnie 200 znaków."),
  price: z.number().int().min(1, "Podaj cenę większą od zera, np. 29,99.").max(MAX_CENTS, "Za duża kwota."),
  cycle: z.enum(["month", "year"]),
  next: isoDateSchema,
  // the id of an option of the "Kategoria" field, not of a row
  kindId: z.string().nullable(),
  remind: z.boolean(),
  accountId: idSchema.nullable(),
});

export const importUndoSchema = z.object({ rowIds: z.array(idSchema).min(1).max(5000), options: z.record(idSchema, z.array(z.string().max(64)).max(100)) });

export const subUndoSchema = z.object({
  rowId: idSchema,
  at: instant,
  values: z.record(z.string(), z.unknown()),
  remind: z.boolean(),
  accountId: idSchema.nullable(),
});
