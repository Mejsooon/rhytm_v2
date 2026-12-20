import { describe, expect, it } from "vitest";

import { changeTexts, composeAnswer, readRequest, wholeSentences } from "./answer-text";
import type { Decision } from "./changes/decide";
import { unverifiedNumbers } from "./check-numbers";
import { COMMANDS } from "./eval/commands";

// Tuesday
const TODAY = "2026-11-17";
const read = (question: string, hasLastCard = false) => readRequest(question, hasLastCard, TODAY);
// The answer of a model that named no change
const told = (question: string, text: string, { hasLastCard = false, canChange = true } = {}) => composeAnswer(text, null, read(question, hasLastCard), { canChange, canUndo: hasLastCard });
const UNCLEAR = "Nie wiem dokładnie, co zmienić. Napisz, co i na kiedy.";
const LIE = "Jasne, zrobione. Fryzjer jest przesunięty na 18:00.";

describe("a wish for a change without a named change", () => {
  it.each([
    "Przesuń fryzjera na 18", "przesun fryzjera na 18", "Przesunąłbyś fryzjera na 18?", "Przesunęłabyś mi fryzjera na 18", "Fryzjer na 18 proszę", "Fryzjera na czwartek poproszę", "Możesz przesunąć fryzjera na 18?",
    "Chcę, żebyś przesunęła fryzjera na 18", "zrób mi jutro blok na czytanie", "Anuluj fryzjera", "Wywal jogę", "O której mam fryzjera? Przesuń go na 18", "Dodałbyś dentystę jutro o 9?",
  ])("never shows a claim: %s", (question) => {
    expect(read(question)).toEqual({ isWish: true, isHeld: true, isUndo: false });
    expect(told(question, LIE)).toBe(UNCLEAR);
    expect(told(question, LIE, { canChange: false })).toBe("Tutaj nie da się teraz nic zmienić.");
  });

  it.each(["a jednak na 18", "a jednak na czwartek", "to może jutro", "na 17:15", "tak", "jogę też"])("also right after a card: %s", (question) => {
    expect(read(question, true)).toEqual({ isWish: true, isHeld: true, isUndo: false });
    expect(told(question, LIE, { hasLastCard: true })).toBe(UNCLEAR);
  });

  it("keeps a question, and says that this message changed nothing", () => {
    expect(told("Przesuń fryzjera", "Na którą godzinę?")).toBe("Na którą godzinę?\n\nTa prośba jeszcze nic nie zmieniła.");
    expect(told("Przesuń fryzjera na 18", "Gotowe, przesunięte. Coś jeszcze?")).toContain("Ta prośba jeszcze nic nie zmieniła.");
  });

  it.each(["Teraz nie mogę tego zmienić.", "Zmiany w Sporcie są wyłączone w Ustawieniach.", "Sen zapisuje się w module Nawyki i sen.", "Nie wiadomo, co zmienić w Projektach.", "Ból w klatce warto omówić z lekarzem."])("keeps: %s", (text) => {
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

describe("a wish to undo", () => {
  it.each(["Cofnij to", "cofnij", "przywróć", "odkręć to", "cofnij ostatnią zmianę", "Przywróć poprzednią godzinę", "Możesz to cofnąć?", "Jednak cofnij, proszę", "Jak to cofnąć?"])("is told where the button is: %s", (question) => {
    expect(read(question, true)).toMatchObject({ isUndo: true, isHeld: true });
    expect(told(question, "Gotowe, cofnięte.", { hasLastCard: true })).toBe("Cofniesz to przyciskiem „Cofnij” na karcie zmiany.");
    expect(told(question, "Gotowe, cofnięte.")).toBe("W tej rozmowie nie ma teraz czego cofnąć. Wszystkie zmiany są w Ustawieniach → „Ostatnie zmiany”.");
  });

  it("also when the model pointed at nothing, but a named change stays a change", () => {
    const decision = (outcome: string) => ({ outcome, requested: true, text: "Zdanie z kodu.", link: null }) as unknown as Decision;
    const undo = read("Cofnij to", true);
    expect(composeAnswer("", decision("refusal"), undo, { canChange: true, canUndo: true })).toContain("przyciskiem „Cofnij”");
    expect(composeAnswer("", decision("choice"), undo, { canChange: true, canUndo: true })).toBe("Zdanie z kodu.");
  });

  it.each(["Cofnij odhaczenie medytacji", "Cofnij odhaczenie medytacji za wczoraj", "Przywróć fryzjera", "Cofnij fryzjera na 15"])("not: %s", (question) => {
    expect(read(question, true).isUndo).toBe(false);
  });
});

describe("commands that are not about the plan", () => {
  it.each(["Skróć to do jednego zdania", "Zmień temat", "Usuń z odpowiedzi liczby", "Wstrzymaj się z radami", "Dodaj do porównania poprzedni tydzień", "Zaplanuj mi jutro", "Zaplanuj mi tydzień", "zaplanuj jutrzejszy dzień", "Możesz zaplanować mi cały następny tydzień?"])("keep the answer of the model: %s", (question) => {
    for (const hasLastCard of [false, true]) expect(told(question, "Jutro masz 3 bloki.", { hasLastCard })).toBe("Jutro masz 3 bloki.");
  });
  it.each(["Dodaj jutro o 17 blok nauka liczb", "Zmień temat bloku o 17", "Zaplanuj trening w sobotę", "Zaplanuj jutro o 9 dentystę", "Skróć odpowiedni blok", "Usuń zadanie"])("others still are: %s", (question) => {
    expect(told(question, LIE)).toBe(UNCLEAR);
  });
});

describe("readRequest", () => {
  it.each(COMMANDS.filter((c) => c.outcomes[0] === "done").map((c) => [c.text, Boolean(c.lastCard)] as const))("holds back the answer to %s", (text, hasLastCard) => {
    expect(read(text, hasLastCard).isHeld).toBe(true);
  });
  it.each([["Co mam jutro w planie?", false], ["Dzięki!", true], ["Jak śpię?", true]])("does not hold back the answer to %s", (text, hasLastCard) => {
    expect(read(text, hasLastCard)).toEqual({ isHeld: false, isWish: false, isUndo: false });
  });
});

describe("composeAnswer with a named change", () => {
  const card = { type: "change", modules: ["calendar"], title: "Blok przesunięty", openTitle: "Przesunąć blok?", rows: [["Fryzjer", "pt. 20.11 15:30", "pt. 20.11 17:00"]], link: { href: "/", label: "" } } as const;
  const decision = (outcome: string, requested: boolean) => ({ outcome, requested, text: "Zdanie z kodu.", card, ops: [], link: null }) as unknown as Decision;
  const request = read("Przesuń fryzjera na 17");

  it("what was asked for is told by code, a proposal keeps its reason", () => {
    for (const outcome of ["done", "choice", "refusal"]) expect(composeAnswer("Przesuwam fryzjera.", decision(outcome, true), request, { canChange: true, canUndo: false })).toBe("Zdanie z kodu.");
    expect(composeAnswer("Będzie spokojniej.", decision("proposal", true), request, { canChange: true, canUndo: false })).toBe("Będzie spokojniej.");
    expect(composeAnswer("", decision("proposal", true), request, { canChange: true, canUndo: false })).toBe("Zdanie z kodu.");
    expect(composeAnswer("Będzie spokojniej.", decision("choice", false), request, { canChange: true, canUndo: false })).toBe("Będzie spokojniej.");
    expect(composeAnswer("Będzie spokojniej.", decision("refusal", false), request, { canChange: true, canUndo: false })).toBe("Będzie spokojniej.\n\nZdanie z kodu.");
  });

  it("the times of the card and of the list count as known numbers", () => {
    const texts = changeTexts(["[B4] blok Nauka: czwartek 2026-11-19, 7:15–8:00"], decision("proposal", false));
    expect(unverifiedNumbers("W czwartek 19.11 o 7:15 masz naukę, a fryzjer lepiej o 17:00.", [], texts)).toEqual([]);
    expect(unverifiedNumbers("Lepiej o 18:20, nr 4.", [], texts)).toEqual(["18:20", "4"]);
  });
});

describe("wholeSentences", () => {
  it.each([
    ["Śpisz 7 h. [[N1]] Potem bie", "Śpisz 7 h. [[N1]]"],
    ["Termin to 1.12 i nic", ""],
    ["Plan:\n| pn. | bieg |\n| wt. | si", "Plan:\n| pn. | bieg |"],
    ["Raz.\n1. Dwa.\n2.", "Raz.\n1. Dwa."],
    ["Raz. To ok. 5 km i", "Raz."],
    ["Raz. Przesuń np. Siłownię", "Raz."],
    ["Raz. Blok pt. Długi", "Raz."],
    ["Jest lepszy postęp. Dalej", "Jest lepszy postęp."],
    ["Warto **spać dłużej. Także w", "Warto **spać dłużej.**"],
    ["Całość. Cała!", "Całość. Cała!"],
  ])("%j", (text, expected) => {
    expect(wholeSentences(text)).toBe(expected);
  });
});
