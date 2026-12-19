// Not used by any answer yet: the separate request that searches the web, and the check that keeps private data out of it
import "server-only";

import { gateway, generateText, isStepCount } from "ai";

import { plain, words } from "@/features/food/library";
import type { ProjectsData } from "@/features/projects/model";
import type { CalendarInput } from "../context/calendar";

export type WebPage = { url: string; title: string; date: string | null; text: string };
export type Search = (query: string) => Promise<{ pages: WebPage[]; usd: number }>;

const MAX_WORDS = 12;
const MAX_PAGES = 5;
const MAX_PAGE_CHARS = 900;

const AMOUNT = /(\d+(?:[.,]\d+)?)\s?(kg|kcal|zł|cm|lata?|km|min|h|godz\p{L}*)(?![\p{L}/])/giu;
// About the body and money: private also when typed in the question
const PERSONAL = /^(kg|kcal|zł|cm|lata?)$/i;
const numberKey = (n: string) => String(Number(n.replace(",", ".")));
const numbersOf = (text: string) => new Set([...text.matchAll(/\d+(?:[.,]\d+)?/g)].map(([n]) => numberKey(n)));
const phrase = (text: string) => ` ${plain(text).split(/[^a-z0-9]+/).filter(Boolean).join(" ")} `;

// Names that only this person uses: projects, tasks and blocks. Not courses, books and places, because they are topics
// everybody can look up.
export function privateNames({ calendar, projects }: { calendar?: Pick<CalendarInput, "blocks">; projects?: ProjectsData }): string[] {
  const titles = [...(calendar?.blocks ?? []).map((b) => b.title), ...(projects?.projects ?? []).flatMap((p) => p.tasks.map((t) => t.title))];
  return [
    ...(projects?.projects ?? []).map((p) => p.title),
    ...titles.filter((t) => words(t).length > 1),
    // A capital letter inside a title is a person or a company; CCNA and SQL are topics
    ...titles.flatMap((t) => t.trim().split(/\s+/).slice(1)).filter((w) => /^\p{Lu}\p{Ll}{2,}/u.test(w)),
  ];
}

// null = may leave the app; otherwise the reason for the model. data: everything read for this answer.
export function checkQuery(query: string, { names, data, question }: { names: string[]; data: string; question: string }): string | null {
  if (query.trim().split(/\s+/).length > MAX_WORDS) return `Zapytanie może mieć najwyżej ${MAX_WORDS} słów.`;
  if (/@|https?:|www\./i.test(query)) return "Zapytanie nie może zawierać adresów.";
  const name = names.find((n) => phrase(n).trim() && phrase(query).includes(phrase(n)));
  if (name) return "W zapytaniu jest nazwa z danych tej osoby. Zapytaj ogólnie o sam temat.";
  const known = numbersOf(data);
  const typed = numbersOf(question);
  for (const [, number, unit] of query.matchAll(AMOUNT)) {
    const key = numberKey(number);
    if (PERSONAL.test(unit) ? known.has(key) || typed.has(key) : known.has(key) && !typed.has(key)) return `Liczba „${number} ${unit}” pochodzi z danych tej osoby. Zapytaj ogólnie, bez niej.`;
  }
  return null;
}

type Result = { url: string; title: string | null; publish_date?: string | null; excerpts: string[] };

const tidy = (text: string) => {
  const line = text.replace(/<[^>]*>/g, "").replace(/\]\([^)]*\)/g, "]").replace(/\s+/g, " ").trim();
  return line.length > MAX_PAGE_CHARS ? `${line.slice(0, MAX_PAGE_CHARS).replace(/\s\S*$/, "")}…` : line;
};

// A separate request that knows only the query. Parallel is free in this mode until 31.01.2027, but only when it is set here.
export const searchWeb: Search = async (query) => {
  const result = await generateText({
    model: "anthropic/claude-haiku-5.5",
    prompt: `Wyszukaj w internecie: ${JSON.stringify(query)}\nPotem napisz tylko: OK`,
    tools: { web: gateway.tools.parallelSearch({ mode: "fast", maxResults: MAX_PAGES, maxCharsTotal: 8000 }) },
    toolChoice: "required",
    stopWhen: isStepCount(1),
    maxOutputTokens: 300,
    reasoning: "none",
    maxRetries: 1,
    timeout: 20_000,
    providerOptions: { gateway: { zeroDataRetention: true, only: ["bedrock", "vertex"], inferenceRegion: { scope: "zone", geoRegion: "eu" } } },
  });
  const results = result.toolResults.flatMap((r) => (r.output as { results?: Result[] }).results ?? []);
  return {
    pages: results.slice(0, MAX_PAGES).map((r) => ({ url: r.url, title: tidy(r.title ?? r.url), date: r.publish_date ?? null, text: tidy(r.excerpts.join(" ")) })),
    usd: usdOf(result.providerMetadata),
  };
};

// What the gateway says the request cost; 0 when it says nothing
export const usdOf = (metadata: unknown) => Number((metadata as { gateway?: { cost?: string } } | undefined)?.gateway?.cost ?? 0);
