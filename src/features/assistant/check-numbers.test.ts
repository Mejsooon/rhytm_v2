import { describe, expect, it } from "vitest";

import { unverifiedNumbers } from "./check-numbers";

const check = (answer: string, fact = "", ...texts: string[]) => unverifiedNumbers(answer, [{ id: "K3", text: fact }], texts);

describe("unverifiedNumbers", () => {
  it("returns numbers and times found nowhere, as written", () => {
    expect(check("Śpisz 7:35 h, 1 240 zł, 42,4 km, 17.11, 48%.", "Bloki: 12")).toEqual(["7:35", "1 240", "42,4", "17.11", "48%"]);
  });

  it("accepts numbers from facts, the header and the user's texts", () => {
    expect(check("7:35 h, 1 240 zł, 42,4 km i 48%, dziś 17.11, cel 9.", "7:35 h; 1 240 zł; 42,4 km (48%)", "Dziś jest wtorek, 17 listopada 2026, godzina 16:05.", "Chcę 9 bloków")).toEqual([]);
  });

  it.each([
    ["07:35 i 01.12", "7:35, 1.12"],
    ["1240 zł", "1\u00a0240,00 zł"],
    ["12 km", "12,0 km"],
    ["o 7", "7:00–9:00"],
    ["20 listopada i 20.11", "termin 20.11.2026"],
    ["od 4 do 17 listopada", "(4.11–17.11)"],
    ["między 4 a 17 listopada", "(4.11–17.11)"],
    ["od 4 do 17.11", "(4.11–17.11)"],
    ["17 i 18 listopada", "17.11, 18.11"],
    ["noc z 15.11 na 16.11", "noc 15/16.11"],
    ["noc z 30.11 na 1.12", "noc 30/01.12"],
    ["17.11.2026", "Dziś jest wtorek, 17 listopada 2026"],
    ["7 godzin i 5 minut", "7:05 h"],
    ["7 h 5 min", "7:05 h"],
    ["7:00 h", "7 h"],
    ["Masz 81 na 100", "17 z 100 (81%)"],
  ])("treats %s as the same as %s", (answer, fact) => {
    expect(check(answer, fact)).toEqual([]);
  });

  it.each([
    ["o 23:00", "23 bloki"],
    ["o 7:00", "7 bloków"],
    ["5,12 km", "bieg 5.12"],
    ["1,5 km", "termin 1.5"],
    ["1,05 km", "1,5 km"],
    ["1.10", "1.1"],
    ["7:05", "7:50"],
    ["17%", "17 bloków"],
    ["5", "15, 5:30, 51"],
  ])("tells %s from %s", (answer, fact) => {
    expect(check(answer, fact)).toHaveLength(1);
  });

  it("ignores markers and number words", () => {
    expect(check("Dwa bloki [[K3]][[K12]] i trzy noce [[N1]]", "brak")).toEqual([]);
    expect(check("Masz 5[[K3]] 240", "5 i 240")).toEqual([]);
  });

  it("does not flag the emergency phone numbers from the instructions", () => {
    expect(check("Zadzwoń pod 112 albo 116 123.")).toEqual([]);
    for (const unit of ["zł", "km", "kg", "min", "kcal", "h"]) expect(check(`Masz 112 ${unit}.`)).toEqual(["112"]);
    expect(check("To 112%.")).toEqual(["112%"]);
  });

  it("takes general knowledge that says so, but not a number about the person in the same sentence", () => {
    expect(check("Ogólnie przyjmuje się 1,6–2,2 g białka na kilogram. Zwykle zaleca się 7–9 h snu.")).toEqual([]);
    expect(check("Ogólnie zaleca się 8 h. Masz 6 h.")).toEqual(["6"]);
    expect(check("Ogólnie przyjmuje się 8 h, a Ty śpisz 6 h.")).toEqual(["8", "6"]);
    expect(check("Ogólnie śpisz 5:10 h.")).toEqual(["5:10"]);
    expect(check("Twoje tempo to 5:10.")).toEqual(["5:10"]);
  });

  it.each([
    ["W tym tygodniu było 43 km biegu. [[S1]] Ogólnie zaleca się wzrost o 10%.", ["43"]],
    ["W tym tygodniu było 43 km biegu. Ogólnie zaleca się wzrost o 10%.", ["43"]],
    ["Ogólnie średni sen to 6:12 h. [[S1]]", ["6:12"]],
    ["Ogólnie zaleca się 6:12 h. [[S1]]", ["6:12"]],
    ["Ogólnie średni sen to 6:12 h.", ["6:12"]],
    ["Waga spadła o 4 kg, co ogólnie jest dobrym wynikiem.", ["4"]],
    ["Waga spadła o 4 kg, a przyjmuje się 2 kg.", ["4", "2"]],
  ])("never lets a number about the person through next to general knowledge: %s", (answer, expected) => {
    expect(check(answer)).toEqual(expected);
  });

  it("general knowledge ends at the next clause", () => {
    expect(check("Ogólnie zaleca się 8 h, średnia wyszła 6 h.")).toEqual(["6"]);
    expect(check("Ogólnie przyjmuje się, że potrzeba 7–9 h snu.")).toEqual([]);
  });

  it("takes a sum, a difference and a double of amounts that were just shown", () => {
    const fact = "72,5 kg, 70 kg, 446 g";
    expect(check("Było 72,5 kg, wcześniej 70 kg. Ciężar wzrósł o 2,5 kg.", fact)).toEqual([]);
    expect(check("Weź podwójną porcję, czyli 892 g.", fact)).toEqual([]);
    expect(check("Było 72,5 kg, wcześniej 70 kg. Ciężar wzrósł o 3,5 kg.", fact)).toEqual(["3,5"]);
    expect(check("Było 72,5 kg, wcześniej 70 kg. Przybyło 2,5 km.", fact)).toEqual(["2,5"]);
    expect(check("Porcja to 892 g.", fact)).toEqual(["892"]);
  });

  it("does not count the numbers of a list, but reads what is in it and in a table", () => {
    expect(check("1. Bieg\n2. Sen\n3) Nauka 45 min")).toEqual(["45"]);
    expect(check("| pn. | 8:00 |\n| wt. | 9:00 |", "8:00")).toEqual(["9:00"]);
  });

  it("returns each number once, at most five", () => {
    expect(check("3, 3, 03, 4, 5, 6, 7, 8")).toEqual(["3", "4", "5", "6", "7"]);
  });
});

describe("numbers from the web", () => {
  const page = (id: string, text: string, date: string | null = null) => ({ id, text, date, title: "" });
  const pages = [page("E1", "Protein intake of 1.6 g/kg, up to 2,200 kcal, study of 12 people.", "2026-05-04"), page("E2", "Egzamin trwa 120 minut. Updated on March 3, 2027.")];
  const check = (answer: string, counted: string[] = []) => unverifiedNumbers(answer, [{ id: "K1", text: "Waga 72 kg" }], [], { pages, counted });

  it("need the page that has them in the same sentence", () => {
    expect(check("Egzamin trwa 120 minut. [[E2]]")).toEqual([]);
    expect(check("Egzamin trwa 120 minut.")).toEqual(["120"]);
    expect(check("Egzamin trwa 120 minut. [[E1]]")).toEqual(["120"]);
    expect(check("Egzamin jest trudny. [[E2]] Trwa 120 minut.")).toEqual(["120"]);
    expect(check("Egzamin trwa 90 minut. [[E2]]")).toEqual(["90"]);
    // Calling it general knowledge does not help when a page is named
    expect(check("Ogólnie zaleca się 5 g. [[E1]]")).toEqual(["5"]);
  });

  it("one source at the end stands for the sentences before it in the same paragraph", () => {
    expect(check("Przegląd podaje 1,6 g. To dużo. [[E1]]")).toEqual([]);
    expect(check("Przegląd podaje 1,6 g.\n\nTo dużo. [[E1]]")).toEqual(["1,6"]);
  });

  it("a sentence that points only to pages takes no number from the data", () => {
    expect(check("Zaleca się 72 g. [[E1]]")).toEqual(["72"]);
    expect(check("Zaleca się 1,6 g, a waga to 72 kg. [[E1]] [[K1]]")).toEqual([]);
  });

  it("are read in the way that pages write them", () => {
    expect(check("To 1,6 g i 2200 kcal, strona z 4.05.2026. [[E1]]")).toEqual([]);
    expect(check("Zmiana wchodzi 3 marca 2027. [[E2]]")).toEqual([]);
  });

  it("in a table belong to the sentence under it", () => {
    const table = "| Egzamin | Czas |\n|---|---|\n| A | 120 min |";
    expect(check(`${table}\n\nTak podaje organizator. [[E2]]`)).toEqual([]);
    expect(check(`${table}\n\nTak jest.`)).toEqual(["120"]);
  });

  it("in the note under the answer only those without a link to check", () => {
    const note = (answer: string) => unverifiedNumbers(answer, [{ id: "K1", text: "Waga 72 kg" }], [], { pages, counted: [] }, true);
    expect(note("Opady to 77.8 mm. [[E2]]")).toEqual([]);
    expect(note("| A | 77,8 mm |\n\nTak podaje urząd. [[E2]]")).toEqual([]);
    const counted = "Zakres to 1,2–1,6 g na kg. [[E1]] Przy wadze 72 kg to 86,4–115,2 g dziennie.";
    expect([note(counted), check(counted)]).toEqual([[], ["1,2", "86,4", "115,2"]]);
    expect(note("Zaleca się 1,6 g. [[E1]] Masz 43 km.")).toEqual(["43"]);
    // One times itself is no proof
    expect(note("W 1 badaniu. [[E1]] Masz 43 km.")).toEqual(["43"]);
    // The data could be its source too
    expect(note("Waga to 73 kg. [[E1]] [[K1]]")).toEqual(["73"]);
    expect(note("Zaleca się 1,6 g. [[K1]] Masz 43 km.")).toEqual(["1,6", "43"]);
  });

  it("counted with one of them need a page too", () => {
    expect(check("Dla Ciebie to 115,2 g. [[E1]]", ["115,2"])).toEqual([]);
    expect(check("Dla Ciebie to 115,2 g.", ["115,2"])).toEqual(["115,2"]);
  });
});
