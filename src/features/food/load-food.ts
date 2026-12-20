// Food data from the database. Reads without an upper bound go in pages (PostgREST cuts a response at 1000 rows).
import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { minutesNow } from "@/features/calendar/load-calendar";
import { addDays } from "@/features/calendar/view-range";
import type { ActivityKindRow } from "@/features/sport/activities";
import { sessionBurn } from "@/features/sport/kcal";
import { loadActivities } from "@/features/sport/load-sport";
import { sessionItems, sportItemHref, sportStatus, templateOccurrences, type RunRow, type SessionRow, type TemplateRow } from "@/features/sport/model";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import type { Aisle } from "./library";
import type { Measure } from "./measures";
import {
  entryValue,
  foodIndex,
  MAX_WEEKS_AHEAD,
  mealOf,
  weekDays,
  type Entry,
  type FoodData,
  type Goal,
  type GoalKind,
  type Meal,
  type Product,
  type Recipe,
  type Training,
} from "./model";
import type { EntryRow } from "./schemas";
import { PURCHASE_DAYS } from "./shopping";

type Db = SupabaseClient<Database>;
const PAGE_SIZE = 1000;

async function all<T>(page: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const result: T[] = [];
  for (let start = 0; ; start += PAGE_SIZE) {
    const { data, error } = await page(start, start + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    result.push(...(data ?? []));
    if ((data ?? []).length < PAGE_SIZE) return result;
  }
}

export async function loadFoodProfile(supabase: Db, userId: string, now: Date = new Date()) {
  const { data, error } = await supabase.from("profiles").select("timezone, week_start, clock, weight_kg").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  const timezone = safeTimezone(data?.timezone);
  return {
    today: todayIso(timezone, now),
    nowMin: minutesNow(timezone, now),
    weekStart: data?.week_start === "sun" ? ("sun" as const) : ("mon" as const),
    clock: data?.clock === "12" ? ("12" as const) : ("24" as const),
    weightKg: data?.weight_kg ?? null,
  };
}

export const toProduct = (p: Database["public"]["Tables"]["food_products"]["Row"]): Product => ({
  id: p.id,
  libraryKey: p.library_key,
  name: p.name,
  unit: p.unit as Product["unit"],
  per100: { kcal: p.kcal, p: p.protein, f: p.fat, c: p.carbs },
  measure: p.measure as Measure | null,
  weight: p.measure_weight,
  aisle: p.aisle as Aisle,
  createdAt: p.created_at,
});

export const toEntry = (e: Omit<EntryRow, "meal" | "status"> & { meal: string; status: string }): Entry => ({
  id: e.id,
  date: e.date,
  meal: e.meal as Meal,
  position: e.position,
  recipeId: e.recipe_id,
  productId: e.product_id,
  qty: e.qty,
  measureQty: e.measure_qty,
  status: e.status as Entry["status"],
  eatenAt: e.eaten_at,
  snap: e.snap_name === null ? null : { name: e.snap_name, kcal: e.snap_kcal ?? 0, p: e.snap_protein ?? 0, f: e.snap_fat ?? 0, c: e.snap_carbs ?? 0 },
  createdAt: e.created_at,
});

export const toEntryRow = (e: Entry): EntryRow => ({
  id: e.id,
  date: e.date,
  meal: e.meal,
  position: e.position,
  recipe_id: e.recipeId,
  product_id: e.productId,
  qty: e.qty,
  measure_qty: e.measureQty,
  status: e.status,
  eaten_at: e.eatenAt,
  snap_name: e.snap?.name ?? null,
  snap_kcal: e.snap?.kcal ?? null,
  snap_protein: e.snap?.p ?? null,
  snap_fat: e.snap?.f ?? null,
  snap_carbs: e.snap?.c ?? null,
  created_at: e.createdAt,
});

export const loadEntries = async (supabase: Db, userId: string, from: IsoDate, to: IsoDate): Promise<Entry[]> =>
  (
    await all((start, end) =>
      supabase.from("food_entries").select("*").eq("user_id", userId).gte("date", from).lte("date", to).order("date").order("id").range(start, end),
    )
  ).map(toEntry);

// Products and recipes together with deleted ones: old entries still show them. loadFood counts `cooked`.
export async function loadCatalog(supabase: Db, userId: string): Promise<Pick<FoodData, "products" | "recipes" | "gone">> {
  const [products, recipes, ingredients] = await Promise.all([
    all((start, end) => supabase.from("food_products").select("*").eq("user_id", userId).order("id").range(start, end)),
    all((start, end) => supabase.from("food_recipes").select("*").eq("user_id", userId).order("id").range(start, end)),
    all((start, end) => supabase.from("food_recipe_items").select("*").eq("user_id", userId).order("recipe_id").order("position").order("id").range(start, end)),
  ]);
  const byRecipe = new Map<string, Recipe["items"]>();
  for (const s of ingredients) {
    const list = byRecipe.get(s.recipe_id) ?? [];
    list.push({ productId: s.product_id, qty: s.qty, inMeasure: s.in_measure });
    byRecipe.set(s.recipe_id, list);
  }
  const recipe = (r: (typeof recipes)[number]): Recipe => ({
    id: r.id,
    name: r.name,
    meal: r.meal as Meal,
    timeMin: r.time_min,
    servings: r.servings,
    steps: r.steps,
    favorite: r.favorite,
    items: byRecipe.get(r.id) ?? [],
    createdAt: r.created_at,
    cooked: 0,
  });
  return {
    products: products.filter((p) => !p.deleted_at).map(toProduct),
    recipes: recipes.filter((r) => !r.deleted_at).map(recipe),
    gone: { products: products.filter((p) => p.deleted_at).map(toProduct), recipes: recipes.filter((r) => r.deleted_at).map(recipe) },
  };
}

// The day's workouts with the kcal they add to the need
async function loadTrainings(
  supabase: Db,
  userId: string,
  from: IsoDate,
  to: IsoDate,
  profile: Awaited<ReturnType<typeof loadFoodProfile>>,
): Promise<FoodData["trainings"]> {
  const [sessionsRes, templatesRes, templateItemsRes, skipsRes, kindsRes] = await Promise.all([
    supabase
      .from("sport_sessions")
      .select("*")
      .eq("user_id", userId)
      .eq("draft", false)
      .or(`and(start_local.gte.${from}T00:00:00,start_local.lt.${addDays(to, 1)}T00:00:00),and(template_date.gte.${from},template_date.lte.${to})`),
    supabase.from("workout_templates").select("*").eq("user_id", userId),
    supabase.from("workout_template_items").select("template_id, sets_count, rest_s").eq("user_id", userId),
    supabase.from("template_skips").select("*").eq("user_id", userId).gte("date", from).lte("date", to),
    supabase.from("activity_kinds").select("name, color, has_distance").eq("user_id", userId),
  ]);
  for (const w of [sessionsRes, templatesRes, templateItemsRes, skipsRes, kindsRes]) if (w.error) throw new Error(w.error.message);
  const sessions = (sessionsRes.data ?? []) as SessionRow[];
  const runIds = sessions.filter((s) => s.type === "run").map((s) => s.id);
  const [runsRes, activities] = await Promise.all([
    runIds.length ? supabase.from("runs").select("*").eq("user_id", userId).in("session_id", runIds) : { data: [], error: null },
    loadActivities(supabase, userId, sessions),
  ]);
  if (runsRes.error) throw new Error(runsRes.error.message);

  const kinds = (kindsRes.data ?? []) as ActivityKindRow[];
  const templates = (templatesRes.data ?? []) as TemplateRow[];
  const items = [
    ...sessionItems(sessions, (runsRes.data ?? []) as RunRow[], activities, kinds),
    ...templateOccurrences(templates, templateItemsRes.data ?? [], skipsRes.data ?? [], sessions, from, to),
  ];
  const result: Record<IsoDate, Training[]> = {};
  for (const i of items.filter((x) => x.date >= from && x.date <= to).sort((a, b) => a.startMin - b.startMin)) {
    const status = sportStatus(i, profile);
    if (status === "missed") continue;
    (result[i.date] ??= []).push({
      key: i.key,
      title: i.title,
      kind: i.kind,
      ...sessionBurn(i, profile, profile.weightKg, kinds),
      status,
      startMin: i.startMin,
      durationMin: i.durationMin,
      href: sportItemHref(i),
    });
  }
  return result;
}

// All three screens. Range: the current month (counters), 31 days back (purchase use), the viewed week with the
// previous and next one, and 7 days from today (weeksAhead: to the end of that week). An old week is read separately, without everything after it.
export async function loadFood(supabase: Db, userId: string, { week = 0, weeksAhead = 1, now = new Date() }: { week?: number; weeksAhead?: number; now?: Date } = {}): Promise<FoodData> {
  const profile = await loadFoodProfile(supabase, userId, now);
  const { today, weekStart } = profile;
  const clampedWeek = Number.isInteger(week) ? Math.min(MAX_WEEKS_AHEAD, Math.max(-520, week)) : 0;
  const month = `${today.slice(0, 7)}-01`;
  const currentRange = [[month, addDays(today, -PURCHASE_DAYS - 1)].sort()[0], [addDays(today, 6), weekDays(today, weekStart, weeksAhead)[6]].sort()[1]];
  const viewedRange = [weekDays(today, weekStart, clampedWeek - 1)[0], weekDays(today, weekStart, clampedWeek + 1)[6]];
  const ranges = viewedRange[1] < currentRange[0] ? [currentRange, viewedRange] : [[[currentRange[0], viewedRange[0]].sort()[0], [currentRange[1], viewedRange[1]].sort()[1]]];

  const [catalog, entryRows, workouts, goalsRes, shopRows] = await Promise.all([
    loadCatalog(supabase, userId),
    Promise.all(ranges.map(([from, to]) => loadEntries(supabase, userId, from, to))),
    Promise.all(ranges.map(([from, to]) => loadTrainings(supabase, userId, from, to, profile))),
    supabase.from("food_goals").select("*").eq("user_id", userId).order("valid_from", { ascending: false }).limit(PAGE_SIZE),
    all((start, end) => supabase.from("food_shopping").select("*").eq("user_id", userId).order("product_id").range(start, end)),
  ]);
  if (goalsRes.error) throw new Error(goalsRes.error.message);

  const entries = entryRows.flat();
  const trainings: FoodData["trainings"] = Object.assign({}, ...workouts);
  const eaten = new Map<string, number>();
  for (const e of entries) if (e.recipeId && e.status === "eaten" && e.date >= month && e.date <= today) eaten.set(e.recipeId, (eaten.get(e.recipeId) ?? 0) + 1);

  return {
    ...profile,
    week: clampedWeek,
    goals: (goalsRes.data ?? []).map(
      (g): Goal => ({ validFrom: g.valid_from, baseKcal: g.base_kcal, goal: g.goal as GoalKind, own: g.own, proteinG: g.protein_g, fatG: g.fat_g }),
    ),
    ...catalog,
    recipes: catalog.recipes.map((r) => ({ ...r, cooked: eaten.get(r.id) ?? 0 })),
    entries,
    trainings,
    shopping: shopRows.map((s) => ({ productId: s.product_id, atHome: s.at_home, boughtQty: s.bought_qty, boughtAt: s.bought_at })),
  };
}

export async function loadRecipeCount(supabase: Db, userId: string): Promise<number> {
  const { count, error } = await supabase.from("food_recipes").select("id", { count: "exact", head: true }).eq("user_id", userId).is("deleted_at", null);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export type MealToConfirm = { id: string; meal: string; name: string; kcal: number };
// Uneaten and unskipped meals of the day, for "Podsumuj dzień"
export async function loadMealsToConfirm(supabase: Db, userId: string, date: IsoDate): Promise<MealToConfirm[]> {
  const entryRows = (await loadEntries(supabase, userId, date, date)).filter((e) => e.status === "plan");
  if (!entryRows.length) return [];
  const index = foodIndex(await loadCatalog(supabase, userId));
  return entryRows
    .sort((a, b) => mealOf(a.meal).startMin - mealOf(b.meal).startMin || a.position - b.position)
    .map((e) => {
      const { name, kcal } = entryValue(e, index);
      return { id: e.id, meal: mealOf(e.meal).label, name, kcal };
    });
}
