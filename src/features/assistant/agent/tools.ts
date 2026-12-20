import { tool } from "ai";
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { sameWord, words } from "@/features/food/library";
import type { FoodData } from "@/features/food/model";
import { daysBetween } from "@/features/projects/model";
import { clean } from "../context/facts";
import type { HistoryMessage } from "../history";
import { SOURCES, type SourceKey } from "../sources";
import type { MenuForm } from "../changes/menu";
import { estimateNeed, fullDays, goalChange, isSaidWeightChange, MIN_FULL_DAYS, needText, saysLogsAll } from "./calorie-need";
import { createMenuDraft, type DayInput, type MenuDraft } from "./menu-draft";
import { pagesBlock } from "../instructions";
import { countFoods, foodList, macroText } from "./nutrition";
import type { ReadPage } from "./search";
import type { Reader } from "./reader";
import { countLine, NEED_STEP, planLine, type Steps } from "./steps";

type Input = {
  reader: Pick<Reader, "read" | "take" | "use" | "computed">;
  steps: Pick<Steps, "say">;
  // What was written so far, with the question at the end
  talk: readonly HistoryMessage[];
  // The goals, own products and recipes; null = Food may not be read now. hasSport: Sport may be read too
  readFood: () => Promise<{ data: FoodData; hasSport: boolean } | null>;
  // Every number of the text is in the data, in the messages of the person or a result from such numbers
  isKnown: (text: string) => boolean;
  // The same, or it is on a page that was found
  isKnownWithWeb?: (text: string) => boolean;
  // The meal plan on the last card of this conversation, to change a part of it
  readLastMenu?: () => Promise<MenuForm | null>;
  // A card with a new calorie goal was shown in this conversation already
  hasGoalCard?: boolean;
  // What the tools have made for a card. Code stores it after the answer; the model cannot.
  made?: Made;
  // Searches the web for the labels of these products; null = the search is switched off
  searchProducts?: (names: string[]) => Promise<ReadPage[] | null>;
};
export type Made = { menu: MenuDraft | null; goal: ReturnType<typeof goalChange> | null };

const isoDate = z.iso.date();
const portion = z.object({ food: z.string().max(80).describe("prosta nazwa po polsku, np. „ryż jaśminowy” albo nazwa własnego przepisu"), grams: z.number().positive().max(2000) });

const number = (n: number) => (Number.isFinite(n) ? String(Math.round(n * 100) / 100).replace(".", ",") : "nie da się policzyć");
const OPERATIONS = {
  sum: (v: number[]) => v.reduce((a, b) => a + b, 0),
  average: (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length,
  subtract: (v: number[]) => v.slice(1).reduce((a, b) => a - b, v[0]),
  multiply: (v: number[]) => v.reduce((a, b) => a * b, 1),
  divide: (v: number[]) => v.slice(1).reduce((a, b) => a / b, v[0]),
};
type Operation = keyof typeof OPERATIONS;
// Days of a week, hours, minutes and percent need no source, as what something is multiplied or divided by
const UNITS = [7, 24, 60, 100];
const plNumber = (n: number) => String(n).replace(".", ",");
const dayNumber = (date: string) => `${Number(date.slice(8))}.${Number(date.slice(5, 7))}`;

// "Najpierw zapytaj" is not left to the model: in the trial one of them served nuts to a person allergic to them
const ALLERGIES = /(?<!\p{L})(?:alerg|uczul|nietoleranc)\p{L}*/iu;
// Nothing is known after these, also when the word for an allergy is there
const UNSURE = /(?<!\p{L})(?:nie\s+(?:wiem|pamiętam|mam\s+(?:pojęcia|pewności)|jestem\s+pew\p{L}*|rozumiem)|trudno\s+powiedzieć)(?!\p{L})/iu;
const ASKS = /\?|^\W*(?:(?:a|i|ale)\s+)?(?:jak\p{L}*|czy|co|czemu|czego|po\s+co|dlaczego|skąd|któr\p{L}+|ile)(?!\p{L})/iu;
// "Nie", "nie mam", "brak", "nic" alone or with an allergy after them, but not "nie mam czasu"
const NONE = /^[^\p{L}]*(?:nie(?:\s+mam)?|brak|żadn\p{L}+|nic)(?=\s*(?:$|[^\p{L}\s]|(?:alerg|nietoleranc|uczule|żadn)\p{L}*))/iu;
// "Mam", "jestem", "tak", "tylko" say something only with a food next to them
const FOOD = /(?<!\p{L})(?:orzech|orzesz|migdał|ryb|owoc\p{L}* morza|krewet|skorupiak|mlek|mlecz|laktoz|nabiał|serow|serk|serek|gluten|pszen|celiak|jaj|soj|seler|sezam|gorczyc|łubin|truskaw|cytrus|kiwi|pomidor|kakao|czekolad|mięs|wieprz|wołow|drób|kurczak|wegetar|wegań|wegan|grzyb|strączk|fasol|kukurydz|miód|miod)\p{L}*|(?<!\p{L})ser(?:a|u|y|ów|em|om|ami|ach|owi)?(?!\p{L})/iu;
// "Mam alergię na orzechy, co zjeść?" tells something, "Jakie alergie?" does not
const told = (text: string) => (UNSURE.test(text) ? [] : (text.match(/[^.!?,;\n]+[.!?,;]*/g) ?? []).filter((clause) => !ASKS.test(clause.trim())));
const saysAllergies = (text: string) => told(text).some((clause, i) => (i === 0 && NONE.test(clause)) || FOOD.test(clause));
// The person has said something about them, or has answered the question about them
const knowsAllergies = (talk: readonly HistoryMessage[]) =>
  talk.some(({ role, text }, i) => role === "user" && (told(text).some((clause) => ALLERGIES.test(clause)) || (saysAllergies(text) && talk[i - 1]?.role === "assistant" && talk[i - 1].text.split(/(?<=[.!?])\s+/).some((s) => s.includes("?") && ALLERGIES.test(s)))));

// Tools with execute. They only read and count; a change is named with change_plan, which carries nothing out.
export function agentTools({ reader, steps, talk, readFood, isKnown, isKnownWithWeb = isKnown, readLastMenu = async () => null, hasGoalCard = false, made = { menu: null, goal: null }, searchProducts = async () => null }: Input) {
  let menu: Promise<MenuDraft> | null = null;
  const lastWords = words(talk.at(-1)?.text ?? "");
  const saidNow = (exclusion: string) => words(exclusion).some((w) => lastWords.some((x) => sameWord(w, x)));
  // Says why, and the link to the settings comes with it
  const noFood = () => reader.read({ module: "food" });
  return {
    read_data: tool({
      description: "Czyta dane tej osoby z jednego modułu. Bez dat i nazwy daje podsumowanie ostatnich dni i najbliższy plan. Z datami albo nazwą daje pojedyncze pozycje: bloki, treningi z seriami, noce, zadania, lekcje, posiłki, składniki przepisów. Pieniądze i podróże mają tylko podsumowanie.",
      inputSchema: z.object({
        module: z.enum(Object.keys(SOURCES) as [SourceKey, ...SourceKey[]]),
        from: isoDate.nullish().describe("pierwszy dzień, RRRR-MM-DD"),
        to: isoDate.nullish().describe("ostatni dzień, RRRR-MM-DD"),
        name: z.string().max(60).nullish().describe("część nazwy, np. „wyciskanie”"),
      }),
      execute: ({ module, from, to, name }) => reader.read({ module, from: from ?? undefined, to: to ?? undefined, name: name?.trim() || undefined }),
    }),
    calculate: tool({
      description: "Liczy: działania na liczbach, dni między datami oraz kalorie i makro listy produktów z bazy (wartości dla produktów surowych i suchych).",
      inputSchema: z.object({
        numbers: z.array(z.object({ label: z.string().max(60), operation: z.enum(Object.keys(OPERATIONS) as [Operation, ...Operation[]]), values: z.array(z.number()).min(1).max(60) })).max(20).nullish(),
        days: z.array(z.object({ from: isoDate, to: isoDate })).max(10).nullish(),
        foods: z.array(portion).max(40).nullish(),
      }),
      execute: async ({ numbers, days, foods }) => {
        const done = steps.say(countLine(foods?.length ?? 0));
        const found = foods?.length ? countFoods(foods, foodList((await readFood())?.data ?? null)) : null;
        if (found?.hasOwn) reader.use("food");
        // A result is as good as what it was made of, so one from a made-up number stays unknown. The labels are words of
        // the model. The values of food come from the library; the grams are a proposal.
        const computed: string[] = [];
        const fromWeb: string[] = [];
        const counted = (value: string, inputs: string[] = []) => {
          if (inputs.every(isKnown)) computed.push(value);
          else if (inputs.every(isKnownWithWeb)) fromWeb.push(value);
          return value;
        };
        const lines = [
          ...(numbers ?? []).map(({ label, operation, values }) => {
            const inputs = values.filter((v, i) => !(i > 0 && (operation === "multiply" || operation === "divide") && UNITS.includes(v)));
            return `${clean(label)}: ${counted(number(OPERATIONS[operation](values)), inputs.map(plNumber))}`;
          }),
          ...(days ?? []).map((d) => `Od ${d.from} do ${d.to}: ${counted(`${daysBetween(d.from as IsoDate, d.to as IsoDate)} dni`, [d.from, d.to].map(dayNumber))}`),
          ...(found?.items.map((i) => `${clean(i.food.name)}${i.isExact ? "" : ` (najbliższe do „${clean(i.asked)}”)`}, ${i.grams} g: ${counted(macroText(i.macro))}`) ?? []),
          ...(found?.unknown.map((u) => `Nie ma w bazie: „${clean(u.food)}”${u.similar.length > 0 ? `. Podobne: ${u.similar.map((s) => clean(s)).join(", ")}` : ""}`) ?? []),
          ...(found ? [`Razem${found.unknown.length > 0 ? " bez brakujących" : ""}: ${counted(macroText(found.total))}`] : []),
        ];
        done();
        return reader.take(lines.join("\n") || "Nie ma czego liczyć.", computed, fromWeb);
      },
    }),
    plan_meals: tool({
      description: "Układa jadłospis na karcie w aplikacji. O potrawach, składnikach i kaloriach decydujesz Ty, według prośby tej osoby. Aplikacja liczy kalorie, dobiera porcje tam, gdzie ich nie podasz, pilnuje wykluczeń i przygotowuje zapis do Odżywiania. Najpierw trzeba znać alergie.",
      inputSchema: z.object({
        dayCount: z.number().int().nullish().describe("ile dni podajesz w tym wywołaniu, podaj najpierw"),
        isNew: z.boolean().describe("true: nowy plan od zera. false: zmiana w planie, który już jest, podaj wtedy same zmienione potrawy i dni"),
        kcal: z.number().nullish().describe("kalorie całego dnia, gdy ta osoba podała liczbę, np. 2500; jest ważniejsza od celu w aplikacji"),
        products: z
          .array(z.object({
            name: z.string().max(80).describe("tak jak w items"),
            sameAs: z.string().max(80).nullish().describe("nazwa z bazy, gdy to zwykły produkt pod inną nazwą"),
            per100: z.object({ kcal: z.number(), p: z.number(), f: z.number(), c: z.number() }).nullish().describe("wartości na 100 g: z etykiety albo oszacowane"),
            contains: z.array(z.string().max(40)).max(12).nullish().describe("główne składniki i alergeny, np. orzechy, mleko"),
          }))
          .max(20)
          .nullish()
          .describe("produkty, których może nie być w bazie: markowe i nietypowe"),
        goal: z.enum(["cut", "keep", "bulk"]).nullish().describe("cel z rozmowy: redukcja, utrzymanie, masa; pomiń, gdy ma być ten z aplikacji"),
        exclude: z.array(z.string().max(40)).max(10).describe("alergie i to, czego ta osoba nie je, np. „ryby”, „orzechy”"),
        allowAgain: z.array(z.string().max(40)).max(10).nullish().describe("wykluczenia, które już nie obowiązują, bo ta osoba sama to napisała"),
        dishes: z
          .array(z.object({ name: z.string().max(80), minutes: z.number().nullish().describe("czas przygotowania"), items: z.array(portion).max(12).describe("składniki na jedną porcję, suche i surowe, razem z tłuszczem do smażenia") }))
          .max(20)
          .describe("nowe potrawy, każda raz. Własnych przepisów tej osoby nie opisuj, wystarczy ich nazwa w days"),
        days: z.array(z.object({ date: isoDate, meals: z.array(z.object({ meal: z.enum(["br", "lu", "sn", "di"]).describe("śniadanie, obiad, przekąska, kolacja"), dish: z.string().max(120).describe("nazwa z dishes albo własnego przepisu"), qty: z.number().min(0.25).max(5).nullish().describe("liczba porcji, gdy ma być dokładnie taka, np. cały baton = 1; pomiń, gdy ma ją dobrać aplikacja") })).min(1).max(4) })).max(7),
      }),
      execute: async ({ isNew, goal, kcal, products, exclude, allowAgain, dishes, days }) => {
        if (!knowsAllergies(talk)) return "Nie wiadomo nic o alergiach. Nie układaj jeszcze jadłospisu: zakończ jednym pytaniem o alergie, nietolerancje i rzeczy, których ta osoba nie je.";
        if (made.goal) return "Najpierw decyzja o celu kalorii, bo od niego zależą porcje. Nie układaj teraz jadłospisu i powiedz, że ułożysz go po niej.";
        const food = await readFood();
        if (!food) return noFood();
        const done = steps.say(planLine(days.length));
        // The goal of every day is in the result
        reader.use("food");
        menu ??= (async () => createMenuDraft(food.data, await readLastMenu()))();
        made.menu = await menu;
        const text = made.menu.add({ isNew, goal: goal ?? undefined, kcal: kcal ?? undefined, products: products ?? undefined, exclude, allowAgain: allowAgain ?? undefined, saidNow, dishes, days: days as DayInput[] });
        done();
        return reader.take(text, [text]);
      },
    }),
    find_product: tool({
      description: "Szuka w internecie wartości odżywczych i składu markowego produktu, którego nie ma w bazie. Tylko produkty, które ta osoba sama nazwała w rozmowie. Gdy w prośbie o jadłospis jest marka, użyj go od razu, razem z pierwszym czytaniem, a wartości podaj w products już w pierwszym plan_meals.",
      inputSchema: z.object({ names: z.array(z.string().max(80)).min(1).max(3).describe("marka i nazwa") }),
      execute: async ({ names }) => {
        // Only words that the person wrote, so nothing from the data can leave with the query
        const said = talk.filter((m) => m.role === "user").flatMap((m) => words(m.text));
        const own = names.filter((name) => words(name).length > 0 && words(name).every((w) => said.some((x) => sameWord(w, x))));
        const pages = own.length > 0 ? await searchProducts(own) : [];
        if (pages === null) return "Szukanie w internecie jest wyłączone w Ustawieniach. Oszacuj wartości z podobnych produktów i powiedz, że to szacunek.";
        if (pages.length === 0) return "Nic nie znaleziono. Oszacuj wartości z podobnych produktów i powiedz, że to szacunek.";
        return reader.take(`${pagesBlock(pages)}\nWartości z opakowania podaj w products. Gdy piszesz o nich w odpowiedzi, podaj numer strony, np. [${pages[0].id}]. Gdy strony nie dotyczą tego produktu, oszacuj wartości.`, []);
      },
    }),
    check_calorie_need: tool({
      description: "Sprawdza, czy cel kalorii pasuje do tej osoby: liczy prawdziwe zapotrzebowanie ze zjedzonych kalorii i zmiany wagi z ostatnich 3–4 tygodni. Zmianę wagi podaj tylko wtedy, gdy ta osoba ją napisała.",
      inputSchema: z.object({
        weightChangeKg: z.number().min(-20).max(20).nullish().describe("zmiana wagi w całym okresie, spadek na minusie, 0 = bez zmian; pomiń, gdy nie wiadomo"),
        days: z.number().int().min(7).max(60).nullish().describe("w ile dni, zwykle 28"),
      }),
      execute: async ({ weightChangeKg, days }) => {
        const food = await readFood();
        if (!food) return noFood();
        reader.use("food");
        const done = steps.say(NEED_STEP);
        const period = days ?? 28;
        const isKnownChange = weightChangeKg != null && isSaidWeightChange(talk, weightChangeKg, period);
        const isFew = fullDays(food.data).length < MIN_FULL_DAYS;
        let text: string;
        if (!isFew && !isKnownChange) text = "Nie wiadomo, jak zmieniła się waga. Zapytaj, o ile zmieniła się w ostatnich 3–4 tygodniach.";
        else if (!isFew && period < 14) text = "To za krótki okres, bo na wagę wpływa wtedy głównie woda. Zapytaj o zmianę z ostatnich 3–4 tygodni.";
        else {
          // One card for one answer
          const hasCard = hasGoalCard || made.menu !== null;
          const need = estimateNeed({ food: food.data, weightChangeKg: weightChangeKg ?? 0, days: period, logsEverything: saysLogsAll(talk) });
          if (need.kind === "estimate" && need.proposal !== null && !hasCard) made.goal = goalChange(need, need.proposal);
          text = needText(need.kind === "estimate" && hasCard ? { ...need, proposal: null } : need);
          if (need.kind === "estimate" && need.proposal !== null && made.menu) text += "\nCel nie pasuje, ale na tę odpowiedź jest już karta jadłospisu. Powiedz, że o cel można zapytać osobno.";
          else if (need.kind === "estimate" && need.proposal !== null && hasGoalCard) text += "\nKarta z nowym celem jest już wyżej w tej rozmowie. Przypomnij o niej jednym zdaniem, a jadłospis układaj z obecnym celem.";
        }
        done();
        return reader.take(text, [text]);
      },
    }),
  };
}
export type AgentTools = ReturnType<typeof agentTools>;
