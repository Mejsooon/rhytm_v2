import { plPlural } from "@/features/sport/model";
import type { Step, StepEvent } from "./agent/steps";

// A line of the answer that is being made. now: what it says when it takes long; a finished line has its first text,
// like the stored one. at: when it came, in milliseconds.
export type LiveStep = { id: string; text: string; now?: string; at: number; isCurrent: boolean };

// The model thinks or writes: nothing else goes on at the same time, and nothing is checked. A test compares this with
// the lines of the server.
const ALONE = /^(?:Zastanawiam|Łączę|Układam|Przygotowuję|Porównuję|Zestawiam|Analizuję|Przeglądam wydatki|Szukam wzorców)/;
// It comes after the search, so it adds up, and it counts as checked
const READS_PAGES = /^Czytam \d/;
// Reads that start together come one right after another. Only the last of the lines that came is known to be going on,
// the server does not say when the others end.
const TOGETHER_MS = 150;

// As searchLine of the server
export const isSearch = (text: string) => text.startsWith("Szukam: ");

export function addStep(steps: LiveStep[], { id, text }: Omit<StepEvent, "t">, at = performance.now()): LiveStep[] {
  if (steps.some((step) => step.id === id)) return steps.map((step) => (step.id === id ? { ...step, now: text } : step));
  const last = steps.at(-1);
  const isTogether = last !== undefined && last.isCurrent && at - last.at < TOGETHER_MS && !ALONE.test(last.text) && !ALONE.test(text);
  return [...(isTogether ? steps : endSteps(steps)), { id, text, at, isCurrent: true }];
}
export const endSteps = (steps: LiveStep[]): LiveStep[] => steps.map((step) => ({ ...step, isCurrent: false }));

export const currentText = (steps: LiveStep[] | undefined) =>
  (steps ?? []).flatMap((step) => (step.isCurrent ? [step.now ?? step.text] : [])).join(", ");

// Lines that came between two thoughts of the model went on at the same time, so only the longest of them counts
function totalSeconds(steps: Step[]): number {
  let total = 0;
  let together = 0;
  for (const { text, seconds } of steps) {
    if (ALONE.test(text) || READS_PAGES.test(text)) {
      total += together + seconds;
      together = 0;
    } else together = Math.max(together, seconds);
  }
  return total + together;
}

// "Sprawdzono 4 rzeczy · 6 s". The time is there once the steps are stored with the answer.
export function stepsLabel(steps: { text: string; seconds?: number }[]): string {
  const checked = new Set(steps.flatMap(({ text }) => (ALONE.test(text) ? [] : [text]))).size;
  const stored = steps.filter((step): step is Step => step.seconds !== undefined);
  const time = stored.length > 0 ? ` · ${Math.max(1, Math.round(totalSeconds(stored)))} s` : "";
  return `${checked > 0 ? `Sprawdzono ${plPlural(checked, "rzecz", "rzeczy", "rzeczy")}` : "Przygotowanie odpowiedzi"}${time}`;
}

// "0,4 s"; nothing for a line that took no time
export const secondsLabel = (seconds: number) => (seconds < 0.1 ? "" : `${(seconds < 10 ? Math.round(seconds * 10) / 10 : Math.round(seconds)).toLocaleString("pl-PL")} s`);
