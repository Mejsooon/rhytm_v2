import { describe, expect, it } from "vitest";

import { cleanDoc } from "./clean-doc";

const t = (text: string, styles: Record<string, unknown> = {}) => ({ type: "text", text, styles });

describe("cleanDoc", () => {
  it("an empty or broken document is one empty paragraph", () => {
    for (const bad of [[], null, undefined, "x", [null, 5]]) expect(cleanDoc(bad)).toEqual([expect.objectContaining({ type: "paragraph", content: [] })]);
  });

  it("an unknown block becomes a paragraph with its text and whatever it had below", () => {
    const [b] = cleanDoc([{ id: "a", type: "kosmos", content: [t("Ala"), { type: "wzmianka", content: "kot" }], children: [{ id: "b", type: "quote", content: "c" }] }]);
    expect(b).toMatchObject({ id: "a", type: "paragraph", content: [t("Ala"), t("kot")], children: [{ id: "b", type: "quote", content: [t("c")] }] });
  });

  it("removes unknown styles, foreign colors and links other than http", () => {
    const [b] = cleanDoc([{ id: "a", type: "paragraph", content: [t("x", { bold: true, neon: true, textColor: "rgb(1,2,3)", backgroundColor: "red" }), { type: "link", href: "javascript:alert(1)", content: [t("zły")] }, { type: "link", href: "https://rhytm.app/", content: [t("dobry")] }] }]);
    expect(b.content).toEqual([t("x", { bold: true, backgroundColor: "red" }), t("zły"), { type: "link", href: "https://rhytm.app/", content: [t("dobry")] }]);
  });

  it("repeated and unsafe ids get new ones", () => {
    const id = cleanDoc([{ id: "a", type: "divider" }, { id: "a", type: "divider" }, { id: '"]{}', type: "divider" }]).map((b) => b.id);
    expect(new Set(id).size).toBe(3);
    expect(id[0]).toBe("a");
    expect(id[2]).toMatch(/^[\w-]+$/);
  });

  it("an image accepts only a storage path", () => {
    const url = (u: string) => cleanDoc([{ id: "a", type: "image", props: { url: u, caption: "c" } }])[0].props;
    expect(url("img:u/z.png")).toEqual({ url: "img:u/z.png", caption: "c", name: "" });
    expect(url("data:image/png;base64,xx")?.url).toBe("");
  });

  it("code is plain text with new lines, and a heading has a level of 1–3", () => {
    const [code, h] = cleanDoc([{ id: "a", type: "codeBlock", content: [t("a\n", { bold: true }), t("b")] }, { id: "b", type: "heading", props: { level: 9 } }]);
    expect(code.content).toBe("a\nb");
    expect(h.props?.level).toBe(3);
  });
});
