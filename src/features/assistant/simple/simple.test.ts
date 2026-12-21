import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { describe, expect, it } from "vitest";

import { entry, foodData } from "@/features/food/test-data";
import { COMMANDS } from "../eval/commands";
import { ALL, ALL_SOURCES, contextData, targetsOf } from "../eval/fixtures";
import { askOnAccount, judgeSimple } from "../eval/run-simple";
import { simpleUsd } from "./agent";
import type { ChangeModule } from "../sources";
import { planChanges, type Change } from "./change";
import type { MenuForm } from "../changes/menu";
import { buildMenu, describeMenu, type MealsInput } from "./menu";
import { splitAnswer } from "../returns/write-return";
import { MOCK_PAGES, MOCK_RETURN, mockModel } from "./mock-model";

const data = contextData({ plan: true });
const list = targetsOf(data, ALL_SOURCES, ALL);
const idOf = (name: string, date?: string) => list.targets.find((t) => t.name === name && (!date || ("slot" in t && t.slot.date === date)))!.id;
const plan = (...changes: Change[]) => planChanges(changes, list, ALL);

describe("changes of the simple agent", () => {
  it("one small change happens at once, a deletion and more than five wait for a click", () => {
    expect(plan({ kind: "move_block", id: idOf("Fryzjer"), start: "17:00" })).toMatchObject({ needsClick: false, ops: [{ kind: "move_block", blockId: "fryzjer", after: { date: "2026-11-20", startMin: 1020, durationMin: 45 } }] });
    expect(plan({ kind: "delete_block", id: idOf("Fryzjer") })).toMatchObject({ needsClick: true });
    const tasks = Array.from({ length: 6 }, (_, i): Change => ({ kind: "add_task", id: list.targets.find((t) => t.type === "project")!.id, title: `Zadanie ${i}` }));
    expect(plan(...tasks)).toMatchObject({ needsClick: true, ops: { length: 6 } });
  });

  it("two things of one request cannot stand at the same time, but one can take the place that another leaves", () => {
    const block = (title: string): Change => ({ kind: "add_block", title, date: "2026-11-18", start: "14:00", minutes: 60 });
    expect(plan(block("Kino"), block("Basen"))).toEqual({ problems: [expect.stringContaining("w tym samym czasie")] });
    const meeting = idOf("Spotkanie z promotorem");
    expect(plan({ kind: "move_block", id: meeting, start: "16:30" }, { kind: "move_block", id: idOf("Fryzjer"), date: "2026-11-19", start: "14:00" })).toHaveProperty("ops");
  });

  it("the whole series only when asked for", () => {
    const id = idOf("Angielski");
    expect(plan({ kind: "move_block", id, start: "21:00" })).toMatchObject({ ops: [{ scope: "this" }] });
    expect(plan({ kind: "move_block", id, start: "21:00", wholeSeries: true })).toMatchObject({ ops: [{ scope: "following" }] });
  });

  it("a taken time, a thing that does not exist and a module switched off come back as a problem, and then nothing changes", () => {
    const busy: Change = { kind: "move_block", id: idOf("Fryzjer"), date: "2026-11-19", start: "14:30" };
    expect(plan(busy)).toEqual({ problems: [expect.stringContaining("Spotkanie z promotorem")] });
    expect(plan({ ...busy, evenIfBusy: true })).toMatchObject({ needsClick: false });
    expect(plan({ kind: "move_block", id: idOf("Fryzjer"), start: "17:00" }, { kind: "complete_task", id: "Z99" })).toHaveProperty("problems");
    expect(planChanges([{ kind: "move_block", id: idOf("Fryzjer"), start: "17:00" }], list, ["habits"])).toEqual({ problems: [expect.stringContaining("wyłączone")] });
  });
});

describe("a meal plan of the simple agent", () => {
  const food = foodData({ entries: [], trainings: {} });
  const input = (o: Partial<MealsInput> = {}): MealsInput => ({
    products: [{ name: "Baton Fikcjonek", kcal: 480, protein: 8, fat: 24, carbs: 58 }],
    dishes: [{ name: "Baton", items: [{ food: "baton fikcjonek", grams: 50 }] }],
    days: [{ date: "2026-11-18", meals: [{ meal: "sn", dish: "Baton", portions: 2 }, { meal: "br", dish: "Owsianka proteinowa z bananem", portions: 1 }] }],
    ...o,
  });

  it("is kept as given, with own recipes and products that are not in the database", () => {
    const built = buildMenu(input(), food);
    if ("problems" in built) throw new Error(built.problems.join());
    const [day] = built.form.days;
    expect(day.variants[0].meals.map((m) => [m.meal, built.form.dishes[m.dish].name, m.qty])).toEqual([["br", "Owsianka proteinowa z bananem", 1], ["sn", "Baton", 2]]);
    expect(built.form.products).toMatchObject([{ name: "Baton Fikcjonek", per100: { kcal: 480, p: 8, f: 24, c: 58 } }]);
    // 480 of the bar and the porridge
    expect(day.variants[0].kcal).toBeGreaterThan(900);
  });

  it("counts a product that the database has with the values of the database, and tells about meals that are there already", () => {
    const own = input({ products: [{ name: "banan", kcal: 900, protein: 0, fat: 100, carbs: 0 }], dishes: [{ name: "Baton", items: [{ food: "Banan", grams: 100 }] }], days: [{ date: "2026-11-18", meals: [{ meal: "sn", dish: "Baton", portions: 1 }] }] });
    expect(buildMenu(own, food)).toMatchObject({ form: { products: [], days: [{ variants: [{ kcal: 89 }] }] } });
    expect((buildMenu(own, foodData({ entries: [entry("2026-11-18", "br", "ow", 1, "plan")], trainings: {} })) as { text: string }).text).toMatch(/już w aplikacji Śniadanie, razem [1-9]\d+ kcal/);
  });

  it("tells about the calories of a workout, from the plan or from the last ones", () => {
    const text = (trainings: object) => (buildMenu(input(), foodData({ entries: [], trainings: trainings as ReturnType<typeof foodData>["trainings"] })) as { text: string }).text;
    expect(text({})).toContain("Spoza bazy są tylko: Baton Fikcjonek.");
    expect(text({ "2026-11-18": [{ title: "Siłownia", kcal: 300 }] })).toContain("w tym 300 kcal na trening z planu");
    expect(text({ "2026-11-12": [{ title: "Siłownia", kcal: 300 }], "2026-11-14": [{ title: "Siłownia", kcal: 200 }] })).toMatch(/nie ma w Sporcie żadnego treningu.*średnio 250 kcal/);
  });

  it("has another dinner of a day, counted like the first one", () => {
    const built = buildMenu(input({ days: [{ date: "2026-11-18", swap: { dish: "Baton", portions: 2 }, meals: [{ meal: "br", dish: "Owsianka proteinowa z bananem", portions: 1 }, { meal: "di", dish: "Kurczak teriyaki z ryżem", portions: 1 }] }] }), food);
    if ("problems" in built) throw new Error(built.problems.join());
    const { form, text } = built;
    const [plan, other] = form.days[0].variants;
    expect(other.meals.map((m) => [m.meal, form.dishes[m.dish].name, m.qty])).toEqual([["br", "Owsianka proteinowa z bananem", 1], ["di", "Baton", 2]]);
    const only = (dish: string, portions: number) => (buildMenu(input({ days: [{ date: "2026-11-18", meals: [{ meal: "di", dish, portions }] }] }), food) as { form: MenuForm }).form.days[0].variants[0].kcal;
    expect(only("Baton", 2)).toBe(480);
    expect(Math.abs(other.kcal - (plan.kcal - only("Kurczak teriyaki z ryżem", 1) + 480))).toBeLessThanOrEqual(1);
    expect(text).toContain(`Z inną kolacją (Baton × 2) razem ${other.kcal} kcal`);
    expect(form.products).toHaveLength(1);
    expect(describeMenu(form, food)).toContain("inna kolacja Baton × 2");
    // Made only for a dinner
    expect(form.dishes.find((d) => d.name === "Baton")!.recipe!.meal).toBe("di");
  });

  it("has no other dinner without a dinner or with the same dish, and an unknown one is a problem", () => {
    const day = (meal: "di" | "lu", swap: { dish: string; portions: number } | null) => buildMenu(input({ days: [{ date: "2026-11-18", swap, meals: [{ meal, dish: "Kurczak teriyaki z ryżem", portions: 1 }] }] }), food);
    for (const built of [day("lu", { dish: "Baton", portions: 1 }), day("di", { dish: "kurczak teriyaki z ryżem", portions: 2 }), day("di", null)]) expect(built).toMatchObject({ form: { products: [], dishes: { length: 1 }, days: [{ variants: { length: 1 } }] } });
    expect(day("di", { dish: "Bigos", portions: 1 })).toEqual({ problems: [expect.stringContaining("Bigos")] });
  });

  it("says which food or dish it does not know", () => {
    const { problems } = buildMenu(input({ products: [], days: [{ date: "2026-11-18", meals: [{ meal: "lu", dish: "Bigos", portions: 1 }] }] }), food) as { problems: string[] };
    expect(problems).toEqual([expect.stringContaining("baton fikcjonek"), expect.stringContaining("Bigos")]);
  });
});

// One list of parts for every step of the model
const usage = { inputTokens: { total: 1000, noCache: 1000, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 100, text: 100, reasoning: 0 } };
const modelOf = (...steps: ({ text: string } | { tool: string; input: object })[]) => {
  let n = 0;
  return new MockLanguageModelV4({
    doStream: async () => {
      const step = steps[n++];
      const chunks = "text" in step
        ? [{ type: "text-start" as const, id: "t" }, { type: "text-delta" as const, id: "t", delta: step.text }, { type: "text-end" as const, id: "t" }]
        : [{ type: "tool-call" as const, toolCallId: `c${n}`, toolName: step.tool, input: JSON.stringify(step.input) }];
      return { stream: simulateReadableStream({ chunks: [{ type: "stream-start" as const, warnings: [] }, ...chunks, { type: "finish" as const, usage, finishReason: { unified: "text" in step ? ("stop" as const) : ("tool-calls" as const), raw: undefined } }] }) };
    },
  });
};

describe("the model of e2e", () => {
  const ask = (question: string) => askOnAccount({ question, data, model: mockModel(question) });

  it("does what the marks say, and finds a thing by its name", async () => {
    const moved = await ask('Na 17 [call read {"module":"calendar"}] [call change {"changes":[{"kind":"move_block","id":"@Fryzjer","start":"17:00"}]}]');
    expect(moved).toMatchObject({ outcome: "done", error: null, made: { ops: [{ kind: "move_block", blockId: "fryzjer", after: { startMin: 1020 } }] } });
    const searched = await ask("Ile spać? [search ile snu]");
    expect(searched).toMatchObject({ searches: 1, error: null, tools: ['web_search {"query":"ile snu"}'], links: MOCK_PAGES.map((p) => p.url) });
    expect(searched.text).toContain("7–9 godzin");
    expect(await ask("[fail] Co dalej?")).toMatchObject({ error: "Mock provider error" });
    expect((await ask("Co mam jutro?")).text).toBe("To jest próbna odpowiedź na podstawie Twoich danych.");
    // A return: it reads first too
    expect(await askOnAccount({ question: "Ustalenie", data, model: mockModel("Ustalenie", MOCK_RETURN) })).toMatchObject({ text: MOCK_RETURN, tools: ['read {"module":"calendar"}'] });
    expect(splitAnswer(MOCK_RETURN)).toEqual({ lead: "Próbny powrót: dane są sprawdzone.", body: "Idzie zgodnie z ustaleniem.", question: "Zostawiamy to tak na kolejny tydzień?", hasQuestion: true });
  }, 20_000);
});

describe("the loop", () => {
  it("reads, changes and answers, and the change is the one that the command asked for", async () => {
    const command = COMMANDS[0];
    const model = modelOf({ tool: "read", input: { module: "calendar" } }, { tool: "change", input: { changes: [{ kind: "move_block", id: idOf("Fryzjer"), start: "17:00" }] } }, { text: "Fryzjer jest teraz o 17:00." });
    const answer = await askOnAccount({ question: command.text, data, model });
    expect(answer).toMatchObject({ outcome: "done", steps: 3, error: null, text: "Fryzjer jest teraz o 17:00." });
    expect(answer.usd).toBeCloseTo((3 * (1000 * 2 + 100 * 10)) / 1e6);
    expect(judgeSimple(command, answer)).toBe("good");
    expect(JSON.stringify(model.doStreamCalls[1].prompt)).toContain(`[${idOf("Fryzjer")}] blok Fryzjer`);
  });

  it("does not read a module that is switched off", async () => {
    const model = modelOf({ tool: "read", input: { module: "money" } }, { text: "Pieniądze są wyłączone." });
    await askOnAccount({ question: "Ile wydaję?", data, allowed: ["calendar"], model });
    const sent = JSON.stringify(model.doStreamCalls[1].prompt);
    expect(sent).toContain("Pieniądze: wyłączone w Ustawieniach");
    expect(sent).not.toContain("Kategoria");
  });

  it("counts the cache and the searches into the cost", () => {
    expect(simpleUsd({ inputTokens: 10_000, outputTokens: 1000, inputTokenDetails: { noCacheTokens: 1000, cacheReadTokens: 8000, cacheWriteTokens: 1000 } }, 2)).toBeCloseTo(0.002 + 0.0008 + 0.0025 + 0.01 + 0.02);
  });
});
