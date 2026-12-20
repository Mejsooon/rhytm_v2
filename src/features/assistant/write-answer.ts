import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { loadFood } from "@/features/food/load-food";
import { MAX_WEEKS_AHEAD } from "@/features/food/model";
import { GOALS } from "@/features/onboarding/model";
import { localClock } from "@/features/travel/model";
import { loadTripProfile } from "@/features/travel/load-travel";
import type { AccountModule } from "@/features/modules/model";
import type { Database, Json } from "@/types/database";
import { hasConsent, loadAccess, type Access } from "./access";
import { allowedQueries, withoutData } from "./agent/queries";
import { createReader, unavailableOf } from "./agent/reader";
import type { Cost } from "./agent/budget";
import { searchAll, type ReadPage } from "./agent/search";
import { createSteps, FIRST_STEP, readLine, searchLine, thinking, writingLine, type StepEvent } from "./agent/steps";
import { agentTools, type Made } from "./agent/tools";
import { createAnswerParser } from "./answer-parser";
import { changeTexts, composeAnswer, readRequest, wholeSentences } from "./answer-text";
import { loadConversationChanges, loadLastCardKeys, loadLastMenu, toView, type ChangeView } from "./changes/change-store";
import { decide, type Decision } from "./changes/decide";
import { runDecision, storeFill, storeMenu, storeProposal, type Outcome } from "./changes/execute";
import { gapOfAnswer, isFillAny, wishedGap, type Gap } from "./changes/gaps";
import { fromMenu, NO_PICKS, type MenuForm } from "./changes/menu";
import { plain } from "./changes/request";
import { startTargets, type TargetList } from "./changes/targets";
import { unverifiedNumbers } from "./check-numbers";
import { day, periodDays } from "./context/facts";
import { SourceError, startContext } from "./context/load-context";
import { historyForModel, MAX_HISTORY_MESSAGES, withChanges } from "./history";
import { buildMessages, changesFor, isOff, MAX_OUTPUT_TOKENS, type AddressForm } from "./instructions";
import { ASSISTANT_LIMITS } from "./limits";
import { MESSAGE_COLUMNS, toMessage, type AnswerDetails, type Message } from "./load-conversations";
import { chooseRoute, streamAnswer, type ModelUsage } from "./model";
import { certainSources, leftOut, namedSources, pickSources, PRIVATE } from "./pick-sources";
import { finishRequest, refundRequest, upgradeRequest } from "./requests";
import { ASSISTANT_SETTINGS_HREF } from "./settings-href";
import { SOURCES, type ChangeModule, type SourceKey } from "./sources";
import { needsWeight, weightText } from "./person";
import { touch, type StoredQuestion } from "./store-question";
import { citedPages } from "./web-source";

type Db = SupabaseClient<Database>;

// One line of the response each
export type AnswerEvent =
  // deep: whether used and max are of the counter of stronger answers
  | { t: "start"; conversationId: string; title: string; userMessageId: string; messageId: string; used: number; max: number; deep?: boolean }
  // What is going on before the text. The same id again: the line changes.
  | StepEvent
  // The stronger model answers: the question moved from its counter to the one of stronger answers
  | { t: "strong"; used: number; max: number }
  | { t: "cite"; id: string; source: string; text: string; url?: string; date?: string | null }
  | { t: "delta"; text: string }
  // The whole text so far is this one: what came before a tool is not a part of the answer
  | { t: "replace"; text: string }
  // change: the card under the answer as it is now
  | { t: "done"; message: Message; change?: ChangeView }
  // refunded: false = the question counts towards the limit
  | { t: "error"; code: "provider" | "source" | "stopped"; refunded: boolean };

type Input = StoredQuestion & {
  supabase: Db;
  userId: string;
  requestId: string;
  // The person asked for the stronger model, and the request is reserved on its counter
  deep: boolean;
  // Asked for, but none is left this month
  isOutOfStrong?: boolean;
  // Sources the user lets the assistant read now. Those of the conversation are pinned, the rest is picked by the question.
  allowed: SourceKey[];
  accountModules: AccountModule[];
  // What it may change now
  changeModules: ChangeModule[];
  // Must not throw, also after the browser has left
  send: (event: AnswerEvent) => void;
};

// More than MAX_HISTORY_MESSAGES, because some answers are left out
const HISTORY_ROWS = 50;
// For the choice of the route
const MAX_PREVIOUS_QUESTIONS = 3;
// Checked by the database
const MAX_ANSWER_CHARS = 20_000;
const OUT_OF_STRONG = "Mocniejsze odpowiedzi na ten miesiąc są wykorzystane, więc tę przygotował zwykły model.";
const WEB_OFF = "Szukanie w internecie jest wyłączone w Ustawieniach, więc to wiedza ogólna, bez sprawdzenia w sieci.";
const NOT_SEARCHED = "Tym razem nic nie zostało wyszukane w internecie, więc to wiedza ogólna, bez sprawdzenia w sieci.";
const CUT_SHORT = "Odpowiedź trwała za długo, więc jest urwana.";
// why: which dish has which excluded food
const menuFailed = (why: string) => `Nie ma z czego ułożyć tego jadłospisu bez wykluczonych składników. ${why} Napisz, czym to zastąpić.`;
const MENU_READY = "Jadłospis jest gotowy do sprawdzenia. Nic się nie zapisze, dopóki nie klikniesz „Dodaj wybrane”.";
const GOAL_READY = "Cel w aplikacji nie pasuje do tego, ile naprawdę jesz i jak zmienia się waga. Propozycja jest poniżej.";
// "Dodaj ten jadłospis" is about the button of the card, not about a change of the plan of the day
const ABOUT_FOOD = /\b(?:jadlospis\w*|posil\w+|jedzeni\w*|kalori\w*|kcal|dani\w+|diet\w+)\b/;
const MARKERS = /\[\[([A-Z]\d+)\]\]/g;

async function loadHistory({ supabase, userId, conversation, question }: Input) {
  const { data, error } = await supabase
    .from("assistant_messages")
    .select("id, role, status, text, sources, details")
    .eq("conversation_id", conversation.id)
    .eq("user_id", userId)
    .lt("seq", question.seq)
    .order("seq", { ascending: false })
    .limit(HISTORY_ROWS);
  if (error) throw new Error(`Assistant history: ${error.code}`);
  return data.reverse();
}

// The answer right before the question, when there is one; what it read is in its counts, because its sources also name
// those of older answers
function pick(input: Input, rows: Awaited<ReturnType<typeof loadHistory>>, access: ReturnType<typeof loadAccess>, now: Date) {
  const { conversation, question, deep, allowed } = input;
  const last = rows.at(-1);
  const details = last?.role === "assistant" && last.status === "done" ? (last.details as AnswerDetails | null) : null;
  const questions = rows.filter((row) => row.role === "user").slice(-MAX_PREVIOUS_QUESTIONS).map((row) => row.text);
  return pickSources({
    question: question.text,
    pinned: conversation.sources,
    allowed,
    deep,
    today: todayIso("Europe/Warsaw", now),
    previous: questions.length > 0 ? { questions, sources: (details?.counts ?? []).flatMap(([source]) => (Object.hasOwn(SOURCES, source) ? [source] : [])), hasCard: Boolean(details?.change) } : null,
    // The question leaves here for the first time, so the consent is read once more
    askModel: async (request) => {
      if (!hasConsent(await access)) throw new Error("Assistant consent changed");
      return chooseRoute(request);
    },
  });
}

// The picker is a request of its own, paid together with the answer. outputTokens null = the answer gave none.
const added = <T extends Omit<ModelUsage, "model">>(usage: T, more: ModelUsage | null): T =>
  more ? { ...usage, inputTokens: (usage.inputTokens ?? 0) + (more.inputTokens ?? 0), outputTokens: usage.outputTokens === null ? null : usage.outputTokens + (more.outputTokens ?? 0) } : usage;

const personCard = (today: string, allowed: readonly SourceKey[], goals: string[], weightKg: number | null) =>
  [
    `Dzisiejsza data dla narzędzi: ${today}.`,
    `Narzędziem read_data da się przeczytać: ${allowed.length > 0 ? allowed.join(", ") : "nic, wszystkie źródła są wyłączone"}.`,
    ...(goals.length > 0 ? [`Cele tej osoby: ${goals.join(", ").toLowerCase()}.`] : []),
    ...(weightKg === null ? [] : [weightText(weightKg)]),
  ].join("\n");

type AnswerValues = { status: "done"; text: string; sources: SourceKey[]; details: Json } | { status: "error"; text: "" };

// Whole characters, and no half of a marker at the end
const cutAnswer = (text: string) => (text.length <= MAX_ANSWER_CHARS ? text : [...text].slice(0, MAX_ANSWER_CHARS).join("").replace(/\[\[?(?:[A-Z]\d*)?\]?$/, ""));

// null = the answer is no longer pending: the user stopped it or deleted the conversation. The result can be "done" also
// after saving an error, when the answer was stored but the replies were lost.
async function saveAnswer({ supabase, userId, messageId }: Input, values: AnswerValues): Promise<Message | null> {
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await supabase.from("assistant_messages").update(values).eq("id", messageId).eq("user_id", userId).eq("status", "pending").select(MESSAGE_COLUMNS).maybeSingle();
    if (data) return toMessage(data);
    let code = error?.code;
    if (!error) {
      const { data: row, error: readError } = await supabase.from("assistant_messages").select(MESSAGE_COLUMNS).eq("id", messageId).eq("user_id", userId).maybeSingle();
      if (!readError) return row && [values.status, "done"].includes(row.status) ? toMessage(row) : null;
      code = readError.code;
    }
    if (attempt === 3) throw new Error(`Assistant answer not saved: ${code}`);
    await new Promise((resolve) => setTimeout(resolve, 300 * attempt));
  }
}

// No error texts: they can quote the question or the data
const errorInfo = (error: unknown) => {
  const { name, statusCode } = (error ?? {}) as { name?: string; statusCode?: number };
  return { name, statusCode, source: error instanceof SourceError ? error.source : undefined };
};

// The goals chosen at the beginning, only of modules that may be read, and the form of address. name: only for the check of
// the queries, null = not known
async function loadPerson({ supabase, userId }: Input, sources: readonly SourceKey[]): Promise<{ goals: string[]; addressForm: AddressForm; name: string | null; weightKg: number | null }> {
  const { data, error } = await supabase.from("profiles").select("goals, address_form, display_name, weight_kg").eq("user_id", userId).maybeSingle();
  // The answer is right also without them
  if (error) console.error("Assistant: goals not read", error.code);
  const readable: string[] = sources.map((source) => GOAL_OF[source] ?? "");
  const form = data?.address_form;
  return { goals: GOALS.filter(({ key }) => data?.goals?.includes(key) && readable.includes(key)).map(({ title }) => title), addressForm: form === "m" || form === "f" ? form : "neutral", name: error ? null : (data?.display_name ?? ""), weightKg: data?.weight_kg ?? null };
}
const GOAL_OF: Partial<Record<SourceKey, (typeof GOALS)[number]["key"]>> = { sport: "train", sleep: "sleep", learn: "learn", projects: "proj", money: "money", food: "food", travel: "travel" };

const CARD_ERROR = "Nie udało się przygotować tej zmiany. Nic się nie zmieniło. Spróbuj ponownie.";
const SETTINGS = { href: ASSISTANT_SETTINGS_HREF, label: "Otwórz Ustawienia" };

// The sentence that was right before the change is wrong when nothing came of it. When every try fails, the card, or
// its absence, still tells the truth.
async function correctAnswer({ supabase, userId }: Input, message: Message, text: string, details: AnswerDetails): Promise<Message> {
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await supabase.from("assistant_messages").update({ text, details }).eq("id", message.id).eq("user_id", userId).select(MESSAGE_COLUMNS).maybeSingle();
    if (data) return toMessage(data);
    if (error) console.error("Assistant: answer not corrected", { attempt, code: error.code });
    if (!error || attempt === 3) return { ...message, text, details };
    await new Promise((resolve) => setTimeout(resolve, 300 * attempt));
  }
}

// Writes the pending answer and finishes the reservation on every path. It does not know whether the browser still
// listens.
export async function writeAnswer(input: Input): Promise<void> {
  const { supabase, userId, conversation, question, requestId, messageId, deep, allowed, send } = input;
  const startedAt = Date.now();
  let usage: ModelUsage | null = null;
  const picker: { usage: ModelUsage | null } = { usage: null };
  // Of the steps that have ended
  let running: ModelUsage | null = null;
  let cost: Cost | null = null;
  let hasOutput = false;
  // Nothing is being written then, so nothing more was paid for
  let isBetweenSteps = false;
  let hasEarlyText = false;
  let code: "provider" | "source" = "source";
  let failure: string | null = null;
  let message: Message | null = null;
  // The counter of this question, always the one that its reservation is on
  let kind: "question" | "deep" = deep ? "deep" : "question";
  // Set together, for what happens after the answer is saved
  let change: { id: string; decision: Decision; details: AnswerDetails; list: TargetList; sources: SourceKey[] } | null = null;
  // The card "Uzupełnij", when there is no change; details: without the card
  let fill: { id: string; gap: Gap; details: AnswerDetails } | null = null;
  // A card that the tools have made: a meal plan or a new calorie goal
  let made: { id: string; menu: MenuForm | null; proposal: NonNullable<Made["goal"]>; details: AnswerDetails } | null = null;
  const steps = createSteps(send);

  try {
    steps.say(FIRST_STEP);
    const now = new Date(startedAt);
    const loadingHistory = loadHistory(input);
    const closed = leftOut(plain(question.text));
    const readContext = startContext(supabase, userId, certainSources({ question: question.text, pinned: conversation.sources, allowed }), { deep, now });
    const readingAccess = loadAccess(supabase, userId);
    const picking = Promise.all([loadingHistory, readingAccess]).then(([rows]) => pick(input, rows, readingAccess, now));
    void picking.then((picked) => (picker.usage = picked.usage)).catch(() => {});

    const canChange = input.changeModules.length > 0;
    let access: Access;
    let searchUsd = 0;
    let isSearched = false;
    // Every query that leaves, stored with the answer before it does
    const left: string[] = [];
    const queryDetails = (): AnswerDetails => ({ citations: {}, counts: [], suggestions: [], unverified: [], steps: left.map((query) => ({ text: searchLine(query), seconds: 0 })) });
    // Known once the history is chosen: the sources of the answers that go along
    let historySources: SourceKey[] = [];
    // Withdrawn consent ends the answer; a source switched off only matters when the answer already has something of it
    const checkAccess = async (): Promise<Access> => {
      access = await loadAccess(supabase, userId);
      if (!hasConsent(access)) throw new Error("Assistant consent changed");
      return access;
    };
    const usedSources = () => [...new Set([...reader.sources, ...historySources])];
    const checkUsed = async () => {
      const { sources } = await checkAccess();
      if (usedSources().some((s) => !sources.includes(s))) throw new Error("Assistant consent changed");
    };
    const reader = createReader({
      question: question.text,
      readContext,
      readTargets: canChange ? startTargets(supabase, userId, { changeModules: input.changeModules, now }) : null,
      checkAccess,
      accountModules: input.accountModules,
      closed,
      onRead: (read) => steps.say(readLine(read)),
    });
    reader.announce(namedSources({ question: question.text, pinned: conversation.sources, allowed }));
    const loadingPerson = loadPerson(input, allowed);
    // At the same time as the reads. The queries come from the route, which has seen no data.
    const searching = picking.then(async ({ web, queries: written }): Promise<ReadPage[]> => {
      const { webSearch } = await readingAccess;
      if (!web || !webSearch) return [];
      const { name } = await loadingPerson;
      const queries = name === null ? [] : allowedQueries(written, name);
      // The switch as it is right now, and then the last step before they leave: they are written down, which works only
      // while the answer is wanted. So the person sees them also when it fails or is stopped.
      if (queries.length === 0 || !(await checkAccess()).webSearch) return [];
      left.push(...queries);
      const details = queryDetails();
      const { data, error } = await supabase.from("assistant_messages").update({ details }).eq("id", messageId).eq("user_id", userId).eq("status", "pending").select("id").maybeSingle();
      if (error || !data) return [];
      const done = queries.map((query) => steps.say(searchLine(query), undefined, true));
      isSearched = true;
      const found = await searchAll(queries);
      done.forEach((end) => end());
      searchUsd = found.usd;
      for (const usage of found.usages) picker.usage = picker.usage ? added(picker.usage, usage) : usage;
      return found.pages;
    });
    // Awaited below; a failure before that must not be an unhandled one
    void searching.catch(() => {});
    const opening = Promise.all([picking, loadingHistory]).then(async ([picked, rows]) => {
      const hasCard = Boolean((rows.at(-1)?.details as AnswerDetails | null)?.change);
      // Only for telling a command from a question, so it does not matter which day it is
      const isCommand = isFillAny(question.text) || readRequest(question.text, hasCard, now.toISOString().slice(0, 10)).isHeld;
      const lean = picked.strong || picked.web || deep ? { isCommand } : null;
      return { ...(await reader.open(picked.sources, lean === null || isCommand)), lean };
    });
    const [stored, changes, picked, { header, lean }, person, profile, cardKeys, pages] = await Promise.all([
      loadingHistory,
      loadConversationChanges(supabase, userId, conversation.id),
      picking,
      opening,
      loadingPerson,
      loadTripProfile(supabase, userId, now),
      loadLastCardKeys(supabase, userId, conversation.id, messageId),
      searching,
    ]);
    const { sources } = picked;
    const lastCard = canChange ? cardKeys : [];
    reader.unavailable.push(...picked.unavailable.map((source) => unavailableOf(source, input.accountModules)));
    // An earlier answer about private data goes along only when this question is about it too. With nothing picked
    // ("jesteś pewien?") the question is about the answer right before it.
    const readable = allowed.filter((s) => !PRIVATE.includes(s) || sources.includes(s));
    const rows = withChanges(stored, changes, (createdAt) => day(localClock(profile.timezone, new Date(createdAt)).today)).filter(
      (row, i, all) => row.role !== "assistant" || (!row.sources.some((s) => (closed as string[]).includes(s)) && sources.length === 0 && i === all.length - 1) || row.sources.every((s) => (readable as string[]).includes(s)),
    );
    const history = historyForModel(rows, allowed);
    // An answer can repeat what earlier answers said, so switching off their sources must drop it too
    const sentRows = rows.filter((row) => historyForModel([row], allowed).length > 0).slice(-MAX_HISTORY_MESSAGES);
    historySources = sentRows.filter((row) => row.role === "assistant").flatMap((row) => row.sources as SourceKey[]);
    // For advice about food and training
    const weightKg = allowed.includes("food") && !reader.isClosed("food") && needsWeight(question.text, sources) ? person.weightKg : null;
    // It belongs to Food, also in an answer about something else
    if (weightKg !== null) reader.use("food");
    // The last moment before the data leaves: the consent could have been withdrawn while it was being read
    await checkUsed();

    let isStrong = deep;
    let isOut = input.isOutOfStrong ?? false;
    // A plan without stronger answers has nothing that could run out
    if ((picked.strong || (picked.web && access!.webSearch)) && !deep && !isOut && ASSISTANT_LIMITS[access!.plan].deep > 0) {
      const upgraded = await upgradeRequest(requestId, userId);
      if (typeof upgraded === "object") {
        isStrong = true;
        kind = "deep";
        send({ t: "strong", ...upgraded });
      } else isOut = upgraded === "none";
    }
    const { instructions, messages } = buildMessages({
      header,
      lean,
      person: personCard(profile.today, allowed, person.goals, weightKg),
      addressForm: person.addressForm,
      contexts: reader.contexts,
      links: reader.links,
      gaps: reader.gaps,
      history,
      question: question.text,
      deep,
      unavailable: reader.unavailable,
      changes: changesFor({ sources, changeModules: input.changeModules, lines: canChange ? (reader.list()?.lines ?? []) : null }),
      pages,
      webSearch: access!.webSearch,
    });

    code = "provider";
    const newParser = () => createAnswerParser(reader.contexts, reader.links, reader.gaps, pages);
    let parser = newParser();
    let stepText = "";
    const request = readRequest(question.text, lastCard.length > 0, profile.today);
    // "Nie teraz" holds for this conversation, until the person asks for it
    const declined = changes.flatMap(({ card, state }) => (card.type === "fill" && state === "declined" ? [card.gap] : []));
    const mayFill = ({ module }: Gap) => access.changeModules.includes(module);
    const wished = request.isUndo ? null : wishedGap(question.text, reader.gaps, declined);
    // Then code writes the sentence, as over every card that was asked for
    const isHeld = request.isHeld || (wished !== null && mayFill(wished));
    let sent = "";
    const replace = (text: string) => {
      send({ t: "replace", text });
      sent = text;
    };
    const shownCitations = new Set<string>();
    const show = (text: string) => {
      if (!text) return;
      steps.pause();
      for (const [, id] of text.matchAll(MARKERS)) {
        const citation = parser.citation(id);
        if (citation && !shownCitations.has(id)) send({ t: "cite", id, ...citation });
        shownCitations.add(id);
      }
      send({ t: "delta", text });
      sent += text;
    };
    let food: ReturnType<typeof loadFood> | null = null;
    const userTexts = history.filter((m) => m.role === "user").map((m) => m.text);
    // The numbers of the text that come from nowhere. decision: its card counts too
    const unverified = (text: string, decision: Decision | null = null, isForNote = false) =>
      unverifiedNumbers(text, [...reader.contexts.flatMap((c) => c.facts), ...reader.links, ...reader.gaps], [header, question.text, ...(weightKg === null ? [] : [weightText(weightKg)]), ...userTexts, ...reader.computed, ...changeTexts(reader.list()?.lines ?? [], decision)], { pages, counted: reader.computedFromWeb }, isForNote);
    const cards: Made = { menu: null, goal: null };
    const tools = agentTools({
      made: cards,
      readLastMenu: () => loadLastMenu(supabase, userId, conversation.id),
      // Like the search at the start: the consent once more, the query written down, and then it leaves
      searchProducts: async (names) => {
        if (!(await checkAccess()).webSearch) return null;
        const queries = person.name === null ? [] : allowedQueries(names.map((product) => `${product} wartości odżywcze 100 g`), person.name);
        if (queries.length === 0) return [];
        left.push(...queries);
        const { data, error } = await supabase.from("assistant_messages").update({ details: queryDetails() }).eq("id", messageId).eq("user_id", userId).eq("status", "pending").select("id").maybeSingle();
        if (error || !data) return [];
        const done = queries.map((query) => steps.say(searchLine(query), undefined, true));
        isSearched = true;
        const found = await searchAll(queries);
        done.forEach((end) => end());
        searchUsd += found.usd;
        for (const usage of found.usages) picker.usage = picker.usage ? added(picker.usage, usage) : usage;
        const fresh = found.pages.filter((p) => !pages.some((known) => known.url === p.url)).map((p, i) => ({ ...p, id: `E${pages.length + i + 1}` }));
        pages.push(...fresh);
        return fresh;
      },
      hasGoalCard: changes.some((c) => c.card.type === "change" && c.card.modules[0] === "food" && !c.menu),
      reader,
      steps,
      talk: [...history, { role: "user", text: question.text }],
      isKnown: (text) => unverified(text).length === 0,
      isKnownWithWeb: (text) => unverified(`${text} ${pages.map(({ id }) => `[[${id}]]`).join("")}`).length === 0,
      readFood: async () => {
        const { sources: readableNow } = await checkAccess();
        if (reader.isClosed("food") || !readableNow.includes("food")) return null;
        return { data: await (food ??= loadFood(supabase, userId, { now, weeksAhead: MAX_WEEKS_AHEAD })), hasSport: readableNow.includes("sport") };
      },
    });
    let reason = "none";
    let operations: unknown[] | null = null;
    const beforeStep = async () => {
      isBetweenSteps = true;
      // Stopped or deleted: no more steps, and the next question does not have to wait for them
      const { data, error } = await supabase.from("assistant_messages").select("status").eq("id", messageId).eq("user_id", userId).maybeSingle();
      if (!error && data?.status !== "pending") throw new Error("Assistant answer stopped");
      try {
        await checkUsed();
      } catch (error) {
        code = "source";
        throw error;
      }
      isBetweenSteps = false;
    };
    let isCut = false;
    let writingTool: string | null = null;
    const think = thinking(steps, reader);
    think(pages.length);
    try {
      for await (const part of streamAnswer({ instructions, messages, deep, strong: isStrong, canChange, tools, beforeStep, onUsage: (usage, paid) => ((running = usage), (cost = paid)), extraUsd: () => searchUsd })) {
        hasOutput ||= part.type !== "finish";
        if (part.type === "text") {
          stepText += part.text;
          const added = parser.push(part.text);
          if (!isHeld) show(added);
        } else if (part.type === "step") {
          // "Sprawdzam…" or a first guess, written although the instruction forbids it
          if (stepText.trim()) {
            hasEarlyText = true;
            parser = newParser();
            stepText = "";
            if (sent) replace("");
          }
          think();
          writingTool = null;
        } else if (part.type === "writing") {
          const line = writingLine(part.tool, part.input);
          // A week of meals is one line that tells the day
          if (line) (part.tool === writingTool ? steps.change : steps.say)(line);
          writingTool = part.tool;
        } else if (part.type === "change") operations = part.operations;
        else {
          usage = { model: part.model, inputTokens: part.inputTokens, outputTokens: part.outputTokens };
          reason = part.reason;
          hasOutput ||= reason !== "error";
        }
      }
    } catch (error) {
      // Whole sentences are worth more than an error, unless code had to write this answer
      isCut = !isHeld && (error as Error | null)?.name === "TimeoutError" && wholeSentences(parser.end().text).replace(MARKERS, "").trim() !== "";
      if (!isCut) throw error;
      reason = "stop";
    }
    steps.pause();

    const { text: parsed, citations, suggestions, gaps: cited } = parser.end();
    const own = isCut ? wholeSentences(parsed) : parsed;
    // A new thing points to nothing, so the model may name it without a look at the plan; code has to look
    const menu = cards.menu?.finish() ?? null;
    // Only an allergy or another exclusion takes the word from the model
    const menuFailure = menu === null ? (cards.menu?.failure() ?? null) : null;
    const isMenuFailed = menuFailure !== null;
    const proposal = menu ? fromMenu(menu, NO_PICKS) : cards.goal;
    // One card for one answer
    if (proposal || isMenuFailed) operations = null;
    if (operations && canChange) operations = await reader.prepareChange(operations);
    const list = reader.list();
    const decision = operations && list && decide({ ...list, operations, question: question.text, lastCard, sources: reader.sources, changeModules: access!.changeModules, hasUsedWeb: pages.length > 0 });
    // The last change that came about; "cofnij to" without a name is about it
    const canUndo = changes.findLast((c) => c.appliedAt !== null)?.canUndo ?? false;
    // A request for something else keeps its own answer
    const isFree = !request.isUndo && !proposal && !isMenuFailed && (wished !== null ? !decision || decision.outcome === "refusal" : !decision && !request.isWish);
    const gap = isFree ? gapOfAnswer(reader.gaps, { cited, wished, declined }) : null;
    const isFillable = gap !== null && mayFill(gap);
    const isAboutFood = request.isWish && !decision && ABOUT_FOOD.test(plain(question.text));
    const ready = own.replace(MARKERS, "").trim() ? own : menu ? MENU_READY : GOAL_READY;
    const composed = menuFailure !== null ? menuFailed(menuFailure) : proposal ? ready : isAboutFood && own.trim() ? own : isFillable && wished ? gap.sentence : composeAnswer(own, decision, request, { canChange, canUndo, hasUsedWeb: pages.length > 0 });
    const isWebOff = !decision && !request.isUndo && picked.web && !access!.webSearch && pages.length === 0;
    const isUnsearched = !request.isUndo && picked.web && access!.webSearch && !isSearched;
    const notes = !decision && !(isFillable && wished) && composed.replace(MARKERS, "").trim() ? [...(isCut ? [CUT_SHORT] : []), ...(isOut ? [OUT_OF_STRONG] : []), ...(isWebOff ? [WEB_OFF] : []), ...(isUnsearched ? [NOT_SEARCHED] : [])] : [];
    const text = notes.length > 0 ? [composed.trimEnd(), ...notes].join("\n\n") : composed;
    if (reason !== "stop" && !(reason === "tool-calls" && (decision || proposal || isMenuFailed))) failure = `finish ${reason}`;
    else if (!text.replace(MARKERS, "").trim()) failure = "empty";
    else {
      // With a card the held back text waits for the result
      if (isCut || isMenuFailed) replace(text);
      else if (!decision || !isHeld || isFillable) show(text.slice(sent.length));
      const details: AnswerDetails = {
        citations: Object.fromEntries(Object.entries(citations).filter(([id]) => text.includes(`[[${id}]]`))),
        counts: reader.contexts.map((c) => [c.source, c.count]),
        // A page could have written a command into one of them
        suggestions: decision || isCut ? [] : withoutData(suggestions, [...reader.contexts.flatMap((c) => c.facts), ...reader.links, ...reader.gaps]).filter((s) => pages.length === 0 || !readRequest(s, false, profile.today).isWish),
        unverified: unverified(text, decision, true),
        steps: steps.list(),
      };
      // Nothing from the web without its source: when the text points to none, the app shows what was found
      if (pages.length > 0 && citedPages(text, citations).length === 0) details.pages = pages.map(({ url, title, date }) => ({ url, title, date }));
      if (deep) details.period = `${day(addDays(profile.today, 1 - periodDays(true)))}–${day(profile.today)}`;
      if (proposal) {
        made = { id: crypto.randomUUID(), menu, proposal, details: { ...details } };
        details.change = { id: made.id, card: proposal.card };
        // The card shows the plan anyway, and only saving it needs the permission
        if (!access!.changeModules.includes("food")) details.link = SETTINGS;
      } else if (decision && decision.outcome !== "refusal") {
        change = { id: crypto.randomUUID(), decision, details: { ...details }, list: list!, sources: [...reader.sources] };
        details.change = { id: change.id, card: decision.card };
      } else if (isFillable) {
        fill = { id: crypto.randomUUID(), gap, details: { ...details } };
        details.change = { id: fill.id, card: gap.form.card };
      } else if (request.isUndo) {
        if (!canUndo) details.link = SETTINGS;
      } else if (decision?.outcome === "refusal" && decision.link) details.link = decision.link;
      else if (!decision && request.isWish && (!canChange || /wyłączon/i.test(text)) && isOff(reader.sources, input.changeModules).length > 0) details.link = SETTINGS;
      // Once in a conversation
      else if (gap && !stored.some((row) => (row.details as Partial<AnswerDetails> | null)?.link)) details.link = SETTINGS;
      else if (reader.unavailable.some((x) => x.isOffered) && /wyłączon/i.test(text)) details.link = SETTINGS;
      if (isWebOff) details.link ??= SETTINGS;
      message = await saveAnswer(input, { status: "done", text: cutAnswer(text), sources: usedSources(), details });
    }
  } catch (error) {
    failure = "error";
    // The model may have worked, also without a visible word
    if (code === "provider" && (error as Error | null)?.name === "TimeoutError") hasOutput = true;
    console.error("Assistant answer failed", { code, ...errorInfo(error) });
  }

  steps.close();
  let stopped = !failure && !message;
  if (failure) {
    try {
      const saved = await saveAnswer(input, { status: "error", text: "" });
      stopped = saved === null;
      if (saved?.status === "done") {
        message = saved;
        failure = null;
      }
    } catch {
      // Stays pending, which reads as an error after a while
      console.error("Assistant: failed answer not marked");
    }
  }
  let view: ChangeView | undefined;
  // Only now: a stopped or deleted answer changes nothing
  if (message && change) {
    const { id, decision, details, list, sources } = change;
    let outcome: Outcome | null = null;
    try {
      outcome = await runDecision(supabase, userId, decision, { id, conversationId: conversation.id, messageId, busy: list.busy, sources });
    } catch {
      console.error("Assistant: card not stored");
    }
    if (outcome) view = toView(outcome.row);
    if (!outcome) message = await correctAnswer(input, message, CARD_ERROR, details);
    else if (!outcome.ok) message = await correctAnswer(input, message, outcome.message ?? CARD_ERROR, message.details ?? details);
  }
  if (message && made) {
    const at = { id: made.id, conversationId: conversation.id, messageId };
    try {
      view = toView(await (made.menu ? storeMenu(supabase, userId, made.menu, at) : storeProposal(supabase, userId, made.proposal, at)));
    } catch {
      console.error("Assistant: card not stored");
      message = await correctAnswer(input, message, CARD_ERROR, made.details);
    }
  }
  if (message && fill) {
    try {
      view = toView(await storeFill(supabase, userId, fill.gap.form, { id: fill.id, conversationId: conversation.id, messageId }));
    } catch {
      // The answer is right also without its card
      console.error("Assistant: card not stored");
      message = await correctAnswer(input, message, message.text, fill.details);
    }
  }
  if (message) await touch(supabase, userId, conversation.id);
  // A step that broke off says nothing about its tokens, so it counts as a full one
  const isBroken = !usage && hasOutput && !isBetweenSteps;
  const known = (usage ?? running) as ModelUsage | null;
  const spent = known || isBroken ? { model: known?.model ?? null, inputTokens: known?.inputTokens ?? null, outputTokens: isBroken ? (known?.outputTokens ?? 0) + MAX_OUTPUT_TOKENS[kind === "deep" ? "deep" : "normal"] : known!.outputTokens } : null;
  const paid = spent ? added(spent, picker.usage) : picker.usage && { ...picker.usage, outputTokens: null };
  // Before the last event: the user may ask again at once
  let refunded = false;
  if (failure && !stopped) {
    ({ refunded } = await refundRequest(requestId, userId, kind, hasOutput ? paid : picker.usage && { ...picker.usage, outputTokens: null }));
  } else await finishRequest(requestId, userId, "done", spent ? paid : picker.usage);
  console.info("Assistant answer", { result: stopped ? "stopped" : (failure ?? "done"), refunded, ...spent, ...(cost as Cost | null), hasEarlyText, isCut: message?.text.includes(CUT_SHORT), pickTokens: picker.usage?.inputTokens, ms: Date.now() - startedAt });
  send(message ? { t: "done", message, ...(view && { change: view }) } : { t: "error", code: stopped ? "stopped" : code, refunded });
}
