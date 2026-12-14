// Buduje src/features/food/library-data.ts z listy scripts/food-library.txt i tabel USDA FoodData Central.
// Użycie: node scripts/food-library.mjs <katalog z rozpakowanymi ZIP-ami CSV> [--opisy]
// ZIP-y ze strony https://fdc.nal.usda.gov/download-datasets: SR Legacy 2018-04, Foundation 2026-10-29,
// Survey FNDDS 2024-10-31 i Branded 2026-10-29. Dwa ostatnie uzupełniają to, czego nie ma w SR Legacy (twaróg, kefir, pierogi).
// --opisy wypisuje polską nazwę obok opisu USDA, do sprawdzenia listy.
import { createReadStream, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

const katalog = process.argv[2];
if (!katalog) throw new Error("Podaj katalog z rozpakowanymi plikami CSV z USDA");

const produkty = [];
let dzial = "";
for (const wiersz of readFileSync("scripts/food-library.txt", "utf8").split(/\r?\n/)) {
  if (wiersz.startsWith("@")) dzial = wiersz.slice(1).trim();
  if (!/^\d/.test(wiersz)) continue;
  const [fdc, nazwa, miara = "", jednostka = ""] = wiersz.split("|");
  const odstep = miara.lastIndexOf(" ");
  produkty.push({
    fdc, nazwa, dzial,
    miara: miara ? miara.slice(0, odstep) : null,
    waga: miara ? Number(miara.slice(odstep + 1)) : null,
    jednostka: jednostka.startsWith("ml") ? "ml" : "g",
    // Tabele USDA są na 100 g; przy płynach gęstość przelicza je na 100 ml
    gestosc: Number(jednostka.split(" ")[1] ?? 1),
  });
}

// Numery składników: SR Legacy, Foundation i Branded mają 1008…, FNDDS stare 208…; Foundation czasem tylko energię Atwatera i inny tłuszcz
const SKLADNIKI = {
  kcal: ["1008", "208", "2048", "2047"], b: ["1003", "203"], t: ["1004", "204", "1085"], w: ["1005", "205"],
};
const szukane = new Map(produkty.map((p) => [p.fdc, {}]));
const opisy = new Map();
for (const plik of readdirSync(katalog, { recursive: true })) {
  const tabela = plik.match(/[\\/](food|food_nutrient)\.csv$/)?.[1];
  if (!tabela) continue;
  for await (const wiersz of createInterface({ input: createReadStream(join(katalog, plik)) })) {
    const pola = wiersz.slice(1, -1).split('","');
    if (tabela === "food") { if (szukane.has(pola[0])) opisy.set(pola[0], pola[2]); }
    else if (pola[3] !== "") { const w = szukane.get(pola[1]); if (w) w[pola[2]] = Number(pola[3]); }
  }
}

const wiersze = produkty.map((p) => {
  const tabela = szukane.get(p.fdc);
  const na100 = (klucz, miejsca) => {
    const numer = SKLADNIKI[klucz].find((n) => n in tabela);
    if (!numer) throw new Error(`Brak wartości ${klucz}: ${p.fdc} ${p.nazwa}`);
    return Number((Math.max(0, tabela[numer]) * p.gestosc).toFixed(miejsca));
  };
  // Baza przyjmuje do 900 kcal; smalec ma w tabelach 902
  return [Number(p.fdc), p.nazwa, p.jednostka, Math.min(900, na100("kcal", 0)), na100("b", 1), na100("t", 1), na100("w", 1), p.miara, p.waga, p.dzial];
});

if (process.argv.includes("--opisy")) {
  for (const w of wiersze) console.log(`${w[0]} | ${w[1]} | ${opisy.get(String(w[0]))} | ${w.slice(3, 7).join(" ")} | ${w[7] ?? ""} ${w[8] ?? ""}`);
} else {
  writeFileSync(
    "src/features/food/library-data.ts",
    `// Plik wygenerowany przez scripts/food-library.mjs z tabel USDA FoodData Central. Nie poprawiaj ręcznie.
import type { Aisle } from "./library";
import type { Measure } from "./measures";

// fdc, nazwa, jednostka, kcal, białko, tłuszcz, węgle (na 100 g albo ml), miara, jej waga, dział
export const LIBRARY_DATA: [number, string, "g" | "ml", number, number, number, number, Measure | null, number | null, Aisle][] = [
${wiersze.map((w) => JSON.stringify(w)).join(",\n")},
];
`,
  );
  console.log(`${wiersze.length} produktów`);
}
