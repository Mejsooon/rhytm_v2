import { describe, expect, it } from "vitest";

import { entry, foodData } from "@/features/food/test-data";
import type { FoodData } from "@/features/food/model";
import { fromMenu, menuCard, menuTitle, readPicks, type MenuForm } from "../changes/menu";
import { MENU_DISHES, mockMenuDays } from "../mock-answer";
import { foodList } from "./nutrition";
import { createMenuDraft, type DayInput, type DishInput, type MenuInput } from "./menu-draft";

// The week after the one of the mockups, with nothing planned in it
const WEEK = ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"];
const OATS = "Owsianka proteinowa z bananem";
const TERIYAKI = "Kurczak teriyaki z ryżem";
const SALAD = "Sałatka z kurczakiem i fetą";
const day = (date: string, di = SALAD, lu = TERIYAKI, br = OATS): DayInput => ({ date, meals: [{ meal: "br", dish: br }, { meal: "lu", dish: lu }, { meal: "sn", dish: "Skyr z owocami i granolą" }, { meal: "di", dish: di }] });
const WRAP: DishInput = { name: "Tortilla z kurczakiem", minutes: 15, items: [{ food: "pierś z kurczaka", grams: 150 }, { food: "ryż jaśminowy", grams: 60 }, { food: "oliwa", grams: 10 }] };
const plan = (o: Partial<MenuInput> = {}): MenuInput => ({ isNew: true, exclude: [], dishes: [], days: WEEK.map((d) => day(d)), ...o });
const draftOf = (input: MenuInput, food: Partial<FoodData> = {}) => {
  const draft = createMenuDraft(foodData(food));
  return { draft, text: draft.add(input) };
};
const mealsOf = (form: MenuForm, i: number, variant = 0) => form.days[i].variants[variant].meals.map((m) => [m.meal, form.dishes[m.dish].name, m.qty]);
// What the model is told once the plan can be shown
const READY = "Plan jest na karcie w tej postaci";
const isInGoal = (kcal: number, need: number) => Math.abs(kcal - need) <= need * 0.07;

describe("the draft of a meal plan", () => {
  it("chooses portions that meet the goal of every day, with its workout, also after a change of the dinner", () => {
    const trainings = foodData().trainings;
    const { draft, text } = draftOf(plan(), { trainings: { [WEEK[1]]: trainings["2026-11-17"] } });
    expect(text).toContain(READY);
    const form = draft.finish()!;
    expect(form.days.map((d) => d.need)).toEqual([2400, 3120, 2400, 2400, 2400, 2400, 2400]);
    expect(form.days.map((d) => d.training)).toEqual([null, "Bieg 10 km", null, null, null, null, null]);
    for (const d of form.days) {
      expect(d.variants.length).toBeGreaterThan(1);
      for (const v of d.variants) expect(isInGoal(v.kcal, d.need)).toBe(true);
      expect(new Set(d.variants.map((v) => v.meals.find((m) => m.meal === "di")!.dish)).size).toBe(d.variants.length);
    }
    // The same kcal as the food data gives for these portions
    expect(menuCard(form).days[0].variants[0].dishes.map(([name]) => name)).toContain(OATS);
  });

  it("puts one dish right by itself and says so, and a later correction changes only its day", () => {
    const { draft, text } = draftOf(plan({ exclude: ["ryby"], days: WEEK.map((d, i) => day(d, i === 2 ? "Bowl z łososiem" : SALAD)) }));
    expect(text).toContain(READY);
    expect(text).toMatch(/śr\. 25\.11: kolację na „Sałatka z kurczakiem i fetą” \(powód: „Bowl z łososiem” łamie wykluczenie „ryby”/);
    // Without naming the exclusion again
    expect(draft.add({ isNew: false, exclude: [], dishes: [WRAP], days: [day(WEEK[2], WRAP.name)] })).toContain(READY);
    const form = draft.finish()!;
    expect(form.days.map((d) => d.date)).toEqual(WEEK);
    expect(form.days.map((_, i) => mealsOf(form, i).at(-1)![1])).toEqual(WEEK.map((_, i) => (i === 2 ? WRAP.name : SALAD)));
    expect(JSON.stringify(form)).not.toMatch(/Łosoś|łosos|tuńczyk/i);
  });

  it("a day far from the goal is shown as it is, and the model is told how far", () => {
    const water = { name: "Woda z brokułem", items: [{ food: "brokuł", grams: 10 }] };
    const { draft, text } = draftOf(plan({ dishes: [water], days: [day(WEEK[0], water.name, water.name, water.name)] }));
    expect(text).toMatch(/O \d+ kcal za mało/);
    expect(text).toContain(READY);
    expect(draft.finish()!.days[0].need).toBe(2400);
  });

  it("leaves days that own meals already fill out of the plan", () => {
    const food = foodData();
    const entries = (["br", "lu", "sn", "di"] as const).map((meal) => entry(WEEK[1], meal, "kur", 1));
    const { draft, text } = draftOf(plan(), { entries: [...food.entries, ...entries] });
    expect(text).toMatch(/mają już wszystkie posiłki.*wt\. 24\.11/);
    expect(draft.finish()!.days.map((d) => d.date)).toEqual(WEEK.filter((d) => d !== WEEK[1]));
  });

  it("gives nothing only when all of it must not be eaten, and says which dish has what", () => {
    const { draft } = draftOf(plan({ days: [day(WEEK[0], "Bowl z łososiem")], exclude: ["kurczak", "ryby"] }));
    expect(draft.finish()).toBeNull();
    expect(draft.failure()).toContain("łamie wykluczenie „ryby”");
  });

  it("leaves what is already planned or eaten, counts it and plans no past day", () => {
    const food = foodData();
    const { draft, text } = draftOf(plan({ days: ["2026-11-16", "2026-11-18", WEEK[0]].map((d) => day(d)) }), { entries: [...food.entries.filter((e) => e.date !== "2026-11-18"), entry("2026-11-18", "lu", "mak", 1)] });
    expect(text).toContain("Już w planie: obiad");
    const form = draft.finish()!;
    expect(form.days.map((d) => d.date)).toEqual(["2026-11-18", WEEK[0]]);
    expect(form.days[0].fixed).toEqual(["Makaron z tuńczykiem i pomidorami"]);
    expect(mealsOf(form, 0).map(([meal]) => meal)).toEqual(["br", "sn", "di"]);
    expect(isInGoal(form.days[0].variants[0].kcal, 2400)).toBe(true);
  });

  it("a new dish becomes a recipe from products of the database, in the meal that it is for", () => {
    const { draft, text } = draftOf(plan({ dishes: [WRAP], days: WEEK.map((d) => day(d, WRAP.name)) }));
    expect(text).toContain(READY);
    const form = draft.finish()!;
    const dish = form.dishes.find((d) => d.name === WRAP.name)!;
    expect(dish.recipe).toEqual({ meal: "di", timeMin: 15, items: [["p-kur", 150], ["p-ryz", 60], ["p-oli", 10]] });
    expect(form.dishes.filter((d) => d.recipe)).toHaveLength(1);
  });

  it("no swap breaks an exclusion", () => {
    const form = draftOf(plan({ exclude: ["ryby"], dishes: [WRAP], days: WEEK.map((d, i) => day(d, i % 2 ? WRAP.name : SALAD)) })).draft.finish()!;
    expect(form.days.every((d) => d.variants.length > 1)).toBe(true);
    expect(form.dishes.map((d) => d.name).join()).not.toMatch(/łosos|tuńczyk/i);
  });

  it("a later question changes one day of the last plan of the conversation", () => {
    const first = draftOf(plan({ dishes: [WRAP], exclude: ["ryby"], days: WEEK.map((d) => day(d, WRAP.name)) })).draft.finish()!;
    const next = createMenuDraft(foodData(), first);
    expect(next.add({ isNew: false, exclude: [], dishes: [], days: [day(WEEK[2])] })).toContain(READY);
    const form = next.finish()!;
    expect(form.days.map((d) => d.date)).toEqual(WEEK);
    expect(form.exclude).toEqual(["ryby"]);
    expect(mealsOf(form, 2).at(-1)![1]).toBe(SALAD);
    expect(mealsOf(form, 3)).toEqual(mealsOf(first, 3));
    // The same recipe, so saving both plans makes one
    expect(form.dishes.find((d) => d.recipe)!.id).toBe(first.dishes.find((d) => d.recipe)!.id);
    const fresh = createMenuDraft(foodData(), first);
    fresh.add(plan({ days: [day(WEEK[0])] }));
    expect(fresh.finish()!.days).toHaveLength(1);
  });

  it("a dish with new ingredients is another recipe, so the old one cannot come back with them", () => {
    const first = draftOf(plan({ dishes: [WRAP], days: WEEK.map((d) => day(d, WRAP.name)) })).draft.finish()!;
    const next = createMenuDraft(foodData(), first);
    next.add({ isNew: false, exclude: [], dishes: [{ ...WRAP, items: WRAP.items.slice(0, 2) }], days: [] });
    const [old, changed] = [first, next.finish()!].map((f) => f.dishes.find((d) => d.recipe)!);
    expect(changed.recipe!.items).toHaveLength(2);
    expect(changed.id).not.toBe(old.id);
  });

  it("finds the ingredients of the last plan also when they have become own products, and says when one is gone", () => {
    const library = foodData({ goals: [], entries: [], trainings: {}, products: [], recipes: [], weightKg: null });
    const first = createMenuDraft(library);
    first.add({ isNew: true, exclude: [], dishes: MENU_DISHES, days: mockMenuDays("2026-11-17") });
    const form = first.finish()!;
    const items = form.dishes.flatMap((d) => d.recipe?.items ?? []);
    // Saved once: some of the library products are own rows now
    const own = foodList(library).filter((f) => items.some(([id]) => id === f.id)).slice(0, 4).map((f, i) => ({ id: `own${i}`, libraryKey: f.id.slice(4), name: f.name, unit: "g" as const, per100: f.per100, measure: null, weight: null, aisle: f.parts[0].aisle, createdAt: null }));
    expect(own.length).toBeGreaterThan(2);
    const again = createMenuDraft({ ...library, products: own }, form);
    again.add({ isNew: false, exclude: [], dishes: [], days: [] });
    expect(again.finish()!.dishes.map((d) => [d.name, d.recipe!.items.length]).sort()).toEqual(form.dishes.map((d) => [d.name, d.recipe!.items.length]).sort());
    const broken = { ...form, dishes: form.dishes.map((d) => ({ ...d, recipe: { ...d.recipe!, items: [...d.recipe!.items, ["gone", 10] as [string, number]] } })) };
    expect(createMenuDraft(library, broken).add({ isNew: false, exclude: [], dishes: [], days: [] })).toContain("Niepoliczone, bo nie ma ich w bazie");
  });

  it("an exclusion of the last plan holds for a new one until the person takes it back", () => {
    const first = draftOf(plan({ exclude: ["alergia na ryby i orzechy"] })).draft.finish()!;
    expect(first.exclude).toEqual(["ryby", "orzechy"]);
    const next = createMenuDraft(foodData(), first);
    expect(next.add(plan({ days: [day(WEEK[0], "Bowl z łososiem")] }))).toContain("łamie wykluczenie „ryby”");
    const free = createMenuDraft(foodData(), first);
    free.add(plan({ allowAgain: ["ryby"], days: [day(WEEK[0], "Bowl z łososiem")] }));
    expect(mealsOf(free.finish()!, 0).at(-1)![1]).toBe("Bowl z łososiem");
  });

  it("an exclusion that code cannot check is asked about once and then told on the card", () => {
    const { draft, text } = draftOf(plan({ exclude: ["zupełnie nieznane coś"] }));
    expect(text).toContain("nie rozpoznaje wykluczeń: „zupełnie nieznane coś”");
    expect(text).not.toContain(READY);
    expect(draft.add({ isNew: false, exclude: [], dishes: [], days: [] })).toContain("samodzielnie obejrzeć skład");
    expect(menuCard(draft.finish()!).unchecked).toEqual(["zupełnie nieznane coś"]);
  });

  it("one evening is a plan too, without pretending to be a whole day", () => {
    const form = draftOf(plan({ days: [{ date: WEEK[0], meals: [{ meal: "di", dish: SALAD }] }] })).draft.finish()!;
    expect(mealsOf(form, 0)).toEqual([["di", SALAD, 1]]);
    expect(draftOf(plan({ days: WEEK.slice(0, 2).map((date) => ({ date, meals: [{ meal: "di", dish: SALAD }] })) })).text).toContain("Tylko 1 z 3 posiłków");
  });
});

it("the plan of the mock model is right for a new account, so e2e can save it", () => {
  const draft = createMenuDraft(foodData({ goals: [], entries: [], trainings: {}, products: [], recipes: [], weightKg: null }));
  expect(draft.add({ isNew: true, exclude: [], dishes: MENU_DISHES, days: mockMenuDays("2026-11-17") })).toContain(READY);
  expect(draft.finish()!.days.every((d) => d.variants.length > 1)).toBe(true);
});

describe("a plan from the own wishes of the person", () => {
  // Rolls, a branded bar and 2500 kcal: none of it is a reason to refuse
  const items = (...list: [string, number][]) => list.map(([food, grams]) => ({ food, grams }));
  const wishes: MenuInput = {
    isNew: true,
    kcal: 2500,
    exclude: [],
    dishes: [
      { name: "Bułki z twarogiem", items: items(["bułka pszenna", 120], ["twaróg półtłusty", 150]) },
      { name: "Ziemniaki z kurczakiem i mizerią", items: items(["ziemniaki", 350], ["pierś z kurczaka", 180], ["ogórek", 150], ["śmietana 18%", 40]) },
      { name: "Kanapki z twarogiem", items: items(["bułka pszenna", 120], ["twaróg półtłusty", 150]) },
      { name: "Baton", items: items(["Fikcyjny Baton Orzechowy Max", 50]) },
    ],
    days: WEEK.map((date) => ({ date, meals: [{ meal: "br", dish: "Bułki z twarogiem" }, { meal: "lu", dish: "Ziemniaki z kurczakiem i mizerią" }, { meal: "sn", dish: "Baton", qty: 1 }, { meal: "di", dish: "Kanapki z twarogiem" }] })),
  };
  const BAR = { name: "Fikcyjny Baton Orzechowy Max", per100: { kcal: 500, p: 10, f: 28, c: 50 }, contains: ["orzechy"] };
  const draft = () => createMenuDraft(foodData({ recipes: [], trainings: { [WEEK[0]]: [{ title: "Bieg", kcal: 900 } as never] } }));

  it("the plan is there at once, with the closest products in place of the unknown ones, and the model can do better", () => {
    const d = draft();
    const first = d.add(wishes);
    expect(first).toContain(READY);
    expect(first).toMatch(/„bułka pszenna” jako „Bułka/);
    const rough = menuCard(d.finish()!);
    expect(rough.days).toHaveLength(7);
    expect(rough.days.every((x) => x.variants[0].isRough)).toBe(true);
    expect(rough.guessed.join()).toContain("Fikcyjny Baton Orzechowy Max");
    d.add({ isNew: false, exclude: [], dishes: [], days: [], products: [{ name: "bułka pszenna", sameAs: "Bułka kajzerka" }, BAR] });
    const form = d.finish()!;
    // The number of the person, also on a day with a workout, and the bar is eaten whole
    expect(form.days.map((x) => x.need)).toEqual(WEEK.map(() => 2500));
    expect(form.days.every((x) => x.variants[0].isRough && isInGoal(x.variants[0].kcal, 2500))).toBe(true);
    expect(mealsOf(form, 0).find(([meal]) => meal === "sn")).toEqual(["sn", "Baton", 1]);
    expect(form.products).toEqual([expect.objectContaining({ name: BAR.name, per100: BAR.per100 })]);
    expect(menuCard(form)).toMatchObject({ newProducts: [BAR.name], uncounted: [], guessed: [] });
  });

  it("names what is like nothing in the database, and still shows the plan", () => {
    const d = draft();
    d.add({ ...wishes, dishes: wishes.dishes.map((x) => (x.name === "Baton" ? { name: "Baton", items: items(["ektoplazma", 50]) } : x)) });
    const form = d.finish()!;
    expect(form.days).toHaveLength(7);
    expect(form.uncounted).toEqual(["ektoplazma"]);
    // A dish without a single known ingredient cannot be saved as a recipe
    expect(form.dishes.every((x) => (x.recipe?.items.length ?? 1) > 0)).toBe(true);
  });

  it("takes no values that cannot be true, and no plan below the safe limit", () => {
    const d = draft();
    d.add(wishes);
    expect(d.add({ isNew: false, exclude: [], dishes: [], days: [], products: [{ name: BAR.name, per100: { kcal: 50, p: 10, f: 60, c: 20 } }] })).toContain("nie mogą być prawdziwe");
    expect(draft().add({ ...wishes, kcal: 900 })).toContain("od 1500");
  });

  it("a new product with an allergen does not get through, by its name or by what it contains", () => {
    for (const product of [BAR, { ...BAR, name: "Fikcyjny Baton Max", contains: ["orzechy laskowe"] }]) {
      const d = draft();
      const dishes = wishes.dishes.map((x) => (x.name === "Baton" ? { name: "Baton", items: items([product.name, 50]) } : x));
      d.add({ ...wishes, dishes, exclude: ["orzechy"], products: [{ name: "bułka pszenna", sameAs: "Bułka kajzerka" }, product] });
      expect(d.finish()).toBeNull();
      expect(d.failure()).toContain("orzechy");
    }
  });

  it("remembers the new products for a later change of the plan", () => {
    const d = draft();
    d.add({ ...wishes, products: [{ name: "bułka pszenna", sameAs: "Bułka kajzerka" }, BAR] });
    const next = createMenuDraft(foodData({ recipes: [] }), d.finish()!);
    expect(next.add({ isNew: false, exclude: [], dishes: [], days: [] })).toContain(READY);
    expect(next.finish()).toMatchObject({ kcal: 2500, products: [{ name: BAR.name }] });
  });
});

describe("what was picked on the card", () => {
  const form = draftOf(plan({ dishes: [WRAP], days: WEEK.map((d, i) => day(d, i === 0 ? WRAP.name : SALAD)) })).draft.finish()!;
  it("is checked, and only the picked days and their recipes are saved", () => {
    let n = 0;
    const { op, card } = fromMenu(form, { off: [0, 6], swaps: { "1": 1 } }, () => `id${n++}`);
    if (op.kind !== "add_meals") throw new Error(op.kind);
    expect(new Set(op.entries.map((e) => e.date))).toEqual(new Set(WEEK.slice(1, 6)));
    const swapped = form.days[1].variants[1].meals.find((m) => m.meal === "di")!;
    expect(op.entries.find((e) => e.date === WEEK[1] && e.meal === "di")).toMatchObject({ recipeId: form.dishes[swapped.dish].id, qty: swapped.qty });
    const used = new Set(op.entries.map((e) => e.recipeId));
    expect(op.recipes.every((r) => used.has(r.id))).toBe(true);
    expect(card.rows).toEqual([["Jadłospis 24–28.11", "", "5 dni"]]);
    expect(fromMenu(form, { off: [], swaps: {} }).op).toMatchObject({ recipes: [{ name: WRAP.name }] });
  });
  it("refuses a day or a dinner that is not there, and nothing at all", () => {
    expect(readPicks(form, { off: [0], swaps: { "1": 1 } })).toEqual({ off: [0], swaps: { "1": 1 } });
    for (const bad of [null, {}, { off: [7], swaps: {} }, { off: [], swaps: { "1": 9 } }, { off: [], swaps: { x: 0 } }, { off: [0, 1, 2, 3, 4, 5, 6], swaps: {} }]) expect(readPicks(form, bad)).toBeNull();
    expect([menuTitle(["2026-11-30", "2026-12-06"]), menuTitle(["2026-11-30"])]).toEqual(["Jadłospis 30.11–6.12", "Jadłospis 30.11"]);
  });
});
