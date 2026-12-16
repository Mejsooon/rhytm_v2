import { describe, expect, it } from "vitest";

import { docImage, docRefs, docText, hasContent, isBlank, pageDoc, refTracker, rowDoc, stamp, type DocBlock } from "./doc-model";
import { formatIcon, parseIcon } from "./icons";

const tekst = (id: string, text: string, children: DocBlock[] = []): DocBlock => ({ id, type: "paragraph", content: [{ type: "text", text, styles: {} }], children });
const baza = (ref: string): DocBlock => ({ id: `b-${ref}`, type: "database", props: { ref } });

describe("dawne zapisy", () => {
  it("treść wiersza sprzed 16.12 zamienia się na bloki z tymi samymi id", () => {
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
      // Niezatwierdzony adres nie był jeszcze linkiem
      ["6", "bookmark", { url: "", title: "" }],
    ]);
    expect(docText(doc)).toBe("Pomiar Do ustalenia Okno");
    expect(docImage(doc)).toBe("u/z.png");
    expect(rowDoc(doc)).toEqual(doc);
  });

  it("strona bez dokumentu: opis, jej bazy i podstrony; drugi odczyt daje to samo", () => {
    const doc = pageDoc(null, " Zakupy do domu ", ["b1", "b2"], ["p1"]);
    expect(doc.map((b) => [b.type, b.props?.ref])).toEqual([["paragraph", undefined], ["database", "b1"], ["database", "b2"], ["page", "p1"]]);
    expect(stamp(pageDoc(null, " Zakupy do domu ", ["b1", "b2"], ["p1"]))).toBe(stamp(doc));
    expect(pageDoc(null, "", [], [])).toEqual([]);
  });

  it("baza, której dokument nie wymienia, dochodzi na końcu, a wymieniona (także zagnieżdżona) nie", () => {
    const doc = pageDoc([tekst("a", "x", [baza("b1")])], "pomijany opis", ["b1", "b2"], []);
    expect(doc).toHaveLength(2);
    expect([...docRefs(doc)]).toEqual(["b1", "b2"]);
  });
});

it("refTracker: usunięte i przywrócone liczy od otwarcia, także po powtórzonym zapisie", () => {
  const licz = refTracker([baza("b1"), baza("b2")]);
  expect(licz([baza("b1")])).toEqual({ removed: ["b2"], restored: [] });
  expect(licz([baza("b1")])).toEqual({ removed: ["b2"], restored: [] });
  expect(licz([baza("b1"), baza("b2"), baza("b3")])).toEqual({ removed: [], restored: ["b2"] });
  expect(licz([])).toEqual({ removed: ["b1", "b2", "b3"], restored: [] });
});

it("pusta kartka i treść", () => {
  expect(isBlank([])).toBe(true);
  expect(isBlank([tekst("a", "")])).toBe(true);
  expect(isBlank([{ id: "a", type: "heading", content: [] }])).toBe(false);
  expect(hasContent([tekst("a", ""), tekst("b", " ")])).toBe(false);
  expect(hasContent([tekst("a", "", [baza("b1")])])).toBe(true);
});

it("ikona: zapis i odczyt, dawna bez koloru bierze kolor strony, śmieci znikają", () => {
  for (const z of ["lucide:shopping-cart#3", "emoji:👨‍👩‍👧", "own:00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000002.png"]) expect(formatIcon(parseIcon(z))).toBe(z);
  expect(parseIcon("lucide:globe", "#5b3b8c")).toEqual({ kind: "lucide", name: "globe", color: 4 });
  expect(parseIcon("lucide:globe")).toEqual({ kind: "lucide", name: "globe", color: 0 });
  for (const z of ["", "▦", "own:../x.png", "lucide:a#9", "emoji:"]) expect(parseIcon(z)).toBeNull();
});
