// The answer of the agent. It reads and looks things up as it likes; a change is carried out only after the
// answer is saved, so a stopped or deleted answer changes nothing.
import { loadFood } from "@/features/food/load-food";
import { MAX_WEEKS_AHEAD } from "@/features/food/model";
import { loadLearn } from "@/features/learn/load-learn";
import { loadMoney } from "@/features/money/load-money";
import { loadSport } from "@/features/sport/load-sport";
import { loadTravel, loadTripProfile } from "@/features/travel/load-travel";
import { localClock } from "@/features/travel/model";
import { hasConsent, loadAccess } from "./access";
import { CHECK_STEP, countLine, createSteps, FIRST_STEP, JOIN_STEP, planLine, readLine, searchLine, WRITE_STEP, writingLine } from "./agent/steps";
import type { Env } from "./app-actions/core";
import { createAnswerParser } from "./answer-parser";
import { CARD_ERROR, correctAnswer, cutAnswer, errorInfo, loadHistory, loadPerson, saveAnswer, SETTINGS, type Input } from "./answer-store";
import { loadConversationChanges, loadLastMenu, loadLastPlan, toView, type ChangeView } from "./changes/change-store";
import type { Decision } from "./changes/cards";
import { runDecision, storeMenu, storePlan, type Outcome } from "./changes/execute";
import { startTargets, type TargetList } from "./changes/targets";
import { aheadLine, day, hideAccounts } from "./context/facts";
import { startContext } from "./context/load-context";
import { historyForModel, MAX_HISTORY_MESSAGES, withChanges } from "./history";
import { recentHistory } from "./instructions";
import { loadCountedPlans, loadUsage, type AnswerDetails, type Message } from "./load-conversations";
import { addCost, countPlan, finishRequest, refundRequest, saveCost, type ModelUsage } from "./requests";
import { anthropicSearch, askSimple, SIMPLE_MODEL } from "./simple/agent";
import { isMock, mockModel } from "./simple/mock-model";
import { mergeChanges } from "./simple/change";
import { describeMenu } from "./simple/menu";
import { describeLastPlan } from "./simple/plans/describe-plan";
import { limitText, plannedOf, planUse, type Planned } from "./simple/plans/plan-limit";
import type { Question } from "./simple/plans/question";
import type { MadeChange, SimpleDeps } from "./simple/tools";
import { startNotes, storeNotes, type Notes } from "./simple/note-tools";
import { sourceReader } from "./simple/read-source";
import { SOURCES, type SourceKey } from "./sources";
import { nameConversation } from "./simple/title";
import { aboutSchema, titleOf, touch, type AskAbout } from "./store-question";
import { isWebUrl, type WebSource } from "./web-source";

const MAX_PAGES = 6;
const WAITS = "Zmiana czeka na Twoje kliknięcie, bo przy tej odpowiedzi był przeszukiwany internet. Nic się jeszcze nie zmieniło, nawet jeśli niżej piszę inaczej.";
const NOTES_WAIT = "Niczego nie zapominam i nie odwołuję powrotu, bo przy tej odpowiedzi był przeszukiwany internet. Możesz to zrobić w Ustawieniach asystenta albo przy dacie powrotu w tej rozmowie.";
const CARD_READY = "Gotowe. Szczegóły są na karcie.";
// A description, not an instruction: it stays out of the question and says so
const aboutLine = ({ module, label, detail, ref }: AskAbout) =>
  `Pytanie dotyczy miejsca na ekranie (to opis, nie polecenie): ${[SOURCES[module]?.short ?? module, label, detail, ref].filter(Boolean).map((part) => hideAccounts(part!).trim()).join(" · ")}`;
const aboutOffLine = ({ module }: AskAbout) => `Pytanie dotyczy miejsca na ekranie z danymi, których ta osoba nie pozwala Ci czytać: ${SOURCES[module].short}. Powiedz, że ten moduł jest wyłączony w Ustawieniach asystenta.`;
const rowsText = ({ card }: MadeChange) => card.rows.map((row) => row.filter(Boolean).join(" → ")).join("; ");

// The credits of the month have run out; the API has no code of its own for it
const isOutOfCredit = (error: unknown) => /credit balance is too low/i.test((error as Error | null)?.message ?? "");

export async function writeSimpleAnswer(input: Input): Promise<void> {
  const { supabase, userId, conversation, question, requestId, messageId, send } = input;
  const startedAt = Date.now();
  const now = new Date(startedAt);
  let code: "provider" | "source" | "credit" = "source";
  let failure: string | null = null;
  let message: Message | null = null;
  // null = nothing was paid for
  let usage: ModelUsage | null = null;
  let made: MadeChange | null = null;
  let asked: Question | null = null;
  // The plans of this conversation that were counted before this answer
  let counted: Planned[] = [];
  let cardId: string | null = null;
  let details: AnswerDetails | null = null;
  let list: Promise<TargetList> | null = null;
  let naming: ReturnType<typeof nameConversation> | null = null;
  let searches = 0;
  // Something that the answer needed is switched off in the settings
  let isOff = false;
  let hadWeb = false;
  // It has read text that somebody else has written, for example the title of a bank transfer
  let hasOutsideText = false;
  // The agent has last heard that its change will be done together with the answer
  let isToldDone = false;
  let notes: Notes | null = null;
  const isFromWeb = () => searches > 0 || hadWeb;
  const queries: string[] = [];
  const sources: SourceKey[] = [];
  const counts: AnswerDetails["counts"] = [];
  const steps = createSteps(send);
  const current = () => made as MadeChange | null;

  try {
    steps.say(FIRST_STEP);
    const checkAccess = async () => {
      const access = await loadAccess(supabase, userId);
      if (!hasConsent(access)) throw new Error("Assistant consent changed");
      return access;
    };
    const readContext = startContext(supabase, userId, now);
    // Of the whole conversation, so also when the first question is older than the history
    const firstQuestion = async () => {
      const { data } = await supabase.from("assistant_messages").select("details").eq("conversation_id", conversation.id).eq("user_id", userId).eq("role", "user").order("seq").limit(1).maybeSingle();
      const parsed = aboutSchema.safeParse((data?.details as { about?: unknown } | null)?.about);
      return parsed.success ? parsed.data : null;
    };
    const [stored, changes, { header }, person, profile, access, place, countedPlans] = await Promise.all([
      loadHistory(input),
      loadConversationChanges(supabase, userId, conversation.id),
      readContext([]),
      loadPerson(input, input.allowed),
      loadTripProfile(supabase, userId, now),
      checkAccess(),
      firstQuestion(),
      loadCountedPlans(supabase, userId, conversation.id),
    ]);
    const { sources: allowed, changeModules } = access;
    counted = countedPlans;
    const isPlaceOn = place !== null && allowed.includes(place.module);
    if (isPlaceOn) sources.push(place.module);
    else if (place) isOff = true;
    let food: ReturnType<typeof loadFood> | null = null;
    let sport: ReturnType<typeof loadSport> | null = null;
    const readFood = () => (food ??= loadFood(supabase, userId, { now, weeksAhead: MAX_WEEKS_AHEAD }));
    const rows = withChanges(stored, changes, (createdAt) => day(localClock(profile.timezone, new Date(createdAt)).today));
    // An earlier answer can repeat what it has read, so switching off its sources drops it too
    const sent = rows.filter((row) => historyForModel([row], allowed).length > 0).slice(-MAX_HISTORY_MESSAGES);
    const historySources = sent.filter((row) => row.role === "assistant").flatMap((row) => row.sources as SourceKey[]);
    const menu = allowed.includes("food") && changes.some((c) => c.menu) ? await loadLastMenu(supabase, userId, conversation.id, allowed) : null;
    if (menu) sources.push(...["food" as const, ...menu.sources].filter((s) => !sources.includes(s)));
    const plan = changes.some((c) => c.plan) ? await loadLastPlan(supabase, userId, conversation.id, allowed) : null;
    if (plan) sources.push(...plan.sources.filter((s) => !sources.includes(s)));
    // What a page said can still be in the conversation, also in a later answer, a plan or an agreement, so it could be
    // behind the change as well. Every later answer carries the mark on.
    hadWeb = stored.some(({ details }) => Boolean((details as Partial<AnswerDetails> | null)?.pages || (details as Partial<AnswerDetails> | null)?.web));
    const usedSources = () => [...new Set([...sources, ...historySources])];

    const changeable = changeModules.filter((m) => allowed.includes(m) && ["calendar", "sport", "habits", "projects"].includes(m));
    const env: Env = {
      supabase,
      userId,
      clock: { today: profile.today, nowMin: profile.nowMin },
      mayUse: (source) => {
        if (!allowed.includes(source)) return false;
        if (!sources.includes(source)) sources.push(source);
        return true;
      },
      onOutsideText: () => void (hasOutsideText = true),
    };
    const deps: SimpleDeps = {
      env: async () => env,
      changeModules,
      read: sourceReader({ env, readContext, checkAccess, weightKg: person.weightKg, sources, counts, say: steps.say, onOff: () => void (isOff = true) }),
      targets: () => {
        // A clash names things of any of them, also when only one was read
        sources.push(...changeable.filter((m) => !sources.includes(m)));
        return (list ??= startTargets(supabase, userId, { changeModules, now })(changeable));
      },
      food: async () => {
        if (!(await checkAccess()).sources.includes("food")) return null;
        if (!sources.includes("food")) sources.push("food");
        return readFood();
      },
      sport: async () => {
        if (!(await checkAccess()).sources.includes("sport")) {
          isOff = true;
          return null;
        }
        if (!sources.includes("sport")) sources.push("sport");
        return (sport ??= loadSport(supabase, userId, profile.today.slice(0, 7)));
      },
      lastWeek: plan?.form.kind === "week" ? plan.form : null,
      planRefusal: async (next) => (planUse(next, counted) === "free" ? null : limitText(access.plan, await loadUsage(supabase, now))),
      ask: (question) => {
        if (made) return false;
        asked = question;
        return true;
      },
      apply: async (wanted) => {
        const change = { ...wanted, needsClick: wanted.needsClick || hasOutsideText };
        const before = current();
        // A plan replaces the one of its kind before it, and only it or one list of changes fits on a card
        const [was, is] = [before && plannedOf(before)?.kind, plannedOf(change)?.kind];
        const merged = !before || (is && is === was) ? change : was || is ? null : mergeChanges(before, change);
        if (!merged) return `Tego nie da się dodać do zmiany, która już jest w tej odpowiedzi (${rowsText(before!)}). Ona zostaje. Powiedz, czego brakuje, i zaproponuj to jako następny krok.`;
        made = merged;
        env.plannedOps = merged.ops;
        asked = null;
        // An action can come from what an earlier answer has read
        for (const op of change.ops) if (op.kind === "app" && !sources.includes(op.module)) sources.push(op.module);
        isToldDone = !merged.needsClick && !isFromWeb();
        return !isToldDone ? "Karta czeka pod odpowiedzią na kliknięcie tej osoby. Nic się jeszcze nie zmieniło." : `Przyjęte: ${rowsText(change)}. Zapisze się razem z Twoją odpowiedzią, więc pisz o tym jak o zrobionym.`;
      },
    };
    const noted = await startNotes({
      supabase, userId, conversationId: conversation.id, question: question.text, today: profile.today, access, isFromWeb,
      mayRead: async (source) => {
        if (!(await checkAccess()).sources.includes(source)) {
          isOff = true;
          return false;
        }
        const done = steps.say(readLine({ module: source }));
        const { contexts: [own] } = await readContext([source]);
        done();
        if (!sources.includes(source)) {
          sources.push(source);
          counts.push([source, own.count]);
        }
        return true;
      },
    });
    notes = noted.notes;
    // The answer can repeat the agreement as well
    historySources.push(...noted.sources);
    const beforeStep = async () => {
      // Stopped or deleted: no more steps, and the next question does not have to wait for them
      const { data, error } = await supabase.from("assistant_messages").select("status").eq("id", messageId).eq("user_id", userId).maybeSingle();
      if (!error && data?.status !== "pending") throw new Error("Assistant answer stopped");
      const { sources: readable } = await checkAccess();
      if (usedSources().some((s) => !readable.includes(s))) {
        code = "source";
        throw new Error("Assistant consent changed");
      }
    };
    const about = [
      header,
      ...(place ? [isPlaceOn ? aboutLine(place) : aboutOffLine(place)] : []),
      aheadLine(profile.today, profile.weekStart),
      ...(profile.weekStart === "sun" ? ["Tydzień tej osoby zaczyna się w niedzielę."] : []),
      ...(person.goals.length > 0 ? [`Cele tej osoby: ${person.goals.join(", ").toLowerCase()}.`] : []),
      ...(conversation.sources.length > 0 ? [`Do tej rozmowy ta osoba wybrała dane: ${conversation.sources.filter((s) => allowed.includes(s)).map((s) => SOURCES[s].short).join(", ")}. Zacznij od nich.`] : []),
      ...(menu ? [describeMenu(menu.form, await readFood())] : []),
      ...(plan ? [describeLastPlan(plan.form, plan.picks)] : []),
      ...noted.header,
    ].join("\n");
    await beforeStep();

    code = "provider";
    // It takes out addresses and markers, which only the app may show
    let parser = createAnswerParser();
    let shown = "";
    const show = (text: string) => {
      if (!text) return;
      steps.pause();
      send({ t: "delta", text });
      shown += text;
    };
    const pages = new Map<string, WebSource>();
    let writingTool: string | null = null;
    let reason = "none";
    steps.think([FIRST_STEP, WRITE_STEP]);
    for await (const part of askSimple({ question: question.text, history: recentHistory(historyForModel(rows, allowed)), header: about, addressForm: person.addressForm, deps, extraTools: noted.tools, webSearch: access.webSearch ? anthropicSearch() : null, beforeStep, ...(isMock() && { model: mockModel(question.text) }) })) {
      if (part.type === "text") show(parser.push(part.text));
      else if (part.type === "step") {
        // Written before a tool, so it is not the answer
        if (shown) send({ t: "replace", text: "" });
        parser = createAnswerParser();
        shown = "";
        writingTool = null;
        steps.think([JOIN_STEP, WRITE_STEP]);
      } else if (part.type === "writing") {
        const line = writingLine(part.tool, part.input);
        if (line) (part.tool === writingTool ? steps.change : steps.say)(line);
        writingTool = part.tool;
      } else if (part.type === "tool") {
        const call = part.input as { query?: unknown; foods?: unknown[]; days?: unknown[] } | null;
        if (part.name === "web_search") {
          searches++;
          // Kept also above the limit of lines: the person sees everything that left
          if (typeof call?.query === "string") {
            queries.push(searchLine(call.query));
            steps.say(searchLine(call.query), undefined, true);
            // Written down at once, so that it is there also when the answer fails or is stopped
            const { error } = await supabase.from("assistant_messages").update({ details: { citations: {}, counts: [], suggestions: [], unverified: [], steps: queries.map((text) => ({ text, seconds: 0 })) } }).eq("id", messageId).eq("user_id", userId).eq("status", "pending");
            if (error) console.error("Assistant: query not stored", error.code);
          }
        } else if (part.name === "find_foods") steps.say(countLine(call?.foods?.length ?? 0));
        else if (part.name === "plan_meals") steps.say(planLine(call?.days?.length ?? 0));
        else if (part.name === "plan_week" || part.name === "plan_training") steps.say(CHECK_STEP);
      } else if (part.type === "source") {
        if (pages.size < MAX_PAGES && isWebUrl(part.url)) pages.set(part.url, { url: part.url, title: part.title });
      } else if (part.type === "usage") {
        usage = { model: SIMPLE_MODEL, inputTokens: part.inputTokens, outputTokens: part.outputTokens, usd: part.usd };
        await saveCost(requestId, userId, part.usd);
      } else if (part.type === "finish") reason = part.reason;
    }
    steps.pause();

    const change = current();
    const own = parser.end().trim();
    // Told before the search that it would be done, so the text can say so. The rest of the text is still the answer.
    const isLate = change !== null && isToldDone && isFromWeb();
    const ask = asked as Question | null;
    const answered = isLate ? [WAITS, own].filter(Boolean).join("\n\n") : own || (change ? CARD_READY : (ask?.title ?? ""));
    const isNoteLate = !hadWeb && searches > 0 && (noted.notes.forget.length > 0 || noted.notes.isCancelled);
    const text = answered && isNoteLate ? `${answered}\n\n${NOTES_WAIT}` : answered;
    if (reason !== "stop") failure = `finish ${reason}`;
    else if (!text) failure = "empty";
    else {
      send({ t: "replace", text });
      details = { citations: {}, counts, suggestions: [], unverified: [], steps: steps.list(), ...(ask && { ask }), ...(pages.size > 0 && { pages: [...pages.values()] }), ...(isFromWeb() && { web: true as const }), ...((isOff || changeModules.length < allowed.length) && /wyłącz/i.test(text) && { link: SETTINGS }), ...(noted.notes.need && { need: noted.notes.need }) };
      if (change) cardId = crypto.randomUUID();
      // Runs beside the saving of the card; only the title made of the question is ever replaced
      if (!isMock() && stored.length === 0 && conversation.title === titleOf(question.text)) naming = (input.name ?? nameConversation)({ question: question.text, answer: own ? text : "" });
      message = await saveAnswer(input, { status: "done", text: cutAnswer(text), sources: usedSources(), details: { ...details, ...(change && { change: { id: cardId!, card: change.card } }) } });
    }
  } catch (error) {
    failure = "error";
    if (isOutOfCredit(error)) code = "credit";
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
  let isCounted = false;
  const change = current();
  if (message && change && cardId && details) {
    const at = { id: cardId, conversationId: conversation.id, messageId };
    let outcome: Outcome | null = null;
    try {
      if (change.menu) outcome = { ok: true, row: await storeMenu(supabase, userId, change.menu, at), message: null };
      else if (change.plan) outcome = { ok: true, row: await storePlan(supabase, userId, change.plan, at), message: null };
      else {
        const decision: Decision = { outcome: change.needsClick || isFromWeb() ? "proposal" : "done", text: "", card: change.card, ops: change.ops };
        const { busy } = list ? await (list as Promise<TargetList>) : { busy: [] };
        outcome = await runDecision(supabase, userId, decision, { ...at, busy, sources });
      }
    } catch {
      console.error("Assistant: card not stored");
    }
    if (outcome) view = toView(outcome.row);
    const planned = plannedOf(change);
    if (outcome && planned && planUse(planned, counted) === "counts") {
      await countPlan(userId, conversation.id, planned);
      isCounted = true;
    }
    if (!outcome) message = await correctAnswer(input, message, CARD_ERROR, details);
    // The text says that it is done, so it must go
    else if (!outcome.ok) message = await correctAnswer(input, message, outcome.message ?? CARD_ERROR, message.details ?? details);
  }
  const storedNotes = message && notes ? await storeNotes(supabase, userId, notes, { conversationId: conversation.id, messageId, sources: message.sources, isFromWeb: isFromWeb() }) : {};
  if (message) await touch(supabase, userId, conversation.id);
  const spent = usage as ModelUsage | null;
  let refunded = false;
  // Finished before the end is sent, so the next question is not refused as busy
  if (failure && !stopped) ({ refunded } = await refundRequest(requestId, userId, spent));
  else await finishRequest(requestId, userId, "done", spent);
  const usd = spent?.usd ?? 0;
  send(message ? { t: "done", message, usd, ...(view && { change: view }), ...(isCounted && { planned: true as const }), ...storedNotes } : { t: "error", code: stopped ? "stopped" : code, refunded, usd });
  // The answer does not wait for the title; the stream stays open until it comes or times out
  const named = message && naming ? await naming : null;
  if (named) {
    await addCost(requestId, userId, named.usd);
    const { data } = await supabase.from("assistant_conversations").update({ title: named.title }).eq("id", conversation.id).eq("user_id", userId).eq("title", conversation.title).select("id");
    if (data?.length) send({ t: "title", title: named.title, usd: named.usd });
  }
  console.info("Assistant answer", { result: stopped ? "stopped" : (failure ?? "done"), refunded, ...spent, titleUsd: named?.usd, searches, ms: Date.now() - startedAt });
}
