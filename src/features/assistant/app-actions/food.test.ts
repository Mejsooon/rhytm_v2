import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));

import { NOW, THU, TODAY, uid, WED } from "../changes/test-plan";
import { refOf } from "./core";
import { food } from "./food";
import { carryOut, envOf, openAccount, plan, quiet, tables, type Account } from "./test-actions";
import { DINNER, EATEN, entryRow, FOOD, LONG_AGO, RICE, seedFoodAccount, YESTERDAY, type Row } from "./test-food";

let db: Account;
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  quiet();
  db = openAccount();
  seedFoodAccount(db);
  createClient.mockImplementation(async () => db.client);
});
afterEach(() => void vi.useRealTimers());

// Carries it out, lets the test look, and undoes it: everything has to be as before
async function thereAndBack(name: string, input: object, look: () => void, compared = FOOD) {
  const before = tables(db, ...compared);
  const { undo, planned } = await carryOut(db, name, input);
  look();
  expect(await undo()).toMatchObject({ ok: true });
  expect(tables(db, ...compared)).toEqual(before);
  return planned;
}
const find = (table: string, test: (r: Row) => boolean) => db.all(table).find(test);
const PER_100 = { kcal: 250, protein: 10, fat: 8, carbs: 32 };

describe("food for the agent", () => {
  it("writes a whole meal: a recipe, pieces, grams and a food that is not in the base yet", async () => {
    const foods = [{ food: "bowl z łososiem", portions: 0.5 }, { food: "Jajko", count: 2 }, { food: refOf(uid("p-ryz")), grams: 80 }, { food: "Pierogi babci", grams: 200, per100: PER_100 }];
    const planned = await thereAndBack("log_food", { meal: "di", foods }, () => {
      const made = db.all("food_entries").filter((e) => ![EATEN, RICE, DINNER].includes(e.id as string));
      expect(made.map((e) => [e.date, e.meal, e.status, e.qty, e.measure_qty])).toEqual([[TODAY, "di", "eaten", 0.5, null], [TODAY, "di", "eaten", 120, 2], [TODAY, "di", "eaten", 80, null], [TODAY, "di", "eaten", 200, null]]);
      expect(made[3]).toMatchObject({ snap_name: "Pierogi babci", snap_kcal: 500, product_id: find("food_products", (p) => p.name === "Pierogi babci")!.id });
    });
    expect(planned.card.rows[0][2]).toContain("nowe produkty: Pierogi babci");
  });

  it("a new product that is already used elsewhere stays", async () => {
    const { undo } = await carryOut(db, "log_food", { meal: "sn", foods: [{ food: "Baton", grams: 50, per100: PER_100 }] });
    db.all("food_entries").push(entryRow({ id: uid("later"), date: WED, product_id: find("food_products", (p) => p.name === "Baton")!.id, qty: 50 }));
    expect(await undo({ force: true })).toMatchObject({ ok: false, message: expect.stringContaining("doszło później") });
    expect(find("food_products", (p) => p.name === "Baton")).toBeDefined();
  });

  it("plans for later, writes a past day, and takes a product from the library", async () => {
    await thereAndBack("log_food", { date: THU, meal: "br", foods: [{ food: "Skyr naturalny", grams: 200 }] }, () => expect(find("food_entries", (e) => e.date === THU)).toMatchObject({ status: "plan", eaten_at: null }));
    // The row of the library product stays, as after "Cofnij" on the screen
    db.tables.food_products = db.all("food_products").filter((p) => p.id !== uid("p-cyn"));
    await thereAndBack("log_food", { date: YESTERDAY, meal: "sn", foods: [{ food: "Cynamon", grams: 2 }] }, () => expect(find("food_entries", (e) => e.date === YESTERDAY)).toMatchObject({ status: "eaten", eaten_at: `${YESTERDAY}T23:00:00.000Z` }), ["food_entries", "food_recipes"]);
  });

  it("changes the amount, the day and the meal of one entry, also of an eaten one", async () => {
    await thereAndBack("edit_food", { id: refOf(RICE), grams: 150 }, () => expect(find("food_entries", (e) => e.id === RICE)).toMatchObject({ qty: 150, status: "plan" }));
    await thereAndBack("edit_food", { id: refOf(EATEN), count: 3 }, () => expect(find("food_entries", (e) => e.id === EATEN)).toMatchObject({ qty: 180, measure_qty: 3, snap_kcal: 258 }));
    await thereAndBack("edit_food", { id: refOf(DINNER), date: WED, meal: "lu", portions: 2 }, () => expect(find("food_entries", (e) => e.id === DINNER)).toMatchObject({ date: WED, meal: "lu", qty: 2 }));
    await thereAndBack("edit_food", { id: refOf(EATEN), date: YESTERDAY }, () => expect(db.all("food_entries").filter((e) => e.product_id === uid("p-jaj"))).toMatchObject([{ date: YESTERDAY, meal: "br", status: "eaten", measure_qty: 2 }]));
  });

  it("marks, copies and deletes meals", async () => {
    await thereAndBack("mark_food", { meal: "lu", status: "eaten" }, () => expect(find("food_entries", (e) => e.id === RICE)).toMatchObject({ status: "eaten", snap_kcal: 352 }));
    await thereAndBack("mark_food", { ids: [refOf(DINNER)], status: "skipped" }, () => expect(find("food_entries", (e) => e.id === DINNER)).toMatchObject({ status: "skipped" }));
    await thereAndBack("copy_food", { from: TODAY, to: THU }, () => expect(db.all("food_entries").filter((e) => e.date === THU).map((e) => [e.meal, e.status])).toEqual([["br", "plan"], ["lu", "plan"], ["di", "plan"]]));
    await thereAndBack("copy_food", { from: TODAY, to: TODAY, meal: "br", to_meal: "sn", eaten: true }, () => expect(find("food_entries", (e) => e.meal === "sn")).toMatchObject({ status: "eaten", snap_name: "Jajko" }));
    const planned = await thereAndBack("delete_food", { date: TODAY }, () => expect(db.all("food_entries")).toEqual([]));
    expect(planned.needsClick).toBe(true);
  });

  it("makes, changes and deletes a recipe", async () => {
    const input = { name: "Omlet", meal: "br", minutes: 10, steps: ["Ubij jajka.", "Usmaż."], favorite: true, ingredients: [{ food: "Jajko", count: 3 }, { food: "Ser babci", grams: 30, per100: PER_100 }] };
    await thereAndBack("save_recipe", input, () => {
      const made = find("food_recipes", (r) => r.name === "Omlet")!;
      expect(made).toMatchObject({ meal: "br", time_min: 10, servings: 1, favorite: true, steps: input.steps });
      expect(db.all("food_recipe_items").filter((i) => i.recipe_id === made.id)).toMatchObject([{ product_id: uid("p-jaj"), qty: 3, in_measure: true }, { qty: 30, in_measure: false }]);
    });
    await thereAndBack("save_recipe", { id: refOf(uid("bow")), name: "Miska z łososiem", servings: 2 }, () => {
      expect(find("food_recipes", (r) => r.id === uid("bow"))).toMatchObject({ name: "Miska z łososiem", servings: 2, time_min: 25 });
      expect(db.all("food_recipe_items").filter((i) => i.recipe_id === uid("bow"))).toHaveLength(6);
    });
    await thereAndBack("delete_recipe", { id: refOf(uid("bow")) }, () => {
      expect(find("food_recipes", (r) => r.id === uid("bow"))!.deleted_at).toBeTruthy();
      expect(find("food_entries", (e) => e.id === DINNER)).toBeUndefined();
    });
  });

  it("makes, changes and deletes a product, also one of the library", async () => {
    db.all("food_products").push({ ...find("food_products", (p) => p.id === uid("p-sky"))!, id: uid("unused"), name: "Nieużywany" });
    await thereAndBack("save_product", { name: "Ser babci", ...PER_100, measure: "plaster", measure_weight: 20 }, () => expect(find("food_products", (p) => p.name === "Ser babci")).toMatchObject({ kcal: 250, measure: "plaster", measure_weight: 20, library_key: null }));
    await thereAndBack("save_product", { id: refOf(uid("unused")), protein: 12 }, () => expect(find("food_products", (p) => p.id === uid("unused"))).toMatchObject({ protein: 12, kcal: 63 }));
    db.tables.food_products = db.all("food_products").filter((p) => p.id !== uid("p-cyn"));
    await thereAndBack("save_product", { name: "cynamon", kcal: 250 }, () => expect(find("food_products", (p) => p.kcal === 250)).toMatchObject({ library_key: expect.any(String) }));
    await thereAndBack("delete_product", { id: refOf(uid("unused")) }, () => expect(find("food_products", (p) => p.id === uid("unused"))!.deleted_at).toBeTruthy());
  });

  it("marks shopping and changes the kind of goal", async () => {
    await thereAndBack("mark_shopping", { products: ["ryż jaśminowy", "łosoś"], bought: true }, () => expect(db.all("food_shopping")).toMatchObject([{ product_id: uid("p-ryz"), bought_qty: 100, at_home: false }, { product_id: uid("p-los"), bought_qty: 120 }]));
    await thereAndBack("set_food_goal", { goal: "cut" }, () => expect(find("food_goals", (g) => g.valid_from === TODAY)).toMatchObject({ goal: "cut", base_kcal: 2400, own: false, protein_g: 160 }));
    const both = await thereAndBack("set_food_goal", { need: 2600, goal: "cut" }, () => expect(find("food_goals", (g) => g.valid_from === TODAY)).toMatchObject({ goal: "cut", base_kcal: 2600 }));
    expect(both).toMatchObject({ needsClick: true, card: { rows: [[expect.anything(), expect.anything(), expect.stringContaining("przy zapotrzebowaniu 2600 kcal")]] } });
    await thereAndBack("set_food_goal", { protein: 170 }, () => expect(find("food_goals", (g) => g.valid_from === TODAY)).toMatchObject({ goal: "keep", own: true, protein_g: 170, fat_g: 70 }));
  });

  it("says what is wrong", async () => {
    const refused = (name: string, input: object, reason: RegExp) => expect(plan(db, name, input)).rejects.toThrow(reason);
    await refused("log_food", { meal: "br", foods: [{ food: "Kosmiczny batonik", grams: 50 }] }, /per100/);
    await refused("log_food", { meal: "br", foods: [{ food: "Jajko" }] }, /grams albo count \(szt\.\)/);
    await refused("log_food", { meal: "br", foods: [{ food: "Łosoś", count: 1 }] }, /nie ma miary/);
    await refused("log_food", { date: LONG_AGO, meal: "br", foods: [{ food: "Jajko", count: 1 }] }, /nie da się zmienić/);
    await refused("log_food", { date: THU, meal: "br", eaten: true, foods: [{ food: "Jajko", count: 1 }] }, /tylko w planie/);
    await refused("edit_food", { id: refOf(RICE), portions: 2 }, /To produkt/);
    await refused("mark_food", { date: THU, meal: "br", status: "eaten" }, /nie ma tu żadnego/);
    await refused("save_recipe", { name: "Bowl z łososiem", meal: "di", ingredients: [{ food: "Jajko", count: 1 }] }, new RegExp(`już jest: ${refOf(uid("bow"))}`));
    await refused("save_product", { name: "Chałwa", kcal: 500, protein: 60, fat: 30, carbs: 50 }, /najwyżej 100 g/);
    await refused("delete_product", { id: refOf(uid("p-los")) }, /jest w przepisach: „Bowl z łososiem”/);
    await refused("mark_shopping", { products: ["Banan"], bought: true }, /Nie ma na liście zakupów/);
    await refused("set_food_goal", { goal: "keep" }, /już jest/);
  });

  it("lists meals, recipes and shopping with references", async () => {
    const text = (await food.list(envOf(db), {})).join("\n");
    for (const part of [`(${TODAY}) śniadanie: ${refOf(EATEN)} Jajko 2 szt., 172 kcal, zjedzone`, `${refOf(DINNER)} Bowl z łososiem 1 porcja`, `${refOf(uid("bow"))} przepis „Bowl z łososiem” (kolacja, 25 min`, "Zakupy na 7 dni: "]) expect(text).toContain(part);
    const found = (await food.list(envOf(db), { name: "łosos" })).join("\n");
    expect(found).toContain("Łosoś 120 g");
    expect(found).toContain(`${refOf(uid("p-los"))} produkt „Łosoś”`);
    expect(await food.list(envOf(db), { from: WED, to: THU })).toEqual([]);
  });
});
