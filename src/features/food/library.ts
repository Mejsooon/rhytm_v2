// Biblioteka produktów spożywczych (wartości z USDA FoodData Central), szukanie bez polskich znaków i dział po nazwie
import { LIBRARY_DATA } from "./library-data";
import type { Measure } from "./measures";

export type { Measure } from "./measures";
export type Aisle = "nabial" | "mieso" | "warzywa" | "zboza" | "inne";
// Wartości na 100 g albo 100 ml; weight to waga jednej miary w g albo ml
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

// Kluczem jest numer USDA: zapisuje się w bazie użytkownika, więc poprawka polskiej nazwy nie może go zmienić
export const FOOD_LIBRARY: LibraryProduct[] = LIBRARY_DATA.map(([fdc, name, unit, kcal, p, f, c, measure, weight, aisle]) => ({
  key: String(fdc), fdc, name, unit, kcal, p, f, c, measure, weight, aisle,
}));

// Małe litery bez polskich znaków
export function plain(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l");
}

const words = (name: string) => plain(name).split(/[^a-z0-9]+/).filter((w) => w.length > 2);

// Ten sam wyraz w innej odmianie: wspólny początek i najwyżej dwie inne litery na końcu („pomidor” i „pomidory”)
function sameWord(a: string, b: string): boolean {
  const rdzen = Math.max(4, Math.max(a.length, b.length) - 2);
  return a === b || (a.length >= rdzen && b.length >= rdzen && a.slice(0, rdzen) === b.slice(0, rdzen));
}

// Dział własnego produktu: jak u produktów z biblioteki o podobnej nazwie, inaczej „inne”
export function guessAisle(name: string): Aisle {
  const szukane = words(name);
  // Najpierw wyraz główny („Ser …”), potem każdy inny; przy kilku działach wygrywa najczęstszy
  for (const ile of [1, Infinity]) {
    for (const w of szukane) {
      const licznik = new Map<Aisle, number>();
      for (const p of FOOD_LIBRARY) {
        if (words(p.name).slice(0, ile).some((x) => sameWord(w, x))) licznik.set(p.aisle, (licznik.get(p.aisle) ?? 0) + 1);
      }
      if (licznik.size) return [...licznik].sort((a, b) => b[1] - a[1])[0][0];
    }
  }
  return "inne";
}
