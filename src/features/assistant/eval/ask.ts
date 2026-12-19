// One question on the invented account, the way writeAnswer asks it, without a database
import { createAnswerParser } from "../answer-parser";
import { changeTexts, composeAnswer, readRequest } from "../answer-text";
import { createReader } from "../agent/reader";
import { findRows, type RowsData } from "../agent/rows";
import { createSteps, readLine } from "../agent/steps";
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
};

const rowsData = (d: ContextData, source: RowsData["source"], showWorkouts: boolean): RowsData => {
  if (source === "calendar") return { source, data: d.calendar!, showWorkouts };
  const data = { sleep: d.habits, habits: d.habits, projects: d.projects, sport: d.sport, learn: d.learn, food: d.food }[source];
  return { source, data } as RowsData;
};

export async function askAgent({ question, deep = false, history = [], previous = null, allowed = ALL_SOURCES, changeModules = ALL, lastCard = [], variant, data = contextData(variant) }: Ask) {
  const started = performance.now();
  const route = await pickSources({ question, pinned: [], allowed, deep, previous, askModel: chooseRoute });
  const { today } = data.clock;
  const canChange = changeModules.length > 0;
  const steps = createSteps(() => {});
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
  });
  const facts = () => [...reader.contexts.flatMap((c) => c.facts), ...reader.links, ...reader.gaps];
  const userTexts = history.filter((m) => m.role === "user").map((m) => m.text);
  const tools = agentTools({
    reader,
    steps,
    talk: [...history, { role: "user", text: question }],
    isKnown: (text) => unverifiedNumbers(text, facts(), [header, question, ...userTexts, ...reader.computed, ...changeTexts(reader.list()?.lines ?? [], null)]).length === 0,
    readFood: async () => (allowed.includes("food") && data.food ? { data: data.food, hasSport: allowed.includes("sport") } : null),
  });
  const newParser = () => createAnswerParser(reader.contexts, reader.links, reader.gaps);
  let parser = newParser();
  let stepText = "";
  let hasEarlyText = false;
  let raw = "";
  let operations: unknown[] | null = null;
  let usage: ModelUsage = { model: "", inputTokens: null, outputTokens: null };
  let modelSteps = 1;
  let error: string | null = null;
  try {
    for await (const part of streamAnswer({ ...prompt, deep, strong: deep || route.strong, canChange, tools, maxSteps: MAX_EVAL_STEPS })) {
      if (part.type === "text") {
        raw += part.text;
        stepText += part.text;
        parser.push(part.text);
      } else if (part.type === "step") {
        modelSteps++;
        if (!stepText.trim()) continue;
        hasEarlyText = true;
        raw = stepText = "";
        parser = newParser();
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
  const decision = !error && operations && list ? decide({ ...list, operations, question, lastCard, sources: reader.sources, changeModules }) : null;
  const request = readRequest(question, lastCard.length > 0, today);
  const text = composeAnswer(own.text, decision, request, { canChange, canUndo: /; zrobione\)$/.test(history.at(-1)?.text ?? "") });
  steps.close();
  return { route, reader, header, raw, own, operations, decision, request, text, usage, modelSteps, hasEarlyText, steps: steps.list(), error, seconds: (performance.now() - started) / 1000 };
}
