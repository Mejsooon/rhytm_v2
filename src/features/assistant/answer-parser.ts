import type { Fact, SourceContext } from "./context/facts";
import { SOURCES } from "./sources";
import { siteName, type WebSource } from "./web-source";

// source: the short name shown in the citation
// url, date: of a page from the web; source is then its site and text its title
export type Citation = { source: string; text: string; url?: string; date?: string | null };
// gaps: the cited facts about what is missing, the first one first. They get no marker in the text.
export type ParsedAnswer = { text: string; citations: Record<string, Citation>; suggestions: string[]; gaps: string[] };

const MAX_SUGGESTIONS = 3;
const MAX_SUGGESTION_CHARS = 40;

const ID = "[A-Z]\\d+";
const BETWEEN = "(?:[\\s,;/.–-]|i|oraz)";
// Also "[E1, s. 3]"
const REST = "(?:[,;:][^[\\]\\n]{0,40})?";
// At most 20 ids, so that a long row of them cannot keep the pattern busy
const MARKER = `\\[{1,2}\\s*${ID}(?:${BETWEEN}+${ID}){0,19}${BETWEEN}*${REST}\\]`;
// The sticky patterns read the buffer at one position. The ones that end with $ match what the next chunk may still
// complete.
const marker = new RegExp(MARKER, "iy");
const markerStart = new RegExp(`\\[{1,2}\\s*(?:(?:${ID}${BETWEEN}+){0,19}[A-Z]?\\d*|(?:${ID}${BETWEEN}*){1,20}or?a?|(?:${ID}${BETWEEN}*){1,20}[,;:]?[^[\\]\\n]{0,40})$`, "iy");
// "[1]" and "(E1)" for [E1], which models write about pages out of habit
const bareNumber = /\[{1,2}\s*\d{1,2}(?:\s*[,;–-]\s*\d{1,2}){0,19}\s*\]/y;
const bareNumberStart = /\[{1,2}\s*(?:\d{1,2}\s*[,;–-]\s*)*\d{0,2}\s*$/y;
const inParens = /\(\s*E\d+(?:\s*(?:[,;]|i|oraz)\s*E\d+)*\s*\)/iy;
const parenStart = /\((?:\s*(?:E\d*)?(?:[\s,;]|i|oraz|E\d*)*)$/iy;
const suggestion = /(?:[-*•] ?)?>>/y;
const suggestionStart = /(?:[-*•] ?)?>?$/y;
const heading = /#+(?: |(?=\n))/y;
const headingStart = /#+$/y;
const stars = /\*+/y;
const plainText = /[^ \n*[]+/y;
// An address up to the end of its word, with the bracket around it; addressStart: what the next chunk may make one
const address = /\(?(?:https?:\/\/|www\.)/i;
const addressStart = /(?:\(?(?:h(?:t(?:tp?)?)?|https?(?::\/?)?|w{1,3})|\()$/i;
const PUNCTUATION = /^[.,;:!?)…”]/;

const suggestionMarkers = new RegExp(`${MARKER}\\]*`, "gi");
const suggestionText = (line: string) => line.replace(/\*{2,}/g, "").replace(suggestionMarkers, " ").replace(/ +/g, " ").trim();

// The facts are looked up at the moment they are cited, so the lists may grow while the answer comes.
// Feed it with the streamed answer: push returns the text to add on the screen, with citations as [[K3]]. The text
// from end() starts with all that push returned and can be longer by a last star.
export function createAnswerParser(contexts: SourceContext[], links: Fact[], gapFacts: Fact[] = [], pages: readonly (WebSource & { id: string })[] = []) {
  const citation = (id: string): Citation | null => {
    for (const { source, facts } of contexts) {
      const fact = facts.find((f) => f.id === id);
      if (fact) return { source: SOURCES[source].short, text: fact.text };
    }
    const page = pages.find((p) => p.id === id);
    if (page) return { source: siteName(page.url), text: page.title, url: page.url, date: page.date };
    const link = links.find((f) => f.id === id);
    return link ? { source: "Zestawienie", text: link.text } : null;
  };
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
      const found = citation(id);
      if (!found || run.has(id)) continue;
      if (run.size > 0) space = false;
      run.add(id);
      citations[id] = found;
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
        // Bold stays for the screen to draw
        lineStart = false;
        showPlain(found.length === 1 ? found : "**");
      } else if (char === "[") {
        const found = take(marker);
        const number = found === null ? take(bareNumber) : null;
        // "[12] osób" in the middle of a sentence is a number, unless there is such a page
        if (number !== null && !/(?:[.!?…:][*”"»)]*|\]\])$/.test(text) && !number.match(/\d+/g)!.some((n) => citation(`E${n}`))) {
          showPlain(number.replace("[[", "["));
          afterMarker = true;
        } else if (found !== null || number !== null) {
          showMarkers(found ?? number!.replace(/\d+/g, "E$&"));
          afterMarker = true;
        } else if (matches(markerStart) || matches(bareNumberStart)) {
          if (!final) break;
          at = buffer.length;
        } else {
          // "[[" belongs to the known markers only
          if (!text.endsWith("[") || space || newlines > 0) showPlain(char);
          at++;
        }
        lineStart = false;
      } else if (char === "(" && pages.length > 0 && (matches(inParens) || (!final && matches(parenStart)))) {
        const found = take(inParens);
        if (found === null) break;
        lineStart = false;
        showMarkers(found);
      } else {
        lineStart = false;
        const whole = take(plainText)!;
        // "snu(E1)": the bracket is looked at on its own
        const bracket = pages.length > 0 ? whole.search(/\((?:E\d*)?(?:\)|$)/i) : -1;
        const word = bracket > 0 ? whole.slice(0, bracket) : whole;
        at -= whole.length - word.length;
        const isOpen = at === buffer.length && !final;
        const found = address.exec(word) ?? (isOpen ? addressStart.exec(word) : null);
        if (!found) showPlain(word);
        else {
          if (found.index > 0) showPlain(word.slice(0, found.index));
          if (isOpen) {
            at -= word.length - found.index;
            break;
          }
          // The app writes the sources, so an address in the text is made up or comes from a page. What closes the sentence stays.
          const end = /[.,;:!?)…”|]*$/.exec(word)![0].replace(found[0].startsWith("(") ? ")" : "", "");
          if (end) {
            space = false;
            showPlain(end);
          }
        }
      }
    }
    buffer = buffer.slice(at);
  };

  return {
    citation,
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
