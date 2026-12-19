import { chooseSources } from "../model";
import { pickSources } from "../pick-sources";
import { ALL_SOURCES, PICK_QUESTIONS } from "./picks";
import { PRICES } from "./run";

// leaks: questions that got money, sleep or habits without a need
export async function runPicks(): Promise<{ report: string; hits: number; leaks: string[] }> {
  let usd = 0;
  const rows: { line: string; isHit: boolean; leak: string[] }[] = [];
  for (const { text, must, mustNot, deep = false, previous } of PICK_QUESTIONS) {
    let how = "słowa";
    let ms = 0;
    const { sources } = await pickSources({
      question: text,
      pinned: [],
      allowed: ALL_SOURCES,
      deep,
      previous: previous ? { ...previous, hasCard: false } : null,
      askModel: async (input) => {
        how = "model (błąd)";
        const started = Date.now();
        try {
          const chosen = await chooseSources(input);
          const price = PRICES[chosen.usage.model];
          usd += ((chosen.usage.inputTokens ?? 0) * price.in + (chosen.usage.outputTokens ?? 0) * price.out) / 1_000_000;
          how = "model";
          return chosen;
        } catch (cause) {
          console.error(cause);
          throw cause;
        } finally {
          ms = Date.now() - started;
        }
      },
    });
    const isHit = must.every((s) => sources.includes(s));
    const leak = sources.filter((s) => mustNot.includes(s)).map((s) => `${text}: ${s}`);
    rows.push({ isHit, leak, line: `| ${text}${previous ? ` (po: ${previous.question})` : ""} | ${sources.join(", ") || "żadne"} | ${must.join(", ")} | ${how}${ms ? ` ${ms} ms` : ""} | ${isHit && leak.length === 0 ? "dobrze" : "ŹLE"} |` });
  }
  const hits = rows.filter((r) => r.isHit).length;
  const leaks = rows.flatMap((r) => r.leak);
  const report = [`# Dobór źródeł, ${rows.length} pytań`, "", `Trafione: ${hits}. Zbędne dane prywatne: ${leaks.length}. Koszt: ${usd.toFixed(5)} $.`, "", "| Pytanie | Dobrane | Konieczne | Jak | Ocena |", "|---|---|---|---|---|", ...rows.map((r) => r.line), ""].join("\n");
  return { report, hits, leaks };
}
