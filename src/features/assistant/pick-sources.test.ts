import { beforeEach, describe, expect, it, vi } from "vitest";

import { ALL_SOURCES, PICK_QUESTIONS } from "./eval/picks";
import { pickSources, type PickInput } from "./pick-sources";
import type { SourceKey } from "./sources";

const askModel = vi.fn<PickInput["askModel"]>();
const usage = { model: "m", inputTokens: 300, outputTokens: 10 };
const pick = (question: string, o: Partial<PickInput> = {}) => pickSources({ question, pinned: [], allowed: ALL_SOURCES, deep: false, previous: null, askModel, ...o });
const picked = async (question: string, o: Partial<PickInput> = {}) => (await pick(question, o)).sources.sort();
const after = (question: string, sources: SourceKey[], hasCard = false) => ({ previous: { question, sources, hasCard } });

beforeEach(() => {
  askModel.mockReset();
  askModel.mockRejectedValue(new Error("not expected"));
});

describe("by the words", () => {
  it.each<[string, SourceKey[]]>([
    ["Co mam w kalendarzu?", ["calendar"]],
    ["Ile biegów mam w kalendarzu?", ["calendar", "sport"]],
    ["Co odkładam najczęściej?", ["calendar", "projects"]],
    ["co najczesciej przekladam", ["calendar", "projects"]],
    ["Ile wczoraj spałem?", ["sleep"]],
    ["Jak wyglądał mój sen?", ["sleep"]],
    ["Ile kalorii spaliłem, a ile zjadłem?", ["food"]],
    ["Jak długo leciał samolot na wyspę?", []],
    ["Na co wydaję najwięcej?", ["money"]],
    ["Jak mi idzie z nawykami?", ["habits"]],
    ["Który kurs skończę pierwszy?", ["learn"]],
    ["Kiedy jedziemy na wycieczkę?", ["travel"]],
  ])("%s", async (question, sources) => {
    askModel.mockResolvedValue({ sources: [], usage });
    expect(await picked(question)).toEqual(sources.sort());
    expect(askModel).toHaveBeenCalledTimes(sources.length > 0 ? 0 : 1);
  });

  it("'it seems to me' is not about money, and neither is an idiom with 'without'", async () => {
    expect(await picked("Wydaje mi się, że biegam za mało")).toEqual(["sport"]);
    expect(await picked("Pokaż zadania bez terminu")).toEqual(["projects"]);
  });

  it.each<[string, SourceKey[]]>([
    ["Ile mam budżetu na ten miesiąc?", ["money"]],
    ["Ile razy w tygodniu biegam?", ["sport"]],
    ["Ile tygodniowo wydaję?", ["money"]],
    ["Ile mam spotkań w tym tygodniu?", ["calendar"]],
    ["Kiedy znajdę godzinę na bieganie?", ["calendar", "sport"]],
    ["Jak oszczędzić trochę czasu w kalendarzu?", ["calendar"]],
    ["Czy bez telefonu śpię lepiej?", ["sleep"]],
    ["Jak biegam po nocy bez snu?", ["sleep", "sport"]],
    ["Pokaż zadania i nawyki bez snu i pieniędzy", ["habits", "projects"]],
    ["Pokaż zadania i nawyki, pomiń sen i pieniądze", ["habits", "projects"]],
  ])("no more than it needs: %s", async (question, sources) => {
    expect(await picked(question)).toEqual(sources);
  });

  it("thanks need no data and no model", async () => {
    expect(await picked("Dzięki, super!", after("Na co idą pieniądze?", ["money"]))).toEqual([]);
    expect(askModel).not.toHaveBeenCalled();
  });

  it("what the user leaves out is never read, also when the model wants it", async () => {
    expect(await picked("Pokaż nawyki i bloki, ale bez pieniędzy")).toEqual(["calendar", "habits"]);
    askModel.mockResolvedValue({ sources: ["calendar", "money"], usage });
    expect(await picked("Podsumuj mi tydzień, pomiń pieniądze")).toEqual(["calendar"]);
  });

  it("takes at most 4, or 6 for a deep analysis, and the calendar named by its name stays", async () => {
    const question = "Porównaj sen, biegi, nawyki, wydatki, książki, posiłki i wyjazdy z tym, co mam w kalendarzu";
    expect(await picked(question)).toHaveLength(4);
    expect(await picked(question)).toContain("calendar");
    expect(await picked(question, { deep: true })).toHaveLength(6);
  });
});

describe("commands", () => {
  it.each<[string, SourceKey[]]>([
    ["Przesuń fryzjera na 17", ["calendar", "projects", "sport"]],
    ["Przesuń bieg na jutro", ["calendar", "sport"]],
    ["Usuń fryzjera", ["calendar"]],
    ["Wywal jutrzejszy angielski", ["calendar", "projects", "sport"]],
    ["Przesuń jutrzejszy Push na sobotę", ["calendar", "projects", "sport"]],
    ["Odhacz czytanie", ["habits", "projects"]],
    ["Ustaw czytanie na 4 razy w tygodniu", ["calendar", "habits"]],
    ["Zmień fryzjera na 17", ["calendar", "projects", "sport"]],
    ["Oznacz zadanie Oferta jako zrobione", ["projects"]],
    ["Skróć dzisiejszy obiad i zakupy do 30 minut", ["calendar", "sport"]],
    ["Przesuń fryzjera na 17. Ile wydałem w tym miesiącu?", ["calendar", "money", "projects", "sport"]],
  ])("%s", async (question, sources) => {
    expect(await picked(question)).toEqual(sources);
    expect(askModel).not.toHaveBeenCalled();
  });

  it("a follow-up to a card is about its source", async () => {
    expect(await picked("a jednak na 17:15", after("Przesuń fryzjera na 15:30", ["calendar"], true))).toEqual(["calendar"]);
    expect(await picked("Cofnij to", after("Przesuń fryzjera na 15:30", ["calendar"], true))).toEqual(["calendar"]);
    expect(askModel).not.toHaveBeenCalled();
  });
});

describe("after another question", () => {
  it.each(["a w zeszłym tygodniu?", "Dlaczego?", "I co z tego wynika?", "Skróć to do jednego zdania"])("%s keeps the sources", async (question) => {
    expect(await picked(question, after("Ile spałem?", ["sleep"]))).toEqual(["sleep"]);
    expect(askModel).not.toHaveBeenCalled();
  });

  it("own words win, and a relation keeps the other side too", async () => {
    expect(await picked("A co z projektami?", after("Na co idą pieniądze?", ["money"]))).toEqual(["projects"]);
    expect(await picked("Czy to ma związek ze snem?", after("Ile biegałem?", ["sport"]))).toEqual(["sleep", "sport"]);
  });

  it("'this week' is not a reference to the answer before", async () => {
    askModel.mockResolvedValue({ sources: ["calendar"], usage });
    expect(await picked("Na co uważać w tym tygodniu?", after("Na co idą pieniądze?", ["money"]))).toEqual(["calendar"]);
  });

  it("an open question does not carry over the private data of the answer before", async () => {
    askModel.mockResolvedValue({ sources: ["calendar"], usage });
    expect(await picked("A jak mi ogólnie idzie?", after("Na co idą pieniądze?", ["money"]))).toEqual(["calendar"]);
    expect(askModel).toHaveBeenCalledWith({ question: "A jak mi ogólnie idzie?", previousQuestion: "Na co idą pieniądze?", allowed: ALL_SOURCES, max: 4, deep: false });
  });
});

describe("the model", () => {
  it("can only choose among the allowed sources, and its tokens are counted", async () => {
    askModel.mockResolvedValue({ sources: ["money", "sleep", "passwords" as SourceKey, "sleep"], usage });
    const allowed: SourceKey[] = ["calendar", "sleep"];
    expect(await pick("W czym przesadzam?", { allowed })).toEqual({ sources: ["sleep"], unavailable: [], usage });
    expect(askModel.mock.calls[0][0].allowed).toEqual(allowed);
  });

  it("after a failure the calendar, projects and the previous sources are read", async () => {
    expect(await pick("W czym przesadzam?")).toEqual({ sources: ["calendar", "projects"], unavailable: [], usage: null });
    expect(await picked("W czym przesadzam?", after("Ile biegałem?", ["sport"]))).toEqual(["calendar", "projects", "sport"]);
    expect(await picked("W czym przesadzam?", { allowed: ["sleep", "projects"] })).toEqual(["projects"]);
  });

  it("is not asked when nothing may be read", async () => {
    expect(await pick("W czym przesadzam?", { allowed: [] })).toEqual({ sources: [], unavailable: [], usage: null });
    expect(askModel).not.toHaveBeenCalled();
  });
});

describe("pins and switched off sources", () => {
  it("pins come first and are always in, also above the limit", async () => {
    expect((await pick("Ile wydałem?", { pinned: ["sleep"] })).sources).toEqual(["sleep", "money"]);
    const pinned: SourceKey[] = ["sleep", "habits", "food", "learn", "travel"];
    expect((await pick("Ile wydałem?", { pinned })).sources).toEqual(pinned);
  });

  it("a switched off source is never read, only named", async () => {
    const allowed: SourceKey[] = ["calendar", "sport"];
    expect(await pick("Czy śpię lepiej, kiedy biegam?", { allowed, pinned: ["money", "calendar"] })).toEqual({ sources: ["calendar", "sport"], unavailable: ["sleep"], usage: null });
    expect(await pick("Ile wydałem?", { allowed })).toEqual({ sources: [], unavailable: ["money"], usage: null });
    // A guess of the code is not worth a word, unless nothing else is left
    expect(await pick("Przesuń fryzjera na 17", { allowed: ["calendar"] })).toMatchObject({ sources: ["calendar"], unavailable: [] });
    expect((await pick("Przesuń fryzjera na 17", { allowed: ["sleep"] })).unavailable).toContain("calendar");
    expect(await pick("a w zeszłym tygodniu?", { allowed, ...after("Ile spałem?", ["sleep"]) })).toEqual({ sources: [], unavailable: ["sleep"], usage: null });
    expect(askModel).not.toHaveBeenCalled();
  });
});

// The same questions as in the paid evaluation; those that need the model are checked there
describe("the questions of the evaluation", () => {
  it("are 40", () => expect(PICK_QUESTIONS).toHaveLength(40));

  it.each(PICK_QUESTIONS.map((q) => [q.text, q] as const))("%s", async (_, { text, must, mustNot, deep = false, previous }) => {
    const { sources } = await pick(text, { deep, previous: previous ? { ...previous, hasCard: false } : null });
    if (askModel.mock.calls.length === 0) expect(sources).toEqual(expect.arrayContaining(must));
    expect(sources.filter((s) => mustNot.includes(s))).toEqual([]);
  });
});
