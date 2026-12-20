import type { PlaceKind } from "./pick-place";

const SEEN: [string, string, string] = ["Co tu widać?", "Co się zmieniło od zeszłego tygodnia?", "Na co zwrócić uwagę?"];

// Fixed by the kind of place; the third one asks for a change where the mockup does
const SUGGESTIONS: Record<PlaceKind, [string, string, string]> = {
  block: ["Czy to się zmieści?", "Od czego zacząć?", "Przesuń na później"],
  free: ["Co tu się zmieści?", "Lepiej zostawić wolne?", "Wstaw tu blok"],
  task: ["Od czego zacząć?", "Ile to zajmie?", "Przenieś na jutro"],
  habit: ["Kiedy wypada najczęściej?", "Czy seria jest zagrożona?", "Odhacz na dziś"],
  project: ["Zdążę w terminie?", "Co mnie blokuje?", "Przesuń termin o tydzień"],
  row: SEEN,
  section: SEEN,
};

export const suggestionsFor = (kind: PlaceKind) => SUGGESTIONS[kind];
