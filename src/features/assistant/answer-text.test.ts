import { describe, expect, it } from "vitest";

import { changeTexts, composeAnswer, honestText, readRequest } from "./answer-text";
import type { Decision } from "./changes/decide";
import { unverifiedNumbers } from "./check-numbers";
import { COMMANDS } from "./eval/commands";

describe("honestText", () => {
  it.each([
    "Przesuwam bieg na czw. 19.11 o 7:00.",
    "Przesunęłam fryzjera na 17.",
    "Przesunąłem go.",
    "Dobrze, przesunę bieg na jutro.",
    "Gotowe!",
    "Gotowe, bieg jest jutro o 7:30.",
    "Zaraz usunę ten blok.",
    "Dodałem dentystę.",
    "Odhaczam czytanie.",
    "Już ustawiam.",
    "Przesunęłam bieg, powiedz, jeśli coś jeszcze.",
    "Jasne, przesuniemy blok Projekt drony z jutrzejszych 11:00–13:00.",
    "Aplikacja zaraz przesunie fryzjera na 17:00.",
  ])("never lets through: %s", (claim) => {
    expect(honestText(claim, false)).toBe("");
    expect(honestText(`Jutro jest luźniej. ${claim} Masz też siłownię.`, false)).toBe("Jutro jest luźniej. Masz też siłownię.");
  });

  it("never lets through a card written by the model", () => {
    expect(honestText("(Karta w aplikacji z dnia 17.11: Blok przesunięty Fryzjer; zrobione)", false)).toBe("");
  });

  it.each(["Bieg został przesunięty na jutro.", "Przesunięte na 17.", "Zrobione.", "Fryzjer będzie przesunięty na 17.", "Nauka zostanie dodana jutro."])("right after a request also not: %s", (claim) => {
    expect(honestText(claim, true)).toBe("");
  });

  it.each([
    "W tym tygodniu 2 bloki zostały przeniesione.",
    "Nie przesuwam niczego bez pytania.",
    "Napisz, na którą godzinę, a przesunę blok.",
    "Jeśli chcesz, przesunę bieg.",
    "Dni serii zmienisz w aplikacji, w Kalendarzu.",
    "Aplikacja liczy prognozę z ostatnich dni.",
    "Medytacja jest dziś odhaczona. Masz zrobione 26 z 33 bloków.",
    "Proponuję przesunąć bieg na jutro, bo dziś śpisz krócej.",
  ])("keeps: %s", (text) => {
    expect(honestText(text, false)).toBe(text);
  });

  it("the shown beginning is always the beginning of the whole, and an unfinished sentence stays back", () => {
    const text = "Jutro jest luźniej, np. o 7:30. [[K1]] Przesuwam bieg na czw. 19.11.\n\nMasz też siłownię. Gotowe! Dobrej nocy";
    const whole = honestText(text, false);
    for (let i = 0; i <= text.length; i++) expect(whole.startsWith(honestText(text.slice(0, i), false, false))).toBe(true);
    expect(honestText("Dobrze. Przesuwam bieg na", false, false)).toBe("Dobrze. ");
    expect(honestText("Przesuwam", false, false)).toBe("");
  });
});

describe("readRequest", () => {
  it.each([...COMMANDS.filter((c) => c.outcomes[0] === "done").map((c) => [c.text, Boolean(c.lastCard)] as const), ["Chcę, żebyś przesunęła bieg na jutro", false] as const, ["na 17", true] as const])("holds back the answer to %s", (text, hasLastCard) => {
    expect(readRequest(text, hasLastCard).isHeld).toBe(true);
  });
  it.each([["Co mam jutro w planie?", false], ["Dzięki!", true], ["Jak śpię?", true]])("does not hold back the answer to %s", (text, hasLastCard) => {
    expect(readRequest(text, hasLastCard)).toMatchObject({ isHeld: false, hasAsked: false });
  });
});

describe("composeAnswer", () => {
  const card = { type: "change", modules: ["calendar"], title: "Blok przesunięty", openTitle: "Przesunąć blok?", rows: [["Fryzjer", "pt. 20.11 15:30", "pt. 20.11 17:00"]], link: { href: "/", label: "" } } as const;
  const decision = (outcome: string, requested: boolean) => ({ outcome, requested, text: "Zdanie z kodu.", card, ops: [], link: null }) as unknown as Decision;
  const request = readRequest("Przesuń fryzjera na 17", false);
  const question = readRequest("Jak mi idzie?", false);

  it("what was asked for is told by code, a proposal keeps its reason", () => {
    for (const outcome of ["done", "choice", "refusal"]) expect(composeAnswer("Przesuwam fryzjera. Miłego dnia!", decision(outcome, true), request)).toBe("Zdanie z kodu.");
    expect(composeAnswer("Będzie spokojniej. Przesuwam blok.", decision("proposal", true), request)).toBe("Będzie spokojniej.");
    expect(composeAnswer("", decision("proposal", true), request)).toBe("Zdanie z kodu.");
    expect(composeAnswer("Będzie spokojniej.", decision("choice", false), question)).toBe("Będzie spokojniej.");
    expect(composeAnswer("Będzie spokojniej.", decision("refusal", false), question)).toBe("Będzie spokojniej.\n\nZdanie z kodu.");
  });

  it("without a named change it says that nothing changed, but only when a change was asked for or claimed", () => {
    expect(composeAnswer("Na którą godzinę?", null, request)).toBe("Na którą godzinę?\n\nNic się jeszcze nie zmieniło.");
    expect(composeAnswer("Gotowe, przesunięte.", null, request)).toMatch(/^Nie udało się wskazać tej zmiany\. Nic się jeszcze nie zmieniło\./);
    expect(composeAnswer("Jutro jest luz. Dodaję bieg.", null, question)).toBe("Jutro jest luz.\n\nNic się jeszcze nie zmieniło.");
    expect(composeAnswer("Nie mogę tego zmienić, więc nic się nie zmieniło.", null, request)).toBe("Nie mogę tego zmienić, więc nic się nie zmieniło.");
    expect(composeAnswer("Idzie dobrze.", null, question)).toBe("Idzie dobrze.");
    expect(composeAnswer("", null, question)).toBe("");
  });

  it("the times of the card and of the list count as known numbers", () => {
    const texts = changeTexts(["[B4] blok Nauka: czwartek 2026-11-19, 7:15–8:00"], decision("proposal", false));
    expect(unverifiedNumbers("W czwartek 19.11 o 7:15 masz naukę, a fryzjer lepiej o 17:00.", [], texts)).toEqual([]);
    expect(unverifiedNumbers("Lepiej o 18:20, nr 4.", [], texts)).toEqual(["18:20", "4"]);
  });
});
