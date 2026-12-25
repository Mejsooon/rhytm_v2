import { addDays } from "@/features/calendar/view-range";
import type { Entry, FoodData } from "@/features/food/model";
import { entry, foodData } from "@/features/food/test-data";

import { amountDraft, type AmountDraft, dayChoices, inUnit, newAmount, opsOf, previewOf, problemOf, savedText, saveLabel, stepServings } from "./form-model";
import { balanceRows, dayHead, dayView, firstPeriod, type Food, gapLines, gapsOf, libraryOf, macrosOf, mealsOf, missingOf, nextMeal, periodsOf, productChoices, recipeChoices, shoppingView, sourcesOf, waitingYesterday, weekChart, weekOf, weekView } from "./model";

const TODAY = "2026-11-17";
const plain = (value: unknown) => JSON.parse(JSON.stringify(value).replaceAll("\u00a0", " "));
const foodOf = (changes: Partial<FoodData> = {}): Food => {
  const data = foodData(changes);
  return { data, index: libraryOf(data).index };
};
const food = foodOf();
const find = (date: string, id: string, { data } = food) => data.entries.find((one) => one.date === date && (one.recipeId ?? one.productId) === id)!;
const draftOf = (one: Entry, changes: Partial<AmountDraft> = {}) => ({ ...amountDraft(one, food.index, "new"), ...changes });

describe("day", () => {
  it("counts what is left and what the balance is made of", () => {
    const view = dayView(food, TODAY);
    expect(view.left).toBe(view.need - view.sum);
    expect(plain(balanceRows(view, "24")).map(({ label, value }: { label: string; value: string }) => [label, value])).toEqual([["Podstawa", "2 400"], ["Bieg 10 km", "+720"], ["Zjedzone", "−631"], ["W planie", "−940"], ["Zostaje", "1 549"]]);
  });
  it("offers for an empty meal of today only what fits", () => {
    const dinner = mealsOf(food, TODAY).find(({ key }) => key === "di")!;
    expect(dinner.offers.map(({ recipe }) => recipe.id)).toEqual(["bow", "sal"]);
    expect(mealsOf(food, "2026-11-22").every(({ offers }) => offers.length === 0)).toBe(true);
    expect(nextMeal(food.data)).toBe("di");
  });
  it("asks for a weight and shows no goals without it", () => {
    const view = dayView(foodOf({ weightKg: null, goals: [{ validFrom: "2026-11-01", baseKcal: 2400, goal: "keep", own: false, proteinG: null, fatG: null }] }), TODAY);
    expect(macrosOf(view).every(({ goal }) => goal === null)).toBe(true);
    expect(missingOf(view)?.needs).toBe("weight");
    expect(missingOf(dayView(food, TODAY))).toBeNull();
  });
  it("asks about the meals of yesterday that nobody answered", () => {
    const entries = [entry("2026-11-16", "sn", "shk", 1), entry("2026-11-16", "di", "bow", 1, "skipped")];
    const waiting = foodOf({ entries });
    expect(waitingYesterday(waiting)).toMatchObject({ title: "Wczoraj, 1 posiłek bez odpowiedzi", rows: [{ name: "Shake potreningowy" }] });
    expect(waitingYesterday(food)).toBeNull();
    expect(dayHead(dayView(waiting, "2026-11-16"), TODAY)).toMatchObject({ name: "Wczoraj", sum: "0", note: "1 posiłek bez odpowiedzi, trening +360" });
    expect(weekChart(waiting)[0]).toMatchObject({ eaten: 0, isWaiting: true });
  });
});

describe("plan", () => {
  it("counts weeks from the current one", () => {
    expect(["2026-11-16", "2026-11-22", "2026-11-23", "2026-11-02"].map((day) => weekOf(day, food.data))).toEqual([0, 0, 1, -2]);
  });
  it("fills only the empty meals from a week before", () => {
    const next = foodOf({ week: 1 });
    expect(weekView(next).isEmpty).toBe(true);
    const gaps = gapsOf(next.data, ["2026-11-25"]);
    expect(gaps.meals).toBe(4);
    expect(gapLines(gaps, next.index)[0]).toBe("Owsianka proteinowa z bananem ×1,5, Borówki");
  });
});

describe("shopping", () => {
  it("hides what is at home and copies only what is missing", () => {
    const view = shoppingView(food.data, "week");
    expect(view.home.map(({ name }) => name)).toContain("Oliwa");
    expect(view.unplanned).toBe("Bez planu: nd. 22.11.");
    const boughtAt = "2026-11-17T09:00:00Z";
    const partly = foodOf({ shopping: [...food.data.shopping, { productId: "p-kur", atHome: false, boughtQty: 300, boughtAt }, { productId: "p-fet", atHome: false, boughtQty: 152, boughtAt }] });
    const { copy, count } = shoppingView(partly.data, "week");
    expect(count).toBe("1 z 17");
    expect(plain(copy)).toContain("Pierś z kurczaka, 890 g");
    expect(copy).not.toContain("Feta");
    const chicken = view.groups.flatMap(({ items }) => items).find(({ row }) => row.product.id === "p-kur")!;
    expect(sourcesOf(chicken.row)).toEqual([{ name: "Kurczak teriyaki z ryżem", times: "5 razy" }, { name: "Sałatka z kurczakiem i fetą", times: "2 razy" }, { name: "sam produkt", times: "" }]);
  });
  it("has no rest of the week on its last day", () => {
    const sunday = foodOf({ today: "2026-11-22" }).data;
    expect(periodsOf(sunday).map(({ value }) => value)).not.toContain("week");
    expect(firstPeriod(sunday)).toBe("7d");
    expect(firstPeriod(food.data)).toBe("week");
  });
});

describe("picker", () => {
  it("looks for recipes also in the ingredients", () => {
    expect(recipeChoices(food, "losos").map(({ id }) => id)).toEqual(["bow"]);
    expect(recipeChoices(food, "feta").map(({ id }) => id)).toEqual(["sal"]);
  });
  it("still knows a library product that has just become an own one", () => {
    const { index } = libraryOf({ ...food.data, products: food.data.products.map((product) => (product.id === "p-ban" ? { ...product, libraryKey: "173944" } : product)) });
    expect(index.products.get("lib:173944")?.id).toBe("p-ban");
  });
  it("shows a part of the library and starts from the names that begin so", () => {
    const { products } = libraryOf(food.data);
    expect(productChoices(products, "").rows).toHaveLength(50);
    expect(productChoices(products, "").note).toMatch(/^Widać 50 z/);
    expect(productChoices(products, "ryż").rows[0].name).toMatch(/^Ryż/);
  });
});

describe("amount", () => {
  const banana = food.index.products.get("p-ban")!;
  it("adds in the measure of the product and changes the unit of the same amount", () => {
    const draft = newAmount({ recipeId: null, productId: "p-ban" }, banana, TODAY, "di", "new");
    expect(opsOf(draft, food.index, TODAY)).toEqual([{ op: "add", newId: "new", date: TODAY, meal: "di", productId: "p-ban", qty: 120, measureQty: 1 }]);
    expect(inUnit(draft, banana, false)).toEqual({ text: "120", inMeasure: false });
    expect(problemOf({ ...draft, text: "20" }, banana)).toBe("Wpisz ilość od 1 do 2000 g");
    expect(opsOf({ ...draft, text: "x" }, food.index, TODAY)).toBeNull();
  });
  it("adds to a past day as eaten, and to today as eaten only when asked", () => {
    const draft = newAmount({ recipeId: "bow", productId: null }, undefined, "2026-11-16", "di", "new");
    expect(opsOf(draft, food.index, TODAY)).toEqual([{ op: "add", newId: "new", date: "2026-11-16", meal: "di", recipeId: "bow", qty: 1, measureQty: null, eaten: true }]);
    expect(opsOf({ ...draft, date: TODAY, status: "eaten" }, food.index, TODAY)?.[1]).toEqual({ op: "status", id: "new", status: "eaten" });
    expect(dayChoices(draft, food.data)).toEqual(["2026-11-16"]);
  });
  it("sends nothing when nothing changed", () => {
    expect(opsOf(draftOf(find(TODAY, "p-ban")), food.index, TODAY)).toEqual([]);
    expect(opsOf(draftOf(find(TODAY, "kur")), food.index, TODAY)).toEqual([]);
  });
  it("moves to another day what was already eaten as planned again", () => {
    const eaten = find(TODAY, "ow");
    const moved = draftOf(eaten, { date: addDays(TODAY, 1), text: "2" });
    expect(opsOf(moved, food.index, TODAY)).toEqual([{ op: "status", id: eaten.id, status: "plan" }, { op: "move", id: eaten.id, date: "2026-11-18", meal: "br" }, { op: "qty", id: eaten.id, qty: 2, measureQty: null }]);
    expect([saveLabel(moved), savedText(moved, "Owsianka", TODAY)]).toEqual(["Przenieś", "Przeniesiono: Owsianka, jutro, śniadanie"]);
  });
  it("does not eat a meal of tomorrow after a look at today", () => {
    const tomorrow = food.data.entries.find(({ date }) => date === "2026-11-18")!;
    expect(opsOf(draftOf(tomorrow, { status: "eaten" }), food.index, TODAY)).toEqual([]);
  });
  it("leaves the old one when asked for a copy", () => {
    const lunch = find(TODAY, "kur");
    const copy = draftOf(lunch, { meal: "di", isCopy: true, status: "eaten" });
    expect(opsOf(copy, food.index, TODAY)).toEqual([{ op: "duplicate", newId: "new", id: lunch.id, date: TODAY, meal: "di" }, { op: "status", id: "new", status: "eaten" }]);
    expect(saveLabel(copy)).toBe("Dodaj kopię");
  });
  it("previews the day the way it will be saved", () => {
    const lunch = draftOf(find(TODAY, "kur"));
    expect(plain(previewOf(lunch, food.data, food.index).text)).toBe("Na dziś zostanie 1 549 kcal.");
    expect(plain(previewOf({ ...lunch, text: "2" }, food.data, food.index).text)).toBe("Na dziś zostanie 919 kcal.");
    expect(previewOf({ ...lunch, text: "10" }, food.data, food.index).isOver).toBe(true);
    const yesterday = draftOf(find("2026-11-16", "bow"), { status: "skipped" });
    expect(previewOf(yesterday, food.data, food.index).text).toMatch(/^Dzień będzie miał/);
    expect(previewOf({ ...lunch, text: "" }, food.data, food.index).value.kcal).toBe(0);
  });
  it("steps by half a serving inside the limits", () => {
    expect([stepServings("1", 1), stepServings("0,5", -1), stepServings("10", 1)]).toEqual(["1,5", "0,5", "10"]);
  });
});
