import { describe, expect, it } from "vitest";

import { answerParagraphs } from "./answer-parts";

const citations = { K1: { source: "Sen", text: "14 nocy" }, K2: { source: "Sen", text: "średnio 7:05" }, K3: { source: "Sport", text: "6 biegów" } };

describe("answerParagraphs", () => {
  it("splits paragraphs and puts citations where their markers were", () => {
    expect(answerParagraphs("Spałeś 7 h. [[K1]] Dobrze.\n\nA bieg? [[K3]]", citations)).toEqual([
      ["Spałeś 7 h.", { source: "Sen", facts: ["14 nocy"] }, " Dobrze."],
      ["A bieg?", { source: "Sport", facts: ["6 biegów"] }],
    ]);
  });

  it("merges neighbours of one source, each fact once, and keeps other sources apart", () => {
    expect(answerParagraphs("X [[K1]] [[K2]][[K1]] [[K3]] Y [[K1]]", citations)).toEqual([
      ["X", { source: "Sen", facts: ["14 nocy", "średnio 7:05"] }, { source: "Sport", facts: ["6 biegów"] }, " Y", { source: "Sen", facts: ["14 nocy"] }],
    ]);
  });

  it("drops unknown markers, also ones named like object members, and leaves HTML and links as text", () => {
    expect(answerParagraphs("A [[K9]], B [[constructor]].", citations)).toEqual([["A, B."]]);
    expect(answerParagraphs("<b>x</b> [link](https://x.pl)", {})).toEqual([["<b>x</b> [link](https://x.pl)"]]);
    expect(answerParagraphs("[[K9]]", citations)).toEqual([]);
  });
});
