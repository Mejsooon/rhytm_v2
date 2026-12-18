// The document from the database before the editor gets it: an unknown block or style must not break the screen
import { BLOCK_TYPES, IMG, type DocBlock } from "../doc-model";
import { linkHref } from "../page-model";
import { COLORS, isTextBlock } from "./menu";

const COLOR_IDS = new Set(COLORS.map((c) => c.id));
const STYLE = ["bold", "italic", "underline", "strike", "code"];
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

type TextRun = { type: "text"; text: string; styles: Record<string, boolean | string> };
function textRuns(content: unknown): (TextRun | { type: "link"; href: string; content: TextRun[] })[] {
  if (typeof content === "string") return content ? [{ type: "text", text: content, styles: {} }] : [];
  if (!Array.isArray(content)) return [];
  return content.flatMap((k: unknown) => {
    if (!isObject(k)) return textRuns(k);
    if (typeof k.text !== "string") {
      const inner = textRuns(k.content).flatMap((x) => (x.type === "link" ? x.content : [x]));
      const href = k.type === "link" && typeof k.href === "string" ? linkHref(k.href) : null;
      return href && inner.length ? [{ type: "link" as const, href, content: inner }] : inner;
    }
    const styles: TextRun["styles"] = {};
    for (const [name, v] of Object.entries(isObject(k.styles) ? k.styles : {})) {
      if (STYLE.includes(name) && v === true) styles[name] = true;
      if ((name === "textColor" || name === "backgroundColor") && typeof v === "string" && v !== "default" && COLOR_IDS.has(v)) styles[name] = v;
    }
    return k.text ? [{ type: "text" as const, text: k.text, styles }] : [];
  });
}
const plainText = (content: unknown): string => textRuns(content).map((k) => (k.type === "link" ? k.content.map((x) => x.text).join("") : k.text)).join("");

function cleanProps(type: string, p: Record<string, unknown>): Record<string, unknown> {
  const stringProp = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");
  const colors = Object.fromEntries(["textColor", "backgroundColor"].filter((k) => COLOR_IDS.has(stringProp(k))).map((k) => [k, p[k]]));
  switch (type) {
    case "heading":
      return { ...colors, level: p.level === 1 || p.level === 2 ? p.level : 3 };
    case "checkListItem":
      return { ...colors, checked: p.checked === true };
    case "numberedListItem":
      return { ...colors, ...(Number.isInteger(p.start) && { start: p.start }) };
    case "callout":
      return { ...colors, icon: stringProp("icon") || "emoji:💡" };
    case "image":
      // Only a storage path: no foreign addresses, blob or base64
      return { url: stringProp("url").startsWith(IMG) ? p.url : "", caption: stringProp("caption"), name: stringProp("name") };
    case "bookmark":
      return { url: stringProp("url"), title: stringProp("title") };
    case "page":
      return { ref: stringProp("ref") };
    case "database":
      return { ref: stringProp("ref"), from: stringProp("from") };
    default:
      return isTextBlock(type) ? colors : {};
  }
}

// Always at least one block; ids are non-empty and unique
export function cleanDoc(doc: unknown): DocBlock[] {
  const usedIds = new Set<string>();
  const cleanBlocks = (blocks: unknown): DocBlock[] =>
    (Array.isArray(blocks) ? blocks : []).filter(isObject).map((b) => {
      const type = (BLOCK_TYPES as readonly unknown[]).includes(b.type) ? (b.type as string) : "paragraph";
      const safeId = typeof b.id === "string" && /^[\w-]{1,64}$/.test(b.id) && !usedIds.has(b.id) ? b.id : crypto.randomUUID();
      usedIds.add(safeId);
      return {
        id: safeId,
        type,
        props: cleanProps(type, isObject(b.props) ? b.props : {}),
        ...(isTextBlock(type) && { content: type === "codeBlock" ? plainText(b.content) : textRuns(b.content) }),
        children: cleanBlocks(b.children),
      };
    });
  const result = cleanBlocks(doc);
  return result.length ? result : [{ id: crypto.randomUUID(), type: "paragraph", props: {}, content: [], children: [] }];
}
