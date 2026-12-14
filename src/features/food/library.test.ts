import { describe, expect, it } from "vitest";
import { FOOD_LIBRARY, guessAisle, plain } from "./library";

// Energia nie wynika z 4/9/4: kcal z alkoholu i kwasu octowego
const ALKOHOL = [
  "Ocet balsamiczny", "Ocet jabłkowy", "Ocet spirytusowy", "Ocet winny czerwony", "Piwo jasne", "Piwo mocne", "Piwo lekkie", "Wino czerwone wytrawne",
  "Wino białe wytrawne", "Wino różowe", "Wino musujące", "Wino białe słodkie", "Wino deserowe słodkie", "Wódka 40%", "Whisky 43%", "Gin 45%",
  "Rum 40%", "Likier kawowy", "Likier kawowo-śmietankowy", "Cydr",
];
// Słodziki dają mniej niż 4 kcal/g
const SLODZIKI = [
  "Ksylitol", "Erytrytol", "Guma do żucia bez cukru",
];
// Błonnik i kwasy liczą się w węglach, a prawie nie dają energii; przy kilku kcal liczy się też zaokrąglenie
const BLONNIK = [
  "Cytryna", "Limonka", "Skórka z cytryny", "Kapusta biała gotowana", "Kapusta włoska", "Kapusta pekińska", "Kapusta pak choi", "Kimchi",
  "Brokuł", "Brokuł mrożony", "Kalafior", "Kalafior gotowany", "Kalafior mrożony", "Brukselka", "Jarmuż", "Jarmuż gotowany",
  "Kalarepa", "Kalarepa gotowana", "Sałata masłowa", "Sałata rzymska", "Sałata zielona karbowana", "Sałata czerwona", "Rukola", "Roszponka",
  "Szpinak", "Szpinak gotowany", "Szpinak mrożony", "Boćwina", "Boćwina gotowana", "Botwina gotowana", "Liście buraka (botwina)", "Cykoria",
  "Endywia", "Szczaw", "Rukiew wodna", "Pomidor żółty", "Ogórek", "Ogórek bez skórki", "Cukinia gotowana", "Szparagi",
  "Szparagi gotowane", "Pędy bambusa gotowane", "Serca palmy z puszki", "Kiełki fasoli mung", "Kiełki lucerny", "Kiełki rzodkiewki", "Kiełki soczewicy", "Pieczarki",
  "Pieczarki gotowane", "Pieczarki smażone", "Pieczarki brunatne", "Pieczarka portobello", "Pieczarki z puszki", "Smardze", "Boczniaki", "Boczniak mikołajkowy",
  "Grzyby enoki", "Soplówka jeżowata", "Pomidory całe z puszki", "Sałatka z ogórków", "Szparagi z puszki", "Natka pietruszki", "Koperek", "Szczypiorek",
  "Bazylia świeża", "Kolendra świeża", "Tymianek świeży", "Otręby owsiane", "Otręby pszenne", "Otręby ryżowe", "Cynamon", "Pieprz czarny",
  "Pieprz cayenne", "Papryka słodka mielona", "Chili w proszku z przyprawami", "Curry", "Kminek", "Kolendra, nasiona", "Kardamon", "Goździki mielone",
  "Ziele angielskie mielone", "Liść laurowy", "Anyż", "Oregano suszone", "Bazylia suszona", "Tymianek suszony", "Majeranek suszony", "Rozmaryn suszony",
  "Szałwia suszona", "Cząber suszony", "Estragon suszony", "Pietruszka suszona", "Koperek suszony", "Przyprawa dyniowa i korzenna", "Przyprawa do taco", "Kapary",
  "Proszek do pieczenia", "Drożdże suszone", "Kakao naturalne", "Kakao alkalizowane", "Sok z cytryny", "Sok z limonki", "Kawa czarna", "Spirulina w proszku",
  "Chlorella w proszku",
];
const WYJATKI = new Set([...ALKOHOL, ...SLODZIKI, ...BLONNIK]);

// Składniki przepisów z makiety CMNutritionRecipes, z miarami
const Z_MAKIETY = [
  "Banan", "Pierś z kurczaka", "Ryż jaśminowy", "Skyr naturalny", "Płatki owsiane", "Jajko", "Awokado", "Łosoś", "Granola", "Borówki",
  "Mleko 2%", "Odżywka białkowa", "Cynamon", "Masło", "Chleb żytni", "Szczypiorek", "Sos teriyaki", "Brokuł", "Sezam", "Miód",
  "Makaron pełnoziarnisty", "Tuńczyk w sosie własnym", "Pomidory krojone", "Czosnek", "Oliwa", "Ryż do sushi", "Edamame", "Ogórek",
  "Sos sojowy", "Mix sałat", "Feta light", "Pomidorki koktajlowe", "Masło orzechowe",
];
const MIARY = {
  Banan: ["szt.", 120], Jajko: ["szt.", 60], Awokado: ["szt.", 125], "Tuńczyk w sosie własnym": ["puszka", 120],
  Czosnek: ["ząbek", 3], "Chleb żytni": ["kromka", 35], Ogórek: ["szt.", 200], Cynamon: ["szczypta", 1],
};

describe("biblioteka produktów", () => {
  it("jest duża, a nazwy i klucze się nie powtarzają", () => {
    expect(FOOD_LIBRARY.length).toBeGreaterThanOrEqual(750);
    expect(new Set(FOOD_LIBRARY.map((p) => plain(p.name))).size).toBe(FOOD_LIBRARY.length);
    expect(new Set(FOOD_LIBRARY.map((p) => p.key)).size).toBe(FOOD_LIBRARY.length);
  });

  it("kcal zgadzają się z makro w granicach 20%, poza listą wyjątków", () => {
    const rozjazd = FOOD_LIBRARY.filter((p) => Math.abs(4 * p.p + 9 * p.f + 4 * p.c - p.kcal) > 0.2 * p.kcal + 1e-6).map((p) => p.name);
    // W obie strony: wyjątek, który już się zgadza, też trzeba wykreślić
    expect(rozjazd.sort()).toEqual([...WYJATKI].sort());
  });

  it("mieści się w ograniczeniach tabeli food_products", () => {
    const zle = FOOD_LIBRARY.filter((p) =>
      p.kcal < 0 || p.kcal > 900 || Math.min(p.p, p.f, p.c) < 0 || p.p + p.f + p.c > 100.05 || p.name.length > 80
      || (p.measure === null) !== (p.weight === null) || (p.weight !== null && !(p.weight > 0 && p.weight <= 2000)));
    expect(zle).toEqual([]);
  });

  it("ma produkty z makiety pod tymi samymi nazwami i z ich miarami", () => {
    const nazwy = new Map(FOOD_LIBRARY.map((p) => [p.name, p]));
    expect(Z_MAKIETY).toHaveLength(33);
    expect(Z_MAKIETY.filter((n) => !nazwy.has(n))).toEqual([]);
    for (const [nazwa, miara] of Object.entries(MIARY)) expect([nazwy.get(nazwa)?.measure, nazwy.get(nazwa)?.weight]).toEqual(miara);
  });
});

it("plain usuwa wielkość liter i polskie znaki", () => {
  expect(plain("Żółty ser")).toBe("zolty ser");
});

it.each([
  ["Twaróg półtłusty", "nabial"],
  ["Ser żółty Królewski", "nabial"],
  ["Pomidory malinowe", "warzywa"],
  ["Szynki babuni", "mieso"],
  ["Domowy chleb babci", "zboza"],
  ["Sos pomidorowy", "inne"],
  ["Xyz", "inne"],
  ["", "inne"],
])("dział dla „%s” → %s", (nazwa, dzial) => {
  expect(guessAisle(nazwa)).toBe(dzial);
});
