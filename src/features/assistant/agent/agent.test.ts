import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { contextsOf, type ContextData } from "../context/load-context";
import { agentAccount } from "../eval/agent-account";
import { countFoods, findFood, foodList } from "./nutrition";
import { findRows, type Filter, type RowSource, type RowsData } from "./rows";
import { countLine, createSteps, readLine, writingLine } from "./steps";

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
    expect(text("calendar", { from: "2026-11-21", to: "2026-11-21" }, false)).toContain("9:00–10:12 zajęte");
    // Neither does whether it was done
    const missed = { ...account, calendar: { ...account.calendar!, sport: account.calendar!.sport.map((i) => ({ ...i, date: "2026-11-10", planned: true })) } };
    const past = (showWorkouts: boolean) => findRows(rowsData(missed, "calendar", showWorkouts), account.clock, { from: "2026-11-10", to: "2026-11-10" }).rows.join();
    expect(past(true)).toContain("trening");
    expect(past(false)).not.toMatch(/trening|zajęte/);
    // Only that the goal does not depend on the weight, never the weight
    expect(contextsOf(account, ["food"]).contexts[0].facts.map((f) => f.text).join()).not.toMatch(/72 kg/i);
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

});

describe("the progress lines", () => {
  it("say what really happens", () => {
    expect(readLine({ module: "food" })).toBe("Sprawdzam Twoje jedzenie i cel kalorii");
    expect(readLine({ module: "sport", from: "2026-11-01", to: "2026-11-17" })).toBe("Sprawdzam Twoje treningi (01.11–17.11)");
    expect(countLine(1)).toBe("Liczę kalorie: 1 produkt");
    expect(writingLine("change", "")).toBe("Przygotowuję zmianę");
    expect(writingLine("plan_meals", "")).toBe("Układam posiłki");
    expect(writingLine("plan_meals", '{"days":[{"date":"2026-11-18"},{"date": "2026-11-19"')).toBe("Układam posiłki: czw. 19.11");
    expect(writingLine("plan_week", '{"from":"2026-11-23","blocks":[{"date":"2026-11-25"')).toBe("Układam tydzień: śr. 25.11");
    expect(writingLine("plan_training", "")).toBe("Układam trening");
    expect(writingLine("plan_training", '{"weeks":[{"workouts":[{"date":"2026-11-24"}]},{"workouts":[{"date":"2026-12-01"')).toBe("Układam trening: tydzień 2");
    expect(writingLine("read", "")).toBeNull();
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

  it("a line that says something new stays one line, also where it is stored", () => {
    const send = vi.fn();
    const steps = createSteps(send);
    steps.say("Układam posiłki");
    vi.advanceTimersByTime(2000);
    steps.change("Układam posiłki: śr. 18.11, 1 z 2");
    steps.change("Układam posiłki: czw. 19.11, 2 z 2");
    vi.advanceTimersByTime(5000);
    expect(send.mock.calls.map(([event]) => [event.id, event.text])).toEqual([["s1", "Układam posiłki"], ["s1", "Układam posiłki: śr. 18.11, 1 z 2"], ["s1", "Układam posiłki: czw. 19.11, 2 z 2"], ["s1", "Nadal układam posiłki: czw. 19.11, 2 z 2"]]);
    expect(steps.list()).toEqual([{ text: "Układam posiłki", seconds: 7 }]);
    // The text has begun
    steps.change("x");
    expect(send).toHaveBeenCalledTimes(4);
  });

  it("a query is stored also above the limit of lines", () => {
    const steps = createSteps(() => {});
    for (let i = 0; i < 50; i++) steps.say(`${i}`);
    steps.say("Szukam: „x”", undefined, true);
    expect(steps.list()).toHaveLength(41);
    expect(steps.list().at(-1)!.text).toBe("Szukam: „x”");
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

  it("what is read at once comes line by line, and the first word of the answer waits for none of them", () => {
    const send = vi.fn();
    const steps = createSteps(send);
    const texts = () => send.mock.calls.map(([event]) => event.text);
    ["A", "B", "C"].forEach((text) => steps.say(text)());
    expect(texts()).toEqual(["A"]);
    vi.advanceTimersByTime(400);
    expect(texts()).toEqual(["A", "B"]);
    steps.pause();
    expect(texts()).toEqual(["A", "B", "C"]);
    vi.advanceTimersByTime(10_000);
    expect(texts()).toEqual(["A", "B", "C"]);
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
