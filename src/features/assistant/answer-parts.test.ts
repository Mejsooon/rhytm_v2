import { describe, expect, it } from "vitest";

import { answerBlocks } from "./answer-parts";
import { plainAnswer } from "./plain-answer";

const citations = { K1: { source: "Sen", text: "14 nocy" }, K2: { source: "Sen", text: "średnio 7:05" }, K3: { source: "Sport", text: "6 biegów" } };
const text = (...parts: unknown[]) => ({ type: "text", parts });

describe("answerBlocks", () => {
  it("splits paragraphs and puts citations where their markers were", () => {
    expect(answerBlocks("Spałeś 7 h. [[K1]] Dobrze.\n\nA bieg? [[K3]]", citations)).toEqual([
      text("Spałeś 7 h.", { source: "Sen", facts: ["14 nocy"] }, " Dobrze."),
      text("A bieg?", { source: "Sport", facts: ["6 biegów"] }),
    ]);
  });

  it("merges neighbours of one source, each fact once, and keeps other sources apart", () => {
    expect(answerBlocks("X [[K1]] [[K2]][[K1]] [[K3]] Y [[K1]]", citations)).toEqual([
      text("X", { source: "Sen", facts: ["14 nocy", "średnio 7:05"] }, { source: "Sport", facts: ["6 biegów"] }, " Y", { source: "Sen", facts: ["14 nocy"] }),
    ]);
  });

  it("drops unknown markers, also ones named like object members, and leaves HTML, links and images as text", () => {
    expect(answerBlocks("A [[K9]], B [[constructor]].", citations)).toEqual([text("A, B.")]);
    expect(answerBlocks("<b>x</b> [link](https://x.pl) ![](x)", {})).toEqual([text("<b>x</b> [link](https://x.pl) ![](x)")]);
    expect(answerBlocks("[[K9]]", citations)).toEqual([]);
  });

  it("makes bold, and a stray pair of stars disappears only when the answer has ended", () => {
    expect(answerBlocks("Razem **7 h** snu", {})).toEqual([text("Razem ", { bold: "7 h" }, " snu")]);
    expect(answerBlocks("Razem **7 h", {}, true)).toEqual([text("Razem ", { bold: "7 h" })]);
    expect(answerBlocks("Razem **7 h", {})).toEqual([text("Razem 7 h")]);
  });

  it("makes lists with citations, also with empty lines and dots between the numbers", () => {
    expect(answerBlocks("Plan:\n- **Pon.** bieg [[K3]]\n* sen\n\nKoniec", citations)).toEqual([
      text("Plan:"),
      { type: "list", start: null, items: [[{ bold: "Pon." }, " bieg", { source: "Sport", facts: ["6 biegów"] }], ["sen"]] },
      text("Koniec"),
    ]);
    expect(answerBlocks("1. a\n\n2. b\n- c\n3. d", {})).toEqual([
      { type: "list", start: 1, items: [["a"], ["b"]] },
      { type: "list", start: null, items: [["c"]] },
      { type: "list", start: 3, items: [["d"]] },
    ]);
  });

  it("a date at the beginning of a line is not a list", () => {
    expect(answerBlocks("Egzamin jest blisko.\n15. grudnia masz wolne.", {})).toEqual([text("Egzamin jest blisko.\n15. grudnia masz wolne.")]);
  });

  const TABLE = "Oto:\n| Dzień | Danie | kcal |\n|---|:--|--:|\n| Pon. | **Owsianka** [[K1]] | 450 |\n| Wt. | Ryż | 600 | z kurczakiem |\n| Śr. |";
  it("makes tables with citations inside, always as wide as the header", () => {
    expect(answerBlocks(TABLE, citations)).toEqual([
      text("Oto:"),
      {
        type: "table",
        head: [["Dzień"], ["Danie"], ["kcal"]],
        rows: [[["Pon."], [{ bold: "Owsianka" }, { source: "Sen", facts: ["14 nocy"] }], ["450"]], [["Wt."], ["Ryż"], ["600 | z kurczakiem"]], [["Śr."], [], []]],
        widths: expect.any(Array),
      },
    ]);
  });

  it("a table that is being written never shows its signs or a half of a row, and its columns do not move", () => {
    const seen: string[] = [];
    for (let end = 1; end <= TABLE.length; end++) {
      const blocks = answerBlocks(TABLE.slice(0, end), citations, true);
      for (const block of blocks) if (block.type === "text") expect(JSON.stringify(block)).not.toMatch(/\||---/);
      const table = blocks.find((block) => block.type === "table");
      if (table) seen.push(`${table.rows.length} ${table.widths.join()}`);
      for (const row of table?.rows ?? []) expect(row).toHaveLength(3);
    }
    expect([...new Set(seen)].map((s) => s[0])).toEqual(["1", "2"]);
    expect(new Set(seen.map((s) => s.slice(2))).size).toBe(1);
  });

  it("a table has at most 12 columns", () => {
    const row = `|${"a|".repeat(500)}`;
    const table = answerBlocks(`${row}\n|${"-|".repeat(500)}\n${row}`, {}, false).find((block) => block.type === "table");
    expect([table?.head.length, ...(table?.rows ?? []).map((cells) => cells.length)]).toEqual([12, 12]);
  });

  it("lines that only look like a table stay text", () => {
    expect(answerBlocks("|x| to moduł", {})).toEqual([text("|x| to moduł")]);
  });
});

it("the copied text has no signs of Markdown", () => {
  expect(plainAnswer("Razem **7 h**. [[K1]]\n\n| Dzień | kcal |\n|---|---|\n| Pon. | 450 [[K2]] |\n\n- bieg")).toBe("Razem 7 h.\n\nDzień | kcal\nPon. | 450\n\n- bieg");
});

it("plainAnswer takes linear time on brackets, spaces and table marks", () => {
  const start = performance.now();
  for (const text of ["[".repeat(100_000), `|${"-".repeat(100_000)}x`, `| a${" ".repeat(100_000)}b |`, `${" ".repeat(100_000)}x`]) plainAnswer(text);
  expect(performance.now() - start).toBeLessThan(1000);
});
