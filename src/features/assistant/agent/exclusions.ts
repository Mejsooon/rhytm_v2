// What a person must not or does not want to eat, matched with the names of foods. The groups are wide on purpose: a
// dish too few is better than an allergen. shortcut: names only, no real allergen field, so no answer may call a food
// safe; a field from the producer is needed before that.
import { plain, sameWord, words } from "@/features/food/library";
import type { Food } from "./nutrition";

type Part = Food["parts"][number];
type Test = (name: string, part: Part) => boolean;

const PLANT = /wegan|wegetar|sojow|kokosow/;
const FISH = /\bryb|losos|dorsz|mintaj|czarniak|plamiak|morszczuk|molwa|fladr|\bsola\b|halibut|turbot|pstrag|\bkarp\b|szczupak|sandacz|\bokon\b|karmazyn|sieja|sledz|makrel|wegorz|labraks|zabnica|jesiotr|tilapi|\bsum\b|tunczyk|miecznik|sardel|sardynk|rolmops|szprotk|anchois|krewetk|malze|omulk|kalmar|osmiornic|przegrzebk|ostryg|homar|\bkrab|sushi z|worcester/;
const NUTS = /orzech|orzesz|migdal|nerkow|pistacj|marcepan|nugat|arachid|fistasz/;
const POULTRY = /kurcz|indy[kc]|drob|kaczk|\bkaczy|\bges(?!t)|przepiork|nugget/;
const PORK = /wieprz|szynk|boczek|boczk|kielbas|parowk|kabanos|salami|karkow|schab|poledwic|smalec|chorizo|mortadel|serdel|mielonk|pasztet|pepperoni|wedlin|pierogi z mies/;
const RED = /wolow|cielec|jagni|baran|\bstek|rostbef|mostek|\bozor|(?<!bulka do )hamburger|cheeseburger|con carne|\bdzik,|krolik|pho z/;
const OTHER_MEAT = /\bmies|watrob|zoladk|\bserc(?!a palm)|bulion(?! warzyw)|bulionowa|zelatyn|\bzelk|galaretk/;
const DAIRY = /mlek|mlecz|smiet|\bser(?!c|del|wat)|sernik|jogurt|kefir|\bmaslo\b(?! (?:orzech|migdal|z nerk|kaka))|maslank|\bfet[ay]\b|mozzarel|twarog|\blody|budyn|serwatk|odzywka bialkowa|beszamel|ruskie|\bpizza|cheeseburger|nalesnik|gofr|eklerk|drozdzowk|tortellini|ravioli|czekolada biala|skyr/;
const EGGS = /jaj|majonez|nalesnik|gofr|\bciast(?!o na pizze)|biszkopt|sernik|eklerk|donut|tatarski|cezar/;
const GLUTEN = /pszen|zytni|jeczmien|orkisz|chleb|bulk|bulecz|bagiet|makaron|tortill|kuskus|bulgur|manna|granol|musli|owsian|\bpiwo|\bciast|seitan|krakers|precel|herbatn|wafel|pizz|pierog|nalesnik|gofr|panier|nugget|gnocchi|ravioli|tortellini|donut|eklerk|drozdzowk|sernik|burger|\bzupa|croissant|\bpita|chalk|rogal|suchar|otreb|batoni|piernik|sos sojowy|teriyaki|slodow/;
const LEGUMES = /fasol|ciecierz|soczewic|groch|grosz(?:e|k)|\bbob\b|soj|tofu|tempeh|edamame|hummus|lubin|\bmiso|arachid|orzeszki ziem|maslo orzech|teriyaki/;

const isMeat: Test = (n) => !/wegan|wegetar/.test(n) && [POULTRY, PORK, RED, OTHER_MEAT].some((r) => r.test(n));
const isPork: Test = (n) => PORK.test(n) && !POULTRY.test(n) && !/wolow|wegan|wegetar/.test(n);
const isDairy: Test = (n, p) => (DAIRY.test(n) || (p.aisle === "nabial" && !/jaj/.test(n))) && !PLANT.test(n);
const isEgg: Test = (n) => EGGS.test(n) && !/wegan/.test(n);

// [what the person calls it, whether a food belongs to it]; the first that fits counts
const GROUPS: [RegExp, Test][] = [
  [/wegan|odzwierz/, (n, p) => isMeat(n, p) || FISH.test(n) || isDairy(n, p) || isEgg(n, p) || /\bmiod/.test(n)],
  [/wegetar/, (n, p) => isMeat(n, p) || FISH.test(n)],
  [/^ryb|owoc\w* morza|skorupiak|mieczak/, (n) => FISH.test(n)],
  [/orzech|orzesz|arachid|fistasz|migdal/, (n) => NUTS.test(n)],
  [/laktoz/, (n, p) => isDairy(n, p) && !/bez laktozy/.test(n)],
  [/nabial|mlek|mlecz/, isDairy],
  [/^ser(?:y|a|em|ow|ami)?$/, (n) => /\bser(?!c|del)|\bfet[ay]\b|mozzarel|twarog|sernik|\bpizza/.test(n)],
  [/^jaj/, isEgg],
  [/drob|^kurcz|^indy/, (n) => POULTRY.test(n)],
  [/wieprz|swinin/, isPork],
  [/czerwon\w* mies/, (n, p) => isPork(n, p) || RED.test(n)],
  [/wolowin|^wolow/, (n) => RED.test(n)],
  [/mies/, isMeat],
  [/gluten|pszen|celiak/, (n) => GLUTEN.test(n) && !/bezglut|ryzow|kukurydz|z (?:czerwonej )?soczewic|z ciecierz|mung/.test(n)],
  [/straczk/, (n) => LEGUMES.test(n)],
  [/^soj/, (n) => /soj|tofu|tempeh|edamame|\bmiso|teriyaki|hoisin|worcester/.test(n)],
  [/cytrus/, (n) => /cytryn|limon|pomarancz|mandaryn|grejpfr/.test(n) && !/papryk/.test(n)],
  [/sezam/, (n) => /sezam|tahini|hummus/.test(n)],
  [/seler/, (n) => /seler|bulion|\bzupa/.test(n)],
  [/gorczyc|musztard/, (n) => /gorczyc|musztard|majonez/.test(n)],
  [/czekolad|kakao/, (n) => /czekol|kaka/.test(n)],
];

const SPLIT = /[,;/+]|\s(?:i|oraz|ani|lub|albo|a także)\s/i;
const LEAD = /^(?:bez|zero|nie jem|nie je|nie lubi\S*|uczuleni\S+(?: na)?|alergi\S+(?: na)?|nietolerancj\S+|dieta|produkt\S*|wszelkie|wszystkie|żadn\S+)\s+/i;
// "alergia na ryby i orzechy" is two exclusions
export const readExclusions = (list: readonly string[]): string[] =>
  list.flatMap((text) => text.split(SPLIT)).flatMap((part) => {
    let name = part.trim();
    while (LEAD.test(name)) name = name.replace(LEAD, "");
    return plain(name).replace(/[^a-z]/g, "").length > 1 ? [name] : [];
  });

const testOf = (exclusion: string): Test => {
  const key = plain(exclusion.trim());
  const group = GROUPS.find(([name]) => name.test(key));
  const own = words(exclusion);
  return group ? group[1] : (n) => own.length > 0 && own.every((w) => words(n).some((x) => sameWord(w, x)));
};

// The name of the part that must not be there
export function breaks(exclusion: string, food: Food): string | null {
  const test = testOf(exclusion);
  return food.parts.find((p) => test(plain(p.name), p))?.name ?? null;
}

// false = no food at all belongs to it, so a plan "without" it would prove nothing
export const isKnownExclusion = (exclusion: string, foods: readonly Food[]): boolean => foods.some((food) => breaks(exclusion, food) !== null);
