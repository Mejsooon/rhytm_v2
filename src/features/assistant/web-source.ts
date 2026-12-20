// Sources from the web. The address is the one that the search returned, unchanged; the app writes it, never the model.
// It is checked also before it is shown, because people can edit the rows of their own messages.
export type WebSource = { url: string; title: string; date?: string | null };

// Longer addresses carry tracking or somebody's text
const MAX_URL_CHARS = 2000;

export function isWebUrl(url: string): boolean {
  if (url.length > MAX_URL_CHARS) return false;
  try {
    const { protocol, username, password } = new URL(url);
    return (protocol === "https:" || protocol === "http:") && !username && !password;
  } catch {
    return false;
  }
}
export const siteName = (url: string) => new URL(url).hostname.replace(/^www\./, "");

// "2026-05-04" → "4.05.2026"
export const webDate = (date: string) => `${Number(date.slice(8, 10))}.${date.slice(5, 7)}.${date.slice(0, 4)}`;

type Cited = Record<string, { text: string; url?: string; date?: string | null }>;
// The pages that the text points to, each once, in the order of the text
export function citedPages(text: string, citations: Cited): WebSource[] {
  const pages = new Map<string, WebSource>();
  for (const [, id] of text.matchAll(/\[\[([^[\]]*)\]\]/g)) {
    const cited = Object.hasOwn(citations, id) ? citations[id] : undefined;
    if (cited?.url && isWebUrl(cited.url) && !pages.has(cited.url)) pages.set(cited.url, { url: cited.url, title: cited.text, date: cited.date });
  }
  return [...pages.values()];
}
