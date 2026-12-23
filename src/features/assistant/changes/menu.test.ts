import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(() => { throw new Error("redirect"); }) }));
vi.mock("next/server", () => ({ after: vi.fn() }));

import { saveFoodGoal } from "@/features/food/goal-actions";
import { loadFood } from "@/features/food/load-food";
import { buildMenu, type MealsInput } from "../simple/menu";
import { applyChange, applyMenu, declineChange, listChanges, redoChange, undoChange } from "./change-actions";
import { insertRow, loadConversationChanges, loadLastMenu, loadRow, type Db } from "./change-store";
import type { SourceKey } from "../sources";
import { storeMenu } from "./execute";
import type { MenuForm, MenuPicks } from "./menu";
import { seedFood } from "./test-food";
import { NOW, planDb, uid, USER } from "./test-plan";

let db: ReturnType<typeof planDb>;
const supabase = () => db.client as unknown as Db;
const WEEK = ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"];
const ALL_DAYS: MenuPicks = { off: [], swaps: {} };

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  db = planDb();
  seedFood(db);
  createClient.mockImplementation(async () => db.client);
});
afterEach(() => void vi.useRealTimers());

const entries = () => db.all("food_entries") as { id: string; date: string; meal: string; recipe_id: string; qty: number; status: string }[];
const liveRecipes = () => db.all("food_recipes").filter((r) => !r.deleted_at).map((r) => r.name);
const eat = (e: object) => Object.assign(e, { status: "eaten", eaten_at: NOW.toISOString(), snap_name: "x", snap_kcal: 500, snap_protein: 1, snap_fat: 1, snap_carbs: 1 });

async function formOf(input: MealsInput): Promise<MenuForm> {
  const built = buildMenu(input, await loadFood(supabase(), USER, { now: NOW }));
  if ("problems" in built) throw new Error(built.problems.join(" "));
  return built.form;
}
let cards = 0;
async function store(): Promise<{ id: string; form: MenuForm }> {
  const form = await formOf({
    dishes: [{ name: "Tortilla z kurczakiem", minutes: 15, items: [{ food: "pierś z kurczaka", grams: 150 }, { food: "ryż jaśminowy", grams: 60 }, { food: "oliwa", grams: 10 }] }],
    days: WEEK.map((date) => ({ date, meals: [{ meal: "br", dish: "Owsianka proteinowa z bananem", portions: 1 }, { meal: "lu", dish: "Kurczak teriyaki z ryżem", portions: 1 }, { meal: "sn", dish: "Skyr z owocami i granolą", portions: 1 }, { meal: "di", dish: "Tortilla z kurczakiem", portions: 1.5 }] })),
  });
  // Cards from before the simple agent have a second dinner to swap to
  const other = form.dishes.findIndex((d) => d.name === "Kurczak teriyaki z ryżem");
  for (const day of form.days) day.variants.push({ kcal: day.variants[0].kcal, meals: day.variants[0].meals.map((m) => (m.meal === "di" ? { ...m, dish: other, qty: 0.75 } : m)) });
  const { id } = await storeMenu(supabase(), USER, form, { id: uid(`menu${++cards}`), conversationId: "c1", messageId: "m1" });
  return { id, form };
}

describe("a meal plan", () => {
  it("is saved only after the click, only the picked days, with the picked dinner, and goes back as a whole", async () => {
    const before = liveRecipes();
    const { id, form } = await store();
    expect([entries(), liveRecipes()]).toEqual([[], before]);
    const [view] = await loadConversationChanges(supabase(), USER, "c1");
    expect(view).toMatchObject({ state: "open", canUndo: false, menu: { picks: null } });
    // Nothing that the browser does not need
    expect(JSON.stringify(view)).not.toContain(uid("p-kur"));
    const result = await applyMenu(id, { off: [6], swaps: { "0": 1 } });
    expect(result).toMatchObject({ ok: true, change: { state: "applied", canUndo: true, card: { rows: [["Jadłospis 23–28.11", "", "6 dni"]] }, menu: { picks: { off: [6], swaps: { "0": 1 } } } } });
    expect(new Set(entries().map((e) => e.date))).toEqual(new Set(WEEK.slice(0, 6)));
    const picked = form.days[0].variants[1].meals.find((m) => m.meal === "di")!;
    expect(entries().find((e) => e.date === WEEK[0] && e.meal === "di")).toMatchObject({ recipe_id: form.dishes[picked.dish].id, qty: picked.qty });
    expect(liveRecipes()).toEqual([...before, "Tortilla z kurczakiem"]);
    // What Food shows is what the card said
    const food = await loadFood(supabase(), USER, { now: NOW, week: 1 });
    expect(food.entries).toHaveLength(24);
    expect(await undoChange(id)).toMatchObject({ ok: true, change: { state: "undone" } });
    expect([entries(), liveRecipes()]).toEqual([[], before]);
  });

  it("can be added again after undoing, with other days, also from the list of the last changes", async () => {
    const { id } = await store();
    await applyMenu(id, ALL_DAYS);
    await undoChange(id);
    expect(await applyMenu(id, { off: [0, 1, 2, 3, 4, 5], swaps: {} })).toMatchObject({ ok: true });
    expect(new Set(entries().map((e) => e.date))).toEqual(new Set([WEEK[6]]));
    expect(db.all("food_recipes").filter((r) => r.name === "Tortilla z kurczakiem")).toHaveLength(1);
    await undoChange(id);
    expect(await redoChange(id)).toMatchObject({ ok: true });
    expect(entries()).toHaveLength(4);
    expect(await listChanges()).toMatchObject({ ok: true, changes: [{ id }] });
  });

  it("asks before undoing when something was eaten, and the eaten meal stays", async () => {
    const { id } = await store();
    await applyMenu(id, ALL_DAYS);
    const eaten = entries()[0].id;
    eat(entries()[0]);
    const asked = await undoChange(id);
    expect(asked).toMatchObject({ ok: false, conflict: expect.stringContaining("zjedzone zostaną") });
    expect(entries()).toHaveLength(28);
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: true, change: { state: "undone" } });
    expect(entries().map((e) => e.id)).toEqual([eaten]);
  });

  it("an edited new recipe is asked about, and a plan whose meals are gone by hand still gives its recipes back", async () => {
    const { id } = await store();
    await applyMenu(id, ALL_DAYS);
    const made = db.all("food_recipes").find((r) => r.name === "Tortilla z kurczakiem")!;
    Object.assign(made, { updated_at: "2026-11-17T16:00:00+00:00" });
    expect(await undoChange(id)).toMatchObject({ ok: false, conflict: expect.stringContaining("nowe przepisy") });
    db.tables.food_entries = [];
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: true, change: { state: "undone" } });
    expect(made.deleted_at).toBeTruthy();
  });

  it("saves a product that was not in the database, once, and uses the own one when it is there already", async () => {
    const plan = async () => {
      const form = await formOf({ products: [{ name: "Fikcyjny baton", kcal: 500, protein: 10, fat: 28, carbs: 50 }], dishes: [{ name: "Baton na przekąskę", items: [{ food: "Fikcyjny baton", grams: 50 }] }], days: [{ date: WEEK[0], meals: [{ meal: "sn", dish: "Baton na przekąskę", portions: 1 }] }] });
      return (await storeMenu(supabase(), USER, form, { id: uid(`menu${++cards}`), conversationId: "c1", messageId: "m1" })).id;
    };
    const [first, second] = [await plan(), await plan()];
    const bars = () => db.all("food_products").filter((p) => p.name === "Fikcyjny baton" && !p.deleted_at);
    expect(bars()).toEqual([]);
    expect(await applyMenu(first, ALL_DAYS)).toMatchObject({ ok: true });
    expect(bars()).toMatchObject([{ kcal: 500, protein: 10, fat: 28, carbs: 50 }]);
    const item = db.all("food_recipe_items").at(-1)!;
    expect(item).toMatchObject({ product_id: bars()[0].id, qty: 50 });
    expect(await undoChange(first)).toMatchObject({ ok: true });
    expect(await applyMenu(second, ALL_DAYS)).toMatchObject({ ok: true });
    expect(bars()).toHaveLength(1);
  });

  it("a card that has waited names the day that is over and the meal that is taken, and saves nothing", async () => {
    const { id } = await store();
    db.all("food_entries").push({ id: uid("own"), user_id: USER, date: WEEK[1], meal: "lu", position: 0, recipe_id: uid("kur"), product_id: null, qty: 1, measure_qty: null, status: "plan", eaten_at: null, snap_name: null, created_at: NOW.toISOString() });
    expect(await applyMenu(id, ALL_DAYS)).toMatchObject({ ok: false, message: expect.stringMatching(/wt\. 24\.11 obiad.*Odznacz/), change: { state: "open" } });
    vi.setSystemTime(new Date("2026-11-24T08:00:00Z"));
    expect(await applyMenu(id, { off: [1], swaps: {} })).toMatchObject({ ok: false, message: expect.stringContaining("pon. 23.11") });
    expect(entries()).toHaveLength(1);
    expect(await applyMenu(id, { off: [0, 1], swaps: {} })).toMatchObject({ ok: true });
    expect(entries()).toHaveLength(21);
  });

  it("saves nothing without the permission, with picks that do not fit, or when the database refuses", async () => {
    const { id } = await store();
    for (const picks of [null, { off: [9], swaps: {} }, { off: [], swaps: { "0": 8 } }]) expect(await applyMenu(id, picks as MenuPicks)).toMatchObject({ ok: false });
    db.failRpc((name) => (name === "save_meal_plan" ? "57014" : undefined));
    expect(await applyMenu(id, ALL_DAYS)).toMatchObject({ ok: false, change: { state: "failed", canUndo: false } });
    db.failRpc(null);
    db.tables.assistant_settings[0].change_modules = ["calendar"];
    expect(await applyMenu(id, ALL_DAYS)).toMatchObject({ ok: false, message: expect.stringContaining("Ustawieniach") });
    expect(entries()).toEqual([]);
    db.tables.assistant_settings[0].change_modules = ["food"];
    expect(await applyMenu(id, ALL_DAYS)).toMatchObject({ ok: true });
  });

  it("two clicks save it once, and not now can be taken back", async () => {
    const { id } = await store();
    await declineChange(id);
    await Promise.all([applyMenu(id, ALL_DAYS), applyMenu(id, ALL_DAYS)]);
    expect(entries()).toHaveLength(28);
  });

  it("the last plan of the conversation is there for the next question, and fits the limit of the database", async () => {
    const { id, form } = await store();
    const last = (allowed: SourceKey[], conversation = "c1") => loadLastMenu(supabase(), USER, conversation, allowed);
    db.all("assistant_messages").push({ id: "m1", user_id: USER, sources: ["food", "habits"] });
    expect(await last(["food", "habits"])).toMatchObject({ form, sources: ["food", "habits"] });
    // Its names can come from the other module
    expect(await last(["food"])).toBeNull();
    expect(await last(["food", "habits"], "c2")).toBeNull();
    const row = (await loadRow(supabase(), USER, id))!;
    for (const value of [row.card, row.ops]) expect(Buffer.byteLength(JSON.stringify(value, null, 1))).toBeLessThan(20_000);
  });
});

// From before the simple agent: today the goal is an action of the app
describe("a stored card of a new calorie goal", () => {
  const goals = () => db.all("food_goals").map((g) => [g.valid_from, g.base_kcal]);
  const propose = async (next = 2650) =>
    (await insertRow(supabase(), USER, { id: uid(`goal${++cards}`), kind: "proposal", conversation_id: "c1", message_id: "m1", ops: [{ kind: "set_food_goal", name: "Zapotrzebowanie", before: 2400, after: next }], card: { type: "change", modules: ["food"], title: "Cel kalorii zmieniony", openTitle: "Nowy cel kalorii", rows: [["Zapotrzebowanie bez treningów", "2400 kcal", `${next} kcal`]], link: { href: "/odzywianie", label: "Pokaż w Odżywianiu" }, text: "" } })).id;

  it("holds from today after the click, and undoing gives back exactly what was there", async () => {
    const id = await propose();
    expect(goals()).toEqual([["2026-11-01", 2400]]);
    expect(await applyChange(id)).toMatchObject({ ok: true, change: { state: "applied", card: { title: "Cel kalorii zmieniony" } } });
    expect(goals()).toEqual([["2026-11-01", 2400], ["2026-11-17", 2650]]);
    expect(await undoChange(id)).toMatchObject({ ok: true });
    expect(goals()).toEqual([["2026-11-01", 2400]]);
  });

  it("does not change past days of an account that has never saved a goal", async () => {
    db.tables.food_goals = [];
    expect(await applyChange(await propose())).toMatchObject({ ok: true });
    expect(goals()).toEqual([["2000-01-01", 2400], ["2026-11-17", 2650]]);
  });

  it("is refused when the goal has changed meanwhile, and asks before undoing a later change", async () => {
    const id = await propose();
    await saveFoodGoal({ baseKcal: 2500, goal: "keep", own: false, proteinG: 0, fatG: 0 });
    expect(await applyChange(id)).toMatchObject({ ok: false, message: expect.stringContaining("inny niż na karcie") });
    await saveFoodGoal({ baseKcal: 2400, goal: "keep", own: false, proteinG: 0, fatG: 0 });
    expect(await applyChange(id)).toMatchObject({ ok: true });
    await saveFoodGoal({ baseKcal: 2700, goal: "keep", own: false, proteinG: 0, fatG: 0 });
    expect(await undoChange(id)).toMatchObject({ ok: false, conflict: expect.stringContaining("cel kalorii") });
    // Another day: from then on the old value holds again
    vi.setSystemTime(new Date("2026-11-20T08:00:00Z"));
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: true });
    expect(goals().at(-1)).toEqual(["2026-11-20", 2400]);
  });
});
