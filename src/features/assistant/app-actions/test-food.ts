// The account in memory with some food, and what the database functions of that module do, for tests and the trial
import { seedFood } from "../changes/test-food";
import { TODAY, uid, USER } from "../changes/test-plan";

import { type Account } from "./test-actions";

// One account at a time
let db: Account;
export type Row = Record<string, unknown>;
export const FOOD = ["food_entries", "food_recipes", "food_recipe_items", "food_products", "food_shopping", "food_goals"];
export const [YESTERDAY, LONG_AGO] = ["2026-11-16", "2026-11-01"];
export const CREATED = "2026-11-01T08:00:00+00:00";
export const [EATEN, RICE, DINNER] = ["Aeaten", "Brice", "Cdinner"].map(uid);

export const entryRow = (o: Row): Row => ({ user_id: USER, date: TODAY, meal: "lu", position: 0, recipe_id: null, product_id: null, qty: 1, measure_qty: null, status: "plan", eaten_at: null, snap_name: null, snap_kcal: null, snap_protein: null, snap_fat: null, snap_carbs: null, created_at: CREATED, ...o });

// Short ports of the SQL of the food migration; pgTAP tests the originals
export function foodDatabase(db: Account) {
  const now = () => new Date().toISOString();
  const live = (table: string, id: unknown) => {
    const found = db.all(table).find((r) => r.id === id && !r.deleted_at);
    if (!found) throw { code: "P0002", message: "missing" };
    return found;
  };
  const functions: Record<string, (p: never) => unknown> = {
    food_apply_entries: ({ p_upsert, p_delete }: { p_upsert: Row[]; p_delete: string[] }) => {
      const ids = [...p_delete, ...p_upsert.map((e) => e.id)];
      const before = structuredClone(db.all("food_entries").filter((e) => ids.includes(e.id as string)));
      db.tables.food_entries = [...db.all("food_entries").filter((e) => !ids.includes(e.id as string)), ...p_upsert.map((e) => ({ ...e, user_id: USER }))];
      return { before, added: p_upsert.map((e) => e.id).filter((id) => !before.some((e) => e.id === id)) };
    },
    save_food_recipe: ({ p_id, p_recipe, p_items }: { p_id: string | null; p_recipe: Row; p_items: Row[] }) => {
      const id = p_id ?? crypto.randomUUID();
      for (const i of p_items) live("food_products", i.product_id);
      if (p_id) Object.assign(live("food_recipes", p_id), p_recipe);
      else db.all("food_recipes").push({ id, user_id: USER, favorite: false, created_at: now(), updated_at: now(), deleted_at: null, ...p_recipe });
      db.tables.food_recipe_items = [...db.all("food_recipe_items").filter((i) => i.recipe_id !== id), ...p_items.map((i, n) => ({ id: crypto.randomUUID(), user_id: USER, recipe_id: id, ...i, position: n + 1 }))];
      return id;
    },
    delete_food_recipe: ({ p_id, p_from }: { p_id: string; p_from: string }) => {
      live("food_recipes", p_id).deleted_at = now();
      const gone = db.all("food_entries").filter((e) => e.recipe_id === p_id && e.status !== "eaten" && String(e.date) >= p_from);
      db.tables.food_entries = db.all("food_entries").filter((e) => !gone.includes(e));
      return gone;
    },
    delete_food_product: ({ p_id }: { p_id: string }) => void (live("food_products", p_id).deleted_at = now()),
  };
  const { rpc } = db.client;
  return {
    ...db.client,
    rpc: async (name: string, args: object) => {
      if (!functions[name]) return rpc(name, args);
      try {
        return { data: structuredClone(functions[name](structuredClone(args) as never) ?? null), error: null };
      } catch (error) {
        if (!(error as { code?: string }).code) throw error;
        return { data: null, error };
      }
    },
  } as typeof db.client;
}

export function seedFoodAccount(target: Account): void {
  db = target;
  seedFood(db);
  db.tables.assistant_settings[0].read_modules = ["food"];
  db.tables.food_entries = [
    entryRow({ id: EATEN, meal: "br", product_id: uid("p-jaj"), qty: 120, measure_qty: 2, status: "eaten", eaten_at: `${TODAY}T07:00:00Z`, snap_name: "Jajko", snap_kcal: 172, snap_protein: 15.1, snap_fat: 11.9, snap_carbs: 0.8 }),
    entryRow({ id: RICE, product_id: uid("p-ryz"), qty: 100 }),
    entryRow({ id: DINNER, meal: "di", recipe_id: uid("bow") }),
  ];
  db.client = foodDatabase(db);
}
