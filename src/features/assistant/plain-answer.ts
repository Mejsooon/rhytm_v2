// These run on whole messages, so none of the patterns may rescan the same text

// The line under the header of a Markdown table
export const isTableRule = (line: string) => /^\|[\s:|-]*$/.test(line) && line.includes("-");
export const tableCells = (line: string) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());

// An answer as plain text, for copying, for the preview on the list and for screen readers: without its [[K3]] citation
// markers and stars, and with table rows as "a | b"
export const plainAnswer = (text: string) =>
  text
    .replace(/ ?\[\[[^[\]]*\]\]/g, "")
    .replaceAll("**", "")
    .split("\n")
    .filter((line) => !isTableRule(line.trim()))
    .map((line) => (line.trim().startsWith("|") ? tableCells(line.trim()).join(" | ") : line))
    .join("\n")
    .trim();
