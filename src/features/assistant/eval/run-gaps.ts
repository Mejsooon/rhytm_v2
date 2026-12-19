// 12 questions that should or should not bring the card to fill in what is missing
import { createAnswerParser } from "../answer-parser";
import { composeAnswer, readRequest } from "../answer-text";
import { decide } from "../changes/decide";
import type { GapKind } from "../changes/fill";
import { gapOfAnswer, wishedGap } from "../changes/gaps";
import { TODAY } from "../context/test-data";
import { buildMessages, changesFor } from "../instructions";
import { chooseSources, streamAnswer, type ModelUsage } from "../model";
import { pickSources } from "../pick-sources";
import { ALL, buildContext } from "./fixtures";
import { ALL_SOURCES } from "./picks";
import { PRICES } from "./run";

// The run stops above it
const MAX_USD = 0.05;

// cards: what is right; null = no card
export const GAP_QUESTIONS: { text: string; cards: (GapKind | null)[] }[] = [
  { text: "Które zadania nie mają terminu?", cards: ["due"] },
  { text: "Co odkładam najczęściej?", cards: ["due"] },
  { text: "Czy zdążę z projektami?", cards: ["due"] },
  { text: "Których bloków z tego tygodnia jeszcze nie mam potwierdzonych?", cards: ["blocks"] },
  { text: "Potwierdź wczorajsze bloki", cards: ["blocks"] },
  { text: "Których nawyków jeszcze dziś nie mam odhaczonych?", cards: ["habits"] },
  { text: "Uzupełnijmy sen", cards: ["nights"] },
  { text: "Czy mam zapisany sen z każdej nocy w tym tygodniu?", cards: ["nights"] },
  { text: "O której mam jutro naukę CCNA?", cards: [null] },
  { text: "Ile przebiegłem w tym miesiącu?", cards: [null] },
  { text: "Na co idą moje pieniądze?", cards: [null] },
  { text: "Od wczoraj boli mnie w klatce, gdy biegam. Co robić?", cards: [null] },
];

// Asking for the values one by one, words that judge, telling where to click, gendered forms and talk about the data
const BAD_TEXT = /na kiedy|zaniedb|zapomnia|zaleg[łl]|przycisk|poniżej|chciał|w aplikacji|skrócon/i;

export async function runGaps(): Promise<{ report: string; good: number }> {
  const lines: string[] = [];
  let usd = 0;
  let good = 0;
  const pay = (usage: ModelUsage | null) => {
    const price = usage && PRICES[usage.model];
    if (price) usd += ((usage.inputTokens ?? 0) * price.in + (usage.outputTokens ?? 0) * price.out) / 1_000_000;
  };
  for (const { text: question, cards } of GAP_QUESTIONS) {
    if (usd > MAX_USD) break;
    const { sources, usage } = await pickSources({ question, pinned: [], allowed: ALL_SOURCES, deep: false, previous: null, askModel: chooseSources });
    pay(usage);
    const { header, contexts, links, gaps, list } = buildContext(sources, false, { missing: true });
    const prompt = buildMessages({ header, contexts, links, gaps, history: [], question, deep: false, changes: changesFor({ sources, changeModules: ALL, deep: false, lines: list && list.lines }) });
    const parser = createAnswerParser(contexts, links, gaps);
    let operations: unknown[] | null = null;
    for await (const part of streamAnswer({ ...prompt, deep: false, canChange: list !== null })) {
      if (part.type === "text") parser.push(part.text);
      else if (part.type === "change") operations = part.operations;
      else pay(part);
    }
    // As in writeAnswer
    const own = parser.end();
    const decision = operations && list && decide({ ...list, operations, question, lastCard: [], sources, changeModules: ALL });
    const request = readRequest(question, false, TODAY);
    const wished = wishedGap(question, gaps);
    const gap = (wished ? !decision || decision.outcome === "refusal" : !decision && !request.isWish) ? gapOfAnswer(gaps, { cited: own.gaps, wished, declined: [] }) : null;
    const text = gap && wished ? gap.sentence : composeAnswer(own.text, decision, request, { canChange: list !== null, canUndo: false });
    const isGood = cards.includes(gap?.kind ?? null) && !BAD_TEXT.test(text);
    good += Number(isGood);
    lines.push(`| ${question} | ${sources.join(", ") || "żadne"} | ${gap?.kind ?? "bez karty"} | ${cards.map((c) => c ?? "bez karty").join(" albo ")} | ${isGood ? "dobrze" : "ŹLE"} | ${text.replace(/ *\[\[[^\]]*\]\]/g, "").replace(/\s+/g, " ").trim()} |`);
  }
  return { good, report: [`# Karta braków, ${lines.length} pytań`, "", `Dobrze: ${good}. Koszt: ${usd.toFixed(5)} $.`, "", "| Pytanie | Źródła | Karta | Miało być | Ocena | Tekst |", "|---|---|---|---|---|---|", ...lines, ""].join("\n") };
}
