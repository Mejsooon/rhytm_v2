// Dane Odżywiania z bazy. Odczyty bez górnej granicy idą stronami (PostgREST obcina odpowiedź do 1000 wierszy).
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
  MAKS_TYGODNI_W_PRZOD,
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
import { ZAKUP_DNI } from "./shopping";

type Baza = SupabaseClient<Database>;
const STRONA = 1000;

async function wszystkie<T>(strona: (od: number, doo: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const wynik: T[] = [];
  for (let od = 0; ; od += STRONA) {
    const { data, error } = await strona(od, od + STRONA - 1);
    if (error) throw new Error(error.message);
    wynik.push(...(data ?? []));
    if ((data ?? []).length < STRONA) return wynik;
  }
}

export async function loadFoodProfile(supabase: Baza, userId: string, now: Date = new Date()) {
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

export const loadEntries = async (supabase: Baza, userId: string, from: IsoDate, to: IsoDate): Promise<Entry[]> =>
  (
    await wszystkie((od, doo) =>
      supabase.from("food_entries").select("*").eq("user_id", userId).gte("date", from).lte("date", to).order("date").order("id").range(od, doo),
    )
  ).map(toEntry);

// Produkty i przepisy razem z usuniętymi: stare pozycje wciąż je pokazują. `cooked` liczy loadFood.
export async function loadCatalog(supabase: Baza, userId: string): Promise<Pick<FoodData, "products" | "recipes" | "gone">> {
  const [produkty, przepisy, skladniki] = await Promise.all([
    wszystkie((od, doo) => supabase.from("food_products").select("*").eq("user_id", userId).order("id").range(od, doo)),
    wszystkie((od, doo) => supabase.from("food_recipes").select("*").eq("user_id", userId).order("id").range(od, doo)),
    wszystkie((od, doo) => supabase.from("food_recipe_items").select("*").eq("user_id", userId).order("recipe_id").order("position").order("id").range(od, doo)),
  ]);
  const wPrzepisie = new Map<string, Recipe["items"]>();
  for (const s of skladniki) {
    const lista = wPrzepisie.get(s.recipe_id) ?? [];
    lista.push({ productId: s.product_id, qty: s.qty, inMeasure: s.in_measure });
    wPrzepisie.set(s.recipe_id, lista);
  }
  const przepis = (r: (typeof przepisy)[number]): Recipe => ({
    id: r.id,
    name: r.name,
    meal: r.meal as Meal,
    timeMin: r.time_min,
    servings: r.servings,
    steps: r.steps,
    favorite: r.favorite,
    items: wPrzepisie.get(r.id) ?? [],
    createdAt: r.created_at,
    cooked: 0,
  });
  return {
    products: produkty.filter((p) => !p.deleted_at).map(toProduct),
    recipes: przepisy.filter((r) => !r.deleted_at).map(przepis),
    gone: { products: produkty.filter((p) => p.deleted_at).map(toProduct), recipes: przepisy.filter((r) => r.deleted_at).map(przepis) },
  };
}

// Treningi dnia z kcal, które dokładają do zapotrzebowania
async function loadTrainings(
  supabase: Baza,
  userId: string,
  from: IsoDate,
  to: IsoDate,
  profil: Awaited<ReturnType<typeof loadFoodProfile>>,
): Promise<FoodData["trainings"]> {
  const [sesjeRes, szablonyRes, pozycjeRes, pominieciaRes, rodzajeRes] = await Promise.all([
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
  for (const w of [sesjeRes, szablonyRes, pozycjeRes, pominieciaRes, rodzajeRes]) if (w.error) throw new Error(w.error.message);
  const sesje = (sesjeRes.data ?? []) as SessionRow[];
  const biegi = sesje.filter((s) => s.type === "run").map((s) => s.id);
  const [biegiRes, aktywnosci] = await Promise.all([
    biegi.length ? supabase.from("runs").select("*").eq("user_id", userId).in("session_id", biegi) : { data: [], error: null },
    loadActivities(supabase, userId, sesje),
  ]);
  if (biegiRes.error) throw new Error(biegiRes.error.message);

  const rodzaje = (rodzajeRes.data ?? []) as ActivityKindRow[];
  const szablony = (szablonyRes.data ?? []) as TemplateRow[];
  const items = [
    ...sessionItems(sesje, (biegiRes.data ?? []) as RunRow[], aktywnosci, rodzaje),
    ...templateOccurrences(szablony, pozycjeRes.data ?? [], pominieciaRes.data ?? [], sesje, from, to),
  ];
  const wynik: Record<IsoDate, Training[]> = {};
  for (const i of items.filter((x) => x.date >= from && x.date <= to).sort((a, b) => a.startMin - b.startMin)) {
    const status = sportStatus(i, profil);
    if (status === "missed") continue;
    (wynik[i.date] ??= []).push({
      key: i.key,
      title: i.title,
      kind: i.kind,
      ...sessionBurn(i, profil, profil.weightKg, rodzaje),
      status,
      startMin: i.startMin,
      durationMin: i.durationMin,
      href: sportItemHref(i),
    });
  }
  return wynik;
}

// Wszystkie trzy ekrany. Zakres: bieżący miesiąc (liczniki), 31 dni wstecz (zużycie zakupów), oglądany tydzień
// z poprzednim i następnym oraz 7 dni od dziś. Dawny tydzień czyta się osobno, bez wszystkiego, co było po nim.
export async function loadFood(supabase: Baza, userId: string, { week = 0, now = new Date() }: { week?: number; now?: Date } = {}): Promise<FoodData> {
  const profil = await loadFoodProfile(supabase, userId, now);
  const { today, weekStart } = profil;
  const tydzien = Number.isInteger(week) ? Math.min(MAKS_TYGODNI_W_PRZOD, Math.max(-520, week)) : 0;
  const miesiac = `${today.slice(0, 7)}-01`;
  const biezace = [[miesiac, addDays(today, -ZAKUP_DNI - 1)].sort()[0], [addDays(today, 6), weekDays(today, weekStart, 1)[6]].sort()[1]];
  const ogladane = [weekDays(today, weekStart, tydzien - 1)[0], weekDays(today, weekStart, tydzien + 1)[6]];
  const zakresy = ogladane[1] < biezace[0] ? [biezace, ogladane] : [[[biezace[0], ogladane[0]].sort()[0], [biezace[1], ogladane[1]].sort()[1]]];

  const [katalog, pozycje, treningi, celeRes, zakupy] = await Promise.all([
    loadCatalog(supabase, userId),
    Promise.all(zakresy.map(([from, to]) => loadEntries(supabase, userId, from, to))),
    Promise.all(zakresy.map(([from, to]) => loadTrainings(supabase, userId, from, to, profil))),
    supabase.from("food_goals").select("*").eq("user_id", userId).order("valid_from", { ascending: false }).limit(STRONA),
    wszystkie((od, doo) => supabase.from("food_shopping").select("*").eq("user_id", userId).order("product_id").range(od, doo)),
  ]);
  if (celeRes.error) throw new Error(celeRes.error.message);

  const entries = pozycje.flat();
  const trainings: FoodData["trainings"] = Object.assign({}, ...treningi);
  const zjedzone = new Map<string, number>();
  for (const e of entries) if (e.recipeId && e.status === "eaten" && e.date >= miesiac && e.date <= today) zjedzone.set(e.recipeId, (zjedzone.get(e.recipeId) ?? 0) + 1);

  return {
    ...profil,
    week: tydzien,
    goals: (celeRes.data ?? []).map(
      (g): Goal => ({ validFrom: g.valid_from, baseKcal: g.base_kcal, goal: g.goal as GoalKind, own: g.own, proteinG: g.protein_g, fatG: g.fat_g }),
    ),
    ...katalog,
    recipes: katalog.recipes.map((r) => ({ ...r, cooked: zjedzone.get(r.id) ?? 0 })),
    entries,
    trainings,
    shopping: zakupy.map((s) => ({ productId: s.product_id, atHome: s.at_home, boughtQty: s.bought_qty, boughtAt: s.bought_at })),
  };
}

export async function loadRecipeCount(supabase: Baza, userId: string): Promise<number> {
  const { count, error } = await supabase.from("food_recipes").select("id", { count: "exact", head: true }).eq("user_id", userId).is("deleted_at", null);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export type MealToConfirm = { id: string; meal: string; name: string; kcal: number };
// Niezjedzone i niepominięte posiłki dnia, do „Podsumuj dzień”
export async function loadMealsToConfirm(supabase: Baza, userId: string, date: IsoDate): Promise<MealToConfirm[]> {
  const pozycje = (await loadEntries(supabase, userId, date, date)).filter((e) => e.status === "plan");
  if (!pozycje.length) return [];
  const index = foodIndex(await loadCatalog(supabase, userId));
  return pozycje
    .sort((a, b) => mealOf(a.meal).startMin - mealOf(b.meal).startMin || a.position - b.position)
    .map((e) => {
      const { name, kcal } = entryValue(e, index);
      return { id: e.id, meal: mealOf(e.meal).label, name, kcal };
    });
}
