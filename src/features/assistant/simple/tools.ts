// The tools of the simple agent. The same ones are meant for MCP, so nothing here knows about the chat: what a tool
// did goes to `deps`, and the agent gets a text.
import { tool } from "ai";
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { isoDateSchema } from "@/features/calendar/schemas";
import type { SportData } from "@/features/sport/load-sport";
import { goalOn, type FoodData } from "@/features/food/model";
import { actionNames, guideOf, planAction, type PlannedAction } from "../app-actions";
import type { Env } from "../app-actions/core";
import { countFoods, foodList, macroText } from "../agent/nutrition";
import type { ChangeCard } from "../changes/cards";
import { fromMenu, menuFitsInRow, NO_PICKS, type MenuForm } from "../changes/menu";
import type { ResolvedOp } from "../changes/operations";
import type { PlanForm, WeekForm } from "../changes/plan";
import { fitsLimit } from "../changes/row-size";
import { Refusal } from "../changes/planned-change";
import type { TargetList } from "../changes/targets";
import { SOURCES, type ChangeModule, type SourceKey } from "../sources";
import { changesSchema, joinActions, planChanges } from "./change";
import { buildMenu, mealsSchema } from "./menu";
import type { Planned } from "./plans/plan-limit";
import { planTools, TOO_BIG } from "./plans/plan-tools";
import type { Question } from "./plans/question";

export type ReadQuery = { module: SourceKey; from?: IsoDate; to?: IsoDate; name?: string };
export type MadeChange = { ops: ResolvedOp[]; card: ChangeCard; needsClick: boolean; menu?: MenuForm; plan?: PlanForm };
export type SimpleDeps = {
  // Only modules that the person has allowed; null = this one is off
  read: (query: ReadQuery) => Promise<string[] | null>;
  targets: () => Promise<TargetList>;
  food: () => Promise<FoodData | null>;
  sport: () => Promise<SportData | null>;
  // The last week drafted in this conversation, which a correction starts from
  lastWeek?: WeekForm | null;
  // Why this plan cannot be made in this month; null = it can
  planRefusal: (next: Planned) => Promise<string | null>;
  // Puts a question with buttons under the answer. false = there is a change already
  ask: (question: Question) => boolean;
  changeModules: readonly ChangeModule[];
  // For the actions of the app; null = there is no database behind this account (the old quality test)
  env: () => Promise<Env | null>;
  // Carries the change out or leaves it on a card for a click. Returns what to tell the agent.
  apply: (change: MadeChange) => Promise<string>;
};

const isoDate = isoDateSchema.describe("RRRR-MM-DD");
// The letters of the things to change, by what was read
const LETTERS: Partial<Record<SourceKey, string>> = { calendar: "BW", sport: "WG", habits: "R", projects: "ZQ" };
const MAX_CHARS = 12_000;
// One wrong thing stops the correct ones too, which the agent would otherwise take for done
const refusedAll = (count: number, what: string, problems: string[]) => `Nic się nie zmieniło. Żadna z ${count} ${what} nie została wykonana, także te poprawne. Gdy niżej jest coś, o co trzeba zapytać, najpierw zapytaj. Resztę popraw i od razu wyślij wszystkie potrzebne jeszcze raz.\n${problems.join("\n")}`;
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
        "Przesuwa, skraca, dodaje, potwierdza i usuwa pojedyncze bloki w kalendarzu i pilnuje, żeby nic się nie nakładało. Tak samo przesuwa treningi, odhacza nawyki oraz dodaje i kończy zadania projektów. Rzecz wskazuje się numerem typu B4, więc najpierw przeczytaj moduł. Wszystkie zmiany z jednej prośby podaj naraz. Usunięcie i więcej niż 5 zmian czeka na kliknięcie tej osoby, reszta dzieje się od razu. Wszystko inne, także listę zadań w bloku, robi act.",
      inputSchema: z.object({ changes: changesSchema }),
      execute: async ({ changes }) => {
        if (changes.some((c) => c.id && !seen.has(c.id))) return "Nic się nie zmieniło. Najpierw przeczytaj ten moduł, dopiero potem użyj numerów z wyniku.";
        const made = planChanges(changes, await deps.targets(), deps.changeModules);
        return "problems" in made ? refusedAll(changes.length, "zmian", made.problems) : deps.apply(made);
      },
    }),
    act: tool({
      description: `Wykonuje dowolną akcję aplikacji: wpisuje wyniki i serie treningu, dodaje, zmienia i usuwa rzeczy w każdym module. Pola akcji są na końcu wyniku read danego modułu, więc najpierw go przeczytaj. Wszystkie akcje z jednej prośby podaj naraz, w kolejności wykonania.\nAkcje:\n${actionNames(deps.changeModules)}`,
      inputSchema: z.object({ actions: z.array(z.object({ action: z.string().max(60), input: z.record(z.string(), z.unknown()) })).min(1).max(20) }),
      execute: async ({ actions }) => {
        const own = await deps.env();
        if (!own) return "Nic się nie zmieniło. Akcje są tu niedostępne.";
        const planned: PlannedAction[] = [];
        const accepted = own.plannedOps ?? [];
        const problems: string[] = [];
        for (const { action, input } of actions) {
          try {
            planned.push(await planAction(action, input, deps.changeModules, { ...own, plannedOps: [...accepted, ...planned.map((p) => p.op)] }));
          } catch (error) {
            if (!(error instanceof Refusal)) throw error;
            problems.push(`${action}: ${error.text}`);
          }
        }
        if (problems.length > 0) return refusedAll(actions.length, "akcji", problems);
        const joined = joinActions(planned);
        if (!joined) return "Nic się nie zmieniło. Dwie akcje zmieniają tę samą rzecz. Połącz je w jedną.";
        if (!fitsLimit(joined.ops, joined.card)) return "Nic się nie zmieniło. To za dużo naraz. Podziel to na mniejsze części.";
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
      description: "Układa jadłospis na 1–7 dni i pokazuje go na karcie do zapisania. Dzień z treningiem potrzebuje więcej o spalone kalorie. Za każdym razem podaj cały plan: nowy zastępuje poprzedni. Na każdy dzień z kolacją podaj w swap inną kolację do zamiany. Aplikacja liczy kalorie i odpisuje sumy dni.",
      inputSchema: mealsSchema,
      execute: async (input) => {
        const food = await deps.food();
        if (!food || !deps.changeModules.includes("food")) return FOOD_OFF;
        const refusal = await deps.planRefusal({ kind: "meals", dates: input.days.map((d) => d.date as IsoDate) });
        if (refusal) return refusal;
        const built = buildMenu(input, food);
        if ("problems" in built) return `Planu jeszcze nie ma.\n${built.problems.join("\n")}`;
        if (!menuFitsInRow(built.form)) return `Planu jeszcze nie ma.\n${TOO_BIG}`;
        const { op, card } = fromMenu(built.form, NO_PICKS);
        return `${await deps.apply({ ops: [op], card, needsClick: true, menu: built.form })}\n${built.text}`;
      },
    }),
    ...planTools(deps, seen),
  };
}
