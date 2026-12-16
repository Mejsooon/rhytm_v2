import { describe, expect, it } from "vitest";

import { cleanDoc } from "./clean-doc";

const t = (text: string, styles: Record<string, unknown> = {}) => ({ type: "text", text, styles });

describe("cleanDoc", () => {
  it("pusty albo popsuty dokument to jeden pusty akapit", () => {
    for (const zly of [[], null, undefined, "x", [null, 5]]) expect(cleanDoc(zly)).toEqual([expect.objectContaining({ type: "paragraph", content: [] })]);
  });

  it("nieznany blok zostaje akapitem z tekstem i tym, co miał pod sobą", () => {
    const [b] = cleanDoc([{ id: "a", type: "kosmos", content: [t("Ala"), { type: "wzmianka", content: "kot" }], children: [{ id: "b", type: "quote", content: "c" }] }]);
    expect(b).toMatchObject({ id: "a", type: "paragraph", content: [t("Ala"), t("kot")], children: [{ id: "b", type: "quote", content: [t("c")] }] });
  });

  it("usuwa nieznane style, obce kolory i linki spoza http", () => {
    const [b] = cleanDoc([{ id: "a", type: "paragraph", content: [t("x", { bold: true, neon: true, textColor: "rgb(1,2,3)", backgroundColor: "red" }), { type: "link", href: "javascript:alert(1)", content: [t("zły")] }, { type: "link", href: "https://rhytm.app/", content: [t("dobry")] }] }]);
    expect(b.content).toEqual([t("x", { bold: true, backgroundColor: "red" }), t("zły"), { type: "link", href: "https://rhytm.app/", content: [t("dobry")] }]);
  });

  it("powtórzone i niebezpieczne id dostają nowe", () => {
    const id = cleanDoc([{ id: "a", type: "divider" }, { id: "a", type: "divider" }, { id: '"]{}', type: "divider" }]).map((b) => b.id);
    expect(new Set(id).size).toBe(3);
    expect(id[0]).toBe("a");
    expect(id[2]).toMatch(/^[\w-]+$/);
  });

  it("zdjęcie przyjmuje tylko ścieżkę z magazynu", () => {
    const url = (u: string) => cleanDoc([{ id: "a", type: "image", props: { url: u, caption: "c" } }])[0].props;
    expect(url("img:u/z.png")).toEqual({ url: "img:u/z.png", caption: "c", name: "" });
    expect(url("data:image/png;base64,xx")?.url).toBe("");
  });

  it("kod to zwykły tekst z nowymi liniami, a nagłówek ma poziom 1–3", () => {
    const [kod, h] = cleanDoc([{ id: "a", type: "codeBlock", content: [t("a\n", { bold: true }), t("b")] }, { id: "b", type: "heading", props: { level: 9 } }]);
    expect(kod.content).toBe("a\nb");
    expect(h.props?.level).toBe(3);
  });
});
