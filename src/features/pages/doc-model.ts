
// Block types and their props (besides textColor, backgroundColor and textAlignment from BlockNote): paragraph,
// bulletListItem, numberedListItem, toggleListItem, quote, divider, codeBlock; heading { level: 1 | 2 | 3 };
// checkListItem { checked }; callout { icon } as in icons.ts, emoji:💡 by default; image { url, caption, name } with
// url "img:<path in page-images>", empty = not chosen yet; bookmark { url, title }, empty url = not typed yet; page {
// ref } = page id; database { ref, from } = database id (page_blocks.id), from = the database this block is about to
// copy
export type DocBlock = {
  id: string;
  type: string;
  props?: Record<string, unknown>;
  // Formatted text (an array of runs) or nothing
  content?: unknown;
  children?: DocBlock[];
};

export const BLOCK_TYPES = [
  "paragraph",
  "heading",
  "bulletListItem",
  "numberedListItem",
  "checkListItem",
  "toggleListItem",
  "callout",
  "quote",
  "codeBlock",
  "divider",
  "image",
  "bookmark",
  "page",
  "database",
] as const;

export const IMG = "img:";
// The database checks slightly larger limits
export const MAX_DOC_BLOCKS = 2000;
export const MAX_PAGE_BYTES = 1_000_000;
export const MAX_ROW_BYTES = 500_000;
export const docBytes = (doc: DocBlock[]): number => new TextEncoder().encode(JSON.stringify(doc)).length;

export function* eachBlock(doc: DocBlock[]): Generator<DocBlock> {
  for (const b of doc) {
    yield b;
    if (b.children?.length) yield* eachBlock(b.children);
  }
}

const block = (type: string, text = "", props: Record<string, unknown> = {}): DocBlock => ({
  id: crypto.randomUUID(),
  type,
  props,
  ...(text && { content: [{ type: "text", text, styles: {} }] }),
});


// A row body block from before 16.12.2026
type LegacyBlock = { id: string; t: "text" | "h" | "todo" | "img" | "link"; v: string; on?: boolean; path?: string; title?: string };
const isLegacy = (b: unknown): b is LegacyBlock => typeof b === "object" && b !== null && "t" in b && !("type" in b);
function fromLegacy(b: LegacyBlock): DocBlock {
  const textBlock = (type: string, text: string, props: Record<string, unknown> = {}): DocBlock => ({ ...block(type, text, props), id: b.id });
  switch (b.t) {
    case "h":
      return textBlock("heading", b.v, { level: 3 });
    case "todo":
      return textBlock("checkListItem", b.v, { checked: b.on === true });
    case "img":
      return textBlock("image", "", { url: b.path ? IMG + b.path : "", caption: b.v });
    case "link":
      return textBlock("bookmark", "", { url: b.title === undefined ? "" : b.v, title: b.title ?? "" });
    default:
      return textBlock("paragraph", b.v);
  }
}

export function rowDoc(body: unknown): DocBlock[] {
  if (!Array.isArray(body)) return [];
  return body.map((b) => (isLegacy(b) ? fromLegacy(b) : (b as DocBlock)));
}

// `databases` and `pages`: live databases and subpages that belong to this page, in order; the ones the document does
// not mention are added at the end
export function pageDoc(body: unknown, description: string, databases: string[], pages: string[]): DocBlock[] {
  const doc = Array.isArray(body) ? (body as DocBlock[]) : description.trim() ? [{ ...block("paragraph", description.trim()), id: "opis" }] : [];
  return withOrphans(doc, databases, pages);
}
// The ids of these blocks are fixed, so reading again gives the same document
export function withOrphans(doc: DocBlock[], databases: string[], pages: string[]): DocBlock[] {
  const present = docRefs(doc);
  return [
    ...doc,
    ...databases.filter((id) => !present.has(id)).map((ref) => ({ ...block("database", "", { ref }), id: ref })),
    ...pages.filter((id) => !present.has(id)).map((ref) => ({ ...block("page", "", { ref }), id: ref })),
  ];
}


export function docRefs(doc: DocBlock[]): Set<string> {
  const result = new Set<string>();
  for (const b of eachBlock(doc)) if ((b.type === "database" || b.type === "page") && typeof b.props?.ref === "string" && b.props.ref) result.add(b.props.ref);
  return result;
}

function blockText(b: DocBlock): string {
  if (typeof b.content === "string") return b.content;
  if (!Array.isArray(b.content)) return "";
  // A link keeps its own list of runs in `content`
  return b.content.map((k: { text?: string; content?: unknown }) => k.text ?? blockText({ id: "", type: "", content: k.content })).join("");
}
export function docText(doc: DocBlock[], max = 150): string {
  let result = "";
  for (const b of eachBlock(doc)) {
    const t = blockText(b).trim();
    if (t) result += (result ? " " : "") + t;
    if (result.length >= max) return result.slice(0, max);
  }
  return result;
}
export function docImage(doc: DocBlock[]): string | null {
  for (const b of eachBlock(doc)) if (b.type === "image" && typeof b.props?.url === "string" && b.props.url.startsWith(IMG)) return b.props.url.slice(IMG.length);
  return null;
}
export function hasContent(doc: DocBlock[]): boolean {
  for (const b of eachBlock(doc)) if (b.type !== "paragraph" || blockText(b).trim()) return true;
  return false;
}
export const isBlank = (doc: DocBlock[]): boolean => doc.length === 0 || (doc.length === 1 && doc[0].type === "paragraph" && !doc[0].children?.length && !blockText(doc[0]));

// The same text whatever the key order (the database returns its own)
export function stamp(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(stamp).join(",")}]`;
  if (x && typeof x === "object") {
    return `{${Object.entries(x)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${JSON.stringify(k)}:${stamp(v)}`)
      .join(",")}}`;
  }
  return JSON.stringify(x);
}

// Which databases and subpages left the document or returned to it since opening. Both sets are complete on every save,
// so a save repeated after a lost response loses nothing.
// `gone`: shared with the tracker of an older copy, so what was removed from that one can still come back.
export function refTracker(initial: DocBlock[], gone = new Set<string>()) {
  const seen = docRefs(initial);
  return (doc: DocBlock[]): { removed: string[]; restored: string[] } => {
    const now = docRefs(doc);
    for (const id of now) seen.add(id);
    const removed = [...seen].filter((id) => !now.has(id));
    for (const id of removed) gone.add(id);
    return { removed, restored: [...now].filter((id) => gone.has(id)) };
  };
}
