import { describe, expect, it } from "vitest";
import ts from "typescript";

import { comments, parse, readGlossary, titleNode, trackedFiles, words } from "./english.mjs";

const POLISH_LETTERS = /[ąćęłńóśźż]/i;
const { done, names, known } = readGlossary();
// Polish words from the glossary, without the ones that also appear in its English side
const english = new Set([...known, ...Object.values(names).flatMap(words)]);
const polish = new Set(Object.keys(names).flatMap(words).filter((w) => w !== "set" && !english.has(w)));

function polishIn(file) {
  const sf = parse(file);
  const found = [];
  const report = (node, text) => found.push(`${file}:${sf.getLineAndCharacterOfPosition(node.pos ?? node).line + 1} ${text}`);
  const visit = (node) => {
    if (ts.isIdentifier(node) && node.parent.name === node && (POLISH_LETTERS.test(node.text) || words(node.text).some((w) => polish.has(w)))) report(node, node.text);
    const title = titleNode(node);
    if (title && POLISH_LETTERS.test(title.getText())) report(title, title.getText());
    ts.forEachChild(node, visit);
  };
  visit(sf);
  // Text quoted from the interface may stay Polish
  for (const c of comments(sf)) if (POLISH_LETTERS.test(c.body.replace(/"[^"]*"|`[^`]*`/g, ""))) report(c, c.body);
  return found;
}

// `done` in glossary.json lists the folders already moved to English
describe("English code", () => {
  it.each(done)("%s has no Polish names, test titles or comments", (folder) => {
    expect(trackedFiles(folder).filter((f) => !f.startsWith("scripts/english")).flatMap(polishIn)).toEqual([]);
  });

  it("joins adjacent comment lines and skips tool directives", () => {
    const sf = parse("x.ts", "// one\n// two\nconst a = 1; // three\n// eslint-disable-next-line no-console\nconsole.log(a);\n");
    expect(comments(sf).map((c) => c.body)).toEqual(["one two", "three"]);
  });

  it("splits names into words", () => {
    expect(words("setUnreadOnly")).toEqual(["set", "unread", "only"]);
    expect(words("BLAD_ZAPISU")).toEqual(["blad", "zapisu"]);
  });
});
