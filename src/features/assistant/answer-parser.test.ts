import { describe, expect, it } from "vitest";

import { createAnswerParser } from "./answer-parser";

function parse(chunks: string[]) {
  const parser = createAnswerParser();
  const shown = chunks.map((c) => parser.push(c)).join("");
  return { shown, text: parser.end() };
}
const textOf = (answer: string) => parse([answer]).text;
const everySplit = (answer: string) => [...Array.from({ length: answer.length + 1 }, (_, i) => parse([answer.slice(0, i), answer.slice(i)])), parse([...answer])];

describe("createAnswerParser", () => {
  it("gives the same result for every split position, without headings and marks", () => {
    const answer = "\n## Sen\r\n\r\n**Zrobione** bloki: 17 z 21.  [K3, N1] Dalej [K99] tekst [K98] [K97].\n\nPo biegu śpisz dłużej [X1]. *Uwaga* [zwykły nawias] i 2 > 1 [K12]\n";
    const text = "Sen\n\n**Zrobione** bloki: 17 z 21. Dalej tekst.\n\nPo biegu śpisz dłużej. *Uwaga* [zwykły nawias] i 2 > 1";
    for (const result of everySplit(answer)) expect(result).toEqual({ shown: text, text });
  });

  it("never shows a part of a mark or of bold", () => {
    const parser = createAnswerParser();
    expect(parser.push("Masz 17 z 21 [K")).toBe("Masz 17 z 21");
    expect(parser.push("3")).toBe("");
    expect(parser.push("]")).toBe("");
    expect(parser.push(" *")).toBe("");
    expect(parser.push("*tak**\n")).toBe(" **tak**");
    expect(parser.end()).toBe("Masz 17 z 21 **tak**");
  });

  it("takes marks out without a gap, however they are written, also one cut off by the end", () => {
    expect(textOf("[K99] Masz [K98], albo nie [Z1] .")).toBe("Masz, albo nie.");
    for (const mark of ["[K3 i N1]", "[K3 oraz N1]", "[K3/N1]", "[K3,\nN1.]", "[K3–N1]", "[k3; n1]", "[[K3]]", "[E1, s. 3]"]) for (const { text } of everySplit(`a ${mark} b`)) expect(text, mark).toBe("a b");
    expect(parse(["Masz 17 z 21 [K3, N"])).toEqual({ shown: "Masz 17 z 21", text: "Masz 17 z 21" });
    // Two brackets belong to the citations of older answers, which the screen looks up
    expect(textOf("[[K[A1]99]]")).not.toContain("[[");
  });

  it("the number of a page goes, a number in the middle of a sentence stays", () => {
    for (const { text } of everySplit("Badano [12] osób. [1] Tak. [1, 2] Nie.")) expect(text).toBe("Badano [12] osób. Tak. Nie.");
    expect(textOf("Badano [[12]] osób")).toBe("Badano [12] osób");
    expect(textOf("Sen (7–9 godzin) i (jeszcze) tak")).toBe("Sen (7–9 godzin) i (jeszcze) tak");
  });

  it("keeps single stars and a hash without a space", () => {
    for (const text of ["To *kursywa*", "Ocena 5*", "#1 miejsce", "- punkt", "* punkt"]) for (const result of everySplit(text)) expect(result.text).toBe(text);
  });

  it.each([
    ["Zobacz https://example.org/a?b=1. Dalej.", "Zobacz. Dalej."],
    ["Badanie (https://example.org/x) mówi", "Badanie mówi"],
    ["[tutaj](http://example.org)", "[tutaj]"],
    ["Na www.example.org, na HTTPS://EXAMPLE.ORG!", "Na, na!"],
    ["Moich (około 5) http w www", "Moich (około 5) http w www"],
  ])("cuts an address out of %j, whatever the chunks", (answer, expected) => {
    for (const { text } of everySplit(answer)) expect(text).toBe(expected);
  });

  it("keeps tables and lists line by line", () => {
    const table = "Plan:\n\n| Dzień | Co |\n|---|---|\n| pn. | **bieg** |\n\n- jedno\n- drugie\n1. trzecie";
    expect(textOf(table)).toBe(table);
  });

  it("gives one result for random answers, whatever the chunks", () => {
    const parts = ["[", "]", "[[", "K3", "K99", "N1", "3", ",", " i ", "oraz", "/", " ", "  ", "\n", ">", ">>", "#", "-", "*", "**", "http", "s://", "www.", "w", "(", ".", "a", "żó", ")", "\r\n", "\u00a0", "•"];
    let seed = 1;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 5000; i++) {
      const answer = Array.from({ length: 1 + random(14) }, () => parts[random(parts.length)]).join("");
      const letters = parse([...answer]);
      const cut = random(answer.length + 1);
      const halves = parse([answer.slice(0, cut), answer.slice(cut)]);
      const whole = parse([answer]);
      expect([letters, halves], JSON.stringify(answer)).toEqual([whole, whole]);
      expect(whole.text.startsWith(whole.shown), JSON.stringify(answer)).toBe(true);
    }
  });

  it.each([
    ["spaces", " ".repeat(20000)],
    ["prose in one line", "Masz wolne jutro. ".repeat(1200)],
    ["open brackets", "[".repeat(20000)],
    ["digits in a bracket", `Tak [${"1 ".repeat(60)} nie`],
    ["ids in a bracket", `Tak [${"E1, ".repeat(60)} nie`],
  ])("stays fast for a long row of %s", (_, answer) => {
    const start = performance.now();
    parse([...answer]);
    expect(performance.now() - start).toBeLessThan(1500);
  });
});
