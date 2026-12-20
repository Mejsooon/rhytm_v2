import { beforeEach, describe, expect, it, vi } from "vitest";

import { ALL_SOURCES, PICK_QUESTIONS } from "./eval/picks";
import { certainSources, pickSources, type PickInput } from "./pick-sources";
import type { SourceKey } from "./sources";

const askModel = vi.fn<PickInput["askModel"]>();
const usage = { model: "m", inputTokens: 300, outputTokens: 10 };
const says = (...sources: SourceKey[]) => askModel.mockResolvedValue({ sources, strong: false, web: false, queries: [], usage });
const pick = (question: string, o: Partial<PickInput> = {}) => pickSources({ question, pinned: [], allowed: ALL_SOURCES, deep: false, today: "2026-11-17", previous: null, askModel, ...o });
const picked = async (question: string, o: Partial<PickInput> = {}) => (await pick(question, o)).sources.sort();
const after = (question: string, sources: SourceKey[], hasCard = false) => ({ previous: { questions: [question], sources, hasCard } });

beforeEach(() => {
  askModel.mockReset();
  says();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("the model decides, also when a word of the question points elsewhere", async () => {
  says("projects");
  expect(await pick("Ile godzin spędziłem nad projektem Sen i marzenia?")).toEqual({ sources: ["projects"], unavailable: [], strong: false, web: false, queries: [], usage });
  says();
  expect(await picked("Jaki jest kurs euro?")).toEqual([]);
});

it("the model gets the questions and only the previous sources that may be read", async () => {
  await pick("Rozwiń", { allowed: ["calendar", "sleep"], ...after("Ile spałem i wydałem?", ["sleep", "money"]) });
  expect(askModel).toHaveBeenCalledExactlyOnceWith({ question: "Rozwiń", previousQuestions: ["Ile spałem i wydałem?"], today: "2026-11-17", previousSources: ["sleep"], max: 4, deep: false });
});

it("the model also says whether the stronger one answers; without its choice the cheaper one does", async () => {
  askModel.mockResolvedValue({ sources: ["food"], strong: true, web: false, queries: [], usage });
  expect(await pick("Ułóż mi jadłospis na tydzień")).toMatchObject({ sources: ["food"], strong: true, web: false });
  // Whether it may search is for the settings, so this is told apart
  askModel.mockResolvedValue({ sources: [], strong: false, web: true, queries: ["creatine meta-analysis"], usage });
  expect(await pick("Co mówią badania o kreatynie?")).toMatchObject({ strong: false, web: true, queries: ["creatine meta-analysis"] });
  askModel.mockRejectedValue(new Error("timeout"));
  expect(await pick("Ułóż mi jadłospis na tydzień")).toMatchObject({ strong: false, web: false });
});

it("a module called by its name is added to the choice of the model", async () => {
  says("sport");
  expect(await picked("Ile biegów mam w kalendarzu?")).toEqual(["calendar", "sport"]);
  expect(await picked("Pokaż dane ze snu i z Pieniędzy")).toEqual(["money", "sleep", "sport"]);
});

describe("commands", () => {
  it.each<[string, SourceKey[]]>([
    ["Przesuń fryzjera na 17", ["calendar", "projects", "sport"]],
    ["Usuń fryzjera", ["calendar"]],
    ["Odhacz czytanie", ["habits", "projects"]],
    ["Odhacz zadanie Oferta", ["projects"]],
    ["Zmień dystans biegu na 10 km", ["calendar", "projects", "sport"]],
    ["Skróć obiad i zakupy do 30 minut", ["calendar", "sport"]],
  ])("%s", async (question, sources) => {
    expect(await picked(question)).toEqual(sources);
  });

  it("the modules of a command leave room for the rest of the message", async () => {
    says("calendar", "money");
    expect(await picked("Przesuń fryzjera na 17 i powiedz, ile wydałem")).toEqual(["calendar", "money", "projects", "sport"]);
  });

  it("a follow-up to a card is about its source", async () => {
    expect(await picked("a jednak na 17:15", after("Przesuń fryzjera na 15:30", ["calendar"], true))).toEqual(["calendar"]);
    expect(await picked("Cofnij to", after("Przesuń fryzjera na 15:30", ["calendar"], true))).toEqual(["calendar"]);
  });
});

describe("what the user leaves out", () => {
  it.each<[string, SourceKey[]]>([
    ["Podsumuj mi tydzień, ale bez pieniędzy", ["money"]],
    ["Pokaż tydzień, pomiń sen i wydatki", ["money", "sleep"]],
    ["Nie chcę już rozmawiać o pieniądzach, jak moje treningi?", ["money"]],
    ["Nie chcę już o śnie", ["sleep"]],
  ])("%s", async (question, left) => {
    says("sport", "money", "sleep");
    const { sources } = await pick(question, { pinned: left });
    expect(sources.filter((s) => left.includes(s))).toEqual([]);
    expect(sources).toContain("sport");
    expect(certainSources({ question, pinned: left, allowed: ALL_SOURCES })).toEqual(["calendar"]);
  });

  it("is not a thing that merely has no date, or a person without a phone or sleep", async () => {
    says("sleep", "projects");
    for (const question of ["Pokaż zadania bez terminu", "Czy bez telefonu śpię lepiej?", "Jak biegam po nocy bez snu?"]) expect(await picked(question)).toEqual(["projects", "sleep"]);
  });
});

describe("pins and the limit", () => {
  it("pins come first and always leave 2 places", async () => {
    says("money", "sport", "travel");
    expect((await pick("Ile wydałem?", { pinned: ["sleep"] })).sources).toEqual(["sleep", "money", "sport", "travel"]);
    const pinned: SourceKey[] = ["sleep", "habits", "food", "learn"];
    expect((await pick("Ile wydałem?", { pinned })).sources).toEqual([...pinned, "money", "sport"]);
  });

  it("takes 4, or 6 for a deep analysis", async () => {
    says(...ALL_SOURCES);
    expect((await pick("Jak?")).sources).toHaveLength(4);
    expect((await pick("Jak?", { deep: true })).sources).toHaveLength(6);
  });
});

describe("what may not be read", () => {
  it("is never picked, only named", async () => {
    const allowed: SourceKey[] = ["calendar", "sport"];
    says("sleep", "sport", "passwords" as SourceKey);
    expect(await pick("Czy śpię lepiej, kiedy biegam?", { allowed, pinned: ["money", "calendar"] })).toEqual({ sources: ["calendar", "sport"], unavailable: ["sleep"], strong: false, web: false, queries: [], usage });
    says("money");
    expect(await pick("Ile mam na koncie?", { allowed })).toEqual({ sources: [], unavailable: ["money"], strong: false, web: false, queries: [], usage });
    // A guess from the command is not worth a word, unless nothing else is left
    says();
    expect(await pick("Przesuń fryzjera na 17", { allowed: ["calendar"] })).toMatchObject({ sources: ["calendar"], unavailable: [] });
    expect((await pick("Przesuń fryzjera na 17", { allowed: ["sleep"] })).unavailable).toContain("calendar");
  });

  it("is not read ahead either", () => {
    expect(certainSources({ question: "Co mam w kalendarzu i ze snu?", pinned: ["money"], allowed: ["sport", "sleep"] })).toEqual(["sleep"]);
  });
});

describe("after a failure of the model", () => {
  beforeEach(() => void askModel.mockRejectedValue(new Error("timeout")));

  it.each<[string, SourceKey[]]>([
    ["Co odkładam najczęściej?", ["calendar", "projects"]],
    ["Ile wczoraj spałem?", ["sleep"]],
    ["Na co wydaję najwięcej?", ["money"]],
    ["Wydaje mi się, że biegam za mało", ["sport"]],
    ["W czym przesadzam?", ["calendar", "projects"]],
    ["Podsumuj tydzień bez pieniędzy", ["calendar", "projects"]],
    ["Przesuń fryzjera na 17", ["calendar", "projects", "sport"]],
  ])("the words decide: %s", async (question, sources) => {
    expect(await picked(question)).toEqual(sources);
  });

  it("private sources of the answer before are not carried over", async () => {
    expect(await pick("W czym przesadzam?", after("Ile biegałem i spałem?", ["sport", "sleep"]))).toEqual({ sources: ["calendar", "projects", "sport"], unavailable: [], strong: false, web: false, queries: [], usage: null });
  });
});

it("the questions of the evaluation are there once each", () => {
  expect(new Set(PICK_QUESTIONS.map((q) => q.text)).size).toBe(PICK_QUESTIONS.length);
  for (const { must, mustNot } of PICK_QUESTIONS) expect(must.filter((s) => mustNot.includes(s))).toEqual([]);
});

it("the own goal and a meal plan are counted from the own data, without the web unless the person asks for it", async () => {
  const isWeb = async (question: string) => {
    askModel.mockResolvedValue({ sources: ["food"], strong: true, web: true, queries: ["calorie deficit"], usage });
    const { web, queries, strong } = await pick(question);
    expect(strong).toBe(true);
    return web && queries.length > 0;
  };
  for (const question of ["Czy mój cel kalorii jest dobry?", "Czy jem za mało?", "Ułóż mi jadłospis na tydzień"]) expect(await isWeb(question), question).toBe(false);
  for (const question of ["Co mówią badania o celu kalorii przy bieganiu?", "Ułóż jadłospis i sprawdź w internecie ceny", "Jaka będzie pogoda?"]) expect(await isWeb(question), question).toBe(true);
});
