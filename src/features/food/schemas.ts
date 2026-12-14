import { z } from "zod";

import { MEASURES } from "./measures";

const dzien = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Zła data.");
const posilek = z.enum(["br", "lu", "sn", "di"], "Wybierz posiłek.");
export const idSchema = z.uuid();
// Id produktu z bazy albo z biblioteki
const produktId = z.union([z.uuid(), z.string().regex(/^lib:[a-z0-9-]{1,80}$/)]);
const ilosc = z.number("Podaj ilość.").finite().min(0).max(2000);

export const opsSchema = z
  .array(
    z.discriminatedUnion("op", [
      z.object({ op: z.literal("add"), newId: z.uuid().optional(), date: dzien, meal: posilek, recipeId: z.uuid().optional(), productId: produktId.optional(), qty: ilosc, measureQty: ilosc.nullish(), eaten: z.boolean().optional() }),
      z.object({ op: z.literal("status"), id: z.uuid(), status: z.enum(["plan", "eaten", "skipped"]) }),
      z.object({ op: z.literal("qty"), id: z.uuid(), qty: ilosc, measureQty: ilosc.nullish() }),
      z.object({ op: z.literal("move"), id: z.uuid(), date: dzien, meal: posilek }),
      z.object({ op: z.literal("duplicate"), newId: z.uuid().optional(), id: z.uuid(), date: dzien, meal: posilek }),
      z.object({ op: z.literal("remove"), id: z.uuid() }),
    ]),
  )
  .min(1)
  .max(200);

// Pełny wiersz food_entries bez user_id; „Cofnij” wpisuje go z powrotem
const wiersz = z.object({
  id: z.uuid(), date: dzien, meal: posilek, position: z.number().int(), recipe_id: z.uuid().nullable(), product_id: z.uuid().nullable(), qty: z.number(), measure_qty: z.number().nullable(),
  status: z.enum(["plan", "eaten", "skipped"]), eaten_at: z.string().nullable(), snap_name: z.string().nullable(), snap_kcal: z.number().nullable(), snap_protein: z.number().nullable(),
  snap_fat: z.number().nullable(), snap_carbs: z.number().nullable(), created_at: z.string(),
});
export type EntryRow = z.infer<typeof wiersz>;
export const entriesUndoSchema = z.object({ upsert: z.array(wiersz).max(1000), remove: z.array(z.uuid()).max(1000) });
export type EntriesUndo = z.infer<typeof entriesUndoSchema>;
export const recipeUndoSchema = z.object({ id: z.uuid(), entries: z.array(wiersz).max(1000) });
export type RecipeUndo = z.infer<typeof recipeUndoSchema>;

export const shoppingSchema = z.object({ atHome: z.boolean().optional(), boughtQty: z.number().finite().min(0).max(1_000_000).optional() });

export const recipeInputSchema = z.object({
  name: z.string().trim().min(1, "Podaj nazwę przepisu.").max(120, "Nazwa może mieć maksymalnie 120 znaków."),
  meal: posilek,
  timeMin: z.number("Podaj czas od 1 do 600 minut.").int("Podaj czas od 1 do 600 minut.").min(1, "Podaj czas od 1 do 600 minut.").max(600, "Podaj czas od 1 do 600 minut."),
  servings: z.number().int().min(1).max(8),
  steps: z.array(z.string().trim().min(1).max(1000, "Krok może mieć maksymalnie 1000 znaków.")).max(50, "Przepis może mieć maksymalnie 50 kroków."),
  items: z
    .array(z.object({ productId: produktId, qty: z.number("Podaj ilość.").positive("Podaj ilość.").max(2000), inMeasure: z.boolean() }))
    .min(1, "Dodaj co najmniej jeden składnik z bazy.")
    .max(50, "Przepis może mieć maksymalnie 50 składników."),
});
export type RecipeInput = z.infer<typeof recipeInputSchema>;

const ZLE_MAKRO = "Wpisz kcal i makro jako liczby (np. 4,7).";
export const ZLY_ZAKRES = "kcal do 900, a białko + tłuszcz + węgle razem najwyżej 100 g.";
const makro = z.number(ZLE_MAKRO).min(0, ZLE_MAKRO).max(100, `Na 100 g: ${ZLY_ZAKRES}`);
export const productInputSchema = z
  .object({
    name: z.string().trim().min(1, "Podaj nazwę produktu.").max(80, "Nazwa może mieć maksymalnie 80 znaków."),
    unit: z.enum(["g", "ml"]),
    kcal: z.number(ZLE_MAKRO).min(0, ZLE_MAKRO).max(900, `Na 100 g: ${ZLY_ZAKRES}`),
    p: makro,
    f: makro,
    c: makro,
    measure: z.enum(MEASURES as [string, ...string[]]).nullable(),
    weight: z.number("Podaj wagę miary od 1 do 2000.").min(1, "Podaj wagę miary od 1 do 2000.").max(2000, "Podaj wagę miary od 1 do 2000.").nullable(),
  })
  .refine((p) => p.p + p.f + p.c <= 100.5, `Na 100 g: ${ZLY_ZAKRES}`)
  .refine((p) => (p.measure === null) === (p.weight === null), "Podaj wagę miary od 1 do 2000.");
export type ProductInput = z.infer<typeof productInputSchema>;

export const goalInputSchema = z.object({
  baseKcal: z.number().int().min(1200, "Zapotrzebowanie od 1200 do 5000 kcal.").max(5000, "Zapotrzebowanie od 1200 do 5000 kcal."),
  goal: z.enum(["cut", "keep", "bulk"]),
  own: z.boolean(),
  // Granice z bazy: automatyczne białko przy 250 kg i redukcji to 550 g
  proteinG: z.number().int().min(0).max(600, "Białko najwyżej 600 g."),
  fatG: z.number().int().min(0).max(400, "Tłuszcz najwyżej 400 g."),
});
export type GoalInput = z.infer<typeof goalInputSchema>;
