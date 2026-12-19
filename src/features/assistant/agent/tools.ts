import { tool } from "ai";
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { FoodData } from "@/features/food/model";
import { daysBetween } from "@/features/projects/model";
import { clean } from "../context/facts";
import { SOURCES, type SourceKey } from "../sources";
import { checkMealPlan, countFoods, foodList, macroText, planCheckText, type PlanDay } from "./nutrition";
import type { Reader } from "./reader";
import { countLine, planLine, type Steps } from "./steps";

type Input = {
  reader: Pick<Reader, "read" | "computed">;
  steps: Pick<Steps, "say">;
  // What the person and the assistant have written so far, with the question
  talk: string;
  // The goals, own products and recipes; null = Food may not be read now
  readFood: () => Promise<FoodData | null>;
};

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
// "Najpierw zapytaj" is not left to the model: in the trial one of them served nuts to a person allergic to them
const ALLERGIES = /alerg|uczulen|nietoleranc/i;

// Tools with execute. They only read and count; a change is named with change_plan, which carries nothing out.
export function agentTools({ reader, steps, talk, readFood }: Input) {
  // A result is a known number; the labels are words of the model
  const result = (label: string, value: string) => {
    reader.computed.push(value);
    return `${clean(label)}: ${value}`;
  };
  const counted = (text: string) => {
    reader.computed.push(text);
    return text;
  };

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
        const found = foods?.length ? countFoods(foods, foodList(await readFood())) : null;
        const lines = [
          ...(numbers ?? []).map((n) => result(n.label, number(OPERATIONS[n.operation](n.values)))),
          ...(days ?? []).map((d) => result(`Od ${d.from} do ${d.to}`, `${daysBetween(d.from as IsoDate, d.to as IsoDate)} dni`)),
          ...(found?.items.map((i) => counted(`${clean(i.food.name)}${i.isExact ? "" : ` (najbliższe do „${clean(i.asked)}”)`}, ${i.grams} g: ${macroText(i.macro)}`)) ?? []),
          ...(found?.unknown.map((u) => `Nie ma w bazie: „${clean(u.food)}”${u.similar.length > 0 ? `. Podobne: ${u.similar.map((s) => clean(s)).join(", ")}` : ""}`) ?? []),
          ...(found ? [counted(`Razem${found.unknown.length > 0 ? " bez brakujących" : ""}: ${macroText(found.total)}`)] : []),
        ];
        done();
        return lines.join("\n") || "Nie ma czego liczyć.";
      },
    }),
    check_meal_plan: tool({
      description: "Dopasowuje wagi jadłospisu do celu kalorii i białka każdego dnia (razem z treningiem z planu), liczy makro i szuka składników, których ta osoba nie może albo nie chce jeść. Najpierw trzeba znać alergie. Wystarczą wagi w przybliżeniu.",
      inputSchema: z.object({
        goal: z.enum(["cut", "keep", "bulk"]).nullish().describe("cel z rozmowy: redukcja, utrzymanie, masa; pomiń, gdy ma być ten z aplikacji"),
        exclude: z.array(z.string().max(40)).max(10).describe("alergie i to, czego nie je, np. „ryby”, „orzechy”"),
        days: z.array(z.object({ date: isoDate, meals: z.array(z.object({ name: z.string().max(60), isEaten: z.boolean().nullish().describe("true, gdy to jest już zjedzone i wag nie wolno zmieniać"), items: z.array(portion).min(1).max(12) })).min(1).max(7) })).min(1).max(7),
      }),
      execute: async ({ goal, exclude, days }) => {
        if (!ALLERGIES.test(talk)) return "Nie wiadomo nic o alergiach. Nie układaj jeszcze jadłospisu: zakończ jednym pytaniem o alergie, nietolerancje i rzeczy, których ta osoba nie je.";
        const done = steps.say(planLine(days.length));
        const plan = days.map((day) => ({ ...day, meals: day.meals.map((meal) => ({ ...meal, isEaten: meal.isEaten ?? undefined })) })) as PlanDay[];
        const text = counted(planCheckText(checkMealPlan(plan, { food: await readFood(), goal: goal ?? undefined, exclude })));
        done();
        return text;
      },
    }),
  };
}
export type AgentTools = ReturnType<typeof agentTools>;
