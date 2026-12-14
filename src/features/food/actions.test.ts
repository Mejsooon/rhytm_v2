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
vi.mock("./load-food", async (oryginal) => ({ ...(await oryginal<object>()), loadCatalog, loadEntries, loadFoodProfile }));

import { changeEntries } from "./entry-actions";
import { refreshGoalAfterWeight, saveFoodGoal } from "./goal-actions";
import { NOWY_DZIEN, type Entry, type Product, type Recipe } from "./model";
import { saveProduct } from "./product-actions";
import { saveRecipe } from "./recipe-actions";
import type { ProductInput, RecipeInput } from "./schemas";

const uuid = (n: number) => `d1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [RYZ, BANAN, OBIAD, WPIS, NOWY] = [1, 2, 3, 4, 5].map(uuid);
const ryz: Product = { id: RYZ, libraryKey: null, name: "Ryż", unit: "g", per100: { kcal: 350, p: 7, f: 1, c: 78 }, measure: null, weight: null, aisle: "zboza", createdAt: null };
const banan: Product = { ...ryz, id: BANAN, name: "Banan", per100: { kcal: 90, p: 1, f: 0, c: 22 }, measure: "szt.", weight: 120, aisle: "warzywa" };
const obiad: Recipe = { id: OBIAD, name: "Ryż z bananem", meal: "lu", timeMin: 20, servings: 1, steps: [], favorite: false, items: [{ productId: RYZ, qty: 100, inMeasure: false }], createdAt: "", cooked: 0 };
const wpis: Entry = { id: WPIS, date: "2026-11-17", meal: "lu", position: 0, recipeId: OBIAD, productId: null, qty: 1, measureQty: null, status: "plan", eatenAt: null, snap: null, createdAt: "2026-11-17T08:00:00Z" };
const przepis: RecipeInput = { name: " Nowy ", meal: "lu", timeMin: 10, servings: 1, steps: [], items: [{ productId: BANAN, qty: 2, inMeasure: true }] };
const produkt: ProductInput = { name: "Twaróg", unit: "g", kcal: 133, p: 18, f: 4.7, c: 3.7, measure: null, weight: null };

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  loadFoodProfile.mockResolvedValue({ today: "2026-11-17", nowMin: 600, weekStart: "mon", clock: "24", weightKg: 72 });
  loadCatalog.mockResolvedValue({ products: [ryz, banan], recipes: [obiad], gone: { products: [], recipes: [] } });
  loadEntries.mockResolvedValue([wpis]);
  rpc.mockImplementation(async (n: string) => ({ data: n === "food_apply_entries" ? { before: [], added: [NOWY] } : NOWY, error: null }));
});

describe("talerz", () => {
  it("bez sesji na /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(changeEntries([{ op: "remove", id: WPIS }])).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("migawkę zjedzonego liczy serwer", async () => {
    expect(await changeEntries([{ op: "status", id: WPIS, status: "eaten" }])).toEqual({ ok: true, undo: { upsert: [], remove: [NOWY] } });
    expect(rpc.mock.calls[0][1].p_upsert).toEqual([expect.objectContaining({ id: WPIS, status: "eaten", snap_name: "Ryż z bananem", snap_kcal: 350, snap_carbs: 78 })]);
  });

  it("odmawia po północy, dla obcej pozycji i złych danych, bez zapisu", async () => {
    expect(await changeEntries([{ op: "add", date: "2026-11-16", meal: "di", recipeId: OBIAD, qty: 1 }])).toEqual({ ok: false, message: NOWY_DZIEN });
    expect((await changeEntries([{ op: "remove", id: uuid(99) }])).ok).toBe(false);
    expect((await changeEntries([{ op: "add", date: "2026-11-17", meal: "di", recipeId: uuid(99), qty: 1 }])).ok).toBe(false);
    expect((await changeEntries([{ op: "add", date: "jutro", meal: "di", recipeId: OBIAD, qty: 1 }])).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("produkt z biblioteki zapisuje się przed użyciem", async () => {
    let jest = false;
    const tabela = fakeTable({ data: [] });
    from.mockReturnValue({
      ...tabela,
      insert: (w: { library_key: string }[]) => {
        jest = w[0].library_key !== null;
        loadCatalog.mockResolvedValue({ products: [{ ...ryz, id: NOWY }], recipes: [], gone: { products: [], recipes: [] } });
        return { select: async () => ({ data: [{ id: NOWY, library_key: w[0].library_key }], error: null }) };
      },
    });
    const { FOOD_LIBRARY } = await import("./library");
    const w = await changeEntries([{ op: "add", date: "2026-11-17", meal: "sn", productId: `lib:${FOOD_LIBRARY[0].key}`, qty: 100 }]);
    expect(w.ok && jest).toBe(true);
    expect(rpc.mock.calls[0][1].p_upsert[0]).toMatchObject({ product_id: NOWY, qty: 100, status: "plan" });
  });
});

describe("przepis, produkt i cele", () => {
  it("przepis: miara w granicach 1–2000 g, bez powtórzonych składników", async () => {
    expect(await saveRecipe(null, przepis)).toMatchObject({ ok: true, id: NOWY, undo: { before: null } });
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_id: null, p_recipe: { name: "Nowy" }, p_items: [{ product_id: BANAN, qty: 2, in_measure: true }] });
    expect((await saveRecipe(null, { ...przepis, items: [{ productId: BANAN, qty: 20, inMeasure: true }] })).ok).toBe(false);
    expect((await saveRecipe(null, { ...przepis, items: [{ productId: RYZ, qty: 2, inMeasure: true }] })).ok).toBe(false);
    expect((await saveRecipe(null, { ...przepis, items: [przepis.items[0], przepis.items[0]] })).ok).toBe(false);
    expect((await saveRecipe(null, { ...przepis, items: [] })).ok).toBe(false);
    expect((await saveRecipe(uuid(99), przepis)).ok).toBe(false);
  });

  it("produkt: suma makro, miara z wagą i miara używana w przepisach", async () => {
    expect((await saveProduct(null, { ...produkt, p: 60, c: 50 })).ok).toBe(false);
    expect((await saveProduct(null, { ...produkt, measure: "szt." })).ok).toBe(false);
    const tabele: Record<string, unknown> = {
      food_products: fakeTable({ single: { id: BANAN, name: "Banan", unit: "g", kcal: 90, protein: 1, fat: 0, carbs: 22, measure: "szt.", measure_weight: 120, aisle: "warzywa", library_key: null, created_at: "" } }),
      // Przepis leży w Koszu, ale po przywróceniu nadal potrzebuje wagi miary
      food_recipe_items: fakeTable({ data: [{ in_measure: true, food_recipes: { deleted_at: "2026-11-16T10:00:00Z" } }] }),
    };
    from.mockImplementation((t: string) => tabele[t]);
    expect(await saveProduct(BANAN, { ...produkt, name: "Banan" })).toEqual({ ok: false, message: "Tej miary używają przepisy (1). Możesz ją zmienić na inną, ale nie usunąć." });
  });

  it("cele: automatyczne z wagi, własne wpisane, bez wagi puste", async () => {
    const upsert = vi.fn(async () => ({ error: null }));
    from.mockReturnValue({ upsert });
    const cel = { baseKcal: 2400, goal: "cut" as const, own: false, proteinG: 1, fatG: 1 };
    await saveFoodGoal(cel);
    await saveFoodGoal({ ...cel, own: true, proteinG: 140, fatG: 65 });
    loadFoodProfile.mockResolvedValue({ today: "2026-11-17", weightKg: null });
    await saveFoodGoal(cel);
    expect(upsert.mock.calls.map(([w]: unknown[]) => [(w as Record<string, unknown>).valid_from, (w as Record<string, unknown>).protein_g, (w as Record<string, unknown>).fat_g])).toEqual([
      ["2026-11-17", 160, 60], ["2026-11-17", 140, 65], ["2026-11-17", null, null],
    ]);
    expect((await saveFoodGoal({ ...cel, baseKcal: 900 })).ok).toBe(false);
  });

  it("zmiana wagi bez zapisanych celów zostawia minionym dniom stare", async () => {
    const upsert = vi.fn(async () => ({ error: null }));
    from.mockReturnValue({ ...fakeTable({ data: null }), upsert });
    loadFoodProfile.mockResolvedValue({ today: "2026-11-17", weightKg: 80 });
    expect(await refreshGoalAfterWeight(72)).toEqual({ ok: true });
    expect(upsert.mock.calls.map(([w]: unknown[]) => w)).toEqual([
      { valid_from: "2000-01-01", protein_g: 130, fat_g: 70 },
      { valid_from: "2026-11-17", base_kcal: 2400, goal: "keep", own: false, protein_g: 145, fat_g: 80 },
    ]);
  });
});
