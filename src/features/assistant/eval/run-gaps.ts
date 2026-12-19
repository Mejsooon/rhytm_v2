// 12 questions that should or should not bring the card to fill in what is missing
import type { GapKind } from "../changes/fill";
import { gapOfAnswer, wishedGap } from "../changes/gaps";
import { askAgent } from "./ask";
import { costUsd } from "./run";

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
  for (const { text: question, cards } of GAP_QUESTIONS) {
    if (usd > MAX_USD) break;
    const { route, reader, own, decision, request, text: written, usage } = await askAgent({ question, variant: { missing: true } });
    usd += costUsd(usage) + (route.usage ? costUsd(route.usage) : 0);
    // As in writeAnswer
    const wished = wishedGap(question, reader.gaps);
    const gap = (wished ? !decision || decision.outcome === "refusal" : !decision && !request.isWish) ? gapOfAnswer(reader.gaps, { cited: own.gaps, wished, declined: [] }) : null;
    const text = gap && wished ? gap.sentence : written;
    const isGood = cards.includes(gap?.kind ?? null) && !BAD_TEXT.test(text);
    good += Number(isGood);
    lines.push(`| ${question} | ${reader.sources.join(", ") || "żadne"} | ${gap?.kind ?? "bez karty"} | ${cards.map((c) => c ?? "bez karty").join(" albo ")} | ${isGood ? "dobrze" : "ŹLE"} | ${text.replace(/ *\[\[[^\]]*\]\]/g, "").replace(/\s+/g, " ").trim()} |`);
  }
  return { good, report: [`# Karta braków, ${lines.length} pytań`, "", `Dobrze: ${good}. Koszt: ${usd.toFixed(5)} $.`, "", "| Pytanie | Źródła | Karta | Miało być | Ocena | Tekst |", "|---|---|---|---|---|---|", ...lines, ""].join("\n") };
}
