import { describe, expect, it } from "vitest";

import { docImage, docRefs, docText, hasContent, isBlank, pageDoc, refTracker, rowDoc, stamp, type DocBlock } from "./doc-model";
import { formatIcon, parseIcon } from "./icons";

const text = (id: string, text: string, children: DocBlock[] = []): DocBlock => ({ id, type: "paragraph", content: [{ type: "text", text, styles: {} }], children });
const databaseBlock = (ref: string): DocBlock => ({ id: `b-${ref}`, type: "database", props: { ref } });

describe("legacy records", () => {
  it("a row body from the old format turns into blocks with the same ids", () => {
    const doc = rowDoc([
      { id: "1", t: "text", v: "Pomiar" },
      { id: "2", t: "h", v: "Do ustalenia" },
      { id: "3", t: "todo", v: "Okno", on: true },
      { id: "4", t: "img", v: "Szkic", path: "u/z.png" },
      { id: "5", t: "link", v: "ikea.com", title: "IKEA" },
      { id: "6", t: "link", v: "ike" },
    ]);
    expect(doc.map((b) => [b.id, b.type, b.props])).toEqual([
      ["1", "paragraph", {}],
      ["2", "heading", { level: 3 }],
      ["3", "checkListItem", { checked: true }],
      ["4", "image", { url: "img:u/z.png", caption: "Szkic" }],
      ["5", "bookmark", { url: "ikea.com", title: "IKEA" }],
      // An address that was not confirmed was not a link yet
      ["6", "bookmark", { url: "", title: "" }],
    ]);
    expect(docText(doc)).toBe("Pomiar Do ustalenia Okno");
    expect(docImage(doc)).toBe("u/z.png");
    expect(rowDoc(doc)).toEqual(doc);
  });

  it("a page without a document: the description, its databases and subpages; a second read gives the same", () => {
    const doc = pageDoc(null, " Zakupy do domu ", ["b1", "b2"], ["p1"]);
    expect(doc.map((b) => [b.type, b.props?.ref])).toEqual([["paragraph", undefined], ["database", "b1"], ["database", "b2"], ["page", "p1"]]);
    expect(stamp(pageDoc(null, " Zakupy do domu ", ["b1", "b2"], ["p1"]))).toBe(stamp(doc));
    expect(pageDoc(null, "", [], [])).toEqual([]);
  });

  it("a database the document does not mention is added at the end, a mentioned one (also nested) is not", () => {
    const doc = pageDoc([text("a", "x", [databaseBlock("b1")])], "pomijany opis", ["b1", "b2"], []);
    expect(doc).toHaveLength(2);
    expect([...docRefs(doc)]).toEqual(["b1", "b2"]);
  });
});

it("refTracker: counts removed and restored from opening, also after a repeated save", () => {
  const track = refTracker([databaseBlock("b1"), databaseBlock("b2")]);
  expect(track([databaseBlock("b1")])).toEqual({ removed: ["b2"], restored: [] });
  expect(track([databaseBlock("b1")])).toEqual({ removed: ["b2"], restored: [] });
  expect(track([databaseBlock("b1"), databaseBlock("b2"), databaseBlock("b3")])).toEqual({ removed: [], restored: ["b2"] });
  expect(track([])).toEqual({ removed: ["b1", "b2", "b3"], restored: [] });
});

it("a blank page and content", () => {
  expect(isBlank([])).toBe(true);
  expect(isBlank([text("a", "")])).toBe(true);
  expect(isBlank([{ id: "a", type: "heading", content: [] }])).toBe(false);
  expect(hasContent([text("a", ""), text("b", " ")])).toBe(false);
  expect(hasContent([text("a", "", [databaseBlock("b1")])])).toBe(true);
});

it("icon: write and read, an old one without a color takes the page color, garbage disappears", () => {
  for (const z of ["lucide:shopping-cart#3", "emoji:👨‍👩‍👧", "own:00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000002.png"]) expect(formatIcon(parseIcon(z))).toBe(z);
  expect(parseIcon("lucide:globe", "#5b3b8c")).toEqual({ kind: "lucide", name: "globe", color: 4 });
  expect(parseIcon("lucide:globe")).toEqual({ kind: "lucide", name: "globe", color: 0 });
  for (const z of ["", "▦", "own:../x.png", "lucide:a#9", "emoji:"]) expect(parseIcon(z)).toBeNull();
});
