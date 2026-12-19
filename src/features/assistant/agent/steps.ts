// What the person sees while the answer is being made. Every line comes from a real call; the model writes none of them.
import { dm } from "@/features/projects/model";
import { plPlural } from "@/features/sport/model";
import { clean } from "../context/facts";
import type { SourceKey } from "../sources";

export const FIRST_STEP = "Zastanawiam się, czego potrzebuję";
export const JOIN_STEP = "Łączę to w całość";
export const WRITE_STEP = "Układam odpowiedź";
const CHANGE_STEP = "Przygotowuję zmianę";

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

export function readLine({ module, from, to, name }: { module: SourceKey; from?: string; to?: string; name?: string }): string {
  const days = [...new Set([from, to].flatMap((d) => (d ? [dm(d)] : [])))];
  return `${READS[module]}${name ? `: „${clean(name, 40)}”` : ""}${days.length > 0 ? ` (${days.join("–")})` : ""}`;
}
export const countLine = (foods: number) => (foods > 0 ? `Liczę kalorie: ${plPlural(foods, "produkt", "produkty", "produktów")}` : "Liczę");
export const planLine = (days: number) => `Sprawdzam jadłospis: ${plPlural(days, "dzień", "dni", "dni")}`;

// While the model is still writing the input of a tool. input: the JSON so far. null = the call will tell for itself
export function writingLine(tool: string, input: string): string | null {
  if (tool === "change_plan") return CHANGE_STEP;
  if (tool !== "check_meal_plan") return null;
  const date = [...input.matchAll(/"date"\s*:\s*"(\d{4}-\d\d-\d\d)"/g)].at(-1)?.[1];
  return date ? `Układam posiłki na ${dm(date)}` : "Układam posiłki";
}

export type Step = { text: string; seconds: number };
export type StepEvent = { t: "step"; id: string; text: string };

// Longer than this without anything new, and the line changes to what is still going on
const LONG_MS = 5000;
// Of one answer, as stored with it
const MAX_STEPS = 40;

// send: the same id with another text means that the line changes, not that a new one comes
export function createSteps(send: (event: StepEvent) => void) {
  const steps: { text: string; start: number; end: number | null }[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isClosed = false;
  const last = () => steps.at(-1);
  const pause = () => {
    clearTimeout(timer);
    const step = last();
    if (step) step.end ??= performance.now();
  };
  return {
    // A new line, which ends the one before unless that one ends by itself. later: what it says after a while.
    // The result ends the line.
    say(text: string, later = `Nadal ${text[0].toLowerCase()}${text.slice(1)}`): () => void {
      clearTimeout(timer);
      const now = performance.now();
      const before = last();
      if (before?.text === text && before.end === null) return () => void (before.end ??= performance.now());
      if (isClosed || steps.length >= MAX_STEPS) return () => {};
      const step = { text, start: now, end: null as number | null };
      steps.push(step);
      const id = `s${steps.length}`;
      send({ t: "step", id, text });
      timer = setTimeout(() => send({ t: "step", id, text: later }), LONG_MS);
      return () => void (step.end ??= performance.now());
    },
    // The text of the answer has begun, or nothing more comes
    pause,
    // The answer has ended, also when a read is still on its way
    close() {
      pause();
      isClosed = true;
    },
    list(): Step[] {
      pause();
      return steps.map(({ text, start, end }, i) => ({ text, seconds: Math.max(0, Math.round(((end ?? steps[i + 1]?.start ?? start) - start) / 100) / 10) }));
    },
  };
}
export type Steps = ReturnType<typeof createSteps>;
