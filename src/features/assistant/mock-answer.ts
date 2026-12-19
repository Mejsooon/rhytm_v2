import type { ModelMessage } from "ai";

import { MONTHS_GENITIVE } from "@/features/calendar/pl";
import { addDays } from "@/features/calendar/view-range";
import type { Operation } from "./changes/operations";
import type { AnswerPart } from "./model";

// What e2e can ask for: "przesuń <name> [na jutro] [na 18:00]", "usuń <name>", "odhacz <name>", and a question with
// "lepiej" and the name of a thing ("Czy <name> lepiej zrobić o 18:00?"), which gives a proposal. The name has to be
// written as in the plan.
function mockOperation(prompt: string, question: string): Operation | null {
  const things = [...prompt.matchAll(/^\[([BWGRZQ]\d+)\] (blok|bieg|siłownia|trening|nawyk|zadanie) (.+?)(?: \(projekt .*\))?: /gm)];
  const thing = things.find(([, , , name]) => question.includes(name));
  if (!thing) return null;
  const [, id, type] = thing;
  const kind = /usuń/i.test(question) ? "delete_block" : /odhacz/i.test(question) ? (type === "zadanie" ? "complete_task" : "check_habit") : /przesuń|lepiej/i.test(question) ? (type === "blok" ? "move_block" : "move_workout") : null;
  if (!kind) return null;
  if (!kind.startsWith("move")) return { kind, targets: [id] };
  const [, day, month, year] = /^Dziś jest [^,]+, (\d+) (\p{L}+) (\d{4})/mu.exec(prompt)!;
  const today = `${year}-${String(MONTHS_GENITIVE.indexOf(month) + 1).padStart(2, "0")}-${day.padStart(2, "0")}`;
  return { kind, targets: [id], date: /jutro/i.test(question) ? addDays(today, 1) : undefined, start: /\d{1,2}:\d{2}/.exec(question)?.[0] };
}

// A question with "brak" or "bez terminu" names the first gap.
// The answer of ASSISTANT_MOCK=1: the same for the same question
export async function* mockAnswer(messages: ModelMessage[], canChange: boolean): AsyncGenerator<AnswerPart> {
  const prompt = String(messages.at(-1)?.content);
  const question = prompt.slice(prompt.lastIndexOf("Pytanie:\n"));
  if (question.includes("[błąd]")) throw new Error("Mock provider error");
  const operation = canChange ? mockOperation(prompt, question) : null;
  const gap = /brak|bez terminu/i.test(question) ? prompt.match(/^\[(U\d+)\]/m)?.[1] : undefined;
  const id = prompt.match(/\[([A-Z]\d+)\]/)?.[1];
  const off = /^Danych z tych źródeł nie ma: (.+)\.$/m.exec(prompt)?.[1];
  const text = operation
    ? "Tak będzie spokojniej."
    : `${id ? `To jest próbna odpowiedź na podstawie Twoich danych. [${id}]${gap ? ` Czegoś tu brakuje. [${gap}]` : ""}` : "To jest próbna odpowiedź bez żadnych danych."}${off ? ` Tego nie widzę: ${off}.` : ""} Prawdziwy model nie dostał tego pytania.\n>> Co mam jutro w planie?`;
  for (const word of text.split(/(?<= )/)) {
    await new Promise((resolve) => setTimeout(resolve, 40));
    yield { type: "text", text: word };
  }
  if (operation) yield { type: "change", operations: [operation] };
  yield { type: "finish", reason: operation ? "tool-calls" : "stop", model: "mock", inputTokens: 0, outputTokens: 0 };
}
