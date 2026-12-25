import { z } from "zod";

import { MEASURES } from "./measures";
import { AISLES } from "./shopping";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Zła data.");
const mealLabel = z.enum(["br", "lu", "sn", "di"], "Wybierz posiłek.");
export const idSchema = z.uuid();
// Product id from the database or from the library
export const productIdSchema = z.union([z.uuid(), z.string().regex(/^lib:[a-z0-9-]{1,80}$/)]);
const amount = z.number("Podaj ilość.").finite().min(0).max(2000);

export const opsSchema = z
  .array(
    z.discriminatedUnion("op", [
      z.object({ op: z.literal("add"), newId: z.uuid().optional(), date: day, meal: mealLabel, recipeId: z.uuid().optional(), productId: productIdSchema.optional(), qty: amount, measureQty: amount.nullish(), eaten: z.boolean().optional() }),
      z.object({ op: z.literal("status"), id: z.uuid(), status: z.enum(["plan", "eaten", "skipped"]) }),
      z.object({ op: z.literal("qty"), id: z.uuid(), qty: amount, measureQty: amount.nullish() }),
      z.object({ op: z.literal("move"), id: z.uuid(), date: day, meal: mealLabel }),
      z.object({ op: z.literal("duplicate"), newId: z.uuid().optional(), id: z.uuid(), date: day, meal: mealLabel }),
      z.object({ op: z.literal("remove"), id: z.uuid() }),
    ]),
  )
  .min(1)
  .max(200);

// A full food_entries row without user_id; "Cofnij" writes it back
const snap = z.number().min(0).max(100_000);
const row = z.object({
  id: z.uuid(), date: day, meal: mealLabel, position: z.number().int(), recipe_id: z.uuid().nullable(), product_id: z.uuid().nullable(), qty: snap, measure_qty: snap.nullable(),
  status: z.enum(["plan", "eaten", "skipped"]), eaten_at: z.string().nullable(), snap_name: z.string().nullable(), snap_kcal: snap.nullable(), snap_protein: snap.nullable(),
  snap_fat: snap.nullable(), snap_carbs: snap.nullable(), created_at: z.string(),
});
export type EntryRow = z.infer<typeof row>;
export const entriesUndoSchema = z.object({ upsert: z.array(row).max(1000), remove: z.array(z.uuid()).max(1000) });
export type EntriesUndo = z.infer<typeof entriesUndoSchema>;
export const recipeUndoSchema = z.object({ id: z.uuid(), entries: z.array(row).max(1000) });
export type RecipeUndo = z.infer<typeof recipeUndoSchema>;

export const shoppingSchema = z.object({ atHome: z.boolean().optional(), boughtQty: z.number().finite().min(0).max(1_000_000).optional() });

// What "Cofnij" writes back
export const shoppingStateSchema = z.object({ productId: idSchema, atHome: z.boolean(), boughtQty: z.number().finite().min(0).max(1_000_000), boughtAt: z.iso.datetime({ offset: true }).nullable() });

export const recipeInputSchema = z.object({
  name: z.string().trim().min(1, "Podaj nazwę przepisu.").max(120, "Nazwa może mieć maksymalnie 120 znaków."),
  meal: mealLabel,
  timeMin: z.number("Podaj czas od 1 do 600 minut.").int("Podaj czas od 1 do 600 minut.").min(1, "Podaj czas od 1 do 600 minut.").max(600, "Podaj czas od 1 do 600 minut."),
  servings: z.number().int().min(1).max(8),
  steps: z.array(z.string().trim().min(1).max(1000, "Krok może mieć maksymalnie 1000 znaków.")).max(50, "Przepis może mieć maksymalnie 50 kroków."),
  items: z
    .array(z.object({ productId: productIdSchema, qty: z.number("Podaj ilość.").positive("Podaj ilość.").max(2000), inMeasure: z.boolean() }))
    .min(1, "Dodaj co najmniej jeden składnik z bazy.")
    .max(50, "Przepis może mieć maksymalnie 50 składników."),
});
export type RecipeInput = z.infer<typeof recipeInputSchema>;

const BAD_MACRO = "Wpisz kcal i makro jako liczby (np. 4,7).";
export const BAD_RANGE = "kcal do 900, a białko + tłuszcz + węgle razem najwyżej 100 g.";
const macro = z.number(BAD_MACRO).min(0, BAD_MACRO).max(100, `Na 100 g: ${BAD_RANGE}`);
export const productInputSchema = z
  .object({
    name: z.string().trim().min(1, "Podaj nazwę produktu.").max(80, "Nazwa może mieć maksymalnie 80 znaków."),
    unit: z.enum(["g", "ml"]),
    kcal: z.number(BAD_MACRO).min(0, BAD_MACRO).max(900, `Na 100 g: ${BAD_RANGE}`),
    p: macro,
    f: macro,
    c: macro,
    measure: z.enum(MEASURES as [string, ...string[]]).nullable(),
    weight: z.number("Podaj wagę miary od 1 do 2000.").min(1, "Podaj wagę miary od 1 do 2000.").max(2000, "Podaj wagę miary od 1 do 2000.").nullable(),
    // Without it: guessed from the name for a new product, unchanged for a saved one
    aisle: z.enum(AISLES.map(({ key }) => key)).optional(),
  })
  .refine((p) => p.p + p.f + p.c <= 100.5, `Na 100 g: ${BAD_RANGE}`)
  .refine((p) => (p.measure === null) === (p.weight === null), "Podaj wagę miary od 1 do 2000.");
export type ProductInput = z.infer<typeof productInputSchema>;

export const productUndoSchema = z.object({ id: z.uuid(), before: productInputSchema.nullable() });
export const recipeSaveUndoSchema = z.object({ id: z.uuid(), before: recipeInputSchema.nullable() });

export const goalInputSchema = z.object({
  baseKcal: z.number().int().min(1200, "Zapotrzebowanie od 1200 do 5000 kcal.").max(5000, "Zapotrzebowanie od 1200 do 5000 kcal."),
  goal: z.enum(["cut", "keep", "bulk"]),
  own: z.boolean(),
  // Limits from the database: automatic protein at 250 kg and a cut is 550 g
  proteinG: z.number().int().min(0).max(600, "Białko najwyżej 600 g."),
  fatG: z.number().int().min(0).max(400, "Tłuszcz najwyżej 400 g."),
});
export type GoalInput = z.infer<typeof goalInputSchema>;
