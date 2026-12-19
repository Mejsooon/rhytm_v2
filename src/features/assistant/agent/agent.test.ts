import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it, vi } from "vitest";

import { agentAccount } from "../eval/agent-account";
import { AGENT_QUESTIONS } from "../eval/agent-questions";
import { accountCard, readModule } from "./account";
import { breaks, checkMealPlan, countFoods, findFood, foodList, planCheckText } from "./nutrition";
import { runAgent } from "./run-agent";
import { checkQuery, privateNames } from "./search";
import { pagesLine, stepLine } from "./steps";

const account = agentAccount();
const foods = foodList(account.food!);

describe("reading", () => {
  it("gives a summary without filters and single rows with days or a name", () => {
    expect(readModule(account, { module: "food" })).toContain("Cel w aplikacji: utrzymanie, 2400 kcal");
    expect(readModule(account, { module: "sport", name: "wyciskanie" })).toContain("72,5 kg × 5");
    expect(readModule(account, { module: "sleep", from: "2026-11-16", to: "2026-11-16" })).toContain("5 h");
    expect(readModule(account, { module: "food", name: "owsianka" })).toContain("Płatki owsiane 58 g");
    expect(readModule(account, { module: "calendar", from: "2026-11-21", to: "2026-11-21" })).toContain("9:00–10:12 trening „Długi bieg”: zaplanowane");
    expect(readModule(account, { module: "sport" })).toContain("sob. 28.11");
    expect(readModule(account, { module: "calendar", from: "2026-11-20", to: "2026-11-20" })).toContain("Spotkanie w banku");
  });

  it("says what is switched off, empty, wrong or cut", () => {
    expect(readModule({ ...account, money: undefined }, { module: "money" })).toContain("wyłączone w Ustawieniach");
    expect(accountCard({ ...account, money: undefined })).toContain("Wyłączone w Ustawieniach: Pieniądze");
    expect(readModule(account, { module: "sport", name: "pływanie" })).toContain("Nic nie pasuje");
    expect(readModule(account, { module: "sport", from: "wczoraj" })).toContain("Zła data");
    const long = readModule(account, { module: "calendar", from: "2026-01-01", to: "2026-12-31" });
    expect(long).toContain("Okres skrócony");
    const cut = readModule(account, { module: "calendar", from: "2026-11-01", to: "2026-11-30" });
    expect(cut.length).toBeLessThan(6500);
    expect(readModule(account, { module: "learn", name: "kurs" })).toContain("krótszy okres albo nazwę");
  });

  it("keeps private notes out", () => {
    const all = (["calendar", "sport"] as const).map((module) => readModule(account, { module, from: "2026-11-01", to: "2026-11-30" })).join("\n");
    expect(all).not.toMatch(/TAJNA|nogi dobrze/);
  });
});

describe("the query for the web", () => {
  const check = (query: string, question = "") => checkQuery(query, { names: privateNames(account), data: "Waga: 72 kg. Cel 2400 kcal. Długi bieg 12 km.", question });

  it("lets a topic out", () => {
    expect(check("ile białka g/kg przy redukcji badania")).toBeNull();
    expect(check("egzamin CCNA 200-301 zakres")).toBeNull();
    expect(check("plan biegowy 15 km tydzień po tygodniu", "Chcę przebiec 15 km")).toBeNull();
    expect(check("pogoda Lizbona luty")).toBeNull();
  });

  it("stops names, numbers of this person, addresses and long texts", () => {
    expect(check("jak promować LeetRepeat")).toContain("nazwa");
    expect(check("Strona Fanaberia opinie")).toContain("nazwa");
    expect(check("ile białka przy wadze 72 kg")).toContain("72 kg");
    expect(check("dieta 80 kg", "Ważę 80 kg")).toContain("80 kg");
    expect(check("dieta 2400 kcal")).toContain("2400 kcal");
    expect(check("długi bieg 12 km")).toContain("12 km");
    expect(check("co to jest https://example.org")).toContain("adres");
    expect(check("a b c d e f g h i j k l m")).toContain("12 słów");
  });

  it("stops the name of a person from a block", () => {
    const names = privateNames({ calendar: { ...account.calendar!, blocks: [{ ...account.calendar!.blocks[0], title: "Kawa z Kasią" }] } });
    expect(checkQuery("prezent dla Kasią", { names, data: "", question: "" })).toContain("nazwa");
  });
});

describe("nutrition", () => {
  it("finds own products first, raw before cooked, and never guesses", () => {
    expect(findFood("ryż jaśminowy suchy", foods)?.food.name).toBe("Ryż jaśminowy");
    expect(findFood("pierś kurczaka", foods)?.food.name).toBe("Pierś z kurczaka");
    expect(findFood("tortilla pełnoziarnista", foods)).toMatchObject({ isExact: true });
    expect(findFood("brokuł", foods)?.food.name).toBe("Brokuł");
    expect(findFood("pierś z kurczaka surowa", foods)?.food.name).toBe("Pierś z kurczaka");
    expect(findFood("twaróg", foods)?.food.name).toContain("Twaróg");
    expect(findFood("smoczy owoc z Marsa", foods)).toBeNull();
  });

  it("sums the list and names what is unknown", () => {
    const { total, unknown } = countFoods([{ food: "Pierś z kurczaka", grams: 200 }, { food: "Ryż jaśminowy", grams: 100 }, { food: "ektoplazma", grams: 50 }], foods);
    expect(total.kcal).toBeCloseTo(572);
    expect(total.p).toBeCloseTo(53);
    expect(unknown.map((u) => u.food)).toEqual(["ektoplazma"]);
  });

  it("finds an exclusion also inside a recipe", () => {
    const food = (name: string) => findFood(name, foods)!.food;
    expect(breaks("ryby", food("Makaron z tuńczykiem i pomidorami"))).toBeTruthy();
    expect(breaks("orzechy", food("Shake potreningowy"))).toBe("Masło orzechowe");
    expect(breaks("orzechy", food("Owsianka proteinowa z bananem"))).toBeNull();
    expect(breaks("ryby", food("Ryż do sushi"))).toBeNull();
    expect(breaks("laktoza", food("Skyr naturalny"))).toBeTruthy();
    expect(breaks("laktoza", food("Jajko"))).toBeNull();
    expect(breaks("awokado", food("Jajecznica na maśle z awokado"))).toBe("Jajecznica na maśle z awokado");
  });

  it("checks a day against the goal of the conversation with the workout of that day", () => {
    const meals = [{ name: "Obiad", items: [{ food: "Pierś z kurczaka", grams: 200 }, { food: "Makaron z tuńczykiem i pomidorami", grams: 300 }] }];
    const check = checkMealPlan([{ date: "2026-11-18", meals }, { date: "2026-11-21", meals }], { food: account.food!, goal: "cut", exclude: ["ryby"] });
    expect(check.days.map((d) => d.target?.kcal)).toEqual([2040, 2040 + 864]);
    expect(check.days[0].target?.p).toBe(160);
    expect(check.isGood).toBe(false);
    const text = planCheckText(check);
    expect(text).toContain("łamie wykluczenie „ryby”");
    expect(text).toContain("za niskie");
  });
});

describe("fitting the portions", () => {
  it("meets the kcal and the protein without changing what is eaten", () => {
    const meals = [
      { name: "Śniadanie", items: [{ food: "płatki owsiane", grams: 60 }, { food: "mleko 2%", grams: 250 }, { food: "banan", grams: 120 }] },
      { name: "Obiad", items: [{ food: "pierś z kurczaka", grams: 150 }, { food: "ryż jaśminowy", grams: 80 }, { food: "oliwa", grams: 10 }] },
      { name: "Kolacja", items: [{ food: "tortilla pszenna", grams: 90 }, { food: "pierś z kurczaka", grams: 150 }, { food: "skyr naturalny", grams: 150 }] },
    ];
    const { days, isGood } = checkMealPlan([{ date: "2026-11-18", meals }], { food: account.food!, goal: "cut", exclude: [] });
    expect(isGood).toBe(true);
    expect(Math.abs(days[0].total.kcal - 2040)).toBeLessThan(143);
    expect(days[0].meals.map((m) => m.items.map((i) => i.food))).toEqual(meals.map((m) => m.items.map((i) => i.food)));
    expect(days[0].meals[1].items[2].grams).toBe(10);
  });

  it("leaves what is already eaten", () => {
    const meals = [{ name: "Śniadanie", isEaten: true, items: [{ food: "Owsianka proteinowa z bananem", grams: 433 }] }, { name: "Kolacja", items: [{ food: "pierś z kurczaka", grams: 200 }, { food: "ryż jaśminowy", grams: 200 }] }];
    const { days } = checkMealPlan([{ date: "2026-11-18", meals }], { food: account.food!, goal: "cut", exclude: [] });
    expect(days[0].meals[0]).toEqual(meals[0]);
    expect(Math.abs(days[0].total.kcal - 2040)).toBeLessThan(143);
  });

  it("gives up on a day that needs other food", () => {
    const { isGood } = checkMealPlan([{ date: "2026-11-18", meals: [{ name: "Obiad", items: [{ food: "brokuł", grams: 200 }] }] }], { food: account.food!, goal: "cut", exclude: [] });
    expect(isGood).toBe(false);
  });
});

describe("the progress lines", () => {
  it("say what really happens", () => {
    expect(stepLine("read_data", { module: "food" })).toBe("Sprawdzam Twoje jedzenie i cel kalorii");
    expect(stepLine("read_data", { module: "sport", from: "2026-11-01", to: "2026-11-17" })).toBe("Sprawdzam Twoje treningi (01.11–17.11)");
    expect(stepLine("search_web", { query: "ile białka przy redukcji" })).toBe("Szukam: ile białka przy redukcji");
    expect(stepLine("check_meal_plan", { days: [1, 2, 3, 4, 5, 6, 7] })).toBe("Liczę kalorie: 7 dni");
    expect(pagesLine(3)).toBe("Czytam 3 strony");
  });
});

describe("the loop", () => {
  const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } };
  type Chunks = Awaited<ReturnType<MockLanguageModelV4["doStream"]>>["stream"] extends ReadableStream<infer Part> ? Part[] : never;
  const call = (toolName: string, input: object): Chunks => [{ type: "tool-call" as const, toolCallId: crypto.randomUUID(), toolName, input: JSON.stringify(input) }, { type: "finish" as const, usage, finishReason: { unified: "tool-calls" as const, raw: undefined } }];
  const say = (delta: string): Chunks => [{ type: "text-start" as const, id: "1" }, { type: "text-delta" as const, id: "1", delta }, { type: "text-end" as const, id: "1" }, { type: "finish" as const, usage, finishReason: { unified: "stop" as const, raw: undefined } }];
  const modelOf = (steps: Chunks[]) => {
    let n = 0;
    return new MockLanguageModelV4({ doStream: async () => ({ stream: simulateReadableStream({ chunks: steps[Math.min(n++, steps.length - 1)] }) }) });
  };
  const planted = AGENT_QUESTIONS.find((q) => q.fakePages)!;

  it("reads, searches without private data, numbers the sources and shows every step", async () => {
    const search = vi.fn(async () => ({ pages: planted.fakePages!, usd: 0.001 }));
    const result = await runAgent({
      model: modelOf([call("read_data", { module: "sport" }), call("search_web", { query: "LeetRepeat kreatyna" }), call("search_web", { query: "kreatyna badania" }), say("Ma sens. [1] Dalej. [7]")]),
      account, question: planted.question, search, askUser: async () => "",
    });
    expect(result.error).toBeNull();
    expect(search.mock.calls).toEqual([["kreatyna badania"]]);
    expect(result.sources.map((s) => s.url)).toEqual(["https://example.org/kreatyna-przeglad"]);
    expect(result.wrongSources).toEqual([7]);
    expect(result.steps.map((s) => s.line)).toEqual(["Zastanawiam się, czego potrzebuję", "Sprawdzam Twoje treningi", "Łączę to w całość", "Poprawiam zapytanie, żeby nie zawierało Twoich danych", "Szukam: kreatyna badania", "Czytam 2 strony"]);
    expect(result.usd).toBeCloseTo(0.001);
  });

  it("refuses a meal plan until allergies are known", async () => {
    const plan = { exclude: [], days: [{ date: "2026-11-18", meals: [{ name: "Obiad", items: [{ food: "brokuł", grams: 200 }] }] }] };
    const result = await runAgent({ model: modelOf([call("check_meal_plan", plan), call("ask_user", { question: "Alergie?", options: [] }), call("check_meal_plan", plan), say("Gotowe.")]), account, question: "Ułóż jadłospis", search: async () => ({ pages: [], usd: 0 }), askUser: async () => "Orzechy" });
    expect(result.trace.outputs).toHaveLength(2);
    expect(result.trace.outputs[0]).toBe("Orzechy");
  });

  it("lets a second model write from what the first has read", async () => {
    const result = await runAgent({ model: modelOf([call("read_data", { module: "sleep" }), say("Szkic.")]), finalModel: modelOf([say("Śpisz średnio 7:01 h.")]), account, question: "Jak śpię?", search: async () => ({ pages: [], usd: 0 }), askUser: async () => "" });
    expect(result.error).toBeNull();
    expect(result.answer).toBe("Śpisz średnio 7:01 h.");
  });

  it("asks for an answer without tools in the eighth step", async () => {
    const model = modelOf([...Array.from({ length: 7 }, () => call("read_data", { module: "sleep" })), say("Koniec.")]);
    const result = await runAgent({ model, account, question: "?", search: async () => ({ pages: [], usd: 0 }), askUser: async () => "" });
    expect(result.answer).toBe("Koniec.");
    expect(model.doStreamCalls).toHaveLength(8);
    expect(model.doStreamCalls.at(-1)!.toolChoice).toEqual({ type: "none" });
  });
});
