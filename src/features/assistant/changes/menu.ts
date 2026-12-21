// The card of a meal plan: days that code has checked, each with a few dinners to choose from. The browser gets names
// and kcal; ids and ingredients stay on the server.
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { GoalKind } from "@/features/food/goals";
import type { Macro, Meal } from "@/features/food/model";
import { plPlural } from "@/features/sport/model";
import type { ChangeCard } from "./cards";
import type { ResolvedOp } from "./operations";
import { fitsLimit } from "./row-size";

export type MenuRecipe = { meal: Meal; timeMin: number; items: [productId: string, grams: number][] };
// recipe: only of a dish that is not among the recipes yet
export type MenuDish = { id: string; name: string; recipe?: MenuRecipe };
// dish: index in dishes; qty: servings
export type MenuMeal = { meal: Meal; dish: number; qty: number };
// isRough: some of it is estimated or not counted
export type MenuVariant = { meals: MenuMeal[]; kcal: number; isRough?: true };
// Not in the database yet. id: "new:<uuid>"; contains: what exclusions are checked on next to the name
export type MenuProduct = { id: string; name: string; per100: Macro; contains: string[] };
// fixed: what is in Food already, counted in kcal of every variant. variants: the first is the plan, the rest have
// another dinner.
export type MenuDay = { date: IsoDate; training: string | null; need: number; fixed: string[]; variants: MenuVariant[] };
// kcal: of a day, as the person asked. unchecked: exclusions that code could not check; uncounted: foods without values; guessed: foods
// counted as the closest one in the database
export type MenuForm = { dishes: MenuDish[]; days: MenuDay[]; exclude: string[]; goal?: GoalKind; kcal?: number; products?: MenuProduct[]; unchecked?: string[]; uncounted?: string[]; guessed?: string[] };

// By the index of the day
export type MenuPicks = { off: number[]; swaps: Record<string, number> };
export type MenuCard = { unchecked: string[]; uncounted: string[]; guessed: string[]; newProducts: string[]; days: { date: IsoDate; training: string | null; need: number; fixed: string[]; variants: { dishes: [name: string, qty: number][]; kcal: number; isRough?: true }[] }[] };

export const MAX_MENU_DAYS = 7;
export const NO_PICKS: MenuPicks = { off: [], swaps: {} };

const picksSchema = z.object({
  off: z.array(z.number().int().min(0)).max(MAX_MENU_DAYS),
  swaps: z.record(z.string().regex(/^\d$/), z.number().int().min(0)),
});

export const menuCard = ({ dishes, days, unchecked = [], uncounted = [], guessed = [], products = [] }: MenuForm): MenuCard => ({
  unchecked,
  uncounted,
  guessed,
  newProducts: products.map((p) => p.name),
  days: days.map(({ variants, ...day }) => ({ ...day, variants: variants.map(({ meals, kcal, isRough }) => ({ kcal, ...(isRough && { isRough }), dishes: meals.map((m): [string, number] => [dishes[m.dish].name, m.qty]) })) })),
});

const dm = (date: IsoDate) => `${Number(date.slice(8))}.${date.slice(5, 7)}`;
// "Jadłospis 23–29.11"
export function menuTitle(dates: IsoDate[]): string {
  const [first, last] = [dates[0], dates.at(-1)!];
  return `Jadłospis ${first === last ? dm(first) : `${first.slice(0, 7) === last.slice(0, 7) ? Number(first.slice(8)) : dm(first)}–${dm(last)}`}`;
}

// null = the picks do not fit the card
export function readPicks(form: MenuForm, value: unknown): MenuPicks | null {
  const { data } = picksSchema.safeParse(value);
  const isRight = data && data.off.every((i) => i < form.days.length) && Object.entries(data.swaps).every(([i, n]) => n < (form.days[Number(i)]?.variants.length ?? 0));
  return isRight && new Set(data.off).size < form.days.length ? data : null;
}

// The operation and the usual card of what was picked. newId: of every meal, new with every save.
export function fromMenu(form: MenuForm, { off, swaps }: MenuPicks, newId: () => string = () => crypto.randomUUID()): { op: ResolvedOp; card: ChangeCard } {
  const days = form.days.flatMap((day, i) => (off.includes(i) ? [] : [{ date: day.date, ...day.variants[swaps[i] ?? 0] }]));
  const used = new Set(days.flatMap((d) => d.meals.map((m) => m.dish)));
  const name = menuTitle(days.map((d) => d.date));
  const weeks = { href: "/odzywianie/plan", label: "Pokaż w Odżywianiu" };
  const recipes = form.dishes.flatMap(({ id, name: title, recipe }, i) => (recipe && used.has(i) ? [{ id, name: title, ...recipe }] : []));
  const needed = new Set(recipes.flatMap((r) => r.items.map(([id]) => id)));
  return {
    op: {
      kind: "add_meals",
      name,
      products: (form.products ?? []).filter((p) => needed.has(p.id)),
      recipes,
      entries: days.flatMap(({ date, meals }) => meals.map(({ meal, dish, qty }) => ({ id: newId(), date, meal, recipeId: form.dishes[dish].id, qty }))),
    },
    card: { type: "change", modules: ["food"], title: "Jadłospis dodany", openTitle: name, rows: [[name, "", plPlural(days.length, "dzień", "dni", "dni")]], link: weeks },
  };
}

// Also after a click that picks dinners of both kinds, when every new recipe and product is saved
export function menuFitsInRow(form: MenuForm): boolean {
  const { op, card } = fromMenu(form, NO_PICKS);
  const recipes = form.dishes.flatMap(({ id, name, recipe }) => (recipe ? [{ id, name, ...recipe }] : []));
  const picks: MenuPicks = { off: [], swaps: Object.fromEntries(form.days.map((_, i) => [i, 1])) };
  return fitsLimit([{ ...op, recipes, products: form.products ?? [] }], { ...card, text: "", menu: { form, picks } });
}
