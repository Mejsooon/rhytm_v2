import type { LanguageModel } from "ai";

export const isMock = () => process.env.ASSISTANT_MOCK === "1" && process.env.VERCEL_ENV !== "production";

// For e2e: a model that only does what the question says, one step for every mark. The tools, the rights and the
// database behind them are the real ones.
//   [actions] [{ "action": …, "input": … }]  calls `act`; has to be the beginning of the question
//   [call <tool> {…}]                      calls this tool; "@Name" in it is the number of that thing in what was read
//   [search <query>]                        a search that finds the two pages below, when the search is switched on
//   [fail]                                  the provider fails
// The answer is what the last tool has said. Without a mark the calendar is read.
export const MOCK_PAGES = [
  { url: "https://www.example.org/sen/dorosli?wersja=2", title: "Ile snu potrzebuje dorosła osoba" },
  { url: "https://example.net/sen", title: "Sen a nauka" },
];

// What it says when it prepares a return: the first sentence, the rest and the question of the card
export const MOCK_RETURN = "Próbny powrót: dane są sprawdzone. Idzie zgodnie z ustaleniem.\n\nZostawiamy to tak na kolejny tydzień?";

type Model = Extract<LanguageModel, { specificationVersion: "v4" }>;
type Chunk = Awaited<ReturnType<Model["doStream"]>>["stream"] extends ReadableStream<infer T> ? T : never;
type Call = { tool: string; input: string };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function callsOf(question: string): Call[] {
  if (question.startsWith("[actions] ")) return [{ tool: "act", input: JSON.stringify({ actions: JSON.parse(question.slice("[actions] ".length)) }) }];
  const marked = [...question.matchAll(/\[call (\w+) (\{.*?\})\](?=\s|$)|\[search ([^\]]+)\]/g)].map(([, tool, input, query]): Call => (query ? { tool: "web_search", input: JSON.stringify({ query }) } : { tool, input }));
  return marked.length > 0 ? marked : [{ tool: "read", input: '{"module":"calendar"}' }];
}

// What the tools have said so far, one text each
const resultsIn = (prompt: unknown) => [...JSON.stringify(prompt).matchAll(/"type":"text","value":"((?:[^"\\]|\\.)*)"/g)].map(([, text]) => JSON.parse(`"${text}"`) as string);

function replyTo(question: string, last: string | undefined): string {
  if (last === undefined) return "Szukanie w internecie jest wyłączone w Ustawieniach.";
  if (question.includes("[")) return `${last}${question.includes("[search") ? " Więcej na https://made-up.example/x" : ""}`;
  return last.includes("wyłączone") ? `To jest próbna odpowiedź bez żadnych danych. ${last}` : "To jest próbna odpowiedź na podstawie Twoich danych.";
}

// reply: instead of the answer made of the question
export function mockModel(question: string, reply?: string): LanguageModel {
  const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } };
  const calls = callsOf(question);
  let step = 0;
  const model: Model = {
    specificationVersion: "v4",
    provider: "mock",
    modelId: "mock",
    supportedUrls: {},
    doGenerate: () => Promise.reject(new Error("Mock only streams")),
    doStream: async ({ prompt, tools }) => {
      if (question.includes("[fail]")) throw new Error("Mock provider error");
      const results = resultsIn(prompt);
      const found: Chunk[] = [];
      let said: string | undefined = results.at(-1);
      // A search runs at the provider, so it goes on within the same step
      for (; calls[step]?.tool === "web_search"; step++) {
        if (!tools?.some((tool) => tool.name === "web_search")) continue;
        const id = `w${step}`;
        found.push(
          { type: "tool-call", toolCallId: id, toolName: "web_search", input: calls[step].input, providerExecuted: true },
          { type: "tool-result", toolCallId: id, toolName: "web_search", result: [] },
          ...MOCK_PAGES.map((page, i): Chunk => ({ type: "source", sourceType: "url", id: `${id}-${i}`, ...page })),
        );
        said = "Dorosłej osobie zaleca się 7–9 godzin snu.";
      }
      const call = calls[step++];
      const input = call?.input.replace(/"@([^"]+)"/g, (_, name: string) => JSON.stringify(new RegExp(`\\[(\\w+)\\] \\S+ ${name}`).exec(results.join("\n"))?.[1] ?? name));
      const words = call ? [] : (reply ?? replyTo(question, said)).split(/(?<= )/);
      return {
        stream: new ReadableStream<Chunk>({
          async start(controller) {
            controller.enqueue({ type: "stream-start", warnings: [] });
            found.forEach((chunk) => controller.enqueue(chunk));
            // The lines of the steps come 0.4 s apart, and the first word ends them: a real model is never this fast
            if (results.length > 0 && !question.startsWith("[actions]")) await wait(1500);
            if (call) controller.enqueue({ type: "tool-call", toolCallId: `c${step}`, toolName: call.tool, input });
            else {
              controller.enqueue({ type: "text-start", id: "t" });
              for (const delta of words) {
                await wait(20);
                controller.enqueue({ type: "text-delta", id: "t", delta });
              }
              controller.enqueue({ type: "text-end", id: "t" });
            }
            controller.enqueue({ type: "finish", usage, finishReason: { unified: call ? "tool-calls" : "stop", raw: undefined } });
            controller.close();
          },
        }),
      };
    },
  };
  return model;
}
