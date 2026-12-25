import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, loadCatalog, loadEntries, loadFoodProfile } = vi.hoisted(() => ({
  getUser: vi.fn(), from: vi.fn(), rpc: vi.fn(), loadCatalog: vi.fn(), loadEntries: vi.fn(), loadFoodProfile: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from, rpc }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("./load-food", async (original) => ({ ...(await original<object>()), loadCatalog, loadEntries, loadFoodProfile }));

import { changeEntries } from "./entry-actions";
import { refreshGoalAfterWeight, saveFoodGoal } from "./goal-actions";
import { NEW_DAY, type Entry, type Product, type Recipe } from "./model";
import { saveProduct } from "./product-actions";
import { saveRecipe } from "./recipe-actions";
import type { ProductInput, RecipeInput } from "./schemas";

const uuid = (n: number) => `d1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [RICE, BANANA, LUNCH, ENTRY, NEW_ID] = [1, 2, 3, 4, 5].map(uuid);
const rice: Product = { id: RICE, libraryKey: null, name: "Ryż", unit: "g", per100: { kcal: 350, p: 7, f: 1, c: 78 }, measure: null, weight: null, aisle: "zboza", createdAt: null };
const banana: Product = { ...rice, id: BANANA, name: "Banan", per100: { kcal: 90, p: 1, f: 0, c: 22 }, measure: "szt.", weight: 120, aisle: "warzywa" };
const lunch: Recipe = { id: LUNCH, name: "Ryż z bananem", meal: "lu", timeMin: 20, servings: 1, steps: [], favorite: false, items: [{ productId: RICE, qty: 100, inMeasure: false }], createdAt: "", cooked: 0 };
const entry: Entry = { id: ENTRY, date: "2026-11-17", meal: "lu", position: 0, recipeId: LUNCH, productId: null, qty: 1, measureQty: null, status: "plan", eatenAt: null, snap: null, createdAt: "2026-11-17T08:00:00Z" };
const recipe: RecipeInput = { name: " Nowy ", meal: "lu", timeMin: 10, servings: 1, steps: [], items: [{ productId: BANANA, qty: 2, inMeasure: true }] };
const product: ProductInput = { name: "Twaróg", unit: "g", kcal: 133, p: 18, f: 4.7, c: 3.7, measure: null, weight: null };

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  loadFoodProfile.mockResolvedValue({ today: "2026-11-17", nowMin: 600, weekStart: "mon", clock: "24", weightKg: 72 });
  loadCatalog.mockResolvedValue({ products: [rice, banana], recipes: [lunch], gone: { products: [], recipes: [] } });
  loadEntries.mockResolvedValue([entry]);
  rpc.mockImplementation(async (n: string) => ({ data: n === "food_apply_entries" ? { before: [], added: [NEW_ID] } : NEW_ID, error: null }));
});

describe("plate", () => {
  it("no session goes to /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(changeEntries([{ op: "remove", id: ENTRY }])).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("the server computes the eaten snapshot", async () => {
    expect(await changeEntries([{ op: "status", id: ENTRY, status: "eaten" }])).toEqual({ ok: true, undo: { upsert: [], remove: [NEW_ID] } });
    expect(rpc.mock.calls[0][1].p_upsert).toEqual([expect.objectContaining({ id: ENTRY, status: "eaten", snap_name: "Ryż z bananem", snap_kcal: 350, snap_carbs: 78 })]);
  });

  it("refuses after midnight, for someone else's entry and bad data, without saving", async () => {
    expect(await changeEntries([{ op: "add", date: "2026-11-16", meal: "di", recipeId: LUNCH, qty: 1 }])).toEqual({ ok: false, message: NEW_DAY });
    expect((await changeEntries([{ op: "remove", id: uuid(99) }])).ok).toBe(false);
    expect((await changeEntries([{ op: "add", date: "2026-11-17", meal: "di", recipeId: uuid(99), qty: 1 }])).ok).toBe(false);
    expect((await changeEntries([{ op: "add", date: "jutro", meal: "di", recipeId: LUNCH, qty: 1 }])).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("a library product is saved before use", async () => {
    let exists = false;
    const table = fakeTable({ data: [] });
    from.mockReturnValue({
      ...table,
      insert: (row: { library_key: string }[]) => {
        exists = row[0].library_key !== null;
        loadCatalog.mockResolvedValue({ products: [{ ...rice, id: NEW_ID }], recipes: [], gone: { products: [], recipes: [] } });
        return { select: async () => ({ data: [{ id: NEW_ID, library_key: row[0].library_key }], error: null }) };
      },
    });
    const { FOOD_LIBRARY } = await import("./library");
    const result = await changeEntries([{ op: "add", date: "2026-11-17", meal: "sn", productId: `lib:${FOOD_LIBRARY[0].key}`, qty: 100 }]);
    expect(result.ok && exists).toBe(true);
    expect(rpc.mock.calls[0][1].p_upsert[0]).toMatchObject({ product_id: NEW_ID, qty: 100, status: "plan" });
  });
});

describe("recipe, product and goals", () => {
  it("recipe: measure within 1–2000 g, no repeated ingredients", async () => {
    expect(await saveRecipe(null, recipe)).toMatchObject({ ok: true, id: NEW_ID, undo: { before: null } });
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_id: null, p_recipe: { name: "Nowy" }, p_items: [{ product_id: BANANA, qty: 2, in_measure: true }] });
    expect((await saveRecipe(null, { ...recipe, items: [{ productId: BANANA, qty: 20, inMeasure: true }] })).ok).toBe(false);
    expect((await saveRecipe(null, { ...recipe, items: [{ productId: RICE, qty: 2, inMeasure: true }] })).ok).toBe(false);
    expect((await saveRecipe(null, { ...recipe, items: [recipe.items[0], recipe.items[0]] })).ok).toBe(false);
    expect((await saveRecipe(null, { ...recipe, items: [] })).ok).toBe(false);
    expect((await saveRecipe(uuid(99), recipe)).ok).toBe(false);
  });

  it("product: macro total, measure with weight and a measure used in recipes", async () => {
    expect((await saveProduct(null, { ...product, p: 60, c: 50 })).ok).toBe(false);
    expect((await saveProduct(null, { ...product, measure: "szt." })).ok).toBe(false);
    const tables: Record<string, unknown> = {
      food_products: fakeTable({ single: { id: BANANA, name: "Banan", unit: "g", kcal: 90, protein: 1, fat: 0, carbs: 22, measure: "szt.", measure_weight: 120, aisle: "warzywa", library_key: null, created_at: "" } }),
      // The recipe is in the Trash, but after a restore it still needs the measure weight
      food_recipe_items: fakeTable({ data: [{ in_measure: true, food_recipes: { deleted_at: "2026-11-16T10:00:00Z" } }] }),
    };
    from.mockImplementation((t: string) => tables[t]);
    expect(await saveProduct(BANANA, { ...product, name: "Banan" })).toEqual({ ok: false, message: "Tej miary używają przepisy (1). Możesz ją zmienić na inną, ale nie usunąć." });
  });

  it("product: the chosen aisle wins over the guessed one, and the undo brings back the old one", async () => {
    const row = { id: BANANA, name: "Banan", unit: "g", kcal: 90, protein: 1, fat: 0, carbs: 22, measure: null, measure_weight: null, aisle: "warzywa", library_key: null, created_at: "" };
    const products = fakeTable({ single: row });
    from.mockImplementation((name: string) => (name === "food_products" ? products : fakeTable({ data: [] })));
    await saveProduct(null, product);
    await saveProduct(null, { ...product, aisle: "inne" });
    expect(products.insert.mock.calls.map(([saved]: [{ aisle: string }]) => saved.aisle)).toEqual(["nabial", "inne"]);
    expect(await saveProduct(BANANA, { ...product, name: "Banan", aisle: "inne" })).toMatchObject({ undo: { before: { aisle: "warzywa" } } });
    expect(products.update).toHaveBeenCalledWith(expect.objectContaining({ aisle: "inne" }));
  });

  it("goals: automatic from weight, own when typed, empty without weight", async () => {
    const upsert = vi.fn(async () => ({ error: null }));
    from.mockReturnValue({ upsert });
    const goal = { baseKcal: 2400, goal: "cut" as const, own: false, proteinG: 1, fatG: 1 };
    await saveFoodGoal(goal);
    await saveFoodGoal({ ...goal, own: true, proteinG: 140, fatG: 65 });
    loadFoodProfile.mockResolvedValue({ today: "2026-11-17", weightKg: null });
    await saveFoodGoal(goal);
    expect(upsert.mock.calls.map(([row]: unknown[]) => [(row as Record<string, unknown>).valid_from, (row as Record<string, unknown>).protein_g, (row as Record<string, unknown>).fat_g])).toEqual([
      ["2026-11-17", 160, 60], ["2026-11-17", 140, 65], ["2026-11-17", null, null],
    ]);
    expect((await saveFoodGoal({ ...goal, baseKcal: 900 })).ok).toBe(false);
  });

  it("a weight change with no saved goals leaves past days the old ones", async () => {
    const upsert = vi.fn(async () => ({ error: null }));
    from.mockReturnValue({ ...fakeTable({ data: null }), upsert });
    loadFoodProfile.mockResolvedValue({ today: "2026-11-17", weightKg: 80 });
    expect(await refreshGoalAfterWeight(72)).toEqual({ ok: true });
    expect(upsert.mock.calls.map(([row]: unknown[]) => row)).toEqual([
      { valid_from: "2000-01-01", protein_g: 130, fat_g: 70 },
      { valid_from: "2026-11-17", base_kcal: 2400, goal: "keep", own: false, protein_g: 145, fat_g: 80 },
    ]);
  });
});
