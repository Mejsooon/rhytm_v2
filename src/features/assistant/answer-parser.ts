// What the model writes, made safe for the screen: without the marks [K3] and [[K3]], which only the app could give to
// its own citations, without headings, and without addresses, because the app writes the sources itself.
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
// "[1]", which models write about pages out of habit
const bareNumber = /\[{1,2}\s*\d{1,2}(?:\s*[,;–-]\s*\d{1,2}){0,19}\s*\]/y;
const bareNumberStart = /\[{1,2}\s*(?:\d{1,2}\s*[,;–-]\s*)*\d{0,2}\s*$/y;
const heading = /#+(?: |(?=\n))/y;
const headingStart = /#+$/y;
const stars = /\*+/y;
const plainText = /[^ \n*[]+/y;
// An address up to the end of its word, with the bracket around it; addressStart: what the next chunk may make one
const address = /\(?(?:https?:\/\/|www\.)/i;
const addressStart = /(?:\(?(?:h(?:t(?:tp?)?)?|https?(?::\/?)?|w{1,3})|\()$/i;
const PUNCTUATION = /^[.,;:!?)…”]/;

// Feed it with the streamed answer: push returns the text to add on the screen. The text from end() starts with all that
// push returned and can be longer by a last star.
export function createAnswerParser() {
  // Received but not decided yet
  let buffer = "";
  let text = "";
  // Waiting for the next visible character, so that a removed marker or line leaves no gap
  let space = false;
  let newlines = 0;
  let lineStart = true;
  // Right after a removed marker
  let isAfterRemoved = false;
  let afterMarker = false;

  const show = (part: string) => {
    if (text !== "") text += newlines > 0 ? "\n".repeat(Math.min(newlines, 2)) : space ? " " : "";
    text += part;
    space = false;
    newlines = 0;
  };
  const showPlain = (part: string) => {
    if (isAfterRemoved && PUNCTUATION.test(part)) space = false;
    isAfterRemoved = false;
    show(part);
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
        isAfterRemoved = false;
        lineStart = true;
        at++;
      } else if (lineStart && matches(headingStart)) {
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
        // "[12] osób" in the middle of a sentence is a number
        if (number !== null && !/[.!?…:][*”"»)]*$/.test(text)) {
          showPlain(number.replace("[[", "["));
          afterMarker = true;
        } else if (found !== null || number !== null) {
          isAfterRemoved = true;
          afterMarker = true;
        } else if (matches(markerStart) || matches(bareNumberStart)) {
          if (!final) break;
          at = buffer.length;
        } else {
          // "[[" belongs to the citations of older answers only
          if (!text.endsWith("[") || space || newlines > 0) showPlain(char);
          at++;
        }
        lineStart = false;
      } else {
        lineStart = false;
        const word = take(plainText)!;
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
    push(chunk: string): string {
      const before = text.length;
      const clean = chunk.replace(/\r/g, "").replace(/[ \t\u00a0\u202f]+/g, " ");
      buffer += buffer.endsWith(" ") && clean.startsWith(" ") ? clean.slice(1) : clean;
      read(false);
      return text.slice(before);
    },
    end(): string {
      read(true);
      return text;
    },
  };
}
