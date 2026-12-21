// What the person sees while the answer is being made. Every line comes from a real call; the model writes none of them.
import { dm } from "@/features/projects/model";
import { plPlural } from "@/features/sport/model";
import { shortDay } from "@/features/sport/week-model";
import { clean } from "../context/facts";
import type { SourceKey } from "../sources";

export const FIRST_STEP = "Zastanawiam się, czego potrzebuję";
export const JOIN_STEP = "Łączę to w całość";
export const WRITE_STEP = "Układam odpowiedź";
export const CHANGE_STEP = "Przygotowuję zmianę";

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
export const CHECK_STEP = "Sprawdzam plan";
export const planLine = (days: number) => `Sprawdzam jadłospis: ${plPlural(days, "dzień", "dni", "dni")}`;

// The whole query, also after a reload: the person sees everything that left
export const searchLine = (query: string) => `Szukam: „${query}”`;
// While the model is still writing the input of a tool. input: the JSON so far. null = the call will tell for itself
export function writingLine(tool: string, input: string): string | null {
  if (tool === "change" || tool === "act") return CHANGE_STEP;
  if (tool === "plan_training") {
    const weeks = input.match(/"workouts"/g)?.length;
    return weeks ? `Układam trening: tydzień ${weeks}` : "Układam trening";
  }
  const text = tool === "plan_meals" ? "Układam posiłki" : tool === "plan_week" ? "Układam tydzień" : null;
  const date = [...input.matchAll(/"date"\s*:\s*"(\d{4}-\d\d-\d\d)"/g)].at(-1)?.[1];
  return text && date ? `${text}: ${shortDay(date)}` : text;
}

export type Step = { text: string; seconds: number };
export type StepEvent = { t: "step"; id: string; text: string };

// Longer than this without anything new, and the line changes to what is still going on
const LONG_MS = 5000;
// Reads are often faster than the eye, so the next line waits this long after the one before. Nothing else waits: the
// work goes on, and the first word of the answer sends at once what is left.
const GAP_MS = 400;
// How long one thought stays
const THOUGHT_MS = 1700;
// Of one answer, as stored with it
const MAX_STEPS = 40;

const stillText = (text: string) => `Nadal ${text[0].toLowerCase()}${text.slice(1)}`;

// send: the same id with another text means that the line changes, not that a new one comes
export function createSteps(send: (event: StepEvent) => void) {
  const steps: { text: string; start: number; end: number | null }[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isClosed = false;
  const waiting: StepEvent[] = [];
  let waitTimer: ReturnType<typeof setTimeout> | undefined;
  let shown: { id: string; at: number } | null = null;
  const sendNow = (event: StepEvent) => {
    if (event.id !== shown?.id) shown = { id: event.id, at: performance.now() };
    send(event);
  };
  const sendNext = () => {
    while (waiting.length > 0) {
      const left = waiting[0].id === shown?.id || shown === null ? 0 : shown.at + GAP_MS - performance.now();
      if (left > 0) {
        clearTimeout(waitTimer);
        waitTimer = setTimeout(sendNext, left);
        return;
      }
      sendNow(waiting.shift()!);
    }
  };
  const emit = (id: string, text: string) => {
    waiting.push({ t: "step", id, text });
    sendNext();
  };
  const last = () => steps.at(-1);
  const pause = () => {
    clearTimeout(timer);
    clearTimeout(waitTimer);
    waiting.splice(0).forEach(sendNow);
    const step = last();
    if (step) step.end ??= performance.now();
  };
  const lines = {
    // A new line, which ends the one before unless that one ends by itself. later: what it says after a while.
    // isKept: stored also above the limit of lines. The result ends the line.
    say(text: string, later = stillText(text), isKept = false): () => void {
      clearTimeout(timer);
      const now = performance.now();
      const before = last();
      if (before?.text === text && before.end === null) return () => void (before.end ??= performance.now());
      if (isClosed || (steps.length >= MAX_STEPS && !isKept)) return () => {};
      const step = { text, start: now, end: null as number | null };
      steps.push(step);
      const id = `s${steps.length}`;
      emit(id, text);
      timer = setTimeout(() => emit(id, later), LONG_MS);
      return () => void (step.end ??= performance.now());
    },
    // The line that is going on says something new. Only its first text is stored.
    change(text: string): void {
      const step = last();
      if (isClosed || !step || step.end !== null) return;
      clearTimeout(timer);
      const id = `s${steps.length}`;
      emit(id, text);
      timer = setTimeout(() => emit(id, stillText(text)), LONG_MS);
    },
    // One line that goes through these texts and stays at the last. Only the first is stored.
    think([first, ...next]: string[]): void {
      lines.say(first);
      const turn = (delay: number) => {
        const text = next.shift();
        if (text === undefined) return;
        clearTimeout(timer);
        timer = setTimeout(() => {
          lines.change(text);
          turn(THOUGHT_MS);
        }, delay);
      };
      turn(THOUGHT_MS + waiting.length * GAP_MS);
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
  return lines;
}
export type Steps = ReturnType<typeof createSteps>;
