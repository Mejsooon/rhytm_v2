import type { ModelMessage } from "ai";

import { MONTHS_GENITIVE } from "@/features/calendar/pl";
import { addDays } from "@/features/calendar/view-range";
import type { Operation } from "./changes/operations";
import type { AgentTools } from "./agent/tools";
import type { AnswerPart } from "./model";
import type { RouteAnswer } from "./pick-sources";
import { SOURCES, type SourceKey } from "./sources";

export const isMock = () => process.env.ASSISTANT_MOCK === "1" && process.env.VERCEL_ENV !== "production";

const SEARCH = /\[szukaj ([^\]]+)\]/;
// Only "[szukaj …]" is a question for the web; of the others nothing is known, as after a failure
export function mockRoute(question: string): RouteAnswer {
  const query = SEARCH.exec(question)?.[1];
  if (!query) throw new Error("Mock chooses nothing");
  return { sources: [], strong: false, web: true, queries: [query], usage: { model: "mock", inputTokens: 0, outputTokens: 0 } };
}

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

export const MENU_DISHES = [
  { name: "Owsianka próbna", items: [{ food: "płatki owsiane", grams: 80 }, { food: "mleko 2%", grams: 250 }, { food: "banan", grams: 120 }] },
  { name: "Kurczak próbny", items: [{ food: "pierś z kurczaka", grams: 180 }, { food: "ryż", grams: 90 }, { food: "oliwa", grams: 10 }] },
  { name: "Skyr próbny", items: [{ food: "skyr naturalny", grams: 250 }, { food: "banan", grams: 100 }] },
  { name: "Jajecznica próbna", items: [{ food: "jajko", grams: 180 }, { food: "chleb żytni", grams: 120 }, { food: "masło", grams: 10 }] },
  { name: "Tortilla próbna", items: [{ food: "tortilla pszenna", grams: 120 }, { food: "pierś z kurczaka", grams: 150 }, { food: "oliwa", grams: 10 }] },
];

export const mockMenuDays = (today: string) =>
  Array.from({ length: 7 }, (_, i) => ({ date: addDays(today, i + 1), meals: [{ meal: "br" as const, dish: "Owsianka próbna" }, { meal: "lu" as const, dish: "Kurczak próbny" }, { meal: "sn" as const, dish: "Skyr próbny" }, { meal: "di" as const, dish: i % 2 ? "Jajecznica próbna" : "Tortilla próbna" }] }));

// A question with "brak" or "bez terminu" names the first gap. "[doczytaj sport]" reads the summary of that source with the
// real tool in a step of its own, and the answer cites its first fact too. "[szukaj ile snu]" is a question for
// the web, and the answer cites the pages that were found, those of mock-pages.ts.
// The answer of ASSISTANT_MOCK=1: the same for the same question
export async function* mockAnswer(messages: ModelMessage[], canChange: boolean, tools?: AgentTools): AsyncGenerator<AnswerPart> {
  const prompt = String(messages.at(-1)?.content);
  const question = prompt.slice(prompt.lastIndexOf("Pytanie:\n"));
  if (question.includes("[błąd]")) throw new Error("Mock provider error");
  const operation = canChange ? mockOperation(prompt, question) : null;
  const gap = /brak|bez terminu/i.test(question) ? prompt.match(/^\[(U\d+)\]/m)?.[1] : undefined;
  const read: string[] = [];
  for (const [, module] of question.matchAll(/\[doczytaj ([a-z]+)\]/g)) {
    if (!tools || !Object.hasOwn(SOURCES, module)) continue;
    // An execute can also give its result in parts, which this one never does
    const output = (await tools.read_data.execute!({ module: module as SourceKey }, { toolCallId: "mock", messages: [], context: {} })) as string;
    yield { type: "step" };
    read.push(output.match(/^\[([A-Z]\d+)\]/m)?.[0] ?? output);
  }
  // "[jadłospis]": a plan for the next seven days, from dishes of the library
  const isMenu = Boolean(tools) && question.includes("[jadłospis]");
  if (isMenu) {
    const today = /^Dzisiejsza data dla narzędzi: (\S+)\.$/m.exec(prompt)![1];
    const output = await tools!.plan_meals.execute!({ isNew: true, exclude: [], dishes: MENU_DISHES, days: mockMenuDays(today) }, { toolCallId: "mock", messages: [], context: {} });
    yield { type: "step" };
    if (!String(output).includes("na karcie w tej postaci")) read.push(String(output));
  }
  // The lines of the steps come 0.4 s apart, and the first word ends them: a real model is never this fast
  if (read.length > 0) await new Promise((resolve) => setTimeout(resolve, 2000));
  const pages = [...prompt.matchAll(/^\[(E\d+)\]/gm)].map(([, page]) => `[${page}]`);
  if (pages.length > 0) read.push(`dorosłej osobie zaleca się 7–9 godzin snu. ${pages.join(" ")} Więcej na https://made-up.example/x`);
  const id = prompt.match(/\[([A-Z]\d+)\]/)?.[1];
  const off = /^Danych z tych źródeł nie ma: (.+)\.$/m.exec(prompt)?.[1];
  const text = isMenu && read.length === 0
    ? "Plan stoi na pięciu prostych potrawach."
    : operation
    ? "Tak będzie spokojniej."
    : `${id ? `To jest próbna odpowiedź na podstawie Twoich danych. [${id}]${gap ? ` Czegoś tu brakuje. [${gap}]` : ""}` : "To jest próbna odpowiedź bez żadnych danych."}${read.length > 0 ? ` Doczytane: ${read.join(" ")}.` : ""}${off ? ` Tego nie widzę: ${off}.` : ""} Prawdziwy model nie dostał tego pytania.\n>> Co mam jutro w planie?`;
  for (const word of text.split(/(?<= )/)) {
    await new Promise((resolve) => setTimeout(resolve, 40));
    yield { type: "text", text: word };
  }
  if (operation) yield { type: "change", operations: [operation] };
  yield { type: "finish", reason: operation ? "tool-calls" : "stop", model: "mock", inputTokens: 0, outputTokens: 0 };
}
