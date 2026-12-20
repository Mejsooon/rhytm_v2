// Nutrition counted by code. A food that cannot be found is said to be unknown, never guessed.
import { plain, sameWord, words, type Aisle } from "@/features/food/library";
import { allProducts, foodIndex, plus, recipeMacro, times, ZERO, type FoodData, type Macro } from "@/features/food/model";

// per100: per 100 g or ml; parts: what exclusions are checked on, for a recipe all its ingredients; isOwn: this person
// added it, so it is not from the library
export type Food = { id: string; kind: "recipe" | "product"; name: string; isOwn: boolean; per100: Macro; parts: { name: string; aisle: Aisle }[] };
export type Portion = { food: string; grams: number };
export type Counted = { asked: string; grams: number; food: Food; isExact: boolean; macro: Macro };

// Own recipes and products first, then the library
export function foodList(d: FoodData | null): Food[] {
  const index = d && foodIndex(d);
  const recipes = (d?.recipes ?? []).flatMap((r): Food[] => {
    const { grams, ...macro } = recipeMacro(r, index!.products);
    if (grams === 0) return [];
    const parts = r.items.flatMap((i) => index!.products.get(i.productId) ?? []);
    return [{ id: r.id, kind: "recipe", name: r.name, isOwn: true, per100: times(macro, 100 / grams), parts: [{ name: r.name, aisle: "inne" }, ...parts] }];
  });
  return [...recipes, ...allProducts(d?.products ?? []).map((p): Food => ({ id: p.id, kind: "product", name: p.name, isOwn: d?.products.includes(p) ?? false, per100: p.per100, parts: [p] }))];
}

const COOKED = /gotowan|pieczon|smazon|grillowan|duszon|puszk|przygotowan/;
// The library names raw food with and without these words
const FILLER = /^(such|surow|swiez)/;

// Every word of the question has to be in the name; the name with the fewest other words wins, the same form of
// a word before a similar one ("twaróg" is not "twarde"), and raw before cooked
export function findFood(name: string, foods: Food[]): { food: Food; isExact: boolean } | null {
  const exact = foods.find((f) => plain(f.name) === plain(name.trim()));
  if (exact) return { food: exact, isExact: true };
  const search = words(name).filter((w) => !FILLER.test(w));
  if (search.length === 0) return null;
  const found = foods
    .map((food) => ({ food, names: words(food.name) }))
    .filter(({ names }) => search.every((w) => names.some((n) => sameWord(w, n))))
    .map(({ food, names }) => ({ food, extra: names.filter((n) => !FILLER.test(n)).length - search.length + search.filter((w) => !names.includes(w)).length / 2 + (COOKED.test(plain(food.name)) && !COOKED.test(plain(name)) ? 2 : 0) }))
    .sort((a, b) => a.extra - b.extra);
  return found[0] ? { food: found[0].food, isExact: found[0].extra < 1 } : null;
}

const similar = (name: string, foods: Food[]) => foods.filter((f) => words(name).some((w) => words(f.name).some((n) => sameWord(w, n)))).slice(0, 4);

// hasOwn: something that this person added is among what was found or suggested
export function countFoods(portions: Portion[], foods: Food[]): { items: Counted[]; unknown: { food: string; similar: string[] }[]; total: Macro; hasOwn: boolean } {
  const items: Counted[] = [];
  const unknown: { food: string; similar: string[] }[] = [];
  let hasOwn = false;
  for (const { food: asked, grams } of portions) {
    const found = findFood(asked, foods);
    const named = found ? [found.food] : similar(asked, foods);
    hasOwn ||= named.some((food) => food.isOwn);
    if (found) items.push({ asked, grams, ...found, macro: times(found.food.per100, grams / 100) });
    else unknown.push({ food: asked, similar: named.map((food) => food.name) });
  }
  return { items, unknown, total: items.reduce((a, i) => plus(a, i.macro), ZERO), hasOwn };
}

const FISH = /\bryb|losos|dorsz|mintaj|czarniak|plamiak|morszczuk|molwa|fladr|\bsola\b|halibut|turbot|pstrag|\bkarp\b|szczupak|sandacz|\bokon\b|karmazyn|sieja|sledz|makrel|wegorz|labraks|zabnica|jesiotr|tilapi|\bsum\b|tunczyk|miecznik|sardel|sardynk|rolmops|szprotk|anchois|krewetk|malze|omulk|kalmar|osmiornic|przegrzebk|ostryg|homar|\bkrab|sushi z/;
const NUTS = /orzech|orzesz|migdal|nerkow|pistacj|marcepan|nugat/;
const MEAT = /kurcz|indyk|indycz|wolow|wieprz|szynk|boczek|kielbas|parowk|kabanos|salami|karkowk|schab|poledwic|cielec|jagnie|kaczk|\bges\b|watrob|wedlin|smalec/;
const GLUTEN = /pszen|zytni|jeczmien|orkisz|chleb|bulk|bagiet|makaron|tortill|kuskus|bulgur|kasza manna|granol|platki owsian|owsian|piwo|ciast/;
type Part = Food["parts"][number];
// [what the person calls it, whether a food belongs to it]
const GROUPS: [RegExp, (part: Part, name: string) => boolean][] = [
  [/^ryb|owoce morza|skorupiak/, (_, n) => FISH.test(n)],
  [/orzech|orzesz/, (_, n) => NUTS.test(n)],
  [/laktoz/, (p, n) => p.aisle === "nabial" && !/jajk|jaj|bez laktozy/.test(n)],
  [/nabial|mlek|mleczn/, (p, n) => (p.aisle === "nabial" && !/jajk|jajec/.test(n)) || /mlek(o|a|u)?\b/.test(n)],
  [/^jaj/, (_, n) => /jaj|majonez/.test(n)],
  [/^mies|wegetar/, (_, n) => MEAT.test(n) || FISH.test(n)],
  // shortcut: a list of words, so plan_meals never says "free of gluten"; a real allergen field is needed before that
  [/gluten|pszenic/, (_, n) => GLUTEN.test(n) && !/bezglut|ryzow|kukurydz/.test(n)],
];

export function breaks(exclusion: string, food: Food): string | null {
  const key = plain(exclusion.trim());
  const group = GROUPS.find(([name]) => name.test(key));
  const part = food.parts.find((p) => (group ? group[1](p, plain(p.name)) : words(exclusion).length > 0 && words(exclusion).every((w) => words(p.name).some((n) => sameWord(w, n)))));
  return part ? part.name : null;
}

export const macroText = (m: Macro) => `${Math.round(m.kcal)} kcal, białko ${Math.round(m.p)} g, tłuszcz ${Math.round(m.f)} g, węglowodany ${Math.round(m.c)} g`;

