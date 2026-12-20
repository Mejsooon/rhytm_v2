import { describe, expect, it } from "vitest";
import ts from "typescript";

import { chains, comments, isUrlParameter, keptNames, mustKeep, parse, readGlossary, titleNode, trackedFiles, words } from "./english.mjs";

const POLISH_LETTERS = /[ąćęłńóśźż]/i;
const glossary = readGlossary();
const { done, names, known } = glossary;
// Polish words from the glossary, without the ones that also appear in its English side
const english = new Set([...known, ...Object.values(names).flatMap(words)]);
const polish = new Set([...glossary.polish, ...Object.keys(names).flatMap(words)].filter((w) => w !== "set" && !english.has(w)));

// `import { zapisz }` of a module that is still Polish: the name changes together with that module
const isForeignName = (node) => ts.isImportSpecifier(node.parent) && !node.parent.propertyName;

const isPolish = (text) => POLISH_LETTERS.test(text) || words(text).some((w) => polish.has(w));

// Interface text and code quoted in a title or comment may stay Polish
const unquoted = (text) => text.replace(/"[^"]*"|`[^`]*`|\/[a-z/-]+/g, "");

function polishIn(file, sf = parse(file)) {
  const kept = keptNames(file, glossary);
  const found = [];
  const report = (node, text) => found.push(`${file}:${sf.getLineAndCharacterOfPosition(node.pos ?? node).line + 1} ${text}`);
  const visit = (node) => {
    if (ts.isIdentifier(node) && node.parent.name === node && !isForeignName(node) && !kept.has(node.text) && isPolish(node.text)) report(node, node.text);
    const title = titleNode(node);
    if (title && isPolish(unquoted(title.text ?? title.getText()))) report(title, title.getText());
    ts.forEachChild(node, visit);
  };
  visit(sf);
  for (const c of comments(sf)) if (isPolish(unquoted(c.body))) report(c, c.body);
  return found;
}

// `done` in glossary.json lists the folders already moved to English
describe("English code", () => {
  it.each(done)("%s has no Polish names, test titles or comments", (folder) => {
    expect(trackedFiles(folder).filter((f) => !f.startsWith("scripts/english")).flatMap((f) => polishIn(f))).toEqual([]);
    // It parses every file of the folder, which takes long next to other tests
  }, 30_000);

  it("joins adjacent comment lines and skips tool directives", () => {
    const sf = parse("x.ts", "// one\n// two\nconst a = 1; // three\n// eslint-disable-next-line no-console\nconsole.log(a);\n");
    expect(comments(sf).map((c) => c.body)).toEqual(["one two", "three"]);
  });

  it("finds comments next to punctuation and in JSX, but not in JSX text", () => {
    const source = 'const a = {\n  x: 1, // one\n};\nif (a) { // two\n}\nconst b = <p>{/* three */} // text {a.x} /* text */</p>;\ntry {} catch {/* four */}\n';
    expect(comments(parse("x.tsx", source)).map((c) => [c.body, Boolean(c.jsx)])).toEqual([["one", false], ["two", false], ["three", true], ["four", false]]);
  });

  it("reads a comment above a tool directive on its own", () => {
    const sf = parse("x.ts", "// reason\n// eslint-disable-next-line no-console\nconsole.log(1);\n");
    expect(comments(sf).map((c) => c.body)).toEqual(["reason"]);
  });

  it("reports Polish without Polish letters", () => {
    const sf = parse("x.ts", 'const stan = 1; // bez tekstu\nit("nowy wiersz", () => {});\nconst status = 2; // quotes "stan"\n');
    expect(polishIn("x.ts", sf)).toHaveLength(3);
  });

  it("accepts names imported from a Polish module, but not Polish aliases", () => {
    const sf = parse("x.ts", 'import { wpis, entry as zapis } from "./y";\n');
    expect(polishIn("x.ts", sf)).toHaveLength(1);
  });

  it("refuses renames that would run into each other", () => {
    expect(chains({ dane: "data", data: "date", stan: "status" })).toHaveLength(1);
  });

  it("recognizes address parameters, also behind a type alias", () => {
    const sf = parse("x.ts", "type Query = Promise<{ a?: string }>;\ntype Other = { b: string };\ntype Node = { d: string; next: Node | null };\ntype Props = { searchParams: Query; params: Promise<{ c: string }>; other: Other };\n");
    const found = [];
    const visit = (node) => {
      if (ts.isPropertySignature(node) && isUrlParameter(node.name)) found.push(node.name.text);
      ts.forEachChild(node, visit);
    };
    visit(sf);
    expect(found).toEqual(["a", "c"]);
  });

  it("keeps the keys of address parameters, but not the alias around them", () => {
    const sf = parse("x.ts", "type Query = Promise<{ a?: string }>;\ntype Props = { searchParams: Query };\n");
    const kept = [];
    const visit = (node) => {
      if (ts.isIdentifier(node) && mustKeep(node, new Set())) kept.push(node.text);
      ts.forEachChild(node, visit);
    };
    visit(sf);
    expect(kept).toEqual(["a"]);
  });

  it("splits names into words", () => {
    expect(words("setUnreadOnly")).toEqual(["set", "unread", "only"]);
    expect(words("BLAD_ZAPISU")).toEqual(["blad", "zapisu"]);
  });
});
