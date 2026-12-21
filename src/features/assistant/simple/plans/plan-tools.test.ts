import { describe, expect, it, vi } from "vitest";

import { foodData } from "@/features/food/test-data";
import { sportData } from "@/features/sport/sport-test-data";
import { calendar, plan } from "../../changes/test-data";
import type { ChangeModule } from "../../sources";
import { simpleTools, type MadeChange, type SimpleDeps } from "../tools";
import { datesFrom } from "./plan-limit";
import { questionSchema } from "./question";
import type { TrainingInput } from "./training";
import type { WeekInput } from "./week";

const CARD = "Karta czeka.";
const LIMIT = "Limit wykorzystany.";
const ALL: ChangeModule[] = ["calendar", "sport", "habits", "projects", "food"];

function setup(o: Partial<SimpleDeps> = {}) {
  const made: MadeChange[] = [];
  const deps: SimpleDeps = {
    read: async () => ["fakty"],
    targets: async () => plan(calendar({ blocks: [], sport: [] })),
    food: async () => foodData({ entries: [], trainings: {} }),
    sport: async () => sportData({ items: [] }),
    changeModules: ALL,
    env: async () => null,
    planRefusal: vi.fn(async () => null),
    ask: vi.fn(() => true),
    apply: async (change) => {
      made.push(change);
      return CARD;
    },
    ...o,
  };
  const tools = simpleTools(deps);
  const run = (name: keyof typeof tools, input: unknown) => (tools[name].execute as (input: unknown, options: object) => Promise<string>)(input, {});
  return { deps, made, run };
}

const WEEK: WeekInput = { from: "2026-11-18", days: 3, blocks: [{ date: "2026-11-18", start: "12:00", minutes: 60, title: "Makieta", reason: "termin" }] };
const FROM = "2026-11-23";
const runs = (o: Partial<TrainingInput> = {}): TrainingInput => ({
  sport: "run",
  from: FROM,
  pain: "none",
  weeks: [0, 1, 2, 3].map((n) => ({ workouts: [{ date: datesFrom(FROM, 28)[7 * n + 1], start: "16:00", km: n === 3 ? 2 : 3 }] })),
  ...o,
});
const gym = (template: string) => runs({ sport: "gym", weeks: [0, 1, 2, 3].map((n) => ({ workouts: [{ date: datesFrom(FROM, 28)[7 * n + 1], start: "16:00", template }] })) });

describe("plan_week", () => {
  it("puts a good week on a card that waits for a click", async () => {
    const { made, run, deps } = setup();
    const said = await run("plan_week", WEEK);
    expect(said.startsWith(`${CARD}\n`)).toBe(true);
    expect(made).toMatchObject([{ needsClick: true, plan: { kind: "week", items: [{ name: "Makieta" }] }, ops: [{ kind: "add_block" }], card: { title: "Plan dodany" } }]);
    expect(deps.planRefusal).toHaveBeenCalledWith({ kind: "week", dates: ["2026-11-18", "2026-11-19", "2026-11-20"] });
  });

  it("tells the model what is wrong and makes no card", async () => {
    const { made, run } = setup();
    expect(await run("plan_week", { ...WEEK, blocks: [{ ...WEEK.blocks[0], date: "2026-11-25" }] })).toMatch(/^Planu jeszcze nie ma\.\n„Makieta”.*poza dniami planu/);
    expect(made).toEqual([]);
  });

  it("sends back a plan that does not fit into its row", async () => {
    const { made, run } = setup();
    const blocks = Array.from({ length: 14 }, (_, i) => ({ ...WEEK.blocks[0], start: `${6 + Math.floor(i / 2)}:${i % 2 === 0 ? "00" : "30"}`, minutes: 30, title: `Blok ${i}`, reason: "x".repeat(2000) }));
    expect(await run("plan_week", { ...WEEK, blocks })).toContain("Podziel go albo skróć");
    expect(made).toEqual([]);
  });

  it("takes the number of a project only after it was read", async () => {
    const { made, run } = setup();
    const input = { ...WEEK, blocks: [{ ...WEEK.blocks[0], project: "Q1" }] };
    expect(await run("plan_week", input)).toContain("przeczytaj");
    expect(made).toEqual([]);
    await run("read", { module: "projects" });
    await run("plan_week", input);
    expect(made).toMatchObject([{ ops: [{ projectId: "fanaberia" }] }]);
  });

  it("needs the changes in the calendar and a plan left in the month", async () => {
    const off = setup({ changeModules: ["sport"] });
    expect(await off.run("plan_week", WEEK)).toMatch(/Kalendarz.*wyłączone w Ustawieniach/);
    const over = setup({ planRefusal: async () => LIMIT });
    expect(await over.run("plan_week", WEEK)).toBe(LIMIT);
    expect([...off.made, ...over.made]).toEqual([]);
  });
});

describe("plan_training", () => {
  it("puts four weeks on a card", async () => {
    const { made, run, deps } = setup();
    expect(await run("plan_training", runs())).toContain("Tydzień 4");
    expect(made).toMatchObject([{ needsClick: true, plan: { kind: "training", sport: "run" }, ops: { length: 4 }, card: { modules: ["sport"] } }]);
    expect(deps.planRefusal).toHaveBeenCalledWith({ kind: "training", dates: datesFrom(FROM, 28) });
  });

  it.each(["some", "unknown"] as const)("makes no plan when the pain is %s, also when the limit is used up", async (pain) => {
    const { made, run } = setup({ planRefusal: async () => LIMIT });
    expect(await run("plan_training", runs({ pain }))).toMatch(pain === "some" ? /lekarza/ : /zapytaj/);
    expect(made).toEqual([]);
  });

  it("does not send the model to read or make templates when there are none", async () => {
    const { made, run } = setup({ sport: async () => sportData({ items: [], templates: [] }) });
    expect(await run("plan_training", gym("G1"))).toMatch(/nie ma żadnego szablonu.*Nie twórz/);
    expect(made).toEqual([]);
  });

  it("says that Sport is off, never that there are no templates", async () => {
    for (const o of [{ changeModules: ["calendar"] as ChangeModule[] }, { sport: async () => null }]) {
      const { made, run } = setup(o);
      const said = await run("plan_training", gym("G1"));
      expect(said).toMatch(/Sport.*wyłączone w Ustawieniach/);
      expect(said).not.toContain("szablon");
      expect(made).toEqual([]);
    }
  });

  it("takes the number of a template only after it was read, and stops at the limit", async () => {
    const { made, run } = setup();
    expect(await run("plan_training", gym("G1"))).toContain("przeczytaj");
    const over = setup({ planRefusal: async () => LIMIT });
    expect(await over.run("plan_training", runs())).toBe(LIMIT);
    expect([...made, ...over.made]).toEqual([]);
  });
});

describe("ask", () => {
  const QUESTION = { title: "Co ma pierwszeństwo?", options: ["Fanaberia", "Po równo"] };
  it("does not take the same answer twice", () => {
    expect(questionSchema.safeParse(QUESTION).success).toBe(true);
    expect(questionSchema.safeParse({ ...QUESTION, options: ["Po równo", " po Równo "] }).success).toBe(false);
  });

  it("leaves the question under the answer, but not when there is a change", async () => {
    const { deps, run } = setup();
    expect(await run("ask", QUESTION)).toContain("Pytanie jest pod odpowiedzią");
    expect(deps.ask).toHaveBeenCalledWith(QUESTION);
    expect(await setup({ ask: () => false }).run("ask", QUESTION)).toContain("Pytania nie ma");
  });
});

describe("plan_meals", () => {
  // 30 new dishes, the most that the model may give
  const sevenDays = (items: number) => {
    const names = Array.from({ length: 30 }, (_, i) => `Nowa potrawa numer ${i}`);
    const days = datesFrom("2026-11-18", 7).map((date, d) => ({ date, meals: ["br", "lu", "sn", "di"].map((meal, m) => ({ meal, dish: names[(5 * d + m) % 30], portions: 1 })), swap: { dish: names[(5 * d + 4) % 30], portions: 1 } }));
    const products = Array.from({ length: 20 }, (_, i) => ({ name: `Produkt ${i}`, kcal: 100, protein: 5, fat: 5, carbs: 5 }));
    return { products, dishes: names.map((name) => ({ name, items: products.slice(0, items).map((p) => ({ food: p.name, grams: 50 })) })), days };
  };
  it("sends back a menu that does not fit into its row", async () => {
    const { made, run } = setup();
    expect(await run("plan_meals", sevenDays(20))).toContain("Podziel go albo skróć");
    expect(made).toEqual([]);
    expect(await run("plan_meals", sevenDays(3))).toContain(CARD);
    expect(made).toHaveLength(1);
  });

  it("is refused at the limit", async () => {
    const { made, run, deps } = setup({ planRefusal: vi.fn(async () => LIMIT) });
    const days = datesFrom("2026-11-18", 3).map((date) => ({ date, meals: [{ meal: "br", dish: "Owsianka proteinowa z bananem", portions: 1 }] }));
    expect(await run("plan_meals", { dishes: [], days })).toBe(LIMIT);
    expect(deps.planRefusal).toHaveBeenCalledWith({ kind: "meals", dates: days.map((d) => d.date) });
    expect(made).toEqual([]);
  });
});
