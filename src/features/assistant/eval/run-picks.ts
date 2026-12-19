import { chooseRoute } from "../model";
import { pickSources } from "../pick-sources";
import { ALL_SOURCES, PICK_QUESTIONS } from "./picks";
import { costUsd } from "./run";

// A run stops above it
const MAX_USD = 0.03;

// leaks: money or sleep for a question that plainly does not need them
export async function runPicks(): Promise<{ report: string; complete: number; routed: number; leaks: string[] }> {
  let usd = 0;
  let next = 0;
  const rows: { line: string; isComplete: boolean; isRouted: boolean; isFailed: boolean; ms: number; extra: string[] }[] = [];
  const runOne = async (i: number) => {
    const { text, must, mustNot, atLeast = 0, deep = false, previous, strong: needsStrong = false } = PICK_QUESTIONS[i];
    const started = Date.now();
    const { sources, strong: isPlan, web, usage } = await pickSources({ question: text, pinned: [], allowed: ALL_SOURCES, deep, today: new Date().toISOString().slice(0, 10), previous: previous ? { questions: [previous.question], sources: previous.sources, hasCard: false } : null, askModel: chooseRoute });
    const strong = isPlan || web;
    const ms = Date.now() - started;
    usd += usage ? costUsd(usage) : 0;
    const isComplete = must.every((s) => sources.includes(s)) && sources.length >= atLeast;
    // The switch decides about a deep analysis
    const isRouted = deep || strong === needsStrong;
    const extra = sources.filter((s) => mustNot.includes(s));
    const verdict = [...(isComplete ? [] : ["BRAK"]), ...(extra.length > 0 ? [`ZBĘDNE: ${extra.join(", ")}`] : []), ...(isRouted ? [] : [strong ? "ZBĘDNIE MOCNIEJSZY" : "ZA SŁABY MODEL"])].join(", ") || "dobrze";
    rows[i] = { isComplete, isRouted, isFailed: usage === null, ms, extra, line: `| ${text}${previous ? ` (po: ${previous.question})` : ""}${deep ? " [mocniejszy model]" : ""} | ${sources.join(", ") || "żadne"} | ${must.join(", ") || "żadne"} | ${ms} ms${usage ? "" : " (awaria)"} | ${verdict} |` };
  };
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      while (next < PICK_QUESTIONS.length && usd < MAX_USD) await runOne(next++);
    }),
  );
  const times = rows.map((r) => r.ms).sort((a, b) => a - b);
  const at = (part: number) => times[Math.min(times.length - 1, Math.floor(times.length * part))];
  const complete = rows.filter((r) => r.isComplete).length / PICK_QUESTIONS.length;
  const leaks = rows.flatMap((r, i) => (r.extra.some((s) => s === "money" || s === "sleep") ? [PICK_QUESTIONS[i].text] : []));
  const report = [
    `# Dobór źródeł i modelu, ${rows.length} pytań`,
    "",
    `Kompletne: ${(complete * 100).toFixed(1)}%. Zbędne pieniądze albo sen: ${leaks.length}. Inne zbędne: ${rows.filter((r) => r.extra.length > 0).length - leaks.length}. Zły model: ${rows.filter((r) => !r.isRouted).length}. Awarie modelu: ${rows.filter((r) => r.isFailed).length}. Czas: mediana ${at(0.5)} ms, 90% do ${at(0.9)} ms, najdłużej ${times.at(-1)} ms. Koszt: ${usd.toFixed(5)} $.`,
    "",
    "| Pytanie | Dobrane | Konieczne | Czas | Ocena |",
    "|---|---|---|---|---|",
    ...rows.map((r) => r.line),
    "",
  ].join("\n");
  return { report, complete, routed: rows.filter((r) => r.isRouted).length / PICK_QUESTIONS.length, leaks };
}
