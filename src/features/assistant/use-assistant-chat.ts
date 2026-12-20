import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";

import { deleteConversation, openConversation, rateAnswer, setConversationSources, stopAnswer } from "./actions";
import { spoken } from "./changes/card-texts";
import type { ChangeView } from "./changes/change-store";
import type { Plan } from "@/features/plan/limits";
import { MAX_QUESTION_CHARS } from "./instructions";
import { ABANDONED_AFTER_MS, ASSISTANT_LIMITS } from "./limits";
import type { AnswerDetails, AssistantUsage, Conversation, ConversationSummary, Message } from "./load-conversations";
import { plainAnswer } from "./plain-answer";
import type { SourceKey } from "./sources";
import { titleOf } from "./store-question";
import { addStep, endSteps, isSearch, type LiveStep } from "./step-lines";
import type { AnswerEvent } from "./write-answer";

// failure: known only to the tab that asked; after a reload an error has no details. steps: of the answer that is being
// made, also only in that tab; the finished one has them in its details.
export type ChatMessage = Message & { failure?: { code: "provider" | "source" | "credit"; refunded: boolean }; steps?: LiveStep[] };
export type ChatConversation = { title: string; sources: SourceKey[]; messages: ChatMessage[]; changes: ChangeView[] };
// editing: the question that this text will replace; deep: the stronger model, only for the next question
export type Draft = { text: string; editing: string | null; deep: boolean };
// null ids: the server has not confirmed the question yet
export type RunningAnswer = { conversationId: string | null; messageId: string | null; deep: boolean };

type State = {
  openId: string | null;
  // Also a new conversation before the server gives it an id, under NEW
  conversations: Record<string, ChatConversation & { loadedAt: number }>;
  failedLoads: Record<string, true>;
  entries: ConversationSummary[];
  usage: AssistantUsage;
  plan: Plan;
  running: RunningAnswer | null;
  drafts: Record<string, Draft>;
  newSources: SourceKey[];
  // For screen readers, gone after a moment
  announcement: string;
};
// outdated: this window shows another question than the one that is being answered
// kind: the counter that the question takes from
type Run = { key: string; messageId: string | null; deep: boolean; kind: "question" | "deep"; stopRequested: boolean; stopped: boolean; ended: boolean; outdated: boolean };
// from: what a refusal gives back to the field. messages: everything above the new answer. After the question only answers that failed or were stopped can stay, with what they asked on the web
type Question = { from: "field" | "suggestion" | "again" | "retry"; deep: boolean; body: object; messages: ChatMessage[] };
type Loaded = { conversation: Conversation; usage: AssistantUsage };
// serverNow: the clock of this computer may be wrong
type LoadedList = { conversations: ConversationSummary[]; serverNow: number };

const NEW = "new";
const HOME = "/rozmowy";
const POLL_MS = 3000;
// A conversation opened again sooner than this is not read once more
const FRESH_MS = 5000;
// The server tells its time in whole seconds, and the reply takes a moment
const CLOCK_MARGIN_MS = 3000;
const ANNOUNCE_MS = 2500;
const NO_DRAFT: Draft = { text: "", editing: null, deep: false };
const NO_DETAILS: AnswerDetails = { citations: {}, counts: [], suggestions: [], unverified: [] };

// What an answer without an end still shows: the queries that left, as the server stores them
function askedOnWeb({ steps = [] }: ChatMessage): AnswerDetails | null {
  const queries = steps.filter(({ text }) => isSearch(text)).map(({ text }) => ({ text, seconds: 0 }));
  return queries.length > 0 ? { ...NO_DETAILS, steps: queries } : null;
}
const isKept = (m: ChatMessage) => m.role === "user" || m.status === "done" || Boolean(m.details?.steps);

const OFFLINE = "Brak połączenia. Sprawdź internet i spróbuj ponownie.";
const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const DELETE_ERROR = "Nie udało się usunąć. Spróbuj ponownie.";
const MISSING = "Tej rozmowy już nie ma.";
const DEEP_LIMIT = "Mocniejsze odpowiedzi na ten miesiąc są wykorzystane.";
const REFUSED: Record<string, string> = {
  busy: "Poprzednia odpowiedź jeszcze się kończy. Spróbuj za chwilę.",
  limit: "Limit pytań na ten miesiąc jest wykorzystany.",
  cost: "Limit zużycia asystenta na ten miesiąc jest wykorzystany.",
  consent: "Najpierw wybierz, co asystent może czytać.",
  deep: "Mocniejszy model jest w planach Pro i Ultra.",
  stale: "Ta rozmowa zmieniła się w innym oknie. Sprawdź i wyślij jeszcze raz.",
  changed: "Ta wiadomość ma już kartę zmiany, więc nie da się jej powtórzyć. Napisz nową.",
  missing: MISSING,
  session: "Sesja wygasła. Zaloguj się ponownie.",
  server: "Nie udało się wysłać wiadomości. Spróbuj ponownie.",
};

// null = the answer has no problem
export function answerProblem({ status, failure }: ChatMessage): string | null {
  if (status === "stopped") return "Odpowiedź zatrzymana.";
  if (status !== "error") return null;
  if (!failure) return "Nie udało się dokończyć odpowiedzi. Twoja wiadomość została.";
  const what = failure.code === "credit" ? "Asystent ma przerwę: skończyły się środki na ten miesiąc." : failure.code === "provider" ? "Nie udało się połączyć z modelem." : "Nie udało się wczytać danych.";
  return `${what} Twoja wiadomość została${failure.refunded ? ", a pytanie nie odjęło się od limitu." : ". Pytanie policzyło się do limitu."}`;
}

const idFromPath = (path: string) => /^\/rozmowy\/([^/]+)$/.exec(path)?.[1] ?? null;

// The complete lines of every chunk. Throws when the connection breaks or a line is not JSON.
async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<AnswerEvent[]> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    const lines = (rest + decoder.decode(value, { stream: true })).split("\n");
    rest = lines.pop()!;
    yield lines.filter(Boolean).map((line) => JSON.parse(line) as AnswerEvent);
  }
}

// "missing" = no such conversation, null = it could not be read now
async function fetchConversation(id: string): Promise<Loaded | "missing" | null> {
  try {
    const response = await fetch(`/api/rozmowy/${id}`);
    if (response.status === 404) return "missing";
    return response.ok ? ((await response.json()) as Loaded) : null;
  } catch {
    return null;
  }
}

async function fetchList(): Promise<LoadedList | null> {
  try {
    const response = await fetch("/api/rozmowy");
    if (!response.ok) return null;
    const { conversations } = (await response.json()) as Pick<LoadedList, "conversations">;
    return { conversations, serverNow: Date.parse(response.headers.get("date") ?? "") || Date.now() };
  } catch {
    return null;
  }
}

// Outside React, because an answer outlives the conversation on screen, and the screen itself when <Activity> hides it
function createChat(initial: Pick<State, "openId" | "entries" | "usage" | "plan">, refresh: () => void) {
  let state: State = { ...initial, conversations: {}, failedLoads: {}, running: null, drafts: {}, newSources: [], announcement: "" };
  const listeners = new Set<() => void>();
  const loading = new Map<string, Promise<void>>();
  // Conversations whose sources on the screen the server may not have: what it sends must not replace them
  const unsavedSources = new Map<string, number>();
  let sourceChanges = 0;
  let allowedSources: SourceKey[] | undefined;
  let visible = false;
  let syncedEntries = initial.entries;
  let run: Run | null = null;
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  let sayTimer: ReturnType<typeof setTimeout> | undefined;
  let localIds = 0;

  function set(change: Partial<State>) {
    state = { ...state, ...change };
    listeners.forEach((listener) => listener());
  }
  const without = <T,>(record: Record<string, T>, key: string) => Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));
  const viewKey = () => state.openId ?? NEW;
  const draftOf = (key: string) => state.drafts[key] ?? NO_DRAFT;
  const setDraft = (key: string, draft: Draft) => set({ drafts: { ...state.drafts, [key]: draft } });
  const canGoDeep = () => state.usage.deep < ASSISTANT_LIMITS[state.plan].deep;
  const isOnScreen = (id: string) => visible && state.openId === id;
  const isRunning = (messageId: string | null) => state.running !== null && state.running.messageId === messageId;

  const local = (role: Message["role"], text: string, deep: boolean): ChatMessage => ({
    id: `local-${++localIds}`, role, status: role === "user" ? "done" : "pending", text, deep, sources: [], details: null, rating: null, createdAt: new Date().toISOString(),
  });

  function patchMessage(key: string, id: string, change: (message: ChatMessage) => ChatMessage) {
    const conversation = state.conversations[key];
    if (!conversation) return;
    set({ conversations: { ...state.conversations, [key]: { ...conversation, messages: conversation.messages.map((m) => (m.id === id ? change(m) : m)) } } });
  }
  // The known cards of one conversation, and new ones at the end
  function mergeChanges(id: string, changes: ChangeView[]) {
    const conversation = state.conversations[id];
    if (!conversation) return;
    const fresh = new Map(changes.map((c) => [c.id, c]));
    const known = conversation.changes.map((c) => fresh.get(c.id) ?? c);
    set({ conversations: { ...state.conversations, [id]: { ...conversation, changes: [...known, ...changes.filter((c) => !conversation.changes.some((k) => k.id === c.id))] } } });
  }
  function say(announcement: string) {
    clearTimeout(sayTimer);
    set({ announcement });
    // Empty again, so that the same words are read the next time too
    sayTimer = setTimeout(() => set({ announcement: "" }), ANNOUNCE_MS);
  }
  function toTop(entry: ConversationSummary) {
    set({ entries: [entry, ...state.entries.filter((e) => e.id !== entry.id)] });
  }
  function markOpened(id: string) {
    set({ entries: state.entries.map((e) => (e.id === id ? { ...e, isNew: false } : e)) });
    void openConversation(id).catch(() => null);
  }

  // A finished answer, from the stream or found while polling
  function answered(id: string, message: ChatMessage, change?: ChangeView) {
    const conversation = state.conversations[id];
    if (!conversation) return;
    const { title, sources } = conversation;
    toTop({ id, title, sources, lastMessageAt: new Date().toISOString(), preview: plainAnswer(message.text), isNew: !isOnScreen(id) });
    if (isOnScreen(id)) markOpened(id);
    say(`Asystent odpowiedział: ${[plainAnswer(message.text), change && spoken(change)].filter(Boolean).join(" ")}`);
  }

  function forget(id: string) {
    // Not from the list but from a typed address: there the page itself answers with a 404
    if (!state.conversations[id] && !state.entries.some((e) => e.id === id)) return set({ failedLoads: { ...state.failedLoads, [id]: true } });
    set({ entries: state.entries.filter((e) => e.id !== id), conversations: without(state.conversations, id) });
    toast.error(MISSING);
    const { text } = draftOf(id);
    const isOpen = state.openId === id;
    const moves = text && (isOpen || !draftOf(NEW).text);
    set({ drafts: { ...without(state.drafts, id), ...(moves && { [NEW]: { ...NO_DRAFT, text } }) }, ...(isOpen && { openId: null }) });
    if (!isOpen) return;
    if (visible) window.history.replaceState(null, "", HOME);
  }

  function applySources(id: string, sources: SourceKey[]) {
    if (!state.conversations[id]) return;
    set({
      conversations: { ...state.conversations, [id]: { ...state.conversations[id], sources } },
      entries: state.entries.map((e) => (e.id === id ? { ...e, sources } : e)),
    });
  }

  // False when the server has other sources than the screen showed. Saves of one conversation run in order.
  // Only remembers the change for later: every question carries the sources that are on the screen
  async function saveSources(id: string, sources: SourceKey[]) {
    const change = ++sourceChanges;
    unsavedSources.set(id, change);
    const result = await setConversationSources(id, sources).catch(() => null);
    if (!result?.ok) return void toast.error(result?.message ?? SAVE_ERROR);
    sourceChanges++;
    if (unsavedSources.get(id) === change) unsavedSources.delete(id);
  }

  function showLoaded(id: string, { conversation: { title, sources: loadedSources, messages, changes }, usage }: Loaded, until: number) {
    const sources = (unsavedSources.has(id) && state.conversations[id]?.sources) || loadedSources;
    const known = state.conversations[id]?.changes;
    const failures = new Map(state.conversations[id]?.messages.map((m) => [m.id, m.failure]));
    set({
      usage,
      failedLoads: without(state.failedLoads, id),
      conversations: { ...state.conversations, [id]: { title, sources, loadedAt: Date.now(), changes, messages: messages.map((m) => (failures.get(m.id) ? { ...m, failure: failures.get(m.id) } : m)) } },
    });
    const last = messages.at(-1);
    // A running answer of this tab is the only one, so any other pending answer is an abandoned one
    if (last?.status === "pending" && !run) {
      set({ running: { conversationId: id, messageId: last.id, deep: last.deep } });
      poll(id, last.id, until);
    } else if (state.running?.conversationId === id) {
      set({ running: null });
      if (last?.role === "assistant" && last.status === "done") answered(id, last, changes.findLast((c) => c.messageId === last.id));
    }
    // Carried out or undone elsewhere since: the other screens show the old plan. A card that is new here was open before.
    if (known && changes.some((c) => c.state !== (known.find((k) => k.id === c.id)?.state ?? "open"))) refresh();
  }

  function poll(id: string, messageId: string, until: number) {
    clearTimeout(pollTimer);
    pollTimer = setTimeout(() => {
      if (!isRunning(messageId)) return;
      if (Date.now() < until) return void load(id, until);
      set({ running: null });
      patchMessage(id, messageId, (m) => ({ ...m, status: "error", text: "" }));
    }, POLL_MS);
  }

  function load(id: string, until = Date.now() + ABANDONED_AFTER_MS): Promise<void> {
    const started = loading.get(id) ?? loadNow(id, until).finally(() => loading.delete(id));
    loading.set(id, started);
    return started;
  }

  // A load that has already begun may know nothing of what has just happened
  async function loadAgain(id: string) {
    await loading.get(id);
    await load(id);
  }

  async function loadNow(id: string, until: number) {
    const known = state.conversations[id];
    const changesBefore = sourceChanges;
    const loaded = await fetchConversation(id);
    // Changed in the meantime (a new question, a stop, a rating): what is on screen is newer
    if (state.conversations[id] !== known) {
      if (!run && state.running?.conversationId === id && state.running.messageId) poll(id, state.running.messageId, until);
      return;
    }
    if (loaded === "missing") {
      if (state.running?.conversationId === id) set({ running: null });
      forget(id);
    } else if (loaded) {
      // Read while a change of the sources was being saved: the old ones could have come
      if (known && sourceChanges !== changesBefore) loaded.conversation.sources = known.sources;
      showLoaded(id, loaded, until);
    } else if (!known) set({ failedLoads: { ...state.failedLoads, [id]: true } });
    else if (state.running?.conversationId === id && state.running.messageId) poll(id, state.running.messageId, until);
  }

  // The address and the list both lead here, so it may be called twice for one click
  function show(id: string | null) {
    if (id !== state.openId) set({ openId: id, drafts: without(state.drafts, viewKey()) });
    if (id === null) return;
    if (state.entries.some((e) => e.id === id && e.isNew)) markOpened(id);
    if (run?.key === id) return;
    const known = state.conversations[id];
    if (!known || Date.now() - known.loadedAt > FRESH_MS) void load(id);
  }

  async function stopNow(id: string, messageId: string) {
    if (run?.messageId === messageId) run.stopped = true;
    run = null;
    set({ running: null });
    patchMessage(id, messageId, (m) => ({ ...m, status: "stopped", text: "", details: askedOnWeb(m), steps: undefined }));
    const result = await stopAnswer(messageId).catch(() => null);
    if (result?.ok) return;
    // Finished a moment earlier, or not stopped at all
    void loadAgain(id);
  }

  function onEvent(current: Run, question: Question, event: AnswerEvent) {
    if (event.t === "start") {
      const { conversationId: id, title, userMessageId, messageId } = event;
      const { [current.key]: conversation, ...others } = state.conversations;
      // Deleted while the question was on its way
      if (!conversation) return;
      const asked = conversation.messages.findLastIndex((m) => m.role === "user");
      const messages = conversation.messages.map((m, i, all) => (i === asked ? { ...m, id: userMessageId } : i === all.length - 1 ? { ...m, id: messageId, ...(event.deep === false && { deep: false }) } : m));
      if ((question.from === "again" || question.from === "retry") && conversation.messages[asked].id !== userMessageId) current.outdated = true;
      const drafts = without(state.drafts, current.key);
      const isFirst = current.key === NEW;
      const onScreen = visible && viewKey() === current.key;
      // What was typed since goes along with a conversation that gets its id
      if (!isFirst || onScreen) drafts[id] = draftOf(current.key);
      current.key = id;
      current.messageId = messageId;
      // The ordinary model answers when no stronger answer is left
      if (event.deep === false) current.kind = "question";
      set({
        conversations: { ...others, [id]: { ...conversation, title, messages } },
        running: { conversationId: id, messageId, deep: current.deep },
        usage: { ...state.usage, [current.kind]: event.used },
        drafts,
        ...(isFirst && { newSources: [] }),
        ...(isFirst && onScreen && { openId: id }),
      });
      toTop({ id, title, sources: conversation.sources, lastMessageAt: new Date().toISOString(), preview: `Ty: ${messages.at(-2)!.text}`, isNew: false });
      // Not router.replace: the answer has to survive the new address
      if (isFirst && onScreen) window.history.replaceState(null, "", `${HOME}/${id}`);
      if (current.stopRequested) void stopNow(id, messageId);
      return;
    }
    const { key, messageId } = current;
    if (!messageId) return;
    if ("usd" in event && event.usd) set({ usage: { ...state.usage, spent: state.usage.spent + event.usd } });
    if (event.t === "strong") {
      // The question left one counter for the other
      set({ usage: { ...state.usage, [current.kind]: Math.max(0, state.usage[current.kind] - 1), deep: event.used } });
      current.kind = "deep";
    } else if (event.t === "done") {
      current.ended = true;
      if (isRunning(messageId)) set({ running: null });
      patchMessage(key, messageId, () => event.message);
      if (event.change) {
        mergeChanges(key, [event.change]);
        // Carried out behind the back of Next, so the other screens still show the old plan
        if (event.change.state !== "open") refresh();
      }
      answered(key, event.message, event.change);
    } else if (event.t === "error") {
      current.ended = true;
      if (isRunning(messageId)) set({ running: null });
      const { code, refunded } = event;
      if (refunded) {
        const { kind } = current;
        set({ usage: { ...state.usage, [kind]: Math.max(0, state.usage[kind] - 1) } });
      }
      patchMessage(key, messageId, (m) => ({ ...m, text: "", details: m.status === "stopped" ? m.details : askedOnWeb(m), steps: undefined, ...(code === "stopped" ? { status: "stopped" } : { status: "error", failure: { code, refunded } }) }));
    } else if (!current.stopped) {
      patchMessage(key, messageId, (m) => {
        if (event.t === "step") return { ...m, steps: addStep(m.steps ?? [], event) };
        if (event.t === "replace") return { ...m, text: event.text };
        if (event.t === "delta") return { ...m, text: m.text + event.text, steps: endSteps(m.steps ?? []) };
        const details = m.details ?? NO_DETAILS;
        const { source, text, url, date } = event;
        return { ...m, details: { ...details, citations: { ...details.citations, [event.id]: { source, text, ...(url && { url, date }) } } } };
      });
    }
  }

  async function ask(key: string, question: Question) {
    const { deep, from } = question;
    const text = question.messages.findLast((m) => m.role === "user")!.text;
    const before = state.conversations[key];
    const draft = draftOf(key);
    const knownConversations = new Set(state.entries.map((e) => e.id));
    const askedAt = Date.now();
    const current: Run = { key, messageId: null, deep, kind: deep ? "deep" : "question", stopRequested: false, stopped: false, ended: false, outdated: false };
    run = current;
    set({
      running: { conversationId: key === NEW ? null : key, messageId: null, deep },
      drafts: from === "field" ? without(state.drafts, key) : from === "retry" ? state.drafts : { ...state.drafts, [key]: { ...draft, deep: false } },
      conversations: {
        ...state.conversations,
        [key]: {
          title: before?.title ?? text,
          sources: before?.sources ?? state.newSources,
          loadedAt: Date.now(),
          changes: before?.changes ?? [],
          messages: [...question.messages, local("assistant", "", deep)],
        },
      },
    });

    // null = the reason has been told already. keepDeep: the toggle comes back too
    function takeBack(message: string | null, keepDeep = true) {
      // The conversation was deleted
      if (current.stopped) return;
      run = null;
      const now = draftOf(key);
      const deepAgain = deep && keepDeep;
      const returned: Record<Question["from"], Draft> = {
        field: { text: now.text ? `${text}\n${now.text}` : text, editing: draft.editing, deep: deepAgain },
        // What was typed stays; the suggestion takes only an empty field
        suggestion: { ...now, text: now.text || (now.editing ? "" : text), deep: deepAgain },
        again: { ...now, deep: deepAgain },
        retry: now,
      };
      set({
        running: null,
        conversations: before ? { ...state.conversations, [key]: { ...before, sources: state.conversations[key]?.sources ?? before.sources, changes: state.conversations[key]?.changes ?? before.changes } } : without(state.conversations, key),
        drafts: { ...state.drafts, [key]: returned[from] },
      });
      if (message) toast.error(message);
    }

    // The same words could have been asked in another window before
    const isThisQuestion = (first: Message | undefined, askedOnServer: number) => first?.text === text && Date.parse(first.createdAt) >= askedOnServer - CLOCK_MARGIN_MS;

    // The connection broke before the first event, so it is not known whether the question has arrived
    async function findOut() {
      if (key === NEW) {
        const list = await fetchList();
        const stored = list?.conversations.find((e) => !knownConversations.has(e.id) && e.title === titleOf(text));
        const loaded = stored ? await fetchConversation(stored.id) : null;
        if (!list || !stored || !loaded || loaded === "missing" || !isThisQuestion(loaded.conversation.messages[0], list.serverNow - (Date.now() - askedAt))) return takeBack(OFFLINE);
        const onScreen = visible && state.openId === null;
        run = null;
        set({
          running: null,
          entries: list.conversations,
          conversations: without(state.conversations, NEW),
          newSources: [],
          drafts: onScreen ? { ...without(state.drafts, NEW), [stored.id]: draftOf(NEW) } : state.drafts,
          ...(onScreen && { openId: stored.id }),
        });
        if (onScreen) window.history.replaceState(null, "", `${HOME}/${stored.id}`);
        if (onScreen && stored.isNew) markOpened(stored.id);
        return showLoaded(stored.id, loaded, Date.now() + ABANDONED_AFTER_MS);
      }
      const loaded = await fetchConversation(key);
      if (current.stopped) return;
      const knownIds = new Set(before?.messages.map((m) => m.id));
      // Another tab could have asked something else
      const arrived = (messages: Message[]) => messages.some((m) => !knownIds.has(m.id)) && messages.findLast((m) => m.role === "user")?.text === text;
      if (!loaded || loaded === "missing" || !arrived(loaded.conversation.messages)) return takeBack(OFFLINE);
      run = null;
      showLoaded(key, loaded, Date.now() + ABANDONED_AFTER_MS);
    }

    let response: Response;
    try {
      response = await fetch("/api/rozmowy", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(question.body) });
    } catch {
      return findOut();
    }
    if (!response.ok) {
      const { code, used, spent, kind = current.kind } = ((await response.json().catch(() => null)) ?? {}) as { code?: string; used?: number; spent?: number; kind?: "question" | "deep" };
      if (code === "limit" && used !== undefined) set({ usage: { ...state.usage, [kind]: used } });
      if (code === "cost" && spent !== undefined) set({ usage: { ...state.usage, spent } });
      if (key !== NEW && (code === "stale" || code === "missing")) {
        takeBack(null);
        if (current.stopped) return;
        const shown = state.conversations[key];
        await loadAgain(key);
        // Without it the load has already told that the conversation is gone
        if (state.conversations[key]) toast.error(state.conversations[key] === shown ? OFFLINE : REFUSED.stale);
        return;
      }
      if (key !== NEW && code === "changed") {
        takeBack(REFUSED.changed);
        // The next try is a new question. The buttons that led here are gone after the reload.
        if (!current.stopped) setDraft(key, { ...draftOf(key), editing: null });
        return loadAgain(key);
      }
      takeBack(kind === "deep" && code === "limit" ? DEEP_LIMIT : (REFUSED[code ?? "server"] ?? REFUSED.server), code !== "limit" && code !== "deep");
      // The screen still shows an older consent or plan
      if (code === "consent" || code === "deep") refresh();
      return;
    }
    // Without a session the proxy answers with the sign-in page
    if (!response.body || !response.headers.get("content-type")?.startsWith("application/x-ndjson")) return takeBack(REFUSED.session);

    try {
      for await (const events of readEvents(response.body)) for (const event of events) onEvent(current, question, event);
    } catch {
      // Handled below like a stream without its last event
    }
    if (!current.messageId) return findOut();
    if (run === current) run = null;
    if (current.outdated) void loadAgain(current.key);
    else if (!current.ended && !current.stopped) void load(current.key);
  }

  // The ones on the screen: a source that may not be read now is not shown there
  const sourcesOf = (key: string) => (state.conversations[key]?.sources ?? state.newSources).filter((source) => allowedSources?.includes(source) ?? true);

  function repeat(from: "again" | "retry", wantsDeep: boolean) {
    const key = viewKey();
    const deep = wantsDeep && canGoDeep();
    const messages = state.conversations[key]?.messages ?? [];
    const last = messages.findLastIndex((m) => m.role === "user");
    if (state.running || last < 0) return;
    void ask(key, { from, deep, body: { kind: "again", conversationId: key, sources: sourcesOf(key), deep, lastMessageId: messages.at(-1)!.id }, messages: messages.filter((m, i) => i <= last || (m.status !== "done" && isKept(m))) });
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getState: () => state,
    show,
    setVisible(value: boolean) {
      visible = value;
    },
    // <Activity> runs effects again with the old props, and those must not bring an old list back
    // pathId and not openId, which on a return still names the conversation that was left
    sync(entries: ConversationSummary[], usage: AssistantUsage, pathId: string | null) {
      if (entries === syncedEntries) return;
      syncedEntries = entries;
      set({ usage, entries: entries.map((e) => (e.id === pathId ? { ...e, isNew: false } : e)) });
    },
    receive(conversation: Conversation) {
      if (!state.conversations[conversation.id]) showLoaded(conversation.id, { conversation, usage: state.usage }, Date.now() + ABANDONED_AFTER_MS);
    },
    open(id: string) {
      if (id !== state.openId) window.history.pushState(null, "", `${HOME}/${id}`);
      show(id);
    },
    openNew() {
      if (window.location.pathname !== HOME) window.history.pushState(null, "", HOME);
      show(null);
      set({ newSources: [] });
    },
    reload() {
      if (!state.openId) return;
      set({ failedLoads: without(state.failedLoads, state.openId) });
      void load(state.openId);
    },
    // Another window could have changed the conversation
    refreshOpen() {
      if (state.openId && state.conversations[state.openId] && !state.running && !run) void load(state.openId);
    },
    // From a click on a card of any conversation. made: the change that the chosen option made
    putChanges(change: ChangeView, made?: ChangeView) {
      const found = Object.entries(state.conversations).flatMap(([id, { changes }]) => changes.filter((c) => c.id === change.id).map(({ state: before }) => ({ id, before })))[0];
      if (found) mergeChanges(found.id, made ? [change, made] : [change]);
      // The other screens show the old plan
      if (change.state !== found?.before) refresh();
    },
    // Also finds cards that this window has not seen. Not during an answer, which is newer than the database.
    async reloadChanges() {
      if (state.openId && !state.running && !run) await loadAgain(state.openId);
    },
    // allowed: what may be read now, undefined = everything
    setAccess(plan: Plan, allowed: SourceKey[] | undefined) {
      if (plan !== state.plan) set({ plan });
      allowedSources = allowed;
    },
    say,
    // Of the open conversation, or of the new one
    async setSources(sources: SourceKey[]) {
      const id = state.openId;
      if (!id) {
        // A question on its way to its first answer already has its sources
        if (!state.conversations[NEW]) set({ newSources: sources });
        return;
      }
      if (!state.conversations[id]) return;
      applySources(id, sources);
      await saveSources(id, sources);
    },
    async rate(messageId: string, rating: Message["rating"]) {
      const id = state.openId;
      const before = id && state.conversations[id]?.messages.find((m) => m.id === messageId)?.rating;
      if (!id || before === undefined) return;
      patchMessage(id, messageId, (m) => ({ ...m, rating }));
      const result = await rateAnswer(messageId, rating).catch(() => null);
      if (result?.ok) return say(rating ? "Dziękuję, zapisane" : "Ocena cofnięta");
      toast.error(result?.message ?? SAVE_ERROR);
      patchMessage(id, messageId, (m) => (m.rating === rating ? { ...m, rating: before as Message["rating"] } : m));
    },
    // The address changes first: the action refreshes the page, and the page of a deleted conversation is a 404
    async remove(id: string) {
      const entry = state.entries.find((e) => e.id === id);
      const conversation = state.conversations[id];
      if (run?.key === id) {
        run.stopped = true;
        run = null;
      }
      const isOpen = state.openId === id;
      set({
        ...(isOpen && { openId: null }),
        entries: state.entries.filter((e) => e.id !== id),
        conversations: without(state.conversations, id),
        drafts: without(state.drafts, id),
        ...(state.running?.conversationId === id && { running: null }),
      });
      if (isOpen) window.history.replaceState(null, "", HOME);
      const result = await deleteConversation(id).catch(() => null);
      if (result?.ok) return void toast("Rozmowa usunięta");
      toast.error(result?.message ?? DELETE_ERROR);
      if (entry && !state.entries.some((e) => e.id === id)) {
        set({ entries: [...state.entries, entry].sort((a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt)), conversations: { ...state.conversations, ...(conversation && { [id]: { ...conversation, loadedAt: 0 } }) } });
      }
    },
    setDraft: (text: string) => setDraft(viewKey(), { ...draftOf(viewKey()), text }),
    setDeep: (deep: boolean) => setDraft(viewKey(), { ...draftOf(viewKey()), deep }),
    edit(messageId: string) {
      const message = state.conversations[viewKey()]?.messages.find((m) => m.id === messageId);
      if (message && !state.running) setDraft(viewKey(), { text: message.text, editing: messageId, deep: false });
    },
    cancelEdit: () => setDraft(viewKey(), NO_DRAFT),
    // suggestion: sent at once instead of the typed text
    send(suggestion?: string) {
      const key = viewKey();
      const { text: typed, editing, deep: toggled } = draftOf(key);
      const deep = toggled && canGoDeep();
      const text = (suggestion ?? typed).trim();
      if (!text || text.length > MAX_QUESTION_CHARS || state.running) return;
      // Still loading, or it could not be loaded: its history is not known
      if (key !== NEW && !state.conversations[key]) return;
      const messages = state.conversations[key]?.messages ?? [];
      const edited = suggestion === undefined ? messages.findIndex((m) => m.id === editing) : -1;
      if (edited >= 0) {
        void ask(key, { from: "field", deep, body: { kind: "edit", conversationId: key, messageId: editing, text, sources: sourcesOf(key), deep, lastMessageId: messages.at(-1)!.id }, messages: [...messages.slice(0, edited), { ...messages[edited], text }] });
        return;
      }
      void ask(key, {
        from: suggestion === undefined ? "field" : "suggestion",
        deep,
        body: { kind: "new", ...(key !== NEW && { conversationId: key }), text, sources: sourcesOf(key), deep },
        // The server deletes failed answers too
        messages: [...messages.filter(isKept), local("user", text, deep)],
      });
    },
    // Deep only with the toggle, which then turns itself off
    again: () => repeat("again", draftOf(viewKey()).deep),
    // The last answer failed: the same kind of question, when there still is one left
    retry: () => repeat("retry", state.conversations[viewKey()]?.messages.at(-1)?.deep ?? false),
    stop() {
      const { running } = state;
      if (running?.conversationId && running.messageId) void stopNow(running.conversationId, running.messageId);
      else if (run) run.stopRequested = true;
    },
  };
}

// The chat of one account: the list, the open conversation and at most one running answer. Needs the address
// /rozmowy or /rozmowy/<id>.
export function useAssistantChat({ conversations, usage, plan = "free", allowed }: { conversations: ConversationSummary[]; usage: AssistantUsage; plan?: Plan; allowed?: SourceKey[] }) {
  const pathId = idFromPath(usePathname());
  const { refresh } = useRouter();
  const [chat] = useState(() => createChat({ openId: pathId, entries: conversations, usage, plan }, refresh));
  const state = useSyncExternalStore(chat.subscribe, chat.getState, chat.getState);

  // Order matters: show() needs the visible screen and the current list
  useLayoutEffect(() => {
    chat.setVisible(true);
    return () => chat.setVisible(false);
  }, [chat]);
  useLayoutEffect(() => chat.sync(conversations, usage, pathId), [chat, conversations, usage, pathId]);
  useLayoutEffect(() => chat.setAccess(plan, allowed), [chat, plan, allowed]);
  useLayoutEffect(() => chat.show(pathId), [chat, pathId]);
  useEffect(() => {
    window.addEventListener("focus", chat.refreshOpen);
    return () => window.removeEventListener("focus", chat.refreshOpen);
  }, [chat]);

  const { openId, newSources } = state;
  const key = openId ?? NEW;
  const draft = state.drafts[key] ?? NO_DRAFT;
  return {
    ...chat,
    openId,
    newSources,
    announcement: state.announcement,
    entries: state.entries,
    usage: state.usage,
    running: state.running,
    // null = a new conversation without a question, or one that is still loading
    conversation: (state.conversations[key] ?? null) as ChatConversation | null,
    loadFailed: key in state.failedLoads,
    draft,
    // The stronger model will answer the next question: the toggle is on and there is one left
    deep: draft.deep && state.usage.deep < ASSISTANT_LIMITS[plan].deep,
  };
}
export type AssistantChat = ReturnType<typeof useAssistantChat>;
