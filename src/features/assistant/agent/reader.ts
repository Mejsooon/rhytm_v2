// What the model has read for one answer. The summaries chosen at the start come first, the rest is read when the model
// asks. Every fact gets one number that never changes, so a citation stays right whatever is read later.
import type { IsoDate } from "@/components/controls/calendar-math";
import { plPlural } from "@/features/sport/model";
import type { AccountModule } from "@/features/modules/model";
import type { Access } from "../access";
import { buildGaps, type Gap, type GapInput } from "../changes/gaps";
import { KIND_INFO, type Operation } from "../changes/operations";
import type { TargetList } from "../changes/targets";
import { LETTERS, type Fact, type SourceContext } from "../context/facts";
import { SourceError, type Query } from "../context/load-context";
import { factLines, type Unavailable } from "../instructions";
import { MODULES, SOURCES, type SourceKey } from "../sources";
import { PRIVATE } from "../pick-sources";
import { ROW_SOURCES, type RowSource } from "./rows";
import { checkQuery, type PrivateNames } from "./query";
import type { WebPage } from "./search";

type Loaded = { header: string; contexts: SourceContext[]; links: Fact[]; gapInput: Omit<GapInput, "question">; rows?: string[]; notes?: string[] };
type Input = {
  question: string;
  readContext: (sources: SourceKey[], query?: Query) => Promise<Loaded>;
  // null = nothing may be changed
  readTargets: ((sources: SourceKey[]) => Promise<TargetList>) | null;
  // What may be read at this moment. Throws when the consent is gone, and then the answer ends.
  checkAccess: () => Promise<Pick<Access, "sources" | "changeModules">>;
  accountModules: readonly AccountModule[];
  // What the person does not want to hear about
  closed: readonly SourceKey[];
  onRead: (input: ReadInput) => () => void;
};
const isRowSource = (source: SourceKey): source is RowSource => (ROW_SOURCES as readonly SourceKey[]).includes(source);
export type ReadInput = { module: SourceKey; from?: IsoDate; to?: IsoDate; name?: string };

// id: E1, E2…, next to the LETTERS of the sources
export type ReadPage = WebPage & { id: string };
export const MAX_SEARCHES = 3;
// About the most that the pages of one search take
const SEARCH_CHARS = 6000;

// Of one answer, so that a model that keeps reading ends with an answer
export const MAX_READS = 20;
export const MAX_TOTAL_CHARS = 48_000;
// Held for a read that is on its way: about the most that one gives
const READ_CHARS = 12_000;
const MAX_ROWS_CHARS = 6000;
const ENOUGH = "To był limit czytania. Odpowiedz z tego, co już jest.";

export const unavailableOf = (source: SourceKey, accountModules: readonly AccountModule[]): Unavailable => {
  const { account } = MODULES[SOURCES[source].module];
  return { source, isOffered: account === null || accountModules.includes(account) };
};

export function createReader({ question, readContext, readTargets, checkAccess, accountModules, closed, onRead }: Input) {
  const sources: SourceKey[] = [];
  const contexts: SourceContext[] = [];
  const links: Fact[] = [];
  const gaps: Gap[] = [];
  const unavailable: Unavailable[] = [];
  // Results of calculations, which count as known numbers
  const computed: string[] = [];
  // Counted with a number from the web, so a sentence with one of them needs a page as its source
  const computedFromWeb: string[] = [];
  const pages: ReadPage[] = [];
  let searches = 0;
  let list: TargetList | null = null;
  let reads = 0;
  // Given to the model, with what is held for the reads on their way
  let chars = 0;
  const onTheirWay = new Set<Promise<unknown>>();
  let hasUsedWeb = false;
  // After a search nothing private may be opened: a page could have asked for it
  const isClosed = (source: SourceKey) => closed.includes(source) || (hasUsedWeb && PRIVATE.includes(source) && !sources.includes(source));

  // The same text keeps its number. Returns only what is new or asked for again.
  const add = (facts: Fact[], letter: string, texts: string[]): Fact[] =>
    texts.map((text) => {
      const known = facts.find((f) => f.text === text);
      if (known) return known;
      const fact = { id: `${letter}${facts.length + 1}`, text };
      facts.push(fact);
      return fact;
    });

  // A thing listed before stays, also when the longer list has no room for it any more. Returns the new lines.
  async function addTargets(): Promise<string[]> {
    if (!readTargets) return [];
    const next = await readTargets([...sources]);
    const known = list;
    const ids = new Set(known?.targets.map((t) => t.id));
    const lines = next.lines.filter((line) => !known?.lines.includes(line));
    list = known ? { ...next, targets: [...known.targets, ...next.targets.filter((t) => !ids.has(t.id))], lines: [...known.lines, ...lines] } : next;
    return lines;
  }

  async function load({ module, ...filter }: ReadInput, showWorkouts: boolean): Promise<string> {
    // Of money and trips only the summary may be told
    const query: Query | undefined = isRowSource(module) && Object.values(filter).some(Boolean) ? { source: module, ...filter, showWorkouts } : undefined;
    const { contexts: [own], rows = [], notes = [] } = await readContext([module], query);
    const isFirst = !sources.includes(module);
    if (isFirst) sources.push(module);
    let context = contexts.find((c) => c.source === module);
    if (!context) contexts.push((context = { ...own, facts: [] }));

    const parts: string[] = [];
    if (query) {
      const kept: string[] = [];
      let size = 0;
      for (const row of rows) {
        if ((size += row.length) > MAX_ROWS_CHARS) break;
        kept.push(row);
      }
      const facts = add(context.facts, LETTERS[module], kept);
      const cut = kept.length < rows.length ? ` Pokazane pierwsze ${kept.length}, resztę da krótszy okres albo nazwa.` : "";
      parts.push(rows.length > 0 ? `${plPlural(rows.length, "pozycja pasuje", "pozycje pasują", "pozycji pasuje")}.${cut}\n${factLines(facts)}` : "Nic nie pasuje.", ...notes);
    } else {
      parts.push(`${own.label}\n${factLines(add(context.facts, LETTERS[module], own.facts.map((f) => f.text)))}`);
      // What ties it to the sources read before
      const all = await readContext([...sources]);
      const before = links.length;
      add(links, "X", all.links.map((f) => f.text));
      if (links.length > before) parts.push(`Zestawienie źródeł\n${factLines(links.slice(before))}`);
      const missing = buildGaps({ ...all.gapInput, question }).filter((gap) => !gaps.some((g) => g.kind === gap.kind)).map((gap, i) => ({ ...gap, id: `U${gaps.length + i + 1}` }));
      gaps.push(...missing);
      if (missing.length > 0) parts.push(`Czego brakuje\n${factLines(missing)}`);
    }
    if (isFirst) {
      const lines = await addTargets();
      if (lines.length > 0) parts.push(`Rzeczy, które da się zmienić\n${lines.join("\n")}`);
    }
    return parts.join("\n\n");
  }

  return {
    // Live: the parser of the answer looks citations up here while the text comes
    sources, contexts, links, gaps, unavailable, computed, computedFromWeb, pages,
    list: () => list,

    // What the question plainly needs, read before the model starts. The caller has checked that it may be read.
    async open(chosen: SourceKey[]): Promise<{ header: string }> {
      const [loaded, targets] = await Promise.all([readContext(chosen), chosen.length > 0 && readTargets ? readTargets(chosen) : null]);
      sources.push(...chosen);
      contexts.push(...loaded.contexts.map((c) => ({ ...c, facts: [...c.facts] })));
      links.push(...loaded.links);
      gaps.push(...buildGaps({ ...loaded.gapInput, question }));
      list = targets;
      return loaded;
    },

    // The answer of read_data. Never throws about the data itself: an error text could quote it.
    async read(input: ReadInput): Promise<string> {
      const { module, from, to } = input;
      if (++reads > MAX_READS) return ENOUGH;
      if (hasUsedWeb && PRIVATE.includes(module)) return "Po szukaniu w internecie nie da się już czytać prywatnych danych. Odpowiedz z tego, co już jest.";
      if (closed.includes(module)) return "Ta osoba nie chce teraz o tym mówić. Nie czytaj tego i nie wspominaj o tym.";
      if (from && to && to < from) return "Koniec okresu jest przed początkiem.";
      const access = await checkAccess();
      if (!access.sources.includes(module)) {
        const missing = unavailableOf(module, accountModules);
        if (!unavailable.some((u) => u.source === module)) unavailable.push(missing);
        return missing.isOffered ? `${SOURCES[module].short}: wyłączone w Ustawieniach. Powiedz to jednym zdaniem, jeśli jest potrzebne do odpowiedzi.` : `${SOURCES[module].short}: tego modułu nie ma na tym koncie.`;
      }
      // Before the first await, so that reads at the same time cannot pass the limit together
      while (chars + READ_CHARS > MAX_TOTAL_CHARS && onTheirWay.size > 0) await Promise.race(onTheirWay);
      if (chars + READ_CHARS > MAX_TOTAL_CHARS) return ENOUGH;
      chars += READ_CHARS;
      let free = () => {};
      const way = new Promise<void>((resolve) => (free = resolve));
      onTheirWay.add(way);
      const done = onRead(input);
      let size = 0;
      try {
        const text = await load(input, access.sources.includes("sport"));
        size = text.length;
        return text;
      } catch (error) {
        console.error("Assistant: source not read by the agent", { source: error instanceof SourceError ? error.source : module });
        return `${SOURCES[module].short}: nie udało się teraz tego wczytać. Powiedz to, jeśli jest potrzebne do odpowiedzi, i nie zgaduj.`;
      } finally {
        chars += size - READ_CHARS;
        onTheirWay.delete(way);
        free();
        done();
      }
    },

    // The output of another tool. results: its numbers, which count as known from now on
    take(text: string, results: string[], resultsFromWeb: string[] = []): string {
      if (chars + text.length > MAX_TOTAL_CHARS) return ENOUGH;
      chars += text.length;
      computed.push(...results);
      computedFromWeb.push(...resultsFromWeb);
      return text;
    },
    // Something of it is in the answer, although it was not read as a module
    use(source: SourceKey): void {
      if (!sources.includes(source)) sources.push(source);
    },
    isClosed,

    // Right before a query leaves for the web, without any await in between. null = it may; otherwise the reason for the
    // model. talk: the conversation before this question, which repeats what earlier answers read
    useWeb(query: string, names: PrivateNames, talk: readonly string[]): string | null {
      if (searches >= MAX_SEARCHES) return `To były już ${MAX_SEARCHES} wyszukiwania. Odpowiedz z tego, co już jest.`;
      if (chars + SEARCH_CHARS > MAX_TOTAL_CHARS) return ENOUGH;
      const data = [...contexts.flatMap((c) => c.facts), ...links, ...gaps].map((f) => f.text).concat(computed, list?.lines ?? [], talk).join("\n");
      const reason = checkQuery(query, { names, data, question });
      if (reason !== null) return reason;
      hasUsedWeb = true;
      searches++;
      chars += SEARCH_CHARS;
      return null;
    },
    hasUsedWeb: () => hasUsedWeb,
    // A page found twice keeps its number
    addPages: (found: WebPage[]): ReadPage[] =>
      found.map((page) => {
        const known = pages.find((p) => p.url === page.url);
        if (known) return known;
        const added = { ...page, id: `E${pages.length + 1}` };
        pages.push(added);
        return added;
      }),

    // For a change that names no existing thing: what is already in the plan then, also when the model did not look
    async prepareChange(operations: unknown[]): Promise<void> {
      const modules = operations.flatMap((operation) => {
        const { kind } = (operation ?? {}) as Partial<Operation>;
        const info = kind && Object.hasOwn(KIND_INFO, kind) ? KIND_INFO[kind] : null;
        return info && info.target === null ? [info.module] : [];
      });
      const access = await checkAccess();
      const missing = [...new Set(modules)].filter((m) => !sources.includes(m) && access.sources.includes(m) && !isClosed(m));
      sources.push(...missing);
      if (missing.length > 0 || !list) await addTargets();
    },
  };
}
export type Reader = ReturnType<typeof createReader>;
