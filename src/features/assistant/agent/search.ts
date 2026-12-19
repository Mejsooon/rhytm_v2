import "server-only";

import { gateway, generateText, isStepCount } from "ai";

import { isMock } from "../mock-answer";
import type { ModelUsage } from "../model";
import { isWebUrl, siteName } from "../web-source";
import { MOCK_PAGES } from "./mock-pages";

// Exactly one page of the results; nothing else may become a link
export type WebPage = { url: string; title: string; date: string | null; text: string };
export type Found = { pages: WebPage[]; usd: number; usage: ModelUsage | null };
export type Search = (query: string, abortSignal?: AbortSignal) => Promise<Found>;

const MODEL = "anthropic/claude-haiku-5.5";
const MAX_PAGES = 5;
const MAX_PAGE_CHARS = 900;
const MAX_TITLE_CHARS = 140;
// Parallel is free in the fast mode through this day, then it costs 5 USD for 1000 searches
const FREE_UNTIL = Date.parse("2027-02-01T00:00:00Z");
const SEARCH_USD = 0.005;
// Talk and videos: what people say there is no source
const SKIPPED = ["reddit.com", "quora.com", "facebook.com", "instagram.com", "tiktok.com", "pinterest.com", "x.com", "youtube.com", "wykop.pl"];

type Result = { url: string; title?: string | null; publish_date?: string | null; excerpts: string[] };

// One line, without links, tags and the brackets that mark facts
const tidy = (text: string, max: number) => {
  const line = text.replace(/<[^>]*>/g, "").replace(/\]\([^)]*\)/g, "]").replace(/[[\]<>]/g, "").replace(/[\p{C}\p{Z}\s]+/gu, " ").trim();
  return line.length > max ? `${line.slice(0, max).replace(/\s\S*$/, "")}…` : line;
};

export const toPages = (results: Result[]): WebPage[] =>
  results
    .filter((r) => isWebUrl(r.url))
    .slice(0, MAX_PAGES)
    .map((r) => ({ url: r.url, title: tidy(r.title ?? "", MAX_TITLE_CHARS) || siteName(r.url), date: /^\d{4}-\d\d-\d\d/.exec(r.publish_date ?? "")?.[0] ?? null, text: tidy(r.excerpts.join(" "), MAX_PAGE_CHARS) }));

// What the gateway says the request cost; 0 when it says nothing
const usdOf = (metadata: unknown) => Number((metadata as { gateway?: { cost?: string } } | undefined)?.gateway?.cost ?? 0) || 0;
// Whether the gateway's cost has the fee of the search in it is not known, so a cost below the fee gets it added
export const searchUsd = (reported: number, now = Date.now()) => (now < FREE_UNTIL || reported >= SEARCH_USD ? reported : reported + SEARCH_USD);

// A separate request that knows only the query: no question, no data, no account. The mode is free only when it is set here.
export const searchWeb: Search = async (query, abortSignal) => {
  if (isMock()) return { pages: MOCK_PAGES, usd: 0, usage: null };
  const result = await generateText({
    model: MODEL,
    prompt: `Wyszukaj w internecie: ${JSON.stringify(query)}\nNajpierw źródła urzędowe, naukowe i strony organizatorów, możliwie aktualne. Niczego nie dodawaj do tematu. Potem napisz tylko: OK`,
    tools: { web: gateway.tools.parallelSearch({ mode: "fast", maxResults: MAX_PAGES, maxCharsTotal: 8000, sourcePolicy: { excludeDomains: SKIPPED } }) },
    toolChoice: "required",
    stopWhen: isStepCount(1),
    maxOutputTokens: 300,
    reasoning: "none",
    maxRetries: 1,
    timeout: 12_000,
    abortSignal,
    providerOptions: { gateway: { zeroDataRetention: true, only: ["bedrock", "vertex"], inferenceRegion: { scope: "zone", geoRegion: "eu" } } },
  });
  const results = result.toolResults.flatMap((r) => (r.output as { results?: Result[] }).results ?? []);
  return {
    pages: toPages(results),
    usd: searchUsd(usdOf(result.providerMetadata)),
    usage: { model: MODEL, inputTokens: result.totalUsage.inputTokens ?? null, outputTokens: result.totalUsage.outputTokens ?? null },
  };
};
