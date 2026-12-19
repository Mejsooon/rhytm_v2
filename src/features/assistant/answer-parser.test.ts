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
    text: "Sen\n\n**Zrobione** bloki: 17 z 21. [[K3]][[N1]] Dalej tekst.\n\nPo biegu śpisz dłużej [[X1]][[K3]]. *Uwaga* [zwykły nawias] i 2 > 1 [[K12]]",
    citations: {
      K3: { source: "Kalendarz", text: "17 z 21 (81%)" },
      N1: { source: "Sen", text: "średnio 7:05 h" },
      X1: { source: "Zestawienie", text: "Po biegu 7:30 h" },
      K12: { source: "Kalendarz", text: "Wolne jutro" },
    },
    suggestions: ["Pokaż najkrótszą noc", "Co z jutrem?"],
    gaps: [],
  };

  it("turns known ids into markers and collects citations and suggestions", () => {
    expect(parse([answer])).toEqual({ shown: expected.text, ...expected });
  });

  it("gives the same result for every split position", () => {
    for (let i = 0; i <= answer.length; i++) expect(parse([answer.slice(0, i), answer.slice(i)])).toEqual({ shown: expected.text, ...expected });
    expect(parse([...answer])).toEqual({ shown: expected.text, ...expected });
  });

  it("never shows a part of a marker, a suggestion or bold", () => {
    const parser = createAnswerParser(contexts, links);
    expect(parser.push("Masz 17 z 21 [K")).toBe("Masz 17 z 21");
    expect(parser.push("3")).toBe("");
    expect(parser.push("]")).toBe(" [[K3]]");
    expect(parser.push(" *")).toBe("");
    expect(parser.push("*tak**\n>")).toBe(" **tak**");
    expect(parser.push("> Co dal")).toBe("");
    expect(parser.push("ej?")).toBe("");
    expect(parser.end()).toEqual({ text: "Masz 17 z 21 [[K3]] **tak**", citations: { K3: expected.citations.K3 }, suggestions: ["Co dalej?"], gaps: [] });
  });

  it("a cited gap is collected in the order of the text and leaves no marker, also split or next to a fact", () => {
    const text = "Kilka zadań nie ma terminu. [U2] Dwie noce są bez wpisu [K3, U1]. I znowu [u2], a tu nic [U7].";
    for (let i = 0; i <= text.length; i++) {
      const parser = createAnswerParser(contexts, links, [{ id: "U1", text: "a" }, { id: "U2", text: "b" }]);
      const shown = parser.push(text.slice(0, i)) + parser.push(text.slice(i));
      expect({ shown, ...parser.end() }).toMatchObject({ gaps: ["U2", "U1"], shown: "Kilka zadań nie ma terminu. Dwie noce są bez wpisu [[K3]]. I znowu, a tu nic.", citations: { K3: expected.citations.K3 } });
    }
  });

  it("removes unknown ids without a gap", () => {
    expect(textOf("[K99] Masz [K98], albo nie [Z1] .")).toBe("Masz, albo nie.");
    expect(textOf("Masz [K99, K3] plan")).toBe("Masz [[K3]] plan");
  });

  it.each([
    ["Tak.\n\u00a0>> Co dalej?"],
    ["Tak.\n- >> Co dalej?"],
    ["Tak.\n* >> Co dalej?\n"],
    ["Tak.\n • >>Co dalej?"],
  ])("finds the suggestion in %j", (answer) => {
    for (const chunks of [[answer], [...answer]]) expect(parse(chunks)).toMatchObject({ shown: "Tak.", text: "Tak.", suggestions: ["Co dalej?"] });
  });

  it.each(["[K3 i N1]", "[K3 oraz N1]", "[K3/N1]", "[K3,\nN1.]", "[K3–N1]", "[k3; n1]"])("reads the ids of %j", (marker) => {
    for (const chunks of [[`a ${marker} b`], [...`a ${marker} b`]]) expect(parse(chunks)).toMatchObject({ shown: "a [[K3]][[N1]] b", text: "a [[K3]][[N1]] b" });
  });

  it("keeps single stars and a hash without a space", () => {
    for (const text of ["To *kursywa*", "Ocena 5*", "#1 miejsce", "- punkt", "* punkt"]) {
      expect(textOf(text)).toBe(text);
      expect(parse([...text]).text).toBe(text);
    }
  });

  it.each([
    ["Zobacz https://example.org/a?b=1. Dalej.", "Zobacz. Dalej."],
    ["Badanie (https://example.org/x) mówi", "Badanie mówi"],
    ["[tutaj](http://example.org)", "[tutaj]"],
    ["Na www.example.org, na HTTPS://EXAMPLE.ORG!", "Na, na!"],
    ["Moich (około 5) http w www", "Moich (około 5) http w www"],
  ])("cuts an address out of %j, whatever the chunks", (answer, expected) => {
    for (let i = 0; i <= answer.length; i++) expect(parse([answer.slice(0, i), answer.slice(i)]).text).toBe(expected);
    expect(parse([...answer]).text).toBe(expected);
  });

  it("keeps tables and lists line by line", () => {
    const table = "Plan:\n\n| Dzień | Co |\n|---|---|\n| pn. | **bieg** |\n\n- jedno\n- drugie\n1. trzecie";
    expect(textOf(table)).toBe(table);
  });

  it("cites facts and gaps that were added while the answer was coming", () => {
    const own: SourceContext[] = [];
    const gaps: { id: string; text: string }[] = [];
    const parser = createAnswerParser(own, [], gaps);
    parser.push("Raz [S1]. ");
    own.push({ source: "sport", label: "Sport", count: "", facts: [{ id: "S1", text: "bieg" }] });
    gaps.push({ id: "U1", text: "brak" });
    parser.push("Dwa [S1] [U1].");
    expect(parser.end()).toMatchObject({ text: "Raz. Dwa [[S1]].", citations: { S1: { source: "Sport", text: "bieg" } }, gaps: ["U1"] });
  });

  it("never lets a forged marker through", () => {
    expect(textOf("[[K[A1]99]]")).not.toContain("[[");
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
      // The same characters are shown on the way, too
      expect([letters, halves], JSON.stringify(answer)).toEqual([whole, whole]);
      expect(whole.text.startsWith(whole.shown), JSON.stringify(answer)).toBe(true);
    }
  });

  it.each([
    ["spaces", " ".repeat(20000)],
    ["prose in one line", "Masz wolne jutro. ".repeat(1200)],
    ["open brackets", "[".repeat(20000)],
    ["a suggestion", `>>${"a ".repeat(10000)}`],
  ])("stays fast for 20,000 characters of %s", (_, answer) => {
    const start = performance.now();
    parse([...answer]);
    expect(performance.now() - start).toBeLessThan(1500);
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

describe("pages of the web", () => {
  const pages = [1, 2].map((n) => ({ id: `E${n}`, url: `https://www.a${n}.org/x`, title: `T${n}`, date: null }));
  // Also letter by letter, as a stream can come
  const read = (answer: string, found = pages) => {
    const texts = [1, 1000].map((size) => {
      const parser = createAnswerParser([], [], [], found);
      for (let i = 0; i < answer.length; i += size) parser.push(answer.slice(i, i + size));
      return parser.end().text;
    });
    expect(texts[0]).toBe(texts[1]);
    return texts[0];
  };

  it("are cited in every way that models write them, and an unknown number vanishes", () => {
    expect(read("Tak. [E1]")).toBe("Tak. [[E1]]");
    expect(read("Tak. [1] Nie. [1, 2]")).toBe("Tak. [[E1]] Nie. [[E1]][[E2]]");
    expect(read("Tak (E1). Nie (E1, E2) i już")).toBe("Tak [[E1]]. Nie [[E1]][[E2]] i już");
    expect(read("Tak. [E1, s. 3] Nie. [E2; tabela 2]")).toBe("Tak. [[E1]] Nie. [[E2]]");
    expect(read("Tak. [7] Nie. [E9]")).toBe("Tak. Nie.");
  });

  it("a number in brackets in the middle of a sentence stays when there is no such page", () => {
    expect(read("Badano [12] osób. [1]")).toBe("Badano [12] osób. [[E1]]");
    expect(read("Badano [[12]] osób")).toBe("Badano [12] osób");
  });

  it("a long row of digits or ids costs no time", () => {
    const start = performance.now();
    read(`Tak [${"1".repeat(60)} nie`);
    read(`Tak [${"1 ".repeat(60)} nie`);
    read(`Tak [${"E1, ".repeat(60)} nie`);
    expect(performance.now() - start).toBeLessThan(500);
  });

  it("leave other brackets alone", () => {
    expect(read("Sen (7–9 godzin) i (jeszcze) tak")).toBe("Sen (7–9 godzin) i (jeszcze) tak");
    expect(read("Dodatek (E300) i [ważne] tak")).toContain("[ważne]");
    expect(read("Dodatek (E300) tak", [])).toBe("Dodatek (E300) tak");
  });
});
