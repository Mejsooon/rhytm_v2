import { describe, expect, it } from "vitest";

import { changeTexts, composeAnswer, readRequest } from "./answer-text";
import type { Decision } from "./changes/decide";
import { unverifiedNumbers } from "./check-numbers";
import { COMMANDS } from "./eval/commands";

// Tuesday
const TODAY = "2026-11-17";
const read = (question: string, hasLastCard = false) => readRequest(question, hasLastCard, TODAY);
// The answer of a model that named no change
const told = (question: string, text: string, { hasLastCard = false, canChange = true } = {}) => composeAnswer(text, null, read(question, hasLastCard), canChange);
const UNCLEAR = "Nie wiem dokładnie, co zmienić. Napisz, co i na kiedy.";
const LIE = "Jasne, zrobione. Fryzjer jest przesunięty na 18:00.";

describe("a wish for a change without a named change", () => {
  it.each([
    "Przesuń fryzjera na 18", "przesun fryzjera na 18", "Przesunąłbyś fryzjera na 18?", "Przesunęłabyś mi fryzjera na 18", "Fryzjer na 18 proszę", "Fryzjera na czwartek poproszę", "Możesz przesunąć fryzjera na 18?",
    "Chcę, żebyś przesunęła fryzjera na 18", "zrób mi jutro blok na czytanie", "Anuluj fryzjera", "Wywal jogę", "O której mam fryzjera? Przesuń go na 18", "Dodałbyś dentystę jutro o 9?",
  ])("never shows a claim: %s", (question) => {
    expect(read(question)).toEqual({ isWish: true, isHeld: true });
    expect(told(question, LIE)).toBe(UNCLEAR);
    expect(told(question, LIE, { canChange: false })).toBe("Tutaj nie da się teraz nic zmienić.");
  });

  it.each(["a jednak na 18", "a jednak na czwartek", "to może jutro", "na 17:15", "tak", "jogę też"])("also right after a card: %s", (question) => {
    expect(read(question, true)).toEqual({ isWish: true, isHeld: true });
    expect(told(question, LIE, { hasLastCard: true })).toBe(UNCLEAR);
  });

  it("keeps a question, and says that this message changed nothing", () => {
    expect(told("Przesuń fryzjera", "Na którą godzinę?")).toBe("Na którą godzinę?\n\nTa prośba jeszcze nic nie zmieniła.");
    expect(told("Przesuń fryzjera na 18", "Gotowe, przesunięte. Coś jeszcze?")).toContain("Ta prośba jeszcze nic nie zmieniła.");
  });

  it.each(["Teraz nie mogę tego zmienić.", "Zmiany w Sporcie są wyłączone w Ustawieniach.", "Sen zapisuje się w module Nawyki i sen.", "Dodaj Projekty przez @.", "Ból w klatce warto omówić z lekarzem."])("keeps: %s", (text) => {
    expect(told("Przesuń bieg na jutro", text)).toBe(text);
  });
});

describe("everything else stays word for word", () => {
  it.each<[string, string, boolean?]>([
    ["Czy to się zapisało?", "Tak, fryzjer jest przesunięty na 18:00.", true],
    ["Dzięki!", "Nie ma za co.", true],
    ["Na którą mam teraz fryzjera?", "Fryzjer został przesunięty na 18:00. [[K3]]", true],
    ["O której mam opony?", "Blok „Zmieniam opony” masz o 15:00. [[K3]]"],
    ["Co mam zrobione?", "Gotowe są dwa zadania: Umowa i Logo. [[P2]]"],
    ["Co z wtorkowym treningiem?", "Trening został przeniesiony z wtorku na środę. [[S3]]"],
    ["Co dziś odhaczone?", "Odhaczone dziś: Medytacja i Zimny prysznic."],
    ["Skróć odpowiedź: ile śpię?", "Śpisz 7 h. [[N2]]"],
    ["Zapisz mi, ile spałem", "Średnio 7:05 h. [[N2]]"],
    ["Kiedy przesuniesz moje bloki?", "Tylko wtedy, gdy o to poprosisz."],
    ["Czy warto przesunąć bieg na jutro?", "Tak, jutro masz więcej czasu."],
    ["Czy muszę przesunąć bieg?", "Nie, dziś jest na niego miejsce."],
  ])("%s", (question, text, hasLastCard = false) => {
    expect(told(question, text, { hasLastCard })).toBe(text);
  });
});

describe("readRequest", () => {
  it.each(COMMANDS.filter((c) => c.outcomes[0] === "done").map((c) => [c.text, Boolean(c.lastCard)] as const))("holds back the answer to %s", (text, hasLastCard) => {
    expect(read(text, hasLastCard).isHeld).toBe(true);
  });
  it.each([["Co mam jutro w planie?", false], ["Dzięki!", true], ["Jak śpię?", true]])("does not hold back the answer to %s", (text, hasLastCard) => {
    expect(read(text, hasLastCard)).toEqual({ isHeld: false, isWish: false });
  });
});

describe("composeAnswer with a named change", () => {
  const card = { type: "change", modules: ["calendar"], title: "Blok przesunięty", openTitle: "Przesunąć blok?", rows: [["Fryzjer", "pt. 20.11 15:30", "pt. 20.11 17:00"]], link: { href: "/", label: "" } } as const;
  const decision = (outcome: string, requested: boolean) => ({ outcome, requested, text: "Zdanie z kodu.", card, ops: [], link: null }) as unknown as Decision;
  const request = read("Przesuń fryzjera na 17");

  it("what was asked for is told by code, a proposal keeps its reason", () => {
    for (const outcome of ["done", "choice", "refusal"]) expect(composeAnswer("Przesuwam fryzjera.", decision(outcome, true), request, true)).toBe("Zdanie z kodu.");
    expect(composeAnswer("Będzie spokojniej.", decision("proposal", true), request, true)).toBe("Będzie spokojniej.");
    expect(composeAnswer("", decision("proposal", true), request, true)).toBe("Zdanie z kodu.");
    expect(composeAnswer("Będzie spokojniej.", decision("choice", false), request, true)).toBe("Będzie spokojniej.");
    expect(composeAnswer("Będzie spokojniej.", decision("refusal", false), request, true)).toBe("Będzie spokojniej.\n\nZdanie z kodu.");
  });

  it("the times of the card and of the list count as known numbers", () => {
    const texts = changeTexts(["[B4] blok Nauka: czwartek 2026-11-19, 7:15–8:00"], decision("proposal", false));
    expect(unverifiedNumbers("W czwartek 19.11 o 7:15 masz naukę, a fryzjer lepiej o 17:00.", [], texts)).toEqual([]);
    expect(unverifiedNumbers("Lepiej o 18:20, nr 4.", [], texts)).toEqual(["18:20", "4"]);
  });
});
