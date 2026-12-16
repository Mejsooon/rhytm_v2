// Dokument z bazy przed podaniem edytorowi: nieznany blok albo styl nie może wywrócić ekranu. Czyste funkcje bez edytora.
import { BLOCK_TYPES, IMG, type DocBlock } from "../doc-model";
import { linkHref } from "../page-model";
import { COLORS, isTextBlock } from "./menu";

const KOLORY = new Set(COLORS.map((c) => c.id));
const STYLE = ["bold", "italic", "underline", "strike", "code"];
const obiekt = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

type Kawalek = { type: "text"; text: string; styles: Record<string, boolean | string> };
function kawalki(content: unknown): (Kawalek | { type: "link"; href: string; content: Kawalek[] })[] {
  if (typeof content === "string") return content ? [{ type: "text", text: content, styles: {} }] : [];
  if (!Array.isArray(content)) return [];
  return content.flatMap((k: unknown) => {
    if (!obiekt(k)) return kawalki(k);
    if (typeof k.text !== "string") {
      const srodek = kawalki(k.content).flatMap((x) => (x.type === "link" ? x.content : [x]));
      const href = k.type === "link" && typeof k.href === "string" ? linkHref(k.href) : null;
      return href && srodek.length ? [{ type: "link" as const, href, content: srodek }] : srodek;
    }
    const styles: Kawalek["styles"] = {};
    for (const [nazwa, v] of Object.entries(obiekt(k.styles) ? k.styles : {})) {
      if (STYLE.includes(nazwa) && v === true) styles[nazwa] = true;
      if ((nazwa === "textColor" || nazwa === "backgroundColor") && typeof v === "string" && v !== "default" && KOLORY.has(v)) styles[nazwa] = v;
    }
    return k.text ? [{ type: "text" as const, text: k.text, styles }] : [];
  });
}
const zwykly = (content: unknown): string => kawalki(content).map((k) => (k.type === "link" ? k.content.map((x) => x.text).join("") : k.text)).join("");

function wlasciwosci(type: string, p: Record<string, unknown>): Record<string, unknown> {
  const tekst = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");
  const kolory = Object.fromEntries(["textColor", "backgroundColor"].filter((k) => KOLORY.has(tekst(k))).map((k) => [k, p[k]]));
  switch (type) {
    case "heading":
      return { ...kolory, level: p.level === 1 || p.level === 2 ? p.level : 3 };
    case "checkListItem":
      return { ...kolory, checked: p.checked === true };
    case "numberedListItem":
      return { ...kolory, ...(Number.isInteger(p.start) && { start: p.start }) };
    case "callout":
      return { ...kolory, icon: tekst("icon") || "emoji:💡" };
    case "image":
      // Tylko ścieżka z magazynu: żadnych obcych adresów, blob ani base64
      return { url: tekst("url").startsWith(IMG) ? p.url : "", caption: tekst("caption"), name: tekst("name") };
    case "bookmark":
      return { url: tekst("url"), title: tekst("title") };
    case "page":
      return { ref: tekst("ref") };
    case "database":
      return { ref: tekst("ref"), from: tekst("from") };
    default:
      return isTextBlock(type) ? kolory : {};
  }
}

// Zawsze co najmniej jeden blok; id są niepuste i różne
export function cleanDoc(doc: unknown): DocBlock[] {
  const id = new Set<string>();
  const bloki = (lista: unknown): DocBlock[] =>
    (Array.isArray(lista) ? lista : []).filter(obiekt).map((b) => {
      const type = (BLOCK_TYPES as readonly unknown[]).includes(b.type) ? (b.type as string) : "paragraph";
      const dobre = typeof b.id === "string" && /^[\w-]{1,64}$/.test(b.id) && !id.has(b.id) ? b.id : crypto.randomUUID();
      id.add(dobre);
      return {
        id: dobre,
        type,
        props: wlasciwosci(type, obiekt(b.props) ? b.props : {}),
        ...(isTextBlock(type) && { content: type === "codeBlock" ? zwykly(b.content) : kawalki(b.content) }),
        children: bloki(b.children),
      };
    });
  const wynik = bloki(doc);
  return wynik.length ? wynik : [{ id: crypto.randomUUID(), type: "paragraph", props: {}, content: [], children: [] }];
}
