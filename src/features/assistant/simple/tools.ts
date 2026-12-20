// The tools of the simple agent. The same ones are meant for MCP, so nothing here knows about the chat: what a tool
// did goes to `deps`, and the agent gets a text.
import { tool } from "ai";
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { isoDateSchema } from "@/features/calendar/schemas";
import { goalOn, type FoodData } from "@/features/food/model";
import { guideOf, planAction, type PlannedAction } from "../app-actions";
import type { Env } from "../app-actions/core";
import { goalChange } from "../agent/calorie-need";
import { countFoods, foodList, macroText } from "../agent/nutrition";
import type { ChangeCard } from "../changes/decide";
import { fromMenu, NO_PICKS, type MenuForm } from "../changes/menu";
import type { ResolvedOp } from "../changes/operations";
import { Refusal } from "../changes/planned-change";
import type { TargetList } from "../changes/targets";
import { SOURCES, type ChangeModule, type SourceKey } from "../sources";
import { changesSchema, joinActions, planChanges, recordModules } from "./change";
import { buildMenu, mealsSchema } from "./menu";
import type { RecordData, RECORD_MODULES } from "./records";

export type ReadQuery = { module: SourceKey; from?: IsoDate; to?: IsoDate; name?: string };
export type MadeChange = { ops: ResolvedOp[]; card: ChangeCard; needsClick: boolean; menu?: MenuForm };
export type SimpleDeps = {
  // Only modules that the person has allowed; null = this one is off
  read: (query: ReadQuery) => Promise<string[] | null>;
  targets: () => Promise<TargetList>;
  food: () => Promise<FoodData | null>;
  // Only the named modules, and only when they may be read
  records: (modules: (typeof RECORD_MODULES)[keyof typeof RECORD_MODULES][]) => Promise<RecordData>;
  changeModules: readonly ChangeModule[];
  // For the actions of the app; null = there is no database behind this account (the old quality test)
  env: () => Promise<Env | null>;
  // Carries the change out or leaves it on a card for a click. Returns what to tell the agent.
  apply: (change: MadeChange) => Promise<string>;
};

const isoDate = isoDateSchema.describe("RRRR-MM-DD");
// The letters of the things to change, by what was read
const LETTERS: Partial<Record<SourceKey, string>> = { calendar: "BW", sport: "WG", habits: "R", projects: "ZQ" };
// The limit of the table of changes, with some room
const MAX_STORED = 18_000;
const byteLength = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;
const MAX_CHARS = 12_000;
const FOOD_OFF = "Odżywianie jest wyłączone w Ustawieniach asystenta.";

export function simpleTools(deps: SimpleDeps) {
  // The numbers that the model has been shown; any other it can only have guessed
  const seen = new Set<string>();
  return {
    read: tool({
      description: "Czyta dane tej osoby z jednego modułu. Bez dat i nazwy: podsumowanie i najbliższy plan. Z datami albo nazwą: pojedyncze pozycje (bloki, treningi z seriami, noce, zadania, lekcje, posiłki, skład przepisu), najwyżej 62 dni naraz, licząc od from. Nazwa jest szukana w całej pozycji, więc ćwiczenie znajdziesz po jego nazwie, np. „wyciskanie”. Na końcu są rzeczy, które da się zmienić, z numerami.",
      inputSchema: z.object({ module: z.enum(Object.keys(SOURCES) as [SourceKey, ...SourceKey[]]), from: isoDate.nullish(), to: isoDate.nullish(), name: z.string().max(60).nullish().describe("część nazwy") }),
      execute: async ({ module, from, to, name }) => {
        const lines = await deps.read({ module, ...(from && { from: from as IsoDate }), ...(to && { to: to as IsoDate }), ...(name?.trim() && { name: name.trim() }) });
        if (lines === null) return `${SOURCES[module].short}: wyłączone w Ustawieniach asystenta.`;
        const letters = LETTERS[module] ?? "";
        const things = letters ? (await deps.targets()).lines.filter((line) => line[0] !== "[" || letters.includes(line[1])) : [];
        for (const line of things) seen.add(/^\[(\w+)\]/.exec(line)?.[1] ?? "");
        const text = lines.join("\n") || "Nic nie pasuje.";
        const { module: own } = SOURCES[module];
        const guide = deps.changeModules.includes(own) ? guideOf(own) : [];
        return `${text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS)}\n(Ucięte. Resztę pokaże krótszy okres albo nazwa.)` : text}${things.length > 0 ? `\n\nDa się zmienić przez change:\n${things.join("\n")}` : ""}${guide.length > 0 ? `\n\nAkcje dla act (numer #… jest w danych wyżej):\n${guide.join("\n")}` : ""}`;
      },
    }),
    change: tool({
      description:
        "Zmienia dane tej osoby: bloki w kalendarzu, biegi i siłownię, nawyki, zadania i terminy projektów. Dodaje też wydatki i przychody (add_expense, add_income: title, amount, in), książki i ich postęp, terminy kursów i punkty planu wyjazdu. Blok, trening, nawyk, zadanie i projekt wskazuje się numerem, więc najpierw przeczytaj moduł. Kategorię, kurs, wyjazd i książkę wskazuje się nazwą. Wszystkie zmiany z jednej prośby podaj naraz. Usunięcie i więcej niż 5 zmian czeka na kliknięcie tej osoby, reszta dzieje się od razu.",
      inputSchema: z.object({ changes: changesSchema }),
      execute: async ({ changes }) => {
        if (changes.some((c) => c.id && !seen.has(c.id))) return "Nic się nie zmieniło. Najpierw przeczytaj ten moduł, dopiero potem użyj numerów z wyniku.";
        const modules = recordModules(changes);
        const made = planChanges(changes, await deps.targets(), deps.changeModules, modules.length > 0 ? await deps.records(modules) : null);
        return "problems" in made ? `Nic się nie zmieniło.\n${made.problems.join("\n")}` : deps.apply(made);
      },
    }),
    act: tool({
      description: "Wykonuje dowolną akcję aplikacji: wpisuje wyniki i serie treningu, dodaje, zmienia i usuwa rzeczy w każdym module. Nazwy akcji i ich pola są na końcu wyniku read danego modułu, więc najpierw go przeczytaj. Wszystkie akcje z jednej prośby podaj naraz, w kolejności wykonania.",
      inputSchema: z.object({ actions: z.array(z.object({ action: z.string().max(60), input: z.record(z.string(), z.unknown()) })).min(1).max(20) }),
      execute: async ({ actions }) => {
        const env = await deps.env();
        if (!env) return "Nic się nie zmieniło. Akcje są tu niedostępne.";
        const planned: PlannedAction[] = [];
        const problems: string[] = [];
        for (const { action, input } of actions) {
          try {
            planned.push(await planAction(action, input, deps.changeModules, env));
          } catch (error) {
            if (!(error instanceof Refusal)) throw error;
            problems.push(`${action}: ${error.text}`);
          }
        }
        if (problems.length > 0) return `Nic się nie zmieniło.\n${problems.join("\n")}`;
        const joined = joinActions(planned);
        if (!joined) return "Nic się nie zmieniło. Dwie akcje zmieniają tę samą rzecz. Połącz je w jedną.";
        if (byteLength(joined.ops) > MAX_STORED || byteLength(joined.card) > MAX_STORED) return "Nic się nie zmieniło. To za dużo naraz. Podziel to na mniejsze części.";
        return deps.apply(joined);
      },
    }),
    find_foods: tool({
      description: "Wartości odżywcze własnych przepisów i produktów z bazy, na podaną porcję, z sumą. Czego nie ma w bazie, poszukaj w internecie albo oszacuj.",
      inputSchema: z.object({ foods: z.array(z.object({ food: z.string().max(80), grams: z.number().min(1).max(2000) })).min(1).max(40) }),
      execute: async ({ foods }) => {
        const { items, unknown, total } = countFoods(foods, foodList(await deps.food()));
        return [...items.map((i) => `${i.asked} = ${i.food.name}, ${i.grams} g: ${macroText(i.macro)}`), ...unknown.map((u) => `Nie ma: ${u.food}${u.similar.length > 0 ? `. Podobne: ${u.similar.join(", ")}` : ""}`), `Razem: ${macroText(total)}`].join("\n");
      },
    }),
    plan_meals: tool({
      description: "Układa jadłospis na 1–7 dni i pokazuje go na karcie do zapisania. Za każdym razem podaj cały plan: nowy zastępuje poprzedni. Aplikacja liczy kalorie i odpisuje sumy dni.",
      inputSchema: mealsSchema,
      execute: async (input) => {
        const food = await deps.food();
        if (!food || !deps.changeModules.includes("food")) return FOOD_OFF;
        const built = buildMenu(input, food);
        if ("problems" in built) return `Planu jeszcze nie ma.\n${built.problems.join("\n")}`;
        const { op, card } = fromMenu(built.form, NO_PICKS);
        return `${await deps.apply({ ops: [op], card, needsClick: true, menu: built.form })}\n${built.text}`;
      },
    }),
    change_calorie_goal: tool({
      description: "Zmienia dzienne zapotrzebowanie bez treningów, od którego aplikacja liczy cel kalorii.",
      inputSchema: z.object({ kcal: z.number().int().min(1000).max(6000) }),
      execute: async ({ kcal }) => {
        const food = await deps.food();
        if (!food || !deps.changeModules.includes("food")) return FOOD_OFF;
        const now = goalOn(food.goals, food.today, food.weightKg);
        if (now.baseKcal === kcal) return "Taki cel już jest.";
        return deps.apply({ ...((x) => ({ ops: [x.op], card: x.card }))(goalChange({ currentBase: now.baseKcal, goal: now.goal }, kcal)), needsClick: true });
      },
    }),
  };
}
