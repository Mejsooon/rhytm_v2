import type { FoodData } from "@/features/food/model";
import { foodData } from "@/features/food/test-data";

import { type Food, libraryOf } from "./model";
import { deletedText, deleteNote, draftMacro, ingredientRows, labelWarning, newProduct, newRecipe, otherUnit, productDraft, productInput, productProblem, productRows, recipeDraft, recipeInput, recipeProblem, recipeRows, recipeView, usageOf, waitingFor, withItem, withName } from "./recipe-model";

const foodOf = (changes: Partial<FoodData> = {}): Food => {
  const data = foodData(changes);
  return { data, index: libraryOf(data).index };
};
const food = foodOf();
const { recipes, products } = food.data;
const recipe = (id: string) => recipes.find((one) => one.id === id)!;
const product = (id: string) => products.find((one) => one.id === id)!;

describe("recipes", () => {
  it("looks in the names and the ingredients, also without Polish letters", () => {
    const find = (query: string) => recipeRows(food, { query, filter: "all", sort: "name" }).map(({ id }) => id);
    expect(find("losos")).toContain("bow");
    expect(find("KURCZAK")).toContain("kur");
    expect(find("xyz")).toEqual([]);
  });
  it("sorts and filters", () => {
    const rows = recipeRows(food, { query: "", filter: "all", sort: "kcal" }).map(({ value }) => Number(value.replace(/\D/g, "")));
    expect(rows).toEqual([...rows].sort((a, b) => a - b));
    expect(recipeRows(food, { query: "", filter: "favorite", sort: "cooked" }).map(({ id }) => id).sort()).toEqual(recipes.filter(({ favorite }) => favorite).map(({ id }) => id).sort());
  });
  it("counts the ingredients for the chosen servings", () => {
    const one = recipeView(recipe("kur"), food, 1);
    const two = recipeView(recipe("kur"), food, 2);
    expect(two.value.kcal).toBeCloseTo(one.value.kcal * 2);
    expect([one.ingredients[0].amount, two.ingredients[0].amount]).toEqual(["150 g", "300 g"]);
    expect(two.servings).toBe("2 porcje");
  });
  it("says what a delete takes out of the plan", () => {
    expect([0, 1, 3, 5, 22].map(deleteNote)).toEqual(["", "Z planu zniknie też 1 posiłek. Zjedzone zostaną.", "Z planu znikną też 3 posiłki. Zjedzone zostaną.", "Z planu zniknie też 5 posiłków. Zjedzone zostaną.", "Z planu znikną też 22 posiłki. Zjedzone zostaną."]);
    expect(deletedText("Omlet", 0)).toBe("W Koszu: Omlet");
    expect(deletedText("Omlet", 1)).toBe("W Koszu: Omlet, z planu zniknął 1 posiłek");
    expect(waitingFor(food.data, "kur")).toBe(food.data.entries.filter(({ recipeId, status, date }) => recipeId === "kur" && status !== "eaten" && date >= "2026-11-17").length);
  });
});

describe("recipe form", () => {
  it("gives back an unchanged recipe as it was", () => {
    for (const one of recipes) {
      const { name, meal, timeMin, servings, steps, items } = one;
      expect(recipeInput(recipeDraft(one))).toEqual({ name, meal, timeMin, servings, steps, items });
      expect(recipeProblem(recipeDraft(one), food)).toBe("");
    }
  });
  it("says one thing that is missing", () => {
    const draft = { ...newRecipe("omlet"), time: "10" };
    expect(draft.name).toBe("Omlet");
    expect(recipeProblem({ ...draft, name: " " }, food)).toBe("Wpisz nazwę przepisu");
    expect(recipeProblem({ ...draft, name: recipe("kur").name.toUpperCase() }, food)).toBe("Taki przepis już jest");
    expect(recipeProblem(draft, food)).toBe("Dodaj składnik");
    const full = withItem(draft, product("p-jaj"));
    expect(recipeProblem(full, food)).toBe("");
    expect(recipeProblem({ ...full, items: [{ ...full.items[0], text: "40" }] }, food)).toBe("Popraw ilość: Jajko");
    expect(recipeProblem({ ...full, time: "1,5" }, food)).toBe("Czas: od 1 do 600 minut");
    expect(recipeProblem({ ...full, items: [...full.items, { productId: "gone", text: "1", inMeasure: false }] }, food)).toBe("Wczytuję składniki");
  });
  it("counts one serving from what is typed well, and keeps the amount in the other unit", () => {
    const eggs = { ...withItem(newRecipe(), product("p-jaj")), servings: 2 };
    expect(draftMacro(eggs, food).kcal).toBeCloseTo((143 * 0.6) / 2);
    expect(draftMacro({ ...eggs, items: [{ ...eggs.items[0], text: "x" }] }, food).kcal).toBe(0);
    expect(otherUnit(eggs.items[0], product("p-jaj"))).toEqual({ inMeasure: false, text: "60" });
    expect(ingredientRows(products, eggs, "jaj").rows).toEqual([]);
  });
});

describe("products", () => {
  it("lists them with the number of recipes", () => {
    expect(productRows(products, food.data, "borow").rows[0]).toMatchObject({ name: "Borówki", detail: "B 0,7, T 0,3, W 14, w 1 przepisie" });
  });
  it("gives back an unchanged product as it was", () => {
    for (const { id, name, unit, per100, measure, weight, aisle } of products) {
      const draft = productDraft(product(id));
      expect(productInput(draft)).toEqual({ name, unit, ...per100, measure, weight, aisle });
      expect(productProblem(draft, products, food.data)).toBe("");
    }
  });
  it("guesses the aisle until one is chosen", () => {
    const draft = newProduct();
    expect(withName(draft, "Twaróg")).toEqual({ name: "Twaróg", aisle: "nabial" });
    expect(withName({ ...draft, hasAisle: true }, "Twaróg")).toEqual({ name: "Twaróg" });
  });
  it("checks the label", () => {
    const draft = { ...newProduct("Twaróg"), kcal: "313", p: "18", f: "4,7", c: "3,7" };
    expect(labelWarning(draft).replaceAll("\u00a0", " ")).toBe("Z makro wychodzi ok. 129 kcal, a wpisane jest 313 kcal. Sprawdź etykietę.");
    expect(labelWarning({ ...draft, kcal: "133" })).toBe("");
    expect(productProblem({ ...draft, c: "90" }, products, food.data)).toBe("Za dużo jak na 100 g");
    expect(productProblem({ ...draft, name: "jajko" }, products, food.data)).toBe("Ten produkt już jest w bazie");
    expect(productProblem({ ...draft, measure: "opakowanie" }, products, food.data)).toBe("Wpisz, ile waży 1 opakowanie");
    expect(productProblem({ ...productDraft(product("p-jaj")), measure: null }, products, food.data)).toBe("Miary używa przepis, zostaw ją");
  });
  it("does not delete what is used or comes from the library", () => {
    expect(usageOf(product("p-jaj"), food.data)).toMatchObject({ canDelete: false, blocked: expect.stringContaining("Nie da się go usunąć") });
    const free = { ...product("p-jaj"), id: "free" };
    expect(usageOf(free, food.data)).toEqual({ note: "", blocked: "", canDelete: true });
    expect(usageOf({ ...free, id: "lib:1" }, food.data).canDelete).toBe(false);
    const { data } = foodOf({ gone: { products: [], recipes: [{ ...recipe("kur"), items: [{ productId: "free", qty: 1, inMeasure: false }] }] } });
    expect(usageOf(free, data).blocked).toBe(`Nie da się go usunąć, bo jest używany: ${recipe("kur").name} (w Koszu).`);
  });
});
