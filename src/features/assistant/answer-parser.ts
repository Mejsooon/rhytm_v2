import type { Fact, SourceContext } from "./context/facts";
import { SOURCES } from "./sources";

// source: the short name shown in the citation
export type Citation = { source: string; text: string };
// gaps: the cited facts about what is missing, the first one first. They get no marker in the text.
export type ParsedAnswer = { text: string; citations: Record<string, Citation>; suggestions: string[]; gaps: string[] };

const MAX_SUGGESTIONS = 3;
const MAX_SUGGESTION_CHARS = 40;

const ID = "[A-Z]\\d+";
const BETWEEN = "(?:[\\s,;/.–-]|i|oraz)";
const MARKER = `\\[{1,2}\\s*${ID}(?:${BETWEEN}+${ID})*${BETWEEN}*\\]`;
// The sticky patterns read the buffer at one position. The ones that end with $ match what the next chunk may still
// complete.
const marker = new RegExp(MARKER, "iy");
const markerStart = new RegExp(`\\[{1,2}\\s*(?:(?:${ID}${BETWEEN}+)*[A-Z]?\\d*|(?:${ID}${BETWEEN}*)+or?a?)$`, "iy");
const suggestion = /(?:[-*•] ?)?>>/y;
const suggestionStart = /(?:[-*•] ?)?>?$/y;
const heading = /#+(?: |(?=\n))/y;
const headingStart = /#+$/y;
const stars = /\*+/y;
const plainText = /[^ \n*[]+/y;
const PUNCTUATION = /^[.,;:!?)…”]/;

const suggestionMarkers = new RegExp(`${MARKER}\\]*`, "gi");
const suggestionText = (line: string) => line.replace(/\*{2,}/g, "").replace(suggestionMarkers, " ").replace(/ +/g, " ").trim();

// Feed it with the streamed answer: push returns the text to add on the screen, with citations as [[K3]]. The text
// from end() starts with all that push returned and can be longer by a last star.
export function createAnswerParser(contexts: SourceContext[], links: Fact[], gapFacts: Fact[] = []) {
  const known = new Map<string, Citation>([
    ...contexts.flatMap((c) => c.facts.map((f): [string, Citation] => [f.id, { source: SOURCES[c.source].short, text: f.text }])),
    ...links.map((f): [string, Citation] => [f.id, { source: "Zestawienie", text: f.text }]),
  ]);
  const citations: Record<string, Citation> = {};
  const suggestions: string[] = [];
  const gaps: string[] = [];
  // Received but not decided yet
  let buffer = "";
  let text = "";
  // Waiting for the next visible character, so that a removed marker or line leaves no gap
  let space = false;
  let newlines = 0;
  let lineStart = true;
  // The ids of the neighbouring markers; null after any other character
  let run: Set<string> | null = null;
  let afterMarker = false;

  const show = (part: string) => {
    if (text !== "") text += newlines > 0 ? "\n".repeat(Math.min(newlines, 2)) : space ? " " : "";
    text += part;
    space = false;
    newlines = 0;
  };
  const showPlain = (part: string) => {
    if (run && PUNCTUATION.test(part)) space = false;
    run = null;
    show(part);
  };
  const showMarkers = (found: string) => {
    const before = run;
    run = new Set(before);
    for (const id of found.toUpperCase().match(new RegExp(ID, "g"))!) {
      if (gapFacts.some((f) => f.id === id) && !gaps.includes(id)) gaps.push(id);
      if (!known.has(id) || run.has(id)) continue;
      if (run.size > 0) space = false;
      run.add(id);
      citations[id] = known.get(id)!;
      show(`[[${id}]]`);
    }
  };

  // Moves everything that the next characters cannot change from the buffer to the text
  const read = (final: boolean) => {
    let at = 0;
    const take = (pattern: RegExp): string | null => {
      pattern.lastIndex = at;
      const found = pattern.exec(buffer)?.[0] ?? null;
      if (found !== null) at += found.length;
      return found;
    };
    const matches = (pattern: RegExp) => {
      pattern.lastIndex = at;
      return pattern.test(buffer);
    };

    while (at < buffer.length) {
      const char = buffer[at];
      const closing = afterMarker && char === "]";
      afterMarker = closing;
      if (closing) {
        // The model doubled the brackets itself
        at++;
      } else if (char === " ") {
        space = true;
        at++;
      } else if (char === "\n") {
        newlines++;
        space = false;
        run = null;
        lineStart = true;
        at++;
      } else if (lineStart && matches(suggestion)) {
        const end = buffer.indexOf("\n", at);
        if (end === -1 && !final) break;
        take(suggestion);
        const line = suggestionText(buffer.slice(at, end === -1 ? undefined : end));
        if (line && line.length <= MAX_SUGGESTION_CHARS && suggestions.length < MAX_SUGGESTIONS) suggestions.push(line);
        at = end === -1 ? buffer.length : end + 1;
      } else if (lineStart && (matches(suggestionStart) || matches(headingStart))) {
        if (!final) break;
        at = buffer.length;
      } else if (lineStart && take(heading) !== null) {
        space = false;
      } else if (char === "*") {
        const found = take(stars)!;
        if (at === buffer.length && !final) {
          at -= found.length;
          break;
        }
        if (found.length === 1) {
          lineStart = false;
          showPlain(found);
        }
      } else if (char === "[") {
        const found = take(marker);
        if (found !== null) {
          showMarkers(found);
          afterMarker = true;
        } else if (matches(markerStart)) {
          if (!final) break;
          at = buffer.length;
        } else {
          // "[[" belongs to the known markers only
          if (!text.endsWith("[") || space || newlines > 0) showPlain(char);
          at++;
        }
        lineStart = false;
      } else {
        lineStart = false;
        showPlain(take(plainText)!);
      }
    }
    buffer = buffer.slice(at);
  };

  return {
    push(chunk: string): string {
      const before = text.length;
      const clean = chunk.replace(/\r/g, "").replace(/[ \t\u00a0\u202f]+/g, " ");
      buffer += buffer.endsWith(" ") && clean.startsWith(" ") ? clean.slice(1) : clean;
      read(false);
      return text.slice(before);
    },
    end(): ParsedAnswer {
      read(true);
      return { text, citations, suggestions, gaps };
    },
  };
}
