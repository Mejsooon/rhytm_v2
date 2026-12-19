import { withoutBold } from "./plain-answer";

export type AnswerPart = string | { source: string; facts: string[] };

const MARKER = /( ?\[\[[^[\]]*\]\])/;

// Paragraphs of an answer with its [[K3]] markers turned into citations. A marker without a citation disappears, and
// neighbouring citations of one source become one. The text stays text: whoever renders it must not read it as HTML.
export function answerParagraphs(text: string, citations: Record<string, { source: string; text: string }>): AnswerPart[][] {
  return withoutBold(text)
    .split(/\n\s*\n/)
    .map((paragraph) => {
      const parts: AnswerPart[] = [];
      for (const piece of paragraph.trim().split(MARKER)) {
        const id = /^ ?\[\[([^[\]]*)\]\]$/.exec(piece)?.[1];
        const last = parts.at(-1);
        if (id === undefined) {
          if (typeof last === "string") parts[parts.length - 1] = last + piece;
          else if (piece) parts.push(piece);
          continue;
        }
        if (!Object.hasOwn(citations, id)) continue;
        const { source, text: fact } = citations[id];
        if (typeof last !== "object" || last.source !== source) parts.push({ source, facts: [fact] });
        else if (!last.facts.includes(fact)) last.facts.push(fact);
      }
      return parts;
    })
    .filter((parts) => parts.length > 0);
}
