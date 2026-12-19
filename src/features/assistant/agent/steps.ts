// What the person sees while the answer is being made. Every line comes from a real call; the model writes none of them.
import { dm } from "@/features/projects/model";
import { plPlural } from "@/features/sport/model";
import { clean } from "../context/facts";
import type { SourceKey } from "../sources";

export const FIRST_STEP = "Zastanawiam się, czego potrzebuję";
// Between a result and the next call or the answer
export function afterStep(tool: string): string | null {
  if (tool === "ask_user") return "Biorę to pod uwagę";
  if (tool === "check_meal_plan") return "Patrzę, czy plan się zgadza";
  // "Czytam 5 stron" is still true
  return tool === "search_web" ? null : "Łączę to w całość";
}

const READS: Record<SourceKey, string> = {
  calendar: "Sprawdzam Twój kalendarz",
  projects: "Przeglądam Twoje projekty i zadania",
  sport: "Sprawdzam Twoje treningi",
  sleep: "Sprawdzam Twój sen",
  habits: "Patrzę na Twoje nawyki",
  money: "Sprawdzam Twoje wydatki",
  learn: "Przeglądam Twoje kursy i książki",
  travel: "Sprawdzam Twoje wyjazdy",
  food: "Sprawdzam Twoje jedzenie i cel kalorii",
};

type Input = { module?: SourceKey; from?: string; to?: string; name?: string; query?: string; foods?: unknown[]; days?: unknown[] };
const DATE = /^\d{4}-\d\d-\d\d$/;

// What a long call shows while the model is still writing it
export const LONG_CALLS: Record<string, string> = { check_meal_plan: "Układam posiłki" };

export function stepLine(tool: string, input: Input): string {
  switch (tool) {
    case "read_data": {
      const days = [input.from, input.to].filter((d): d is string => d !== undefined && DATE.test(d)).map(dm);
      return [READS[input.module!], ...(input.name ? [`: „${clean(input.name, 40)}”`] : []), ...(days.length > 0 ? [` (${[...new Set(days)].join("–")})`] : [])].join("");
    }
    case "search_web":
      return `Szukam: ${clean(input.query ?? "", 90)}`;
    case "calculate":
      return input.foods?.length ? `Liczę kalorie: ${plPlural(input.foods.length, "produkt", "produkty", "produktów")}` : "Liczę";
    case "check_meal_plan":
      return `Liczę kalorie: ${plPlural(input.days?.length ?? 0, "dzień", "dni", "dni")}`;
    case "ask_user":
      return "Potrzebna jest jeszcze jedna informacja od Ciebie";
    case "propose_change":
      return "Przygotowuję propozycję zmiany";
    default:
      return "Pracuję nad odpowiedzią";
  }
}

export const pagesLine = (n: number) => (n === 0 ? "Nic nie widać w sieci, szukam inaczej" : `Czytam ${plPlural(n, "stronę", "strony", "stron")}`);
export const REJECTED_LINE = "Poprawiam zapytanie, żeby nie zawierało Twoich danych";
