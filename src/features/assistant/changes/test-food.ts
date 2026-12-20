// The products and recipes of the Food mockups as rows of the account in test-plan.ts
import { products, recipes } from "@/features/food/test-data";
import { uid, USER, type planDb } from "./test-plan";

export function seedFood({ tables }: ReturnType<typeof planDb>): void {
  const created_at = "2026-11-01T08:00:00+00:00";
  tables.profiles[0].weight_kg = 72;
  tables.profiles[0].modules = ["projekty", "odzywianie"];
  const settings = tables.assistant_settings[0];
  for (const key of ["read_modules", "change_modules"]) settings[key] = [...(settings[key] as string[]), "food"];
  tables.food_goals = [{ user_id: USER, valid_from: "2026-11-01", base_kcal: 2400, goal: "keep", own: false, protein_g: 130, fat_g: 70 }];
  tables.food_products = products.map((p) => ({ id: uid(p.id), user_id: USER, library_key: null, name: p.name, unit: p.unit, kcal: p.per100.kcal, protein: p.per100.p, fat: p.per100.f, carbs: p.per100.c, measure: p.measure, measure_weight: p.weight, aisle: p.aisle, created_at, deleted_at: null }));
  tables.food_recipes = recipes.map((r) => ({ id: uid(r.id), user_id: USER, name: r.name, meal: r.meal, time_min: r.timeMin, servings: 1, steps: r.steps, favorite: r.favorite, created_at, updated_at: created_at, deleted_at: null }));
  tables.food_recipe_items = recipes.flatMap((r) => r.items.map((i, position) => ({ id: uid(`${r.id}${position}`), user_id: USER, recipe_id: uid(r.id), product_id: uid(i.productId), qty: i.qty, in_measure: i.inMeasure, position })));
  tables.food_entries = [];
  tables.food_shopping = [];
  tables.activity_kinds ??= [];
}
