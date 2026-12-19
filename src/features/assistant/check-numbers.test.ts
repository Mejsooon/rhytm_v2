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

  it("does not count the numbers of a list, but reads what is in it and in a table", () => {
    expect(check("1. Bieg\n2. Sen\n3) Nauka 45 min")).toEqual(["45"]);
    expect(check("| pn. | 8:00 |\n| wt. | 9:00 |", "8:00")).toEqual(["9:00"]);
  });

  it("returns each number once, at most five", () => {
    expect(check("3, 3, 03, 4, 5, 6, 7, 8")).toEqual(["3", "4", "5", "6", "7"]);
  });
});
