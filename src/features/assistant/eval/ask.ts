// One question on the invented account, the way writeAnswer asks it, without a database
import { createAnswerParser } from "../answer-parser";
import { changeTexts, composeAnswer, readRequest } from "../answer-text";
import { createReader } from "../agent/reader";
import { findRows, type RowsData } from "../agent/rows";
import type { PrivateNames } from "../agent/query";
import type { Search } from "../agent/search";
import { createSteps, FIRST_STEP, JOIN_STEP, pagesLine, readLine, WRITE_STEP, writingLine } from "../agent/steps";
import { agentTools } from "../agent/tools";
import { decide } from "../changes/decide";
import { unverifiedNumbers } from "../check-numbers";
import { contextsOf, type ContextData } from "../context/load-context";
import type { HistoryMessage } from "../history";
import { buildMessages, changesFor } from "../instructions";
import { chooseRoute, streamAnswer, type ModelUsage } from "../model";
import { pickSources, type PickInput } from "../pick-sources";
import type { ChangeModule, SourceKey } from "../sources";
import { ALL, contextData, targetsOf, type Variant } from "./fixtures";
import { ALL_SOURCES } from "./picks";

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

// As loadPrivateNames, from the invented account
export const namesOf = ({ calendar, projects, habits, learn, food, travel }: ContextData): PrivateNames => ({
  person: [],
  projects: (projects?.projects ?? []).map((p) => p.title),
  plan: [...(calendar?.blocks ?? []).map((b) => b.title), ...(projects?.projects ?? []).flatMap((p) => p.tasks.map((t) => t.title)), ...(habits?.habits ?? []).map((h) => h.name), ...(food?.recipes ?? []).map((r) => r.name)],
  topics: [...(learn?.courses ?? []).map((c) => c.title), ...(travel?.trips ?? []).map((t) => t.trip.title)],
});

const rowsData = (d: ContextData, source: RowsData["source"], showWorkouts: boolean): RowsData => {
  if (source === "calendar") return { source, data: d.calendar!, showWorkouts };
  const data = { sleep: d.habits, habits: d.habits, projects: d.projects, sport: d.sport, learn: d.learn, food: d.food }[source];
  return { source, data } as RowsData;
};

export async function askAgent({ question, deep = false, history = [], previous = null, allowed = ALL_SOURCES, changeModules = ALL, lastCard = [], variant, data = contextData(variant), search }: Ask) {
  const started = performance.now();
  const now = () => (performance.now() - started) / 1000;
  let firstWord: number | null = null;
  const route = await pickSources({ question, pinned: [], allowed, deep, previous, askModel: chooseRoute });
  const { today } = data.clock;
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
  const { header } = await reader.open(route.sources);
  reader.unavailable.push(...route.unavailable.map((source) => ({ source, isOffered: true })));
  const prompt = buildMessages({
    header,
    person: `Dzisiejsza data dla narzędzi: ${today}.`,
    contexts: reader.contexts,
    links: reader.links,
    gaps: reader.gaps,
    history,
    question,
    deep,
    unavailable: reader.unavailable,
    changes: changesFor({ sources: route.sources, changeModules, lines: canChange ? (reader.list()?.lines ?? []) : null }),
    web: search && (isStrong || route.web) ? "on" : "none",
  });
  const facts = () => [...reader.contexts.flatMap((c) => c.facts), ...reader.links, ...reader.gaps];
  const userTexts = history.filter((m) => m.role === "user").map((m) => m.text);
  const isKnown = (text: string) => unverifiedNumbers(text, facts(), [header, question, ...userTexts, ...reader.computed, ...changeTexts(reader.list()?.lines ?? [], null)], { pages: reader.pages, counted: reader.computedFromWeb }).length === 0;
  let searchUsd = 0;
  let newPages = 0;
  const tools = agentTools({
    reader,
    steps,
    talk: [...history, { role: "user", text: question }],
    isKnown,
    isKnownWithWeb: (text) => isKnown(`${text} ${reader.pages.map(({ id }) => `[[${id}]]`).join("")}`),
    web: search && (isStrong || route.web) ? {
      names: async () => namesOf(data),
      isAllowed: async () => true,
      search,
      onFound: ({ pages, usd }) => {
        searchUsd += usd;
        newPages += pages.length;
      },
    } : null,
    readFood: async () => (!reader.isClosed("food") && allowed.includes("food") && data.food ? { data: data.food, hasSport: allowed.includes("sport") } : null),
  });
  const newParser = () => createAnswerParser(reader.contexts, reader.links, reader.gaps, reader.pages);
  let parser = newParser();
  let stepText = "";
  let hasEarlyText = false;
  let raw = "";
  let operations: unknown[] | null = null;
  let usage: ModelUsage = { model: "", inputTokens: null, outputTokens: null };
  let modelSteps = 1;
  let error: string | null = null;
  steps.say(route.sources.length > 0 ? JOIN_STEP : WRITE_STEP, WRITE_STEP);
  try {
    for await (const part of streamAnswer({ ...prompt, deep, strong: isStrong, canChange, tools, extraUsd: () => searchUsd, maxSteps: MAX_EVAL_STEPS })) {
      if (part.type === "text") {
        firstWord ??= now();
        steps.pause();
        raw += part.text;
        stepText += part.text;
        parser.push(part.text);
      } else if (part.type === "step") {
        modelSteps++;
        steps.say(newPages > 0 ? pagesLine(newPages) : JOIN_STEP, WRITE_STEP);
        newPages = 0;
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
  if (operations && canChange) await reader.prepareChange(operations);
  const list = reader.list();
  const decision = !error && operations && list ? decide({ ...list, operations, question, lastCard, sources: reader.sources, changeModules, hasUsedWeb: reader.hasUsedWeb() }) : null;
  const request = readRequest(question, lastCard.length > 0, today);
  const text = composeAnswer(own.text, decision, request, { canChange, canUndo: /; zrobione\)$/.test(history.at(-1)?.text ?? "") });
  steps.close();
  return { isStrong, searchUsd, firstWord, route, reader, header, raw, own, operations, decision, request, text, usage, modelSteps, hasEarlyText, steps: steps.list(), error, seconds: now() };
}
