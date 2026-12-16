import { describe, expect, it } from "vitest";

import { refsToClone } from "./database-refs";

const baza = (id: string, ref: string, from = "") => ({ id, type: "database", props: { ref, from } });

describe("refsToClone", () => {
  it("baza wklejona drugi raz staje się kopią, także gdy stoi wyżej niż oryginał", () => {
    expect(refsToClone([baza("nowy", "x"), baza("stary", "x")], new Map([["x", "stary"]]))).toEqual([{ blockId: "nowy", from: "x" }]);
  });
  it("wycięta i wklejona baza zostaje sobą", () => {
    expect(refsToClone([baza("nowy", "x")], new Map([["x", "stary"]]))).toEqual([]);
  });
  it("baza założona przed chwilą nie jest obca, a baza z innej strony jest", () => {
    expect(refsToClone([baza("a", "moja"), baza("b", "obca")], new Map([["moja", ""]]))).toEqual([{ blockId: "b", from: "obca" }]);
  });
  it("blok z samym `from` czeka na kopię, a zagnieżdżone bazy też się liczą", () => {
    const lista = { id: "l", type: "toggleListItem", children: [baza("w", "x")] };
    expect(refsToClone([baza("a", "", "z"), baza("s", "x"), lista], new Map([["x", "s"]]))).toEqual([{ blockId: "a", from: "z" }, { blockId: "w", from: "x" }]);
  });
});
