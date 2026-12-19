// One question on the invented account, the way writeAnswer asks it, without a database
import { createAnswerParser } from "../answer-parser";
import { composeAnswer, readRequest } from "../answer-text";
import { createReader } from "../agent/reader";
import { findRows, type RowsData } from "../agent/rows";
import { createSteps, readLine } from "../agent/steps";
import { agentTools } from "../agent/tools";
import { decide } from "../changes/decide";
import { contextsOf, type ContextData } from "../context/load-context";
import type { HistoryMessage } from "../history";
import { buildMessages, changesFor } from "../instructions";
import { chooseRoute, streamAnswer, type ModelUsage } from "../model";
import { pickSources, type PickInput } from "../pick-sources";
import type { ChangeModule, SourceKey } from "../sources";
import { ALL, contextData, targetsOf, type Variant } from "./fixtures";
import { ALL_SOURCES } from "./picks";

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
  const canChange = !deep && changeModules.length > 0;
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
    changes: changesFor({ sources: route.sources, changeModules, deep, lines: canChange ? (reader.list()?.lines ?? []) : null }),
  });
  const tools = agentTools({ reader, steps, talk: [...history.map((m) => m.text), question].join("\n"), readFood: async () => (allowed.includes("food") ? data.food : null) });
  const parser = createAnswerParser(reader.contexts, reader.links, reader.gaps);
  let raw = "";
  let operations: unknown[] | null = null;
  let usage: ModelUsage = { model: "", inputTokens: null, outputTokens: null };
  let modelSteps = 1;
  let error: string | null = null;
  try {
    for await (const part of streamAnswer({ ...prompt, deep, strong: deep || route.strong, canChange, tools })) {
      if (part.type === "text") {
        raw += part.text;
        parser.push(part.text);
      } else if (part.type === "step") {
        modelSteps++;
        parser.push("\n\n");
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
  return { route, reader, header, raw, own, operations, decision, request, text, usage, modelSteps, steps: steps.list(), error, seconds: (performance.now() - started) / 1000 };
}
