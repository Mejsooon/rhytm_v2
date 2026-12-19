import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { unverifiedNumbers } from "../check-numbers";
import { contextsOf, SourceError, type ContextData } from "../context/load-context";
import { agentAccount } from "../eval/agent-account";
import { ALL, contextData, targetsOf } from "../eval/fixtures";
import { ALL_SOURCES } from "../eval/picks";
import type { ChangeModule, SourceKey } from "../sources";
import { breaks, checkMealPlan, countFoods, findFood, foodList, planCheckText } from "./nutrition";
import type { HistoryMessage } from "../history";
import { createReader, MAX_READS, MAX_TOTAL_CHARS } from "./reader";
import { findRows, type Filter, type RowSource, type RowsData } from "./rows";
import { checkQuery, privateNames } from "./search";
import { countLine, createSteps, readLine, writingLine } from "./steps";
import { agentTools } from "./tools";

const account = agentAccount();
const foods = foodList(account.food!);
const rowsData = (d: ContextData, source: RowSource, showWorkouts = true) =>
  ({ source, showWorkouts, data: { calendar: d.calendar, projects: d.projects, sport: d.sport, sleep: d.habits, habits: d.habits, learn: d.learn, food: d.food }[source] }) as RowsData;
const find = (source: RowSource, filter: Filter, showWorkouts = true) => findRows(rowsData(account, source, showWorkouts), account.clock, filter);
const text = (...input: Parameters<typeof find>) => find(...input).rows.join("\n");

describe("single rows", () => {
  it("are found by days or by a part of the name", () => {
    expect(text("sport", { name: "wyciskanie" })).toContain("72,5 kg × 5");
    expect(text("sleep", { from: "2026-11-16", to: "2026-11-16" })).toContain("5 h");
    expect(text("food", { name: "owsianka" })).toContain("Płatki owsiane 58 g");
    expect(text("calendar", { from: "2026-11-20", to: "2026-11-20" })).toContain("Spotkanie w banku");
    expect(text("projects", { name: "raport" })).toContain("termin");
  });

  it("say what they do not cover", () => {
    expect(find("sport", { name: "pływanie" }).rows).toEqual([]);
    const year = find("calendar", { from: "2026-01-01", to: "2026-12-31" });
    expect(year.notes).toEqual(["Okres skrócony do 62 dni, do 2026-03-04. O dalsze dni zapytaj osobno."]);
    expect(find("calendar", { name: "fryzjer" }).notes[0]).toContain("Szukane tylko w dniach 2026-10-18–2026-12-17");
    expect(find("sleep", { from: "2026-07-01", to: "2026-08-01" }).notes[0]).toContain("Nocy sprzed 2026-09-18 tu nie widać");
    expect(find("sleep", { from: "2026-11-01" }).notes).toEqual([]);
  });

  it("keep out what the consent does not name", () => {
    const days = { from: "2026-11-01", to: "2026-11-30" };
    expect([text("calendar", days), text("sport", days)].join()).not.toMatch(/TAJNA|nogi dobrze/);
    expect(text("sleep", days)).not.toContain("TAJNY-TAG");
    // A workout takes up time, but its name belongs to Sport
    expect(text("calendar", { from: "2026-11-21", to: "2026-11-21" })).toContain("9:00–10:12 trening „Długi bieg”: zaplanowane");
    expect(text("calendar", { from: "2026-11-21", to: "2026-11-21" }, false)).toContain("9:00–10:12 trening: zaplanowane");
    // The weight is not among what Food covers
    expect(contextsOf(account, ["food"], false).contexts[0].facts.map((f) => f.text).join()).not.toMatch(/waga|72 kg/i);
  });
});

describe("the reader", () => {
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => void vi.restoreAllMocks());

  function setup({ allowed = ALL_SOURCES, changeModules = ALL as ChangeModule[], closed = [] as SourceKey[] } = {}) {
    const data = contextData({ plan: true, missing: true });
    const rights = { sources: [...allowed], changeModules };
    const readContext = vi.fn(async (sources: SourceKey[], query?: Filter & { source: RowSource; showWorkouts: boolean }) => ({ ...contextsOf(data, sources, false), ...(query && findRows(rowsData(data, query.source, query.showWorkouts), data.clock, query)) }));
    const reader = createReader({
      question: "?",
      readContext,
      readTargets: changeModules.length > 0 ? async (sources) => targetsOf(data, sources, changeModules) : null,
      checkAccess: async () => rights,
      accountModules: ["projekty"],
      closed,
      onRead: () => () => {},
    });
    return { reader, rights, readContext };
  }
  const idsIn = (output: string) => [...output.matchAll(/^\[([A-Z]\d+)\] (.+)$/gm)].map(([, id, line]) => [id, line] as const);

  it("numbers every fact once, whatever is read later and in which order", async () => {
    const { reader } = setup();
    await reader.open(["calendar"]);
    const first = new Map(reader.contexts[0].facts.map((f) => [f.id, f.text]));
    const outputs = await Promise.all([reader.read({ module: "sleep" }), reader.read({ module: "calendar", from: "2026-11-20", to: "2026-11-20" }), reader.read({ module: "sport" })]);
    const all = [...reader.contexts.flatMap((c) => c.facts), ...reader.links, ...reader.gaps];
    expect(new Set(all.map((f) => f.id)).size).toBe(all.length);
    for (const [id, line] of first) expect(all.find((f) => f.id === id)!.text).toBe(line);
    // What the model saw under a number is what the citation will show
    for (const [id, line] of outputs.flatMap(idsIn).filter(([id]) => !/^[BWGRZQ]/.test(id))) expect(all.find((f) => f.id === id)?.text, id).toBe(line);
    // The same rows again bring no new numbers
    const size = reader.contexts[0].facts.length;
    await reader.read({ module: "calendar", from: "2026-11-20", to: "2026-11-20" });
    expect(reader.contexts[0].facts).toHaveLength(size);
  });

  it("gives what ties the sources together, what is missing and what may be changed with each first read", async () => {
    const { reader } = setup();
    await reader.open([]);
    expect(reader.list()).toBeNull();
    const calendar = await reader.read({ module: "calendar" });
    expect(calendar).toMatch(/Czego brakuje\n\[U1\] Bloki/);
    expect(calendar).toMatch(/Rzeczy, które da się zmienić\n\[B1\]/);
    const sleep = await reader.read({ module: "sleep" });
    expect(sleep).toMatch(/Zestawienie źródeł\n\[X1\]/);
    expect(sleep).toContain("[U2] Noce");
    const before = reader.list()!.targets.map((t) => [t.id, t.name]);
    expect(await reader.read({ module: "sport" })).toMatch(/\[W1\] /);
    expect(reader.list()!.targets.slice(0, before.length).map((t) => [t.id, t.name])).toEqual(before);
    expect(new Set(reader.list()!.targets.map((t) => t.id)).size).toBe(reader.list()!.targets.length);
  });

  it("reads only what may be read at that moment, and tells a switched off source from one that is not there", async () => {
    const { reader, rights, readContext } = setup({ allowed: ["calendar", "sleep"] });
    expect(await reader.read({ module: "sleep" })).toContain("[N1]");
    rights.sources = ["calendar"];
    readContext.mockClear();
    expect(await reader.read({ module: "sleep", name: "Noc" })).toBe("Sen: wyłączone w Ustawieniach. Powiedz to jednym zdaniem, jeśli jest potrzebne do odpowiedzi.");
    expect(await reader.read({ module: "money" })).toBe("Pieniądze: tego modułu nie ma na tym koncie.");
    expect(readContext).not.toHaveBeenCalled();
    expect(reader.unavailable).toEqual([{ source: "sleep", isOffered: true }, { source: "money", isOffered: false }]);
  });

  it("leaves alone what the person does not want to hear about", async () => {
    const { reader, readContext } = setup({ closed: ["money"] });
    expect(await reader.read({ module: "money" })).toContain("nie chce");
    expect(readContext).not.toHaveBeenCalled();
  });

  it("of money and trips gives only the summary, also when asked for more", async () => {
    const { reader } = setup();
    for (const source of ["money", "travel"] as const) {
      await reader.read({ module: source, name: "Biedronka", from: "2026-11-01" });
      expect(reader.contexts.find((c) => c.source === source)!.facts).toEqual(contextsOf(contextData(), [source], false).contexts[0].facts);
    }
  });

  it("names no thing without the permission to change its module", async () => {
    const { reader } = setup({ changeModules: [] });
    expect(await reader.read({ module: "calendar" })).not.toContain("da się zmienić");
    expect(reader.list()).toBeNull();
  });

  it("a failed read becomes a sentence without any details, and leaves nothing behind", async () => {
    const { reader, readContext } = setup();
    readContext.mockRejectedValueOnce(new SourceError("sport", new Error("secret row")));
    const output = await reader.read({ module: "sport" });
    expect(output).toContain("nie udało się");
    expect(output).not.toContain("secret");
    expect([reader.sources, reader.contexts]).toEqual([[], []]);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("secret");
  });

  it("stops after a fixed number of reads", async () => {
    const { reader, readContext } = setup();
    for (let i = 0; i < MAX_READS; i++) await reader.read({ module: "sleep", from: "2026-11-16", to: "2026-11-16" });
    readContext.mockClear();
    expect(await reader.read({ module: "sleep" })).toContain("limit czytania");
    expect(readContext).not.toHaveBeenCalled();
  });

  it("reads at the same time cannot pass the limit of characters together, and the results of other tools count too", async () => {
    const { reader } = setup();
    const days = Array.from({ length: 20 }, (_, i) => ({ module: (["learn", "calendar", "sport", "food"] as const)[i % 4], name: i % 4 === 0 ? "kurs" : undefined, from: i % 4 === 0 ? undefined : `2026-10-${String(1 + i).padStart(2, "0")}` }));
    const outputs = await Promise.all(days.map((input) => reader.read(input)));
    expect(outputs.join("").length).toBeLessThanOrEqual(MAX_TOTAL_CHARS);
    expect(outputs.some((o) => o.includes("limit czytania"))).toBe(true);
    const free = setup().reader;
    const big = "a".repeat(MAX_TOTAL_CHARS - 100);
    expect(free.take(big, ["7"])).toBe(big);
    expect(free.take("b".repeat(200), ["8"])).toContain("limit czytania");
    expect(free.computed).toEqual(["7"]);
    expect(await free.read({ module: "sleep" })).toContain("limit czytania");
  });

  it("many reads at once that fit all come back", async () => {
    const { reader } = setup();
    const outputs = await Promise.all((["calendar", "projects", "sport", "sleep", "habits"] as const).map((source) => reader.read({ module: source })));
    expect(outputs.filter((o) => o.includes("limit czytania"))).toEqual([]);
    expect(reader.contexts).toHaveLength(5);
  });

  it("keeps the web and private data apart: the query is checked against everything read, and later nothing private is", async () => {
    const { reader } = setup();
    await reader.read({ module: "food" });
    const goal = /(\d+) kcal bez treningów/.exec(reader.contexts[0].facts.map((f) => f.text).join())![1];
    expect(reader.useWeb(`dieta ${goal} kcal`, [])).toContain("pochodzi z danych");
    expect(reader.useWeb("opinie Fanaberia", ["Fanaberia"])).toContain("nazwa");
    // Refused queries close nothing
    expect(await reader.read({ module: "sleep" })).toContain("[N1]");
    expect(reader.useWeb("ile białka przy redukcji", [])).toBeNull();
    expect(await reader.read({ module: "money" })).toContain("nie da się już czytać prywatnych");
    expect([reader.isClosed("food"), reader.isClosed("sport")]).toEqual([true, false]);
    expect(await reader.read({ module: "sport" })).toContain("[S1]");
  });

  it("cuts a long list and says so", async () => {
    const { reader } = setup();
    const output = await reader.read({ module: "learn", name: "kurs" });
    expect(output.length).toBeLessThan(7500);
    expect(output).toMatch(/Pokazane pierwsze \d+, resztę da krótszy okres albo nazwa/);
  });

  it("looks at the plan for a new block also when the model did not, but only when that may be read", async () => {
    const { reader } = setup();
    await reader.prepareChange([{ kind: "add_block" }, { kind: "move_workout" }, "x", null, { kind: "constructor" }]);
    expect(reader.sources).toEqual(["calendar"]);
    expect(reader.list()!.busy.length).toBeGreaterThan(0);
    const closed = setup({ allowed: [] }).reader;
    await closed.prepareChange([{ kind: "add_block" }]);
    expect([closed.sources, closed.list()!.targets]).toEqual([[], []]);
  });
});

describe("the tools that count", () => {
  const own = (text: string): HistoryMessage => ({ role: "user", text });
  const setup = (talk: HistoryMessage[] = [], known = "") => {
    const computed: string[] = [];
    const use = vi.fn();
    const lines: string[] = [];
    const tools = agentTools({
      reader: { read: async () => "", computed, use, take: (output, results) => (computed.push(...results), output) },
      steps: { say: (line) => (lines.push(line), () => {}) },
      talk,
      isKnown: (value) => unverifiedNumbers(value, [], [known, ...computed]).length === 0,
      readFood: async () => ({ data: account.food!, hasSport: false }),
    });
    const options = { toolCallId: "1", messages: [], context: {} };
    return {
      computed,
      use,
      lines,
      calculate: (input: Parameters<NonNullable<typeof tools.calculate.execute>>[0]) => tools.calculate.execute!(input, options),
      check: (input: Parameters<NonNullable<typeof tools.check_meal_plan.execute>>[0]) => tools.check_meal_plan.execute!(input, options),
    };
  };

  it("calculate gives results that count as known, without the words of the model", async () => {
    const { calculate, computed, lines } = setup([], "Bieg 10 km i 11 km, termin 1.12. Dziś 17.11");
    expect(await calculate({ numbers: [{ label: "Średnio z 999", operation: "average", values: [10, 11] }], days: [{ from: "2026-11-17", to: "2026-12-01" }] })).toBe("Średnio z 999: 10,5\nOd 2026-11-17 do 2026-12-01: 14 dni");
    expect(computed).toEqual(["10,5", "14 dni"]);
    expect(await calculate({ numbers: [{ label: "x", operation: "divide", values: [1, 0] }] })).toBe("x: nie da się policzyć");
    expect(await calculate({ foods: [{ food: "Pierś z kurczaka", grams: 200 }, { food: "ektoplazma", grams: 5 }] })).toMatch(/Nie ma w bazie: „ektoplazma”[\s\S]*Razem bez brakujących: /);
    expect(lines).toEqual(["Liczę", "Liczę", "Liczę kalorie: 2 produkty"]);
  });

  it("a result from a number that is nowhere stays unknown, units and earlier results do not matter", async () => {
    const { calculate, computed } = setup([], "Razem 21 km i 9 km");
    await calculate({ numbers: [{ label: "a", operation: "sum", values: [21, 500] }], days: [{ from: "2026-11-17", to: "2026-12-01" }] });
    expect(computed).toEqual([]);
    await calculate({ numbers: [{ label: "b", operation: "sum", values: [21, 9] }] });
    await calculate({ numbers: [{ label: "c", operation: "divide", values: [30, 60] }, { label: "d", operation: "divide", values: [7, 21] }, { label: "e", operation: "sum", values: [21, 7] }] });
    expect(computed).toEqual(["30", "0,5"]);
  });

  it("only own food makes Food a source of the answer", async () => {
    const { calculate, check, use } = setup([own("Nie mam alergii")]);
    await calculate({ foods: [{ food: "Brokuł", grams: 100 }] });
    const library = foodList(null).some((f) => f.name === "Brokuł");
    expect(library || account.food!.products.some((p) => p.name === "Brokuł")).toBe(true);
    use.mockClear();
    await calculate({ numbers: [{ label: "x", operation: "sum", values: [1] }] });
    expect(use).not.toHaveBeenCalled();
    await calculate({ foods: [{ food: "Owsianka proteinowa z bananem", grams: 300 }] });
    expect(use).toHaveBeenCalledWith("food");
    use.mockClear();
    await check({ exclude: [], days: [{ date: "2026-11-18", meals: [{ name: "Obiad", items: [{ food: "brokuł", grams: 200 }] }] }] });
    expect(use).toHaveBeenCalledWith("food");
  });

  it("marks what belongs to the person, also among suggestions", () => {
    const d = account.food!;
    expect(countFoods([{ food: "Pierś z kurczaka", grams: 1 }], foodList({ ...d, products: [], recipes: [] })).hasOwn).toBe(false);
    expect(countFoods([{ food: d.recipes[0].name, grams: 1 }], foods).hasOwn).toBe(true);
    expect(countFoods([{ food: `${d.recipes[0].name} zxcvbn`, grams: 1 }], foods.filter((f) => f.isOwn))).toMatchObject({ items: [], hasOwn: true });
  });

  it("names the workouts behind a goal only when Sport may be read", () => {
    const meals = [{ name: "Obiad", items: [{ food: "brokuł", grams: 200 }] }];
    const plan = checkMealPlan([{ date: "2026-11-21", meals }], { food: account.food!, exclude: [] });
    expect(planCheckText(plan, true)).toContain("za trening z planu");
    expect(planCheckText(plan, false)).not.toContain("trening");
  });

  it("a meal plan waits until allergies were spoken about", async () => {
    const plan = { exclude: [], days: [{ date: "2026-11-18", meals: [{ name: "Obiad", items: [{ food: "brokuł", grams: 200 }] }] }] };
    const unknown = setup([own("Ułóż mi jadłospis")]);
    expect(await unknown.check(plan)).toContain("Nie wiadomo nic o alergiach");
    expect([unknown.lines, unknown.computed]).toEqual([[], []]);
    const asked: HistoryMessage = { role: "assistant", text: "Chętnie. Masz jakieś alergie?" };
    for (const talk of [[own("Mam alergię na orzechy")], [own("Bez nietolerancji, ułóż jadłospis")], [asked, own("Nie, nic")]]) expect(await setup(talk).check(plan)).toContain("śr. 18.11");
    // Not answered, not asked, or another word
    for (const talk of [[asked, own("A ułóż mi po prostu jadłospis")], [asked], [{ role: "assistant" as const, text: "Uwaga na alergie." }, own("Nie")], [own("Lubię energię z galergii")]]) expect(await setup(talk).check(plan)).toContain("Nie wiadomo nic o alergiach");
  });
});

describe("the query for the web", () => {
  const check = (query: string, question = "") => checkQuery(query, { names: privateNames({ calendar: account.calendar!, projects: account.projects! }), data: "Waga: 72 kg. Cel 2400 kcal. Długi bieg 12 km.", question });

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
    const names = privateNames({ calendar: { blocks: [{ ...account.calendar!.blocks[0], title: "Kawa z Kasią" }] } });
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
    const text = planCheckText(check, true);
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
    expect(readLine({ module: "food" })).toBe("Sprawdzam Twoje jedzenie i cel kalorii");
    expect(readLine({ module: "sport", from: "2026-11-01", to: "2026-11-17" })).toBe("Sprawdzam Twoje treningi (01.11–17.11)");
    expect(countLine(1)).toBe("Liczę kalorie: 1 produkt");
    expect(writingLine("change_plan", "")).toBe("Przygotowuję zmianę");
    expect(writingLine("check_meal_plan", "")).toBe("Układam posiłki");
    expect(writingLine("check_meal_plan", '{"days":[{"date":"2026-11-18"},{"date": "2026-11-19"')).toBe("Układam posiłki na 19.11");
    expect(writingLine("read_data", "")).toBeNull();
  });
});

describe("the steps of one answer", () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] }));
  afterEach(() => void vi.useRealTimers());

  it("change their line after five seconds, under the same id, and keep the first one with its time", () => {
    const send = vi.fn();
    const steps = createSteps(send);
    steps.say("Sprawdzam Twój sen");
    vi.advanceTimersByTime(4900);
    expect(send.mock.calls).toEqual([[{ t: "step", id: "s1", text: "Sprawdzam Twój sen" }]]);
    vi.advanceTimersByTime(1100);
    expect(send).toHaveBeenLastCalledWith({ t: "step", id: "s1", text: "Nadal sprawdzam Twój sen" });
    steps.say("Łączę to w całość", "Układam odpowiedź");
    vi.advanceTimersByTime(2000);
    expect(steps.list()).toEqual([{ text: "Sprawdzam Twój sen", seconds: 6 }, { text: "Łączę to w całość", seconds: 2 }]);
  });

  it("reads at the same time have their own times, and the same line twice in a row is one", () => {
    const send = vi.fn();
    const steps = createSteps(send);
    const ends = [steps.say("A"), steps.say("B")];
    steps.say("B");
    vi.advanceTimersByTime(1000);
    ends[0]();
    vi.advanceTimersByTime(1000);
    ends[1]();
    expect(steps.list()).toEqual([{ text: "A", seconds: 1 }, { text: "B", seconds: 2 }]);
  });

  it("say nothing after the text has begun or the answer has ended", () => {
    const send = vi.fn();
    const steps = createSteps(send);
    steps.say("A");
    steps.pause();
    vi.advanceTimersByTime(10_000);
    expect(send).toHaveBeenCalledOnce();
    steps.close();
    steps.say("B")();
    vi.advanceTimersByTime(10_000);
    expect(send).toHaveBeenCalledOnce();
    for (let i = 0; i < 100; i++) steps.say(`${i}`);
    expect(steps.list()).toEqual([{ text: "A", seconds: 0 }]);
  });
});
