// Food product library (values from USDA FoodData Central), search without Polish letters and aisle by name
import { LIBRARY_DATA } from "./library-data";
import type { Measure } from "./measures";

export type { Measure } from "./measures";
export type Aisle = "nabial" | "mieso" | "warzywa" | "zboza" | "inne";
// Values per 100 g or 100 ml; weight is the weight of one measure in g or ml
export type LibraryProduct = {
  key: string;
  fdc: number;
  name: string;
  unit: "g" | "ml";
  kcal: number;
  p: number;
  f: number;
  c: number;
  measure: Measure | null;
  weight: number | null;
  aisle: Aisle;
};

// The key is the USDA number: it is saved in the user's database, so fixing a Polish name must not change it
export const FOOD_LIBRARY: LibraryProduct[] = LIBRARY_DATA.map(([fdc, name, unit, kcal, p, f, c, measure, weight, aisle]) => ({
  key: String(fdc), fdc, name, unit, kcal, p, f, c, measure, weight, aisle,
}));

// Lower case without Polish letters
export function plain(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l");
}

export const words = (name: string) => plain(name).split(/[^a-z0-9]+/).filter((word) => word.length > 2);

// The same word in another form: a shared start and at most two different letters at the end ("pomidor" and "pomidory")
export function sameWord(a: string, b: string): boolean {
  const stem = Math.max(4, Math.max(a.length, b.length) - 2);
  return a === b || (a.length >= stem && b.length >= stem && a.slice(0, stem) === b.slice(0, stem));
}

const LIBRARY_WORDS = FOOD_LIBRARY.map(({ name, aisle }) => ({ aisle, words: words(name) }));

// Aisle of an own product: as for library products with a similar name, otherwise "inne"
export function guessAisle(name: string): Aisle {
  const search = words(name);
  // The head word first ("Ser …"), then every other one; with several aisles the most frequent wins
  for (const count of [1, Infinity]) {
    for (const word of search) {
      const counter = new Map<Aisle, number>();
      for (const p of LIBRARY_WORDS) {
        if (p.words.slice(0, count).some((x) => sameWord(word, x))) counter.set(p.aisle, (counter.get(p.aisle) ?? 0) + 1);
      }
      if (counter.size) return [...counter].sort((a, b) => b[1] - a[1])[0][0];
    }
  }
  return "inne";
}
