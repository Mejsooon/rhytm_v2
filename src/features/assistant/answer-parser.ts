import type { Fact, SourceContext } from "./context/facts";
import { SOURCES } from "./sources";

// source: the short name shown in the citation
export type Citation = { source: string; text: string };
export type ParsedAnswer = { text: string; citations: Record<string, Citation>; suggestions: string[] };

const MAX_SUGGESTIONS = 3;
const MAX_SUGGESTION_CHARS = 40;

const ID = "[A-Z]\\d+";
const BETWEEN = "[ ,;–-]+";
const MARKER = `\\[+ *${ID}(?:${BETWEEN}${ID})* *\\]+`;
// Markers next to each other, with the spaces around them
const MARKERS = new RegExp(`( *)((?:${MARKER} *)+)`, "gi");
// Any beginning of MARKER at the end of the text
const OPEN_MARKER = new RegExp(`\\[+ *(?:${ID}${BETWEEN})*(?:[A-Z]\\d*)? *$`, "i");
// A last line that is, or may still become, a suggestion or a bare heading sign
const OPEN_LINE = /(^|\n) *(?:>|>>.*|#+ *)$/;
const SUGGESTION = /^ *>>(.*)$/;

// All that can be shown of the answer so far. What the next characters could still change is left out, so a longer
// answer only adds to the end of this text.
function visible(raw: string, known: ReadonlyMap<string, Citation>): string {
  const plain = raw.replace(/\r/g, "").replace(/\t/g, " ").replace(/\*+$/, "").replace(/\*{2,}/g, "");
  return plain
    .replace(OPEN_LINE, "$1")
    .replace(/^ *>>.*\n/gm, "")
    .replace(/^ *#+ */gm, "")
    .replace(OPEN_MARKER, "")
    .replace(MARKERS, (run: string, before: string, _markers: string, offset: number, whole: string) => {
      const ids = new Set(run.toUpperCase().match(new RegExp(ID, "g")));
      const shown = [...ids].filter((id) => known.has(id)).map((id) => `[[${id}]]`);
      const next = whole[offset + run.length] ?? "";
      const after = run.endsWith(" ") && !/[.,;:!?)…”]/.test(next) ? " " : "";
      if (shown.length > 0) return `${before}${shown.join("")}${after}`;
      return before && !/[\s.,;:!?)…”]/.test(next) ? " " : after;
    })
    .replace(/ {2,}/g, " ")
    .replace(/^ | $/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Feed it with the streamed answer: push returns the text to add on the screen, with citations as [[K3]]
export function createAnswerParser(contexts: SourceContext[], links: Fact[]) {
  const known = new Map<string, Citation>([
    ...contexts.flatMap((c) => c.facts.map((f): [string, Citation] => [f.id, { source: SOURCES[c.source].short, text: f.text }])),
    ...links.map((f): [string, Citation] => [f.id, { source: "Zestawienie", text: f.text }]),
  ]);
  let raw = "";
  let shown = "";

  return {
    push(chunk: string): string {
      raw += chunk;
      const text = visible(raw, known);
      const added = text.slice(shown.length);
      shown = text;
      return added;
    },
    end(): ParsedAnswer {
      const cited = [...shown.matchAll(/\[\[([A-Z]\d+)\]\]/g)].flatMap(([, id]) => (known.has(id) ? [[id, known.get(id)!]] : []));
      const suggestions = raw.split(/\r?\n/).flatMap((line) => {
        const text = line.replace(/\*{2,}/g, "").match(SUGGESTION)?.[1].replace(MARKERS, " ").trim();
        return text && text.length <= MAX_SUGGESTION_CHARS ? [text] : [];
      });
      return { text: shown, citations: Object.fromEntries(cited), suggestions: suggestions.slice(0, MAX_SUGGESTIONS) };
    },
  };
}
