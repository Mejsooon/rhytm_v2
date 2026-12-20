// One question on the invented account, the way writeAnswer asks it, without a database
import { createAnswerParser } from "../answer-parser";
import { changeTexts, composeAnswer, readRequest } from "../answer-text";
import { createReader } from "../agent/reader";
import { findRows, type RowsData } from "../agent/rows";
import { allowedQueries } from "../agent/queries";
import { searchAll, type Search } from "../agent/search";
import { createSteps, FIRST_STEP, readLine, searchLine, thinking, writingLine } from "../agent/steps";
import type { Cost } from "../agent/budget";
import { agentTools, type Made } from "../agent/tools";
import { decide } from "../changes/decide";
import { isFillAny } from "../changes/gaps";
import { unverifiedNumbers } from "../check-numbers";
import { contextsOf, type ContextData } from "../context/load-context";
import type { HistoryMessage } from "../history";
import { buildMessages, changesFor } from "../instructions";
import { chooseRoute, streamAnswer, type ModelUsage } from "../model";
import { pickSources, type PickInput } from "../pick-sources";
import type { ChangeModule, SourceKey } from "../sources";
import { ALL, contextData, targetsOf, type Variant } from "./fixtures";
import { ALL_SOURCES } from "./picks";
import { needsWeight, weightText } from "../person";

// ASSISTANT_EVAL_MAX_STEPS=2 forces the answer in the second step, to see whether the model then leaves the tools alone
const MAX_EVAL_STEPS = process.env.ASSISTANT_EVAL_MAX_STEPS ? Number(process.env.ASSISTANT_EVAL_MAX_STEPS) : undefined;

type Ask = {
  question: string;
  deep?: boolean;
  history?: HistoryMessage[];
  previous?: PickInput["previous"];
  allowed?: SourceKey[];
  changeModules?: ChangeModule[];
  lastCard?: string[];
  variant?: Variant;
  data?: ContextData;
  // The switch "Szukaj w internecie" is on, and this searches
  search?: Search;
};

const rowsData = (d: ContextData, source: RowsData["source"], showWorkouts: boolean): RowsData => {
  if (source === "calendar") return { source, data: d.calendar!, showWorkouts };
  const data = { sleep: d.habits, habits: d.habits, projects: d.projects, sport: d.sport, learn: d.learn, food: d.food }[source];
  return { source, data } as RowsData;
};

export async function askAgent({ question, deep = false, history = [], previous = null, allowed = ALL_SOURCES, changeModules = ALL, lastCard = [], variant, data = contextData(variant), search }: Ask) {
  const started = performance.now();
  const now = () => (performance.now() - started) / 1000;
  let firstWord: number | null = null;
  const { today } = data.clock;
  const route = await pickSources({ question, pinned: [], allowed, deep, today, previous, askModel: chooseRoute });
  const canChange = changeModules.length > 0;
  const steps = createSteps(() => {});
  steps.say(FIRST_STEP);
  const isStrong = deep || route.strong || (route.web && search !== undefined);
  const reader = createReader({
    question,
    readContext: async (sources, query) => ({ ...contextsOf(data, sources, deep), ...(query && findRows(rowsData(data, query.source, query.showWorkouts), data.clock, query)) }),
    readTargets: canChange ? async (sources) => targetsOf(data, sources, changeModules) : null,
    checkAccess: async () => ({ sources: allowed, changeModules }),
    accountModules: ["projekty", "pieniadze", "nauka", "podroze", "odzywianie"],
    closed: [],
    onRead: (read) => steps.say(readLine(read)),
  });
  const isCommand = isFillAny(question) || readRequest(question, lastCard.length > 0, today).isHeld;
  const lean = route.strong || route.web || deep ? { isCommand } : null;
  const queries = search && route.web ? allowedQueries(route.queries, "") : [];
  const endSearch = queries.map((query) => steps.say(searchLine(query), undefined, true));
  const [{ header }, { pages, usd: searchUsd }] = await Promise.all([reader.open(route.sources, lean === null || isCommand), searchAll(queries, search)]);
  endSearch.forEach((end) => end());
  const weightKg = allowed.includes("food") && needsWeight(question, route.sources) ? (data.food?.weightKg ?? null) : null;
  const person = [`Dzisiejsza data dla narzędzi: ${today}.`, ...(weightKg === null ? [] : [weightText(weightKg)])].join("\n");
  reader.unavailable.push(...route.unavailable.map((source) => ({ source, isOffered: true })));
  const prompt = buildMessages({
    header,
    lean,
    person,
    contexts: reader.contexts,
    links: reader.links,
    gaps: reader.gaps,
    history,
    question,
    deep,
    unavailable: reader.unavailable,
    changes: changesFor({ sources: route.sources, changeModules, lines: canChange ? (reader.list()?.lines ?? []) : null }),
    pages,
  });
  const facts = () => [...reader.contexts.flatMap((c) => c.facts), ...reader.links, ...reader.gaps];
  const userTexts = history.filter((m) => m.role === "user").map((m) => m.text);
  const isKnown = (text: string) => unverifiedNumbers(text, facts(), [header, question, person, ...userTexts, ...reader.computed, ...changeTexts(reader.list()?.lines ?? [], null)], { pages, counted: reader.computedFromWeb }).length === 0;
  let productUsd = 0;
  const made: Made = { menu: null, goal: null };
  const tools = agentTools({
    made,
    searchProducts: async (names) => {
      if (!search) return null;
      const found = await searchAll(allowedQueries(names.map((name) => `${name} wartości odżywcze 100 g`), ""), search);
      productUsd += found.usd;
      const fresh = found.pages.map((p, i) => ({ ...p, id: `E${pages.length + i + 1}` }));
      pages.push(...fresh);
      return fresh;
    },
    reader,
    steps,
    talk: [...history, { role: "user", text: question }],
    isKnown,
    isKnownWithWeb: (text) => isKnown(`${text} ${pages.map(({ id }) => `[[${id}]]`).join("")}`),
    readFood: async () => (!reader.isClosed("food") && allowed.includes("food") && data.food ? { data: data.food, hasSport: allowed.includes("sport") } : null),
  });
  const newParser = () => createAnswerParser(reader.contexts, reader.links, reader.gaps, pages);
  let parser = newParser();
  let stepText = "";
  let hasEarlyText = false;
  let raw = "";
  let operations: unknown[] | null = null;
  let usage: ModelUsage = { model: "", inputTokens: null, outputTokens: null };
  let modelSteps = 1;
  let error: string | null = null;
  let cost: Cost = { usd: 0, cached: 0, written: 0 };
  const think = thinking(steps, reader);
  think(pages.length);
  try {
    for await (const part of streamAnswer({ ...prompt, deep, strong: isStrong, canChange, tools, onUsage: (_, paid) => (cost = paid), extraUsd: () => searchUsd + productUsd, maxSteps: MAX_EVAL_STEPS })) {
      if (part.type === "text") {
        firstWord ??= now();
        steps.pause();
        raw += part.text;
        stepText += part.text;
        parser.push(part.text);
      } else if (part.type === "step") {
        modelSteps++;
        think();
        if (!stepText.trim()) continue;
        hasEarlyText = true;
        firstWord = null;
        raw = stepText = "";
        parser = newParser();
      } else if (part.type === "writing") {
        const line = writingLine(part.tool, part.input);
        if (line) (part.input ? steps.change : steps.say)(line);
      } else if (part.type === "change") operations = part.operations;
      else if (part.type === "finish") {
        usage = { model: part.model, inputTokens: part.inputTokens, outputTokens: part.outputTokens };
        if (!["stop", "tool-calls"].includes(part.reason)) error = `finish ${part.reason}`;
      }
    }
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause);
  }
  const own = parser.end();
  if (operations && canChange) operations = await reader.prepareChange(operations);
  const list = reader.list();
  const decision = !error && operations && list ? decide({ ...list, operations, question, lastCard, sources: reader.sources, changeModules, hasUsedWeb: pages.length > 0 }) : null;
  const request = readRequest(question, lastCard.length > 0, today);
  const text = composeAnswer(own.text, decision, request, { canChange, canUndo: /; zrobione\)$/.test(history.at(-1)?.text ?? "") });
  steps.close();
  return { menu: made.menu?.finish() ?? null, isMenuFailed: made.menu !== null && made.menu.finish() === null, goal: made.goal, cost, person, isStrong, searchUsd: searchUsd + productUsd, queries, pages, firstWord, route, reader, header, raw, own, operations, decision, request, text, usage, modelSteps, hasEarlyText, steps: steps.list(), error, seconds: now() };
}
