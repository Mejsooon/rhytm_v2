// How the agent reads one module, in an answer and in a return. What was read is written down in `sources` and `counts`.
import { ROW_SOURCES } from "../agent/rows";
import { readLine } from "../agent/steps";
import { APP_MODULES } from "../app-actions";
import type { Env } from "../app-actions/core";
import type { startContext } from "../context/load-context";
import type { AnswerDetails } from "../load-conversations";
import { weightText } from "../person";
import { SOURCES, type SourceKey } from "../sources";
import type { SimpleDeps } from "./tools";

type Input = {
  env: Env;
  readContext: ReturnType<typeof startContext>;
  // Asked before every read. Throws when nothing may be read any more
  checkAccess: () => Promise<{ sources: SourceKey[] }>;
  weightKg: number | null;
  sources: SourceKey[];
  counts: AnswerDetails["counts"];
  // A line for the person; the result ends it
  say?: (line: string) => () => void;
  // The module is switched off in the settings
  onOff?: () => void;
};

export const sourceReader = ({ env, readContext, checkAccess, weightKg, sources, counts, say, onOff }: Input): SimpleDeps["read"] => async ({ module, ...filter }) => {
  const { sources: allowed } = await checkAccess();
  if (!allowed.includes(module)) {
    onOff?.();
    return null;
  }
  const done = say?.(readLine({ module, ...filter }));
  const listed = await APP_MODULES[SOURCES[module].module].list(env, filter);
  const isSearch = listed.length === 0 && Object.values(filter).some(Boolean) && (ROW_SOURCES as readonly SourceKey[]).includes(module);
  const showWorkouts = allowed.includes("sport");
  const { contexts: [own], rows: found = [], notes = [] } = await readContext([module], isSearch ? { source: module as (typeof ROW_SOURCES)[number], ...filter, showWorkouts } : undefined);
  done?.();
  if (!sources.includes(module)) {
    sources.push(module);
    counts.push([module, own.count]);
  }
  // The rows of the calendar name the workouts too
  if (isSearch && module === "calendar" && showWorkouts && found.length > 0 && !sources.includes("sport")) sources.push("sport");
  if (isSearch) return [...found, ...notes];
  // The single things with their references; the summary only when nothing was asked for in particular
  if (listed.length > 0 && Object.values(filter).some(Boolean)) return listed;
  return [...own.facts.map((f) => f.text), ...(module === "food" && weightKg ? [weightText(weightKg)] : []), ...listed];
};
