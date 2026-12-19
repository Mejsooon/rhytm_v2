import { describe, expect, it } from "vitest";

import { createAnswerParser } from "./answer-parser";
import type { SourceContext } from "./context/facts";

const contexts: SourceContext[] = [
  { source: "calendar", label: "Kalendarz · 14 dni", count: "3 bloki", facts: [{ id: "K3", text: "17 z 21 (81%)" }, { id: "K12", text: "Wolne jutro" }] },
  { source: "sleep", label: "Sen · 14 nocy", count: "11 nocy", facts: [{ id: "N1", text: "średnio 7:05 h" }] },
];
const links = [{ id: "X1", text: "Po biegu 7:30 h" }];

function parse(chunks: string[]) {
  const parser = createAnswerParser(contexts, links);
  const shown = chunks.map((c) => parser.push(c)).join("");
  return { shown, ...parser.end() };
}
const textOf = (answer: string) => parse([answer]).text;

describe("createAnswerParser", () => {
  const answer =
    "\n## Sen\r\n\r\n**Zrobione** bloki: 17 z 21.  [K3, N1] Dalej [K99] tekst [K98] [K97].\n\nPo biegu śpisz dłużej [X1] [K3]. *Uwaga* [zwykły nawias] i 2 > 1 [K12]\n\n>> Pokaż najkrótszą noc [N1]\n>>Co z jutrem?\n";
  const expected = {
    text: "Sen\n\nZrobione bloki: 17 z 21. [[K3]][[N1]] Dalej tekst.\n\nPo biegu śpisz dłużej [[X1]][[K3]]. *Uwaga* [zwykły nawias] i 2 > 1 [[K12]]",
    citations: {
      K3: { source: "Kalendarz", text: "17 z 21 (81%)" },
      N1: { source: "Sen", text: "średnio 7:05 h" },
      X1: { source: "Zestawienie", text: "Po biegu 7:30 h" },
      K12: { source: "Kalendarz", text: "Wolne jutro" },
    },
    suggestions: ["Pokaż najkrótszą noc", "Co z jutrem?"],
  };

  it("turns known ids into markers and collects citations and suggestions", () => {
    expect(parse([answer])).toEqual({ shown: expected.text, ...expected });
  });

  it("gives the same result for every split position", () => {
    for (let i = 0; i <= answer.length; i++) expect(parse([answer.slice(0, i), answer.slice(i)])).toEqual({ shown: expected.text, ...expected });
    expect(parse([...answer])).toEqual({ shown: expected.text, ...expected });
  });

  it("never shows a part of a marker, a suggestion or Markdown", () => {
    const parser = createAnswerParser(contexts, links);
    expect(parser.push("Masz 17 z 21 [K")).toBe("Masz 17 z 21");
    expect(parser.push("3")).toBe("");
    expect(parser.push("]")).toBe(" [[K3]]");
    expect(parser.push(" *")).toBe("");
    expect(parser.push("*tak**\n>")).toBe(" tak");
    expect(parser.push("> Co dal")).toBe("");
    expect(parser.push("ej?")).toBe("");
    expect(parser.end()).toEqual({ text: "Masz 17 z 21 [[K3]] tak", citations: { K3: expected.citations.K3 }, suggestions: ["Co dalej?"] });
  });

  it("removes unknown ids without a gap", () => {
    expect(textOf("[K99] Masz [K98], albo nie [Z1] .")).toBe("Masz, albo nie.");
    expect(textOf("Masz [K99, K3] plan")).toBe("Masz [[K3]] plan");
  });

  it("drops a marker cut off by the end of the answer", () => {
    expect(parse(["Masz 17 z 21 [K3, N"])).toMatchObject({ shown: "Masz 17 z 21", text: "Masz 17 z 21", citations: {} });
  });

  it("accepts markers the model already doubled, without trusting them", () => {
    expect(parse([..."Plan [[K3]] i [[K99]] sen"])).toMatchObject({ shown: "Plan [[K3]] i sen", text: "Plan [[K3]] i sen" });
  });

  it("keeps at most three suggestions of at most 40 characters", () => {
    const long = "a".repeat(41);
    expect(parse([`Tak.\n>> ${long}\n>> \n>> b\n>> c\n>> d\n>> e`])).toMatchObject({ text: "Tak.", suggestions: ["b", "c", "d"] });
  });
});
