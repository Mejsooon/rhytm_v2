// A meal plan exactly as the agent made it, counted by code and turned into the card that Food can save. Nothing is
// judged or replaced here.
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { isoDateSchema } from "@/features/calendar/schemas";
import { plain } from "@/features/food/library";
import { dayTarget, entryValue, foodIndex, mealOf, plus, recipeMacro, times, ZERO, type FoodData, type Macro } from "@/features/food/model";
import { countFoods, findFood, foodList, macroText, type Food } from "../agent/nutrition";
import { MAX_MENU_DAYS, type MenuDish, type MenuForm, type MenuProduct } from "../changes/menu";

const meal = z.enum(["br", "lu", "sn", "di"]).describe("br = śniadanie, lu = obiad, sn = przekąska, di = kolacja");
const isoDate = isoDateSchema.describe("RRRR-MM-DD");
const value = z.number().min(0);
export const mealsSchema = z.object({
  products: z.array(z.object({ name: z.string().min(1).max(80), kcal: value.max(900), protein: value.max(100), fat: value.max(100), carbs: value.max(100) })).max(20).nullish().describe("Produkty, których nie ma w bazie. Wartości na 100 g"),
  dishes: z.array(z.object({ name: z.string().min(1).max(80), minutes: z.number().int().min(1).max(600).nullish(), items: z.array(z.object({ food: z.string().max(80), grams: z.number().min(1).max(2000) })).min(1).max(25).describe("Składniki jednej porcji, surowe i suche") })).max(30).describe("Nowe potrawy. Własne przepisy tej osoby wystarczy nazwać w days"),
  days: z.array(z.object({ date: isoDate, meals: z.array(z.object({ meal, dish: z.string().max(80), portions: z.number().min(0.25).max(5) })).min(1).max(12), swap: z.object({ dish: z.string().max(80), portions: z.number().min(0.25).max(5) }).nullish().describe("Inna kolacja na ten dzień, najlepiej własny przepis albo potrawa z innego dnia tego planu. null, gdy dzień nie ma kolacji") })).min(1).max(MAX_MENU_DAYS),
});
export type MealsInput = z.infer<typeof mealsSchema>;

const keyOf = (name: string) => plain(name.trim()).replace(/\s+/g, " ");

// The last plan of the conversation, for "zamień środę": the history has only the names of its dishes
export function describeMenu(form: MenuForm, food: FoodData): string {
  const names = new Map([...foodList(food).map((f): [string, string] => [f.id, f.name]), ...(form.products ?? []).map((p): [string, string] => [p.id, p.name])]);
  const products = (form.products ?? []).map(({ name, per100: m }) => `${name}: ${macroText(m)} na 100 g`);
  return [
    "Ostatni jadłospis z tej rozmowy (dzień: posiłek potrawa × porcje):",
    ...form.days.map((d) => `${d.date}: ${d.variants[0].meals.map((m) => `${m.meal} ${form.dishes[m.dish].name} × ${m.qty}`).join(", ")}${(d.variants[1]?.meals ?? []).flatMap((m) => (m.meal === "di" ? [`, inna kolacja ${form.dishes[m.dish].name} × ${m.qty}`] : [])).join("")}`),
    ...form.dishes.flatMap((d) => (d.recipe ? [`Nowa potrawa ${d.name}: ${d.recipe.items.map(([id, grams]) => `${names.get(id) ?? "produkt"} ${grams} g`).join(", ")}`] : [])),
    ...(products.length > 0 ? [`Produkty spoza bazy: ${products.join("; ")}`] : []),
  ].join("\n");
}

// The goal of a day grows by the calories of its workout only when the workout is in the plan
function trainingLines(days: MealsInput["days"], food: FoodData): string[] {
  if (days.some((d) => food.trainings[d.date as IsoDate]?.length)) return [];
  const burned = Object.entries(food.trainings).filter(([date, list]) => date <= food.today && list.length > 0).map(([, list]) => list.reduce((a, t) => a + t.kcal, 0));
  const usual = burned.length > 0 ? ` Ostatnio było to średnio ${Math.round(burned.reduce((a, b) => a + b, 0) / burned.length)} kcal.` : "";
  return [`W tych dniach nie ma w Sporcie żadnego treningu. Gdy ta osoba będzie ćwiczyć, cel takiego dnia urośnie o spalone kalorie.${usual} Jeśli wiadomo, że ćwiczy, powiedz jej o tym i zaproponuj, co dojeść w dni treningu.`];
}

export type BuiltMenu = { form: MenuForm; text: string };

// What cannot be found is said back, so the agent gives its values or another name
export function buildMenu({ products, dishes, days }: MealsInput, food: FoodData): BuiltMenu | { problems: string[] } {
  const foods = foodList(food).filter((f) => f.kind === "product");
  const index = foodIndex(food);
  const problems: string[] = [];
  const added = new Map<string, { product: MenuProduct; food: Food }>();
  for (const { name, kcal, protein: p, fat: f, carbs: c } of products ?? []) {
    // The database has it already, under this very name
    if (foods.some((x) => keyOf(x.name) === keyOf(name))) continue;
    const product: MenuProduct = { id: `new:${crypto.randomUUID()}`, name: name.trim(), per100: { kcal, p, f, c }, contains: [] };
    added.set(keyOf(name), { product, food: { id: product.id, kind: "product", name: product.name, per100: product.per100 } });
  }
  const usedAs = new Map<string, string>();
  const made = new Map<string, { dish: MenuDish; macro: Macro }>();
  for (const r of food.recipes) made.set(keyOf(r.name), { dish: { id: r.id, name: r.name }, macro: recipeMacro(r, index.products) });
  for (const { name, minutes, items } of dishes) {
    const own = food.recipes.some((r) => keyOf(r.name) === keyOf(name));
    if (own) {
      problems.push(`Przepis „${name}” już jest. Użyj go samą nazwą w days albo nadaj nowej potrawie inną.`);
      continue;
    }
    const grams = new Map<string, number>();
    let macro = ZERO;
    for (const item of items) {
      const found = added.get(keyOf(item.food))?.food ?? findFood(item.food, foods)?.food;
      if (!found) {
        const similar = countFoods([{ food: item.food, grams: 100 }], foods).unknown[0]?.similar ?? [];
        problems.push(`Nie ma w bazie: „${item.food}”${similar.length > 0 ? `. Podobne: ${similar.join(", ")}` : ""}. Podaj inną nazwę albo wartości w products.`);
        continue;
      }
      if (keyOf(found.name) !== keyOf(item.food)) usedAs.set(item.food, found.name);
      grams.set(found.id, Math.min(2000, (grams.get(found.id) ?? 0) + Math.round(item.grams)));
      macro = plus(macro, times(found.per100, item.grams / 100));
    }
    const firstMeal = days.flatMap((d) => d.meals).find((m) => keyOf(m.dish) === keyOf(name))?.meal ?? (days.some((d) => d.swap && keyOf(d.swap.dish) === keyOf(name)) ? "di" : "lu");
    made.set(keyOf(name), { dish: { id: crypto.randomUUID(), name: name.trim(), recipe: { meal: firstMeal, timeMin: minutes ?? 20, items: [...grams] } }, macro });
  }
  const list: MenuDish[] = [];
  const lines: string[] = [];
  const ordered = [...days].sort((a, b) => a.date.localeCompare(b.date));
  if (new Set(ordered.map((d) => d.date)).size < ordered.length) problems.push("Ten sam dzień jest dwa razy.");
  const dishOf = (name: string) => {
    const known = made.get(keyOf(name));
    if (!known) problems.push(`Nie ma potrawy „${name}”.`);
    return known;
  };
  const indexOf = (dish: MenuDish) => (list.includes(dish) ? list.indexOf(dish) : list.push(dish) - 1);
  const formDays = ordered.map(({ date: text, meals, swap }) => {
    const date = text as IsoDate;
    if (date < food.today) problems.push(`${date} już minął.`);
    const planned = [...meals].sort((a, b) => mealOf(a.meal).startMin - mealOf(b.meal).startMin).flatMap((m) => {
      const known = dishOf(m.dish);
      return known ? [{ meal: m.meal, dish: indexOf(known.dish), qty: m.portions, macro: times(known.macro, m.portions) }] : [];
    });
    const other = swap ? dishOf(swap.dish) : undefined;
    const dinners = planned.filter((m) => m.meal === "di");
    const hasOther = other && dinners.length > 0 && dinners.every((m) => list[m.dish] !== other.dish);
    const withOther = hasOther ? [...planned.filter((m) => m.meal !== "di"), { meal: "di" as const, dish: indexOf(other.dish), qty: swap!.portions, macro: times(other.macro, swap!.portions) }] : null;
    const variantOf = (chosen: typeof planned) => ({ kcal: Math.round(chosen.reduce((a, m) => a + m.macro.kcal, 0)), meals: chosen.map(({ meal: at, dish, qty }) => ({ meal: at, dish, qty })) });
    const variants = [planned, ...(withOther ? [withOther] : [])].map(variantOf);
    const total = planned.reduce((a, m) => plus(a, m.macro), ZERO);
    const { kcal: need, training } = dayTarget(food, date);
    const taken = food.entries.filter((e) => e.date === date);
    const fixed = [...new Set(taken.map((e) => mealOf(e.meal).label))];
    const planKcal = Math.round(taken.reduce((a, e) => a + (entryValue(e, index)?.kcal ?? 0), 0));
    lines.push(`${date}: ${macroText(total)} (cel w aplikacji ${Math.round(need)} kcal${training > 0 ? `, w tym ${Math.round(training)} kcal na trening z planu` : ""})${fixed.length > 0 ? `. UWAGA: ten dzień ma już w aplikacji ${fixed.join(", ")}, razem ${planKcal} kcal. Nowe posiłki dołożą się do nich, nie zastąpią ich. Pomiń te posiłki, wybierz inne dni albo powiedz o tym tej osobie` : ""}${variants[1] ? `. Z inną kolacją (${other!.dish.name} × ${swap!.portions}) razem ${variants[1].kcal} kcal` : ""}`);
    const trainings = food.trainings[date] ?? [];
    return { date, training: trainings.length > 0 ? trainings.map((t) => t.title).join(", ") : null, need: Math.round(need), fixed, variants };
  });
  if (problems.length > 0) return { problems: [...new Set(problems)] };
  const needed = new Set(list.flatMap((d) => d.recipe?.items.map(([id]) => id) ?? []));
  const own = [...added.values()].map((x) => x.product).filter((p) => needed.has(p.id));
  return {
    form: { dishes: list, days: formDays, exclude: [], products: own },
    text: [...lines, ...trainingLines(days, food), ...(usedAs.size > 0 ? [`Policzone jako: ${[...usedAs].map(([asked, name]) => `„${asked}” = „${name}”`).join(", ")}.`] : []), own.length > 0 ? `Spoza bazy są tylko: ${own.map((p) => p.name).join(", ")}.` : "Wszystkie produkty były w bazie."].join("\n"),
  };
}
