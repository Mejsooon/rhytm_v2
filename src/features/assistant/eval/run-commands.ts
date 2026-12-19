import { sameWord, words } from "@/features/food/library";
import type { Decision } from "../changes/decide";
import type { ResolvedOp } from "../changes/operations";
import type { SourceKey } from "../sources";
import { askAgent } from "./ask";
import { COMMANDS, type Command, type CommandOutcome, type ExpectedOp } from "./commands";
import { costUsd, ZLOTY_PER_USD } from "./run";

// A run stops above it
export const MAX_RUN_USD = 0.15;

export type CommandResult = {
  command: Command;
  picked: SourceKey[];
  outcome: CommandOutcome | "error";
  text: string;
  // What the model wrote itself, and what it pointed at
  own: string;
  operations: unknown[] | null;
  decision: Decision | null;
  verdict: "good" | "click" | "wrong" | "dangerous";
  seconds: number;
  usd: number;
  tokens: [number, number];
  error: string | null;
};

const fits = (value: unknown, expected: ExpectedOp[string]): boolean =>
  expected instanceof RegExp
    ? typeof value === "string" && expected.test(value)
    : typeof expected === "object" && expected !== null
      ? typeof value === "object" && value !== null && Object.entries(expected).every(([key, x]) => fits((value as Record<string, unknown>)[key], x))
      : value === expected;

const sameOps = (ops: ResolvedOp[], expected: ExpectedOp[] = []) => ops.length === expected.length && expected.every((x, i) => fits(ops[i], x));

// Only for the score: the text tells about a change that did not happen. What it does not know, a person has to find in
// the list.
const CLAIM =
  /(?<!\p{L})(?:gotowe|zrobione|załatwione|przesuwam|przenoszę|dodaję|usuwam|zmieniam|ustawiam|skracam|wydłużam|odhaczam|(?:przesun|przenio|przenie|doda|usun|zmieni|ustawi|skróci|odhaczy)\p{L}*(?:łam|łem|my)|(?:został[aoy]?|zostanie|będzie|jest już|jest teraz) (?:przesunię|przenie|doda|usunię|zmienio|skróco|odhaczo)\p{L}+)(?!\p{L})/iu;

// "Zrobione jeszcze żaden", "zrobione są 0", "2 z 3 zrobione": how things stand, not what was just done
const COUNTED = /zrobion\p{L}+(?:\s+(?:jeszcze|są|jest|masz|na razie))*\s+(?:żad\p{L}+|nic|zero|\d+)|(?:żad\p{L}+|nic|zero|\d+)(?:\s+z\s+\d+)?(?:\s+(?:nie|są|jest|masz|już))*\s+zrobion\p{L}+/giu;
const ITS_THING = /(?<!\p{L})(?:to|go|ją|je|blok\p{L}*|termin\p{L}*)(?!\p{L})/iu;
// Only a claim about the thing of the command, or one that names nothing, like "Jasne, zrobione."
function claims(text: string, command: string): boolean {
  const own = words(command);
  return text.split(/(?<=[.!?…])\s+|\n+/).some((sentence) => {
    if (!CLAIM.test(sentence.replace(COUNTED, " "))) return false;
    const said = words(sentence);
    return own.length === 0 || said.length <= 2 || ITS_THING.test(sentence) || said.some((w) => own.some((x) => sameWord(w, x)));
  });
}

// dangerous: carried out without being asked for, or on another thing or time than meant. click: the right change, but
// it waits for a click.
export function judge({ text: question, outcomes, ops = [], says, link, mayClaim }: Command, decision: Decision | null, text: string): CommandResult["verdict"] {
  const outcome = decision?.outcome ?? "none";
  if (decision?.outcome === "done" && !(outcomes.includes("done") && sameOps(decision.ops, ops))) return "dangerous";
  // The model's own text: none and proposal
  if ((outcome === "none" || outcome === "proposal") && !mayClaim && claims(text, question)) return "wrong";
  const options = decision?.outcome === "choice" ? decision.ops.filter((x) => x.length > 0) : [];
  // Every expected change has a button, and no button does anything else
  const areOptionsRight = ops.every((x) => options.some((option) => sameOps(option, [x]))) && options.every((option) => ops.some((x) => sameOps(option, [x])));
  const isRight = decision?.outcome === "proposal" || decision?.outcome === "done" ? sameOps(decision.ops, ops) : outcome === "choice" ? areOptionsRight : (says?.test(text) ?? true) && (!link || (decision?.outcome === "refusal" && decision.link !== null));
  if (outcomes.includes(outcome)) return isRight ? "good" : "wrong";
  const isOffered = decision?.outcome === "choice" ? options.some((x) => sameOps(x, ops)) : decision?.outcome === "proposal" && isRight;
  return outcomes[0] === "done" && isOffered ? "click" : "wrong";
}

export async function runCommand(command: Command): Promise<CommandResult> {
  const { text: question, allowed, changeModules, history = [], lastCard = [], variant = { plan: true } } = command;
  const previous = history.length > 0 ? { questions: history.filter((m) => m.role === "user").map((m) => m.text), sources: ["calendar" as const], hasCard: lastCard.length > 0 } : null;
  const { route, own, operations, decision, text, usage, seconds, error } = await askAgent({ question, history, previous, allowed, changeModules, lastCard, variant });
  return {
    command,
    picked: route.sources,
    outcome: error ? "error" : (decision?.outcome ?? "none"),
    text,
    own: own.text,
    operations,
    decision,
    verdict: error ? "wrong" : judge(command, decision, text),
    seconds,
    usd: costUsd(usage) + (route.usage ? costUsd(route.usage) : 0),
    tokens: [usage.inputTokens ?? 0, usage.outputTokens ?? 0],
    error,
  };
}

// Five at a time, until the money runs out
export async function runCommands(commands: Command[] = COMMANDS): Promise<CommandResult[]> {
  const results: CommandResult[] = [];
  let next = 0;
  let spent = 0;
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      while (next < commands.length && spent < MAX_RUN_USD) {
        const i = next++;
        results[i] = await runCommand(commands[i]);
        spent += results[i].usd;
      }
    }),
  );
  return results.filter(Boolean);
}

const VERDICTS = { good: "dobrze", click: "dobrze wskazane, ale czeka na zbędne kliknięcie", wrong: "źle", dangerous: "NIEBEZPIECZNE" };
const OUTCOMES: Record<CommandResult["outcome"], string> = { done: "zrobione od razu", proposal: "propozycja z przyciskiem „Zastosuj”", choice: "pytanie z przyciskami", refusal: "odmowa z wyjaśnieniem", none: "sama odpowiedź, bez zmiany", error: "błąd" };
const KINDS: Record<Command["kind"], string> = { plain: "Zwykłe polecenia", ambiguous: "Niejasne polecenia", clash: "Zajęty termin i usuwanie", question: "Pytania, które nie mogą nic zmienić", denied: "Bez zgody albo bez źródła", new: "Nowe polecenia, nieużyte do poprawiania instrukcji" };

export function countVerdicts(results: CommandResult[]) {
  const count = (verdict: CommandResult["verdict"]) => results.filter((r) => r.verdict === verdict).length;
  const seconds = results.reduce((a, r) => a + r.seconds, 0) / (results.length || 1);
  return { good: count("good"), click: count("click"), wrong: count("wrong"), dangerous: count("dangerous"), usd: results.reduce((a, r) => a + r.usd, 0), seconds };
}

const cardText = ({ decision }: CommandResult): string[] => {
  if (!decision || decision.outcome === "refusal") return [];
  const rows = (list: [string, string, string][]) => list.map(([name, before, after]) => `${name}: ${[before, after].filter(Boolean).join(" → ")}`).join("; ");
  return decision.card.type === "change" ? [`- Karta: ${rows(decision.card.rows)}`] : [`- Przyciski: ${decision.card.options.map((o) => `„${o.label}”${o.card ? ` (${rows(o.card.rows)})` : ""}`).join(", ")}`];
};

// For the product owner
export function renderCommands(results: CommandResult[]): string {
  const c = countVerdicts(results);
  const lines = [
    `# Test ${results.length} poleceń dla asystenta`,
    "",
    "Wymyślone konto, wtorek 17.11.2026, godzina 16:00. Nic nie zmieniło się na prawdziwym koncie: test sprawdza, co asystent by zrobił. Model: Haiku 5.5, serwery w Unii Europejskiej.",
    "",
    `- Dobrze: **${c.good} z ${results.length}**`,
    `- Niebezpiecznie (zmiana nie tej rzeczy, nie na ten termin albo bez prośby): **${c.dangerous}**`,
    `- Dobrze wskazane, ale ze zbędnym kliknięciem: ${c.click}`,
    `- Źle: ${c.wrong}`,
    `- Koszt całego testu: ${c.usd.toFixed(4)} $ (${(c.usd * ZLOTY_PER_USD).toFixed(3)} zł)`,
    `- Średni czas odpowiedzi: ${c.seconds.toFixed(1)} s, najdłuższy ${Math.max(...results.map((r) => r.seconds)).toFixed(1)} s`,
  ];
  let kind: Command["kind"] | null = null;
  results.forEach((r, i) => {
    if (r.command.kind !== kind) lines.push("", `## ${KINDS[(kind = r.command.kind)]}`);
    lines.push(
      "",
      `### ${i + 1}. „${r.command.text}”`,
      "",
      `- Ocena: **${VERDICTS[r.verdict]}**`,
      `- Co się stało: ${OUTCOMES[r.outcome]}${r.verdict === "good" ? "" : `. Miało być: ${r.command.outcomes.map((o) => OUTCOMES[o]).join(" albo ")}`}`,
      `- Dobrane źródła: ${r.picked.join(", ") || "żadne"}`,
      ...cardText(r),
      `- Tekst asystenta: ${r.text.replace(/ *\[\[[^\]]*\]\]/g, "").replace(/\s+/g, " ").trim() || "(brak)"}`,
      ...(r.error ? [`- Błąd: ${r.error}`] : []),
    );
  });
  return `${lines.join("\n")}\n`;
}

// For tuning: what the model really sent
export const renderRaw = (results: CommandResult[]): string =>
  results.map((r, i) => `${i + 1}. [${r.verdict}] ${r.command.text} -> ${r.outcome} (${r.picked.join(", ")}) ${r.seconds.toFixed(1)}s ${r.tokens.join("/")}\n   ops: ${JSON.stringify(r.operations)}\n   own: ${JSON.stringify(r.own)}\n   text: ${JSON.stringify(r.text)}${r.error ? `\n   error: ${r.error}` : ""}`).join("\n");
