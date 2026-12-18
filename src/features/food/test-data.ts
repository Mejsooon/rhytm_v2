// Data from the Food mockups (Tuesday 17.11.2026, 72 kg, maintenance) for tests and screen previews
import type { IsoDate } from "@/components/controls/calendar-math";
import type { Aisle } from "./library";
import type { Measure } from "./measures";
import { entryValue, foodIndex, type Entry, type FoodData, type Meal, type Product, type Recipe, type Training } from "./model";

// [id, name, unit, kcal, P, F, C, aisle, measure, weight]
const PRODUCTS: [string, string, "g" | "ml", number, number, number, number, Aisle, Measure | null, number | null][] = [
  ["p-ban", "Banan", "g", 89, 1.1, 0.3, 22.8, "warzywa", "szt.", 120],
  ["p-kur", "Pierś z kurczaka", "g", 110, 23, 1.5, 0, "mieso", null, null],
  ["p-ryz", "Ryż jaśminowy", "g", 352, 7, 0.6, 79, "zboza", null, null],
  ["p-sky", "Skyr naturalny", "g", 63, 11, 0.2, 4, "nabial", null, null],
  ["p-owi", "Płatki owsiane", "g", 372, 13, 7, 60, "zboza", null, null],
  ["p-jaj", "Jajko", "g", 143, 12.6, 9.9, 0.7, "nabial", "szt.", 60],
  ["p-awo", "Awokado", "g", 160, 2, 15, 9, "warzywa", "szt.", 125],
  ["p-los", "Łosoś", "g", 208, 20, 13, 0, "mieso", null, null],
  ["p-gra", "Granola", "g", 450, 9, 15, 66, "zboza", null, null],
  ["p-bor", "Borówki", "g", 57, 0.7, 0.3, 14, "warzywa", null, null],
  ["p-mle", "Mleko 2%", "ml", 51, 3.3, 2, 4.9, "nabial", null, null],
  ["p-odz", "Odżywka białkowa", "g", 393, 75, 6, 9.5, "inne", null, null],
  ["p-cyn", "Cynamon", "g", 247, 4, 1.2, 55, "inne", "szczypta", 1],
  ["p-mas", "Masło", "g", 735, 0.7, 81, 0.7, "nabial", null, null],
  ["p-chl", "Chleb żytni", "g", 230, 6.5, 1.8, 42, "zboza", "kromka", 35],
  ["p-szc", "Szczypiorek", "g", 30, 3.3, 0.7, 2.8, "warzywa", null, null],
  ["p-ter", "Sos teriyaki", "ml", 89, 5.9, 0, 15.6, "inne", null, null],
  ["p-bro", "Brokuł", "g", 34, 2.8, 0.4, 4.4, "warzywa", null, null],
  ["p-sez", "Sezam", "g", 573, 17.7, 49.7, 23.4, "inne", null, null],
  ["p-mio", "Miód", "g", 304, 0.3, 0, 82, "inne", null, null],
  ["p-mak", "Makaron pełnoziarnisty", "g", 350, 13, 2.5, 64, "zboza", null, null],
  ["p-tun", "Tuńczyk w sosie własnym", "g", 116, 26, 1, 0, "mieso", "puszka", 120],
  ["p-pom", "Pomidory krojone", "g", 21, 1, 0.2, 4, "warzywa", null, null],
  ["p-czo", "Czosnek", "g", 149, 6.4, 0.5, 33, "warzywa", "ząbek", 3],
  ["p-oli", "Oliwa", "ml", 820, 0, 91, 0, "inne", null, null],
  ["p-rsu", "Ryż do sushi", "g", 360, 6.5, 0.6, 80, "zboza", null, null],
  ["p-eda", "Edamame", "g", 125, 11, 5, 9, "warzywa", null, null],
  ["p-ogo", "Ogórek", "g", 15, 0.7, 0.1, 3, "warzywa", "szt.", 200],
  ["p-soj", "Sos sojowy", "ml", 60, 8, 0.5, 6, "inne", null, null],
  ["p-sal", "Mix sałat", "g", 20, 1.5, 0.2, 3.5, "warzywa", null, null],
  ["p-fet", "Feta light", "g", 160, 17, 9, 2, "nabial", null, null],
  ["p-pmk", "Pomidorki koktajlowe", "g", 18, 0.9, 0.2, 3.9, "warzywa", null, null],
  ["p-mor", "Masło orzechowe", "g", 600, 25, 50, 16, "inne", null, null],
];
export const products: Product[] = PRODUCTS.map(([id, name, unit, kcal, p, f, c, aisle, measure, weight]) => ({
  id, libraryKey: id, name, unit, per100: { kcal, p, f, c }, measure, weight, aisle, createdAt: "2026-11-01T08:00:00Z",
}));

// [id, name, meal, minutes, eaten this month, favorite, ingredients [product, amount, in measure], steps]
const RECIPES: [string, string, Meal, number, number, boolean, [string, number, boolean?][], string[]][] = [
  ["ow", "Owsianka proteinowa z bananem", "br", 10, 14, true, [["p-owi", 58], ["p-mle", 287], ["p-odz", 27], ["p-ban", 0.5, true], ["p-cyn", 1, true]], ["Zagotuj mleko i wsyp płatki, gotuj 3 minuty, mieszając.", "Zdejmij z ognia, wmieszaj odżywkę białkową.", "Dodaj pokrojonego banana i posyp cynamonem."]],
  ["skyr", "Skyr z owocami i granolą", "sn", 5, 11, true, [["p-sky", 187], ["p-bor", 50], ["p-gra", 33], ["p-mio", 5]], ["Przełóż skyr do miseczki.", "Dodaj borówki i granolę, polej miodem."]],
  ["kur", "Kurczak teriyaki z ryżem", "lu", 30, 9, true, [["p-kur", 150], ["p-ryz", 79], ["p-ter", 22], ["p-bro", 179], ["p-sez", 10], ["p-oli", 6]], ["Pokrój kurczaka w kostkę i podsmaż na oliwie 6–7 minut.", "Ugotuj ryż, brokuł gotuj na parze 5 minut.", "Wlej sos teriyaki do kurczaka, duś 2 minuty i posyp sezamem."]],
  ["shk", "Shake potreningowy", "sn", 3, 8, false, [["p-mle", 119], ["p-odz", 35], ["p-ban", 1, true], ["p-mor", 8]], ["Wrzuć wszystko do blendera i dolej 150 ml zimnej wody.", "Miksuj 30 sekund i od razu wypij."]],
  ["jaj", "Jajecznica na maśle z awokado", "br", 10, 6, false, [["p-jaj", 3, true], ["p-mas", 5], ["p-awo", 0.5, true], ["p-chl", 1, true], ["p-szc", 5]], ["Rozgrzej masło na małym ogniu.", "Wbij jajka i mieszaj powoli, aż się zetną.", "Podaj z awokado na chlebie, posyp szczypiorkiem."]],
  ["mak", "Makaron z tuńczykiem i pomidorami", "lu", 20, 5, false, [["p-mak", 90], ["p-tun", 1, true], ["p-pom", 190], ["p-czo", 2, true], ["p-oli", 9]], ["Ugotuj makaron al dente.", "Na oliwie podsmaż czosnek, dodaj pomidory i duś 8 minut.", "Wmieszaj tuńczyka i makaron, dopraw pieprzem."]],
  ["bow", "Bowl z łososiem", "di", 25, 4, false, [["p-los", 120], ["p-rsu", 60], ["p-eda", 38], ["p-ogo", 0.5, true], ["p-soj", 11], ["p-sez", 10]], ["Ugotuj ryż i lekko go przestudź.", "Upiecz łososia 12 minut w 200°C.", "Ułóż w misce ryż, łososia, edamame i ogórek, polej sosem i posyp sezamem."]],
  ["sal", "Sałatka z kurczakiem i fetą", "di", 15, 3, false, [["p-kur", 80], ["p-sal", 150], ["p-fet", 76], ["p-pmk", 115], ["p-oli", 11], ["p-mio", 9]], ["Podsmaż kurczaka i pokrój w paski.", "Wymieszaj sałatę, pomidorki i pokruszoną fetę.", "Dodaj kurczaka i skrop oliwą wymieszaną z miodem."]],
];
export const recipes: Recipe[] = RECIPES.map(([id, name, meal, timeMin, cooked, favorite, items, steps], i) => ({
  id, name, meal, timeMin, cooked, favorite, servings: 1, steps, createdAt: `2026-11-0${9 - i}T08:00:00Z`,
  items: items.map(([productId, qty, m]) => ({ productId, qty, inMeasure: m ?? false })),
}));

let counter = 0;
// qty: recipe servings or product grams; w = amount in the measure
export function entry(date: IsoDate, meal: Meal, id: string, qty: number, status: Entry["status"] = "plan", inMeasure: number | null = null): Entry {
  const recipe = recipes.some((r) => r.id === id);
  counter += 1;
  return {
    id: `e${counter}`, date, meal, position: counter, recipeId: recipe ? id : null, productId: recipe ? null : id, qty, measureQty: inMeasure, status,
    eatenAt: status === "eaten" ? `${date}T09:00:00Z` : null, snap: null, createdAt: `${date}T08:00:00Z`,
  };
}

const workout = (title: string, kind: Training["kind"], kcal: number, status: Training["status"], startMin: number, durationMin: number): Training => ({
  key: `s:${title}`, title, kind, kcal, missing: null, status, startMin, durationMin, href: "/sport",
});

// Week 16–22.11 from CMNutritionPlan: Monday eaten, today Tuesday, Sunday empty
export function foodData(changes: Partial<FoodData> = {}): FoodData {
  const [mon, tue, wed, thu, fri, sat] = ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21"];
  const data: FoodData = {
    today: tue, nowMin: 600, weekStart: "mon", clock: "24", week: 0, weightKg: 72,
    goals: [{ validFrom: "2026-11-01", baseKcal: 2400, goal: "keep", own: false, proteinG: 130, fatG: 70 }],
    products, recipes, gone: { products: [], recipes: [] },
    entries: [
      entry(mon, "br", "jaj", 1.5, "eaten"), entry(mon, "lu", "kur", 1.5, "eaten"), entry(mon, "sn", "shk", 1, "eaten"), entry(mon, "sn", "p-bor", 150, "eaten"), entry(mon, "di", "bow", 1, "eaten"),
      entry(tue, "br", "ow", 1, "eaten"), entry(tue, "lu", "kur", 1), entry(tue, "sn", "skyr", 1), entry(tue, "sn", "p-ban", 120, "eaten", 1),
      entry(wed, "br", "ow", 1.5), entry(wed, "br", "p-bor", 80), entry(wed, "lu", "kur", 1), entry(wed, "sn", "skyr", 1), entry(wed, "di", "sal", 1),
      entry(thu, "br", "ow", 1), entry(thu, "lu", "mak", 1), entry(thu, "sn", "shk", 1), entry(thu, "di", "kur", 1.5), entry(thu, "di", "p-ryz", 60),
      entry(fri, "br", "ow", 1), entry(fri, "lu", "kur", 1.5), entry(fri, "sn", "skyr", 1), entry(fri, "di", "sal", 1), entry(fri, "di", "p-kur", 130),
      entry(sat, "br", "ow", 1.5), entry(sat, "lu", "kur", 1), entry(sat, "lu", "p-ryz", 120), entry(sat, "sn", "skyr", 1.5), entry(sat, "di", "mak", 1),
    ],
    trainings: {
      [mon]: [workout("Push", "gym", 360, "done", 960, 60)],
      [tue]: [workout("Bieg 10 km", "run", 720, "planned", 1080, 60)],
      [thu]: [workout("Tenis", "other", 570, "planned", 1080, 75)],
      [fri]: [workout("Pull", "gym", 290, "planned", 960, 60)],
      [sat]: [workout("Długi bieg 14 km", "run", 1010, "planned", 600, 90)],
    },
    shopping: ["p-cyn", "p-oli", "p-czo", "p-sez", "p-ter", "p-mio"].map((productId) => ({ productId, atHome: true, boughtQty: 0, boughtAt: null })),
    ...changes,
  };
  // Eaten entries have a snapshot, as in the database
  const index = foodIndex(data);
  const { entries } = data;
  return { ...data, entries: entries.map((e) => (e.status === "eaten" && !e.snap ? { ...e, snap: entryValue(e, index) } : e)) };
}
