import { isTableRule, tableCells } from "./plain-answer";
import { isWebUrl } from "./web-source";

type Citations = Record<string, { source: string; text: string; url?: string }>;
// url: a page from the web, already checked
export type AnswerPart = string | { bold: string } | { source: string; facts: string[]; url?: string };
export type AnswerBlock =
  | { type: "text"; parts: AnswerPart[] }
  // start: the number of the first item, null = a list with dots
  | { type: "list"; start: number | null; items: AnswerPart[][] }
  // widths: of the columns with short texts, in pixels; the others, null, share the rest
  | { type: "table"; head: AnswerPart[][]; rows: AnswerPart[][][]; widths: (number | null)[] };

const PIECE = /( ?\[\[[^[\]]*\]\]|\*\*)/;
const ITEM = /^(?:[-*•]|(\d{1,2})[.)])\s+(?=\S)/;

// Turns the [[K3]] markers into citations and **…** into bold. A marker without a citation disappears, and neighbouring
// citations of one source become one. open: more text comes, so a bold without its end is still being written; later it
// is only a stray pair of stars.
function inline(text: string, citations: Citations, open: boolean): AnswerPart[] {
  const parts: AnswerPart[] = [];
  const pieces = text.trim().split(PIECE);
  let stars = pieces.filter((piece) => piece === "**").length;
  let bold = false;
  for (const piece of pieces) {
    if (piece === "**") {
      stars--;
      bold = !bold && (stars > 0 || open);
      continue;
    }
    const id = /^ ?\[\[([^[\]]*)\]\]$/.exec(piece)?.[1];
    const last = parts.at(-1);
    if (id === undefined) {
      if (!piece) continue;
      if (bold) parts.push({ bold: piece });
      else if (typeof last === "string") parts[parts.length - 1] = last + piece;
      else parts.push(piece);
      continue;
    }
    if (!Object.hasOwn(citations, id)) continue;
    const { source, text: fact, url } = citations[id];
    const page = url && isWebUrl(url) ? url : undefined;
    if (typeof last !== "object" || !("source" in last) || last.source !== source || last.url !== page) parts.push({ source, facts: [fact], ...(page && { url: page }) });
    else if (!last.facts.includes(fact)) last.facts.push(fact);
  }
  return parts;
}

// Only from the header and the first row, so that the columns stay where they are when the next rows come
function columnWidths(head: string[], first: string[]): (number | null)[] {
  const length = (cell = "") => cell.replace(/\[\[[^\]]*\]\]|\*\*/g, "").length;
  return head.map((cell, i) => {
    // Room for the name of a day, which is often the first column
    const chars = Math.max(i === 0 ? 10 : 6, length(cell), length(first[i]));
    return chars > 14 ? null : chars * 8 + 30;
  });
}

// More is never readable, and a row of bars would make the page endless
const MAX_COLUMNS = 12;
// The part of Markdown that answers use: paragraphs, bold, flat lists and tables. Everything else, also HTML and links,
// stays text, and whoever renders it must not read it as HTML. open: the answer is still being written, and then a table
// shows from its first whole row on, whole rows only.
export function answerBlocks(text: string, citations: Citations, open = false): AnswerBlock[] {
  const blocks: AnswerBlock[] = [];
  // A row is whole once the next one begins, not when its line ends
  const lines = (open ? text.trimEnd() : text).split("\n").map((line) => line.trim());
  const parts = (line: string, isLast: boolean) => inline(line, citations, open && isLast);
  let paragraph: string[] = [];
  const endParagraph = (isLast = false) => {
    const found = paragraph.length > 0 ? parts(paragraph.join("\n"), isLast) : [];
    if (found.length > 0) blocks.push({ type: "text", parts: found });
    paragraph = [];
  };
  // Of the last numbered item: "15. grudnia" at the beginning of a line is a date
  let number = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const isLast = i === lines.length - 1;
    if (line.startsWith("|")) {
      let end = i + 1;
      while (lines[end]?.startsWith("|")) end++;
      const isWriting = open && end === lines.length;
      const rows = lines.slice(i, isWriting ? end - 1 : end);
      const isTable = rows.length > 1 && isTableRule(rows[1]);
      if (isTable || isWriting) {
        endParagraph();
        const [head = [], ...body] = rows.filter((row) => !isTableRule(row)).map(tableCells).map((cells, at) => (at === 0 ? cells.slice(0, MAX_COLUMNS) : cells));
        if (isTable && (body.length > 0 || !isWriting)) {
          const cells = (row: string[]) => row.map((cell) => parts(cell, false));
          const last = head.length - 1;
          blocks.push({
            type: "table",
            head: cells(head),
            // As many cells as the header has; what is over stays in the last one
            rows: body.map((row) => cells(head.map((_, at) => (at === last ? row.slice(at).join(" | ") : (row[at] ?? ""))))),
            widths: columnWidths(head, body[0] ?? []),
          });
        }
        i = end - 1;
        continue;
      }
    }
    // "1", "1." and only then "1. Śniadanie"
    if (open && isLast && /^\d{1,2}[.)]?$/.test(line)) continue;
    const item = ITEM.exec(line);
    const found = item?.[1] === undefined ? null : Number(item[1]);
    if (item && (found === null || found === 1 || found === number + 1)) {
      endParagraph();
      const before = blocks.at(-1);
      const content = parts(line.slice(item[0].length), isLast);
      if (before?.type === "list" && (before.start === null) === (found === null) && found !== 1) before.items.push(content);
      else blocks.push({ type: "list", start: found, items: [content] });
      if (found !== null) number = found;
    } else if (line) paragraph.push(line);
    else endParagraph();
  }
  endParagraph(true);
  return blocks;
}
