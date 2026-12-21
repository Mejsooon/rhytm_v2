import { describe, expect, it } from "vitest";

import { suggestionsFor } from "./suggestions";

describe("suggestionsFor", () => {
  it("every kind of place has three, the third one a change where the mockup has it", () => {
    expect(suggestionsFor("block")).toEqual(["Czy to się zmieści?", "Od czego zacząć?", "Przesuń na później"]);
    expect(suggestionsFor("free")).toEqual(["Co tu się zmieści?", "Lepiej zostawić wolne?", "Wstaw tu blok"]);
    expect(suggestionsFor("project")).toEqual(["Zdążę w terminie?", "Co mnie blokuje?", "Przesuń termin o tydzień"]);
    expect(suggestionsFor("habit")).toEqual(["Kiedy wypada najczęściej?", "Czy seria jest zagrożona?", "Odhacz na dziś"]);
    expect(suggestionsFor("task")).toEqual(["Od czego zacząć?", "Ile to zajmie?", "Przenieś na jutro"]);
    for (const kind of ["row", "section"] as const) expect(suggestionsFor(kind)).toEqual(["Co tu widać?", "Co się zmieniło od zeszłego tygodnia?", "Na co zwrócić uwagę?"]);
  });
});
