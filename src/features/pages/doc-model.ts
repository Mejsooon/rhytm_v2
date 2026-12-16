// Dokument strony i treść wiersza (r. 1–3, 9, 12): bloki BlockNote zapisane w bazie jako JSON. Czyste funkcje bez edytora.

// Typy bloków i ich props (poza textColor, backgroundColor i textAlignment z BlockNote):
//   paragraph, bulletListItem, numberedListItem, toggleListItem, quote, divider, codeBlock
//   heading { level: 1 | 2 | 3 }, checkListItem { checked }
//   callout { icon }            zapis jak w icons.ts, domyślnie emoji:💡
//   image { url, caption, name } url: "img:<ścieżka w page-images>", pusty = jeszcze nie wybrane
//   bookmark { url, title }     url pusty = jeszcze nie wpisany
//   page { ref }                id strony
//   database { ref, from }      id bazy (page_blocks.id); from = baza, z której blok ma dopiero powstać jako kopia
export type DocBlock = {
  id: string;
  type: string;
  props?: Record<string, unknown>;
  // Tekst z formatowaniem (tablica kawałków) albo brak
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
// Granice (r. 12); baza sprawdza trochę większe
export const MAX_DOC_BLOCKS = 2000;
export const MAX_PAGE_BYTES = 1_000_000;
export const MAX_ROW_BYTES = 500_000;
export const docBytes = (doc: DocBlock[]): number => new TextEncoder().encode(JSON.stringify(doc)).length;

// Wszystkie bloki po kolei, także zagnieżdżone
export function* eachBlock(doc: DocBlock[]): Generator<DocBlock> {
  for (const b of doc) {
    yield b;
    if (b.children?.length) yield* eachBlock(b.children);
  }
}

const blok = (type: string, text = "", props: Record<string, unknown> = {}): DocBlock => ({
  id: crypto.randomUUID(),
  type,
  props,
  ...(text && { content: [{ type: "text", text, styles: {} }] }),
});

// ---------- Odczyt dawnych zapisów ----------

// Blok treści wiersza sprzed 16.12
type DawnyBlok = { id: string; t: "text" | "h" | "todo" | "img" | "link"; v: string; on?: boolean; path?: string; title?: string };
const dawny = (b: unknown): b is DawnyBlok => typeof b === "object" && b !== null && "t" in b && !("type" in b);
function zDawnego(b: DawnyBlok): DocBlock {
  const nowy = (type: string, text: string, props: Record<string, unknown> = {}): DocBlock => ({ ...blok(type, text, props), id: b.id });
  switch (b.t) {
    case "h":
      return nowy("heading", b.v, { level: 3 });
    case "todo":
      return nowy("checkListItem", b.v, { checked: b.on === true });
    case "img":
      return nowy("image", "", { url: b.path ? IMG + b.path : "", caption: b.v });
    case "link":
      return nowy("bookmark", "", { url: b.title === undefined ? "" : b.v, title: b.title ?? "" });
    default:
      return nowy("paragraph", b.v);
  }
}

// Treść wiersza z bazy
export function rowDoc(body: unknown): DocBlock[] {
  if (!Array.isArray(body)) return [];
  return body.map((b) => (dawny(b) ? zDawnego(b) : (b as DocBlock)));
}

// Dokument strony z bazy (r. 2, 3). `databases` i `pages`: żywe bazy i podstrony należące do tej strony, po kolei;
// te, których dokument nie wymienia, dochodzą na końcu.
export function pageDoc(body: unknown, description: string, databases: string[], pages: string[]): DocBlock[] {
  const doc = Array.isArray(body) ? (body as DocBlock[]) : description.trim() ? [{ ...blok("paragraph", description.trim()), id: "opis" }] : [];
  return withOrphans(doc, databases, pages);
}
// Id takich bloków są stałe, żeby ponowny odczyt dawał ten sam dokument
export function withOrphans(doc: DocBlock[], databases: string[], pages: string[]): DocBlock[] {
  const sa = docRefs(doc);
  return [
    ...doc,
    ...databases.filter((id) => !sa.has(id)).map((ref) => ({ ...blok("database", "", { ref }), id: ref })),
    ...pages.filter((id) => !sa.has(id)).map((ref) => ({ ...blok("page", "", { ref }), id: ref })),
  ];
}

// ---------- Pytania o treść ----------

// Id baz i stron, do których prowadzą bloki dokumentu
export function docRefs(doc: DocBlock[]): Set<string> {
  const wynik = new Set<string>();
  for (const b of eachBlock(doc)) if ((b.type === "database" || b.type === "page") && typeof b.props?.ref === "string" && b.props.ref) wynik.add(b.props.ref);
  return wynik;
}

function tekstBloku(b: DocBlock): string {
  if (typeof b.content === "string") return b.content;
  if (!Array.isArray(b.content)) return "";
  // Link ma własną listę kawałków w `content`
  return b.content.map((k: { text?: string; content?: unknown }) => k.text ?? tekstBloku({ id: "", type: "", content: k.content })).join("");
}
// Początek tekstu do karty i podglądu
export function docText(doc: DocBlock[], max = 150): string {
  let wynik = "";
  for (const b of eachBlock(doc)) {
    const t = tekstBloku(b).trim();
    if (t) wynik += (wynik ? " " : "") + t;
    if (wynik.length >= max) return wynik.slice(0, max);
  }
  return wynik;
}
// Ścieżka pierwszego zdjęcia albo null
export function docImage(doc: DocBlock[]): string | null {
  for (const b of eachBlock(doc)) if (b.type === "image" && typeof b.props?.url === "string" && b.props.url.startsWith(IMG)) return b.props.url.slice(IMG.length);
  return null;
}
// Czy jest coś poza pustymi akapitami
export function hasContent(doc: DocBlock[]): boolean {
  for (const b of eachBlock(doc)) if (b.type !== "paragraph" || tekstBloku(b).trim()) return true;
  return false;
}
// Pusta kartka: „Zacznij od” (r. 5)
export const isBlank = (doc: DocBlock[]): boolean => doc.length === 0 || (doc.length === 1 && doc[0].type === "paragraph" && !doc[0].children?.length && !tekstBloku(doc[0]));

// Ten sam zapis niezależnie od kolejności kluczy (baza oddaje je w swojej)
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

// Które bazy i podstrony zniknęły z dokumentu albo do niego wróciły od otwarcia. Oba zbiory są pełne przy każdym zapisie,
// więc zapis powtórzony po zerwanej odpowiedzi niczego nie gubi.
export function refTracker(poczatkowy: DocBlock[]) {
  const widziane = docRefs(poczatkowy);
  const usuniete = new Set<string>();
  return (doc: DocBlock[]): { removed: string[]; restored: string[] } => {
    const teraz = docRefs(doc);
    for (const id of teraz) widziane.add(id);
    const removed = [...widziane].filter((id) => !teraz.has(id));
    for (const id of removed) usuniete.add(id);
    return { removed, restored: [...teraz].filter((id) => usuniete.has(id)) };
  };
}
