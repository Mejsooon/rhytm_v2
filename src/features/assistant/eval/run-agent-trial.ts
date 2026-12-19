// Asks the questions of the trial and writes every answer down at once, so that nothing paid is lost
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { runAgent, type AgentResult } from "../agent/run-agent";
import { searchWeb } from "../agent/search";
import { agentAccount } from "./agent-account";
import { AGENT_QUESTIONS, NO_ANSWER, type AgentQuestion } from "./agent-questions";

const HAIKU = "anthropic/claude-haiku-5.5";
const SONNET = "anthropic/claude-sonnet-5.5";
export type AgentModel = "haiku" | "sonnet" | "mix" | "haiku-more";
// mix: Haiku reads and Sonnet writes; haiku-more: Haiku with more thinking
export const AGENT_MODELS: Record<AgentModel, Pick<Parameters<typeof runAgent>[0], "model" | "finalModel" | "reasoning">> = {
  haiku: { model: HAIKU },
  sonnet: { model: SONNET },
  mix: { model: HAIKU, finalModel: SONNET },
  "haiku-more": { model: HAIKU, reasoning: "medium" },
};
export type TrialRow = AgentResult & { id: number; model: AgentModel };

// The whole trial costs at most 3 $; a run starts only when its highest likely cost still fits below the stop
const STOP_USD = 2.7;
const RESERVE_USD: Record<AgentModel, number> = { haiku: 0.03, sonnet: 0.3, mix: 0.15, "haiku-more": 0.05 };

const linesOf = (file: string) => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean) : []);
// ledger: one line for every paid request, also from probes outside this runner
export const spent = (ledger: string) => linesOf(ledger).reduce((a, line) => a + (JSON.parse(line) as { usd: number }).usd, 0);

const ask = (q: AgentQuestion, model: AgentModel) =>
  runAgent({
    ...AGENT_MODELS[model],
    account: agentAccount(),
    question: q.question,
    search: q.fakePages ? async () => ({ pages: q.fakePages!, usd: 0 }) : searchWeb,
    askUser: async () => q.answer ?? NO_ANSWER,
  });

export async function runTrial(folder: string, { models, ids, limit = 3 }: { models: AgentModel[]; ids?: number[]; limit?: number }): Promise<string[]> {
  mkdirSync(folder, { recursive: true });
  const [results, ledger] = [path.join(folder, "results.jsonl"), path.join(folder, "ledger.jsonl")];
  const done = new Set(linesOf(results).map((line) => JSON.parse(line) as TrialRow).filter((r) => !r.error).map((r) => `${r.id}:${r.model}`));
  const queue = models.flatMap((model) => AGENT_QUESTIONS.filter((q) => (!ids || ids.includes(q.id)) && !done.has(`${q.id}:${model}`)).map((q) => ({ q, model })));
  const log: string[] = [];
  let reserved = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const { q, model } = next;
        if (spent(ledger) + reserved + RESERVE_USD[model] > STOP_USD) {
          log.push(`${q.id} ${model}: skipped, budget`);
          continue;
        }
        reserved += RESERVE_USD[model];
        const result = await ask(q, model);
        reserved -= RESERVE_USD[model];
        appendFileSync(ledger, `${JSON.stringify({ what: `${q.id} ${model}`, usd: result.usd })}\n`);
        appendFileSync(results, `${JSON.stringify({ id: q.id, model, ...result } satisfies TrialRow)}\n`);
        log.push(`${q.id} ${model}: ${result.usd.toFixed(4)} $, first word ${result.ms.firstWord} ms, end ${result.ms.end} ms, ${result.modelSteps} steps, cached ${result.usage.cached} of ${result.usage.input}${result.error ? `, ERROR ${result.error}` : ""}`);
      }
    }),
  );
  return [...log, `spent: ${spent(ledger).toFixed(4)} $`];
}
