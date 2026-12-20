import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Hook } from "@/test-utils/memory-supabase";
import type { AgentTools } from "./agent/tools";
import type { AnswerPart, ModelUsage } from "./model";

const mocks = vi.hoisted(() => ({ createClient: vi.fn(), streamAnswer: vi.fn(), chooseRoute: vi.fn(), searchAll: vi.fn(), gapInput: {} as object, finishRequest: vi.fn(), refundRequest: vi.fn(async () => ({ refunded: true })), upgradeRequest: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("./model", () => ({ streamAnswer: mocks.streamAnswer, chooseRoute: mocks.chooseRoute }));
vi.mock("./agent/search", () => ({ searchAll: mocks.searchAll }));
vi.mock("./requests", () => ({ finishRequest: mocks.finishRequest, refundRequest: mocks.refundRequest, upgradeRequest: mocks.upgradeRequest }));
vi.mock("./context/load-context", async (original) => ({
  ...(await original<object>()),
  startContext: () => async (sources: string[]) => ({ header: "Dziś jest wtorek, 17 listopada 2026, godzina 16:00.", contexts: sources.map((source) => ({ source, label: source, count: "", facts: [{ id: "K1", text: "23 bloki" }] })), links: [], gapInput: { clock: { today: "2026-11-17", nowMin: 960 }, calendar: null, projects: null, habits: null, sleepLogs: null, ...mocks.gapInput } }),
}));

import { loadProjects } from "@/features/projects/load-projects";
import { declineChange, undoChange } from "./changes/change-actions";
import { seedFood } from "./changes/test-food";
import { FRI, NOW, planDb, SAT, THU, uid, USER } from "./changes/test-plan";
import { ALL_SOURCES } from "./eval/picks";
import { MAX_OUTPUT_TOKENS } from "./instructions";
import type { ChangeModule, SourceKey } from "./sources";
import { writeAnswer, type AnswerEvent } from "./write-answer";
import { MOCK_PAGES } from "./agent/mock-pages";

const TALK = "c0000000-0000-4000-8000-000000000001";
const ALL: (SourceKey & ChangeModule)[] = ["calendar", "sport", "habits", "projects"];
let db: ReturnType<typeof planDb>;
let before: Hook | undefined;
let events: AnswerEvent[];
let prompts: string[];

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  for (const method of ["error", "info"] as const) vi.spyOn(console, method).mockImplementation(() => {});
  before = undefined;
  events = [];
  prompts = [];
  mocks.gapInput = {};
  // A test that stops before the model leaves its answer unused
  mocks.streamAnswer.mockReset();
  mocks.chooseRoute.mockResolvedValue({ sources: [], usage: { model: "p", inputTokens: 0, outputTokens: 0 } });
  db = planDb({ before: (query) => before?.(query) });
  db.tables.assistant_conversations = [{ id: TALK, user_id: USER, title: "A", sources: ALL, last_message_at: NOW.toISOString() }];
  mocks.createClient.mockImplementation(async () => db.client);
});
afterEach(() => void vi.useRealTimers());

type Asked = { instructions: string; messages: { content: string }[]; strong?: boolean; canChange: boolean; tools: AgentTools; beforeStep: () => Promise<void>; onUsage: (usage: ModelUsage) => void; extraUsd: () => number };
type Say = string | ((asked: Asked) => unknown) | { operations: unknown[] } | { step: true };
let seq = 0;
// One question with what the model answers; a function runs in the middle of the stream
async function ask(question: string, says: Say[], { sources = ALL, allowed = ALL, changeModules = ALL, deep = false, isOutOfStrong, reason }: { reason?: string; isOutOfStrong?: boolean; sources?: SourceKey[]; allowed?: SourceKey[]; changeModules?: ChangeModule[]; deep?: boolean } = {}) {
  events = [];
  db.tables.assistant_settings[0].change_modules = changeModules;
  const [questionId, messageId] = [uid(`q${++seq}`), uid(`a${seq}`)];
  const row = { conversation_id: TALK, user_id: USER, status: "done", text: "", deep, sources: [], details: {}, rating: null, created_at: new Date().toISOString() };
  db.tables.assistant_messages.push({ ...row, id: questionId, seq: seq * 2, role: "user", text: question }, { ...row, id: messageId, seq: seq * 2 + 1, role: "assistant", status: "pending" });
  mocks.streamAnswer.mockImplementationOnce(async function* (asked: Asked): AsyncGenerator<AnswerPart> {
    const { messages } = asked;
    prompts.push(messages.map((m) => m.content).join("\n---\n"));
    let called = false;
    for (const part of says) {
      if (typeof part === "string") yield { type: "text", text: part };
      else if (typeof part === "function") await part(asked);
      else if ("step" in part) yield { type: "step" };
      else {
        called = true;
        yield { type: "change", operations: part.operations };
      }
    }
    yield { type: "finish", reason: reason ?? (called ? "tool-calls" : "stop"), model: "m", inputTokens: 1, outputTokens: 1 };
  });
  await writeAnswer({
    conversation: { id: TALK, title: "A", sources },
    question: { id: questionId, seq: seq * 2, text: question },
    messageId,
    supabase: db.client as never,
    userId: USER,
    requestId: "r",
    deep,
    isOutOfStrong,
    allowed,
    accountModules: ["projekty"],
    changeModules,
    send: (event) => void events.push(event),
  });
  const stored = db.tables.assistant_messages.find((m) => m.id === messageId);
  const done = events.at(-1) as Extract<AnswerEvent, { t: "done" }>;
  return { stored, done, shown: events.flatMap((e) => (e.t === "delta" ? [e.text] : [])).join("") };
}
const numberOf = (name: string) => new RegExp(`\\[(\\w+)\\] \\S+ ${name}`).exec(prompts.at(-1)!)![1];
// The numbers are the same for the same plan
async function idOf(name: string) {
  await ask("Co mam?", ["Nic."]);
  return numberOf(name);
}
const hairdresser = () => db.occurrences(THU, SAT).filter((o) => o.startsWith("Fryzjer"));

it("a plain request: the answer with its card is stored first, then the plan changes, and only the result is shown", async () => {
  const id = await idOf("Fryzjer");
  const order: string[] = [];
  before = ({ table, op, values }) => void (op !== "select" && ["assistant_messages", "assistant_changes", "blocks"].includes(table) && order.push(`${table} ${(values as { status?: string; state?: string })?.status ?? (values as { state?: string })?.state ?? ""}`.trim()));
  const { stored, done, shown } = await ask("Przesuń fryzjera na 18", ["Gotowe, przesuwam.", { operations: [{ kind: "move_block", targets: [id], start: "18:00" }] }]);
  expect(shown).toBe("");
  expect(hairdresser()).toEqual([`Fryzjer ${FRI} 18:00 45`]);
  expect(stored).toMatchObject({ status: "done", text: "W piątek od 18:00 do 18:45 masz wolne, potem „Nauka” o 19:00.", details: { change: { card: { type: "change", openTitle: "Przesunąć blok?" } }, suggestions: [], unverified: [] } });
  expect(done).toMatchObject({ t: "done", message: { text: stored!.text }, change: { state: "applied", canUndo: true } });
  expect((stored!.details as { change: { id: string } }).change.id).toBe(done.change!.id);
  expect(order.slice(0, 2)).toEqual(["assistant_messages done", "assistant_changes"]);
  expect(mocks.finishRequest).toHaveBeenCalledWith("r", USER, "done", expect.anything());
  expect(JSON.stringify(done)).not.toContain(uid("Fryzjer"));
});

it.each([
  ["stopped", () => Object.assign(db.tables.assistant_messages.at(-1)!, { status: "stopped" })],
  ["deleted", () => void db.tables.assistant_messages.pop()],
])("a %s answer changes nothing and leaves no card", async (_, stop) => {
  const id = await idOf("Fryzjer");
  const { done } = await ask("Przesuń fryzjera na 18", [{ operations: [{ kind: "move_block", targets: [id], start: "18:00" }] }, stop]);
  expect(done).toMatchObject({ t: "error", code: "stopped", refunded: false });
  expect(hairdresser()).toEqual([`Fryzjer ${FRI} 15:30 45`]);
  expect(db.tables.assistant_changes).toEqual([]);
});

it("an answer cut off by its length changes nothing", async () => {
  const id = await idOf("Fryzjer");
  const { done } = await ask("Przesuń fryzjera na 18", [{ operations: [{ kind: "move_block", targets: [id], start: "18:00" }] }], { reason: "length" });
  expect(done).toMatchObject({ t: "error", code: "provider" });
  expect([hairdresser(), db.tables.assistant_changes]).toEqual([[`Fryzjer ${FRI} 15:30 45`], []]);
});

it("a change that fails is not told as made, and still counts as a question", async () => {
  const id = await idOf("Fryzjer");
  const move = { operations: [{ kind: "move_block", targets: [id], start: "18:00" }] };
  // Withdrawn while the model was writing
  let { stored, done } = await ask("Przesuń fryzjera na 18", [move, () => void (db.tables.assistant_settings[0].change_modules = [])]);
  expect(done.change?.state ?? "refused").not.toBe("applied");
  expect(stored!.text).toMatch(/wyłączone.*Nic się nie zmieniło/);
  // The plan cannot be written
  before = ({ table, op }) => (table === "blocks" && op !== "select" ? "57014" : undefined);
  ({ stored, done } = await ask("Przesuń fryzjera na 18", [move]));
  expect(done.change!.state).toBe("failed");
  expect(stored!.text).toMatch(/^Nie udało się/);
  // The card cannot be stored
  before = ({ table, op }) => (table === "assistant_changes" && op === "insert" ? "57014" : undefined);
  ({ stored, done } = await ask("Przesuń fryzjera na 18", [move]));
  expect(stored!.text).toContain("Nic się nie zmieniło.");
  expect([stored!.details, done.change]).toEqual([expect.not.objectContaining({ change: expect.anything() }), undefined]);
  expect(hairdresser()).toEqual([`Fryzjer ${FRI} 15:30 45`]);
  expect(mocks.refundRequest).not.toHaveBeenCalled();
});

it("the sentence of a failed change is corrected also when the first tries fail", async () => {
  const id = await idOf("Fryzjer");
  let failures = 2;
  before = ({ table, op, values }) => {
    if (table === "assistant_changes" && op === "insert") return "57014";
    return table === "assistant_messages" && op === "update" && !("status" in (values as object)) && failures-- > 0 ? "57014" : undefined;
  };
  const { stored } = await ask("Przesuń fryzjera na 18", [{ operations: [{ kind: "move_block", targets: [id], start: "18:00" }] }]);
  expect(stored!.text).toContain("Nic się nie zmieniło.");
});

it("a proposal keeps the reason, streams all of it, and waits", async () => {
  const id = await idOf("Fryzjer");
  const { stored, done, shown } = await ask("Czy piątek nie jest za ciasny?", ["W piątek jest ciasno. Fryzjer lepiej pasuje o 18:00.", { operations: [{ kind: "move_block", targets: [id], start: "18:00" }] }]);
  expect(shown).toBe("W piątek jest ciasno. Fryzjer lepiej pasuje o 18:00.");
  expect(stored).toMatchObject({ text: "W piątek jest ciasno. Fryzjer lepiej pasuje o 18:00.", details: { unverified: [] } });
  expect(done.change).toMatchObject({ kind: "proposal", state: "open" });
  expect(hairdresser()).toEqual([`Fryzjer ${FRI} 15:30 45`]);
});

it("a wish without a named change never shows or stores a claim, and an ordinary answer is streamed word for word", async () => {
  const asked = await ask("Przesuń fryzjera na 18", ["Jasne, zrobione. ", "Fryzjer jest przesunięty na 18:00."]);
  expect([asked.shown, asked.stored!.text]).toEqual(Array(2).fill("Nie wiem dokładnie, co zmienić. Napisz, co i na kiedy."));
  const said = ["Blok „Zmieniam ", "opony” masz o 15:00. [", "K1] Trening został przeniesiony", " na środę."];
  const plain = await ask("O której mam opony?", said);
  expect([plain.shown, plain.stored!.text]).toEqual(Array(2).fill("Blok „Zmieniam opony” masz o 15:00. [[K1]] Trening został przeniesiony na środę."));
  expect(events.filter((e) => e.t === "delta").length).toBeGreaterThan(2);
});

it("a question after a card gets the answer of the model", async () => {
  const id = await idOf("Fryzjer");
  await ask("Przesuń fryzjera na 18", [{ operations: [{ kind: "move_block", targets: [id], start: "18:00" }] }]);
  const { stored, shown } = await ask("Czy to się zapisało?", ["Tak, fryzjer jest przesunięty na 18:00."]);
  expect([shown, stored!.text]).toEqual(Array(2).fill("Tak, fryzjer jest przesunięty na 18:00."));
});

it("a follow-up with another day is held back, so no shown text is replaced", async () => {
  const id = await idOf("Fryzjer");
  await ask("Przesuń fryzjera na 18", [{ operations: [{ kind: "move_block", targets: [id], start: "18:00" }] }]);
  const { done, shown } = await ask("a jednak na czwartek", ["Jasne. Już to robię.", { operations: [{ kind: "move_block", targets: [id], date: THU }] }]);
  expect(shown).toBe("");
  expect(done.change).toBeDefined();
});

it("asked to undo, it points to the button on the card, or to the settings when there is nothing left", async () => {
  const id = await idOf("Fryzjer");
  const { done } = await ask("Przesuń fryzjera na 18", [{ operations: [{ kind: "move_block", targets: [id], start: "18:00" }] }]);
  const first = await ask("Cofnij to", ["Gotowe, cofnięte."]);
  expect([first.shown, first.stored!.text]).toEqual(Array(2).fill("Cofniesz to przyciskiem „Cofnij” na karcie zmiany."));
  expect((await ask("cofnij", [{ operations: [{ kind: "move_block" }] }])).stored).toMatchObject({ status: "done", text: first.stored!.text });
  expect(hairdresser()).toEqual([`Fryzjer ${FRI} 18:00 45`]);
  await undoChange(done.change!.id);
  expect((await ask("Cofnij to", ["Gotowe."])).stored).toMatchObject({ text: expect.stringContaining("nie ma teraz czego cofnąć"), details: { link: { href: "/ustawienia/asystent" } } });
});

it("the next question knows that a change never came about", async () => {
  const id = await idOf("Fryzjer");
  await ask("Przesuń fryzjera na 18", [{ operations: [{ kind: "move_block", targets: [id], start: "18:00" }] }]);
  // The function died between the answer and the change
  db.tables.assistant_changes.length = 0;
  await ask("Co w piątek?", ["Fryzjer."]);
  expect(prompts.at(-1)).toContain("(zmiana nie doszła do skutku)");
  expect(prompts.at(-1)).not.toContain("masz wolne");
});

it("what the model sends wrong changes nothing and is told", async () => {
  for (const operations of [[{ kind: "drop_table" }], ["x"], [], Array(6).fill({ kind: "check_habit", targets: ["R1"] }), [{ kind: "move_block", targets: ["B99"], start: "18:00" }]]) {
    const { stored, done } = await ask("Przesuń fryzjera na 18", [{ operations }]);
    expect(stored!.text).toMatch(/Nic się nie zmieniło\.$/);
    expect(done.change).toBeUndefined();
  }
  expect(db.tables.assistant_changes).toEqual([]);
});

it("without a permission: no tool, no list, an honest sentence and the link; a module that is off gets the link too", async () => {
  const none = await ask("Przesuń fryzjera na 18", ["Teraz nie mogę tego zmienić."], { changeModules: [] });
  expect(mocks.streamAnswer.mock.lastCall![0].canChange).toBe(false);
  expect(prompts.at(-1)).not.toContain("Rzeczy, które da się zmienić");
  expect(none.stored).toMatchObject({ text: "Teraz nie mogę tego zmienić.", details: { link: { href: "/ustawienia/asystent" } } });
  const off = await ask("Przesuń długi bieg na jutro", [{ operations: [{ kind: "move_workout", date: "2026-11-18" }] }], { changeModules: ["calendar"] });
  expect(off.stored).toMatchObject({ text: expect.stringContaining("Zmiany w Sporcie są wyłączone."), details: { link: { href: "/ustawienia/asystent" } } });
  // A question that asks for nothing gets no link
  expect((await ask("Co jutro?", ["Nic."], { changeModules: [] })).stored!.details).not.toHaveProperty("link");
});

it("the switch for the stronger model leaves every ability: a requested change is carried out", async () => {
  const id = await idOf("Fryzjer");
  const { stored, done } = await ask("Przesuń fryzjera na 18", [{ operations: [{ kind: "move_block", targets: [id], start: "18:00" }] }], { deep: true });
  expect(mocks.streamAnswer.mock.lastCall![0]).toMatchObject({ deep: true, strong: true, canChange: true });
  expect(hairdresser()).toEqual([`Fryzjer ${FRI} 18:00 45`]);
  expect(done.change).toMatchObject({ state: "applied", canUndo: true });
  expect(stored).toMatchObject({ deep: true, details: { period: expect.any(String), change: { id: done.change!.id } } });
  // Without the permission it says so and leads there, like an ordinary question
  const off = await ask("Przesuń fryzjera na 19", ["Teraz nie mogę tego zmienić."], { deep: true, changeModules: [] });
  expect(off.stored!.details).toMatchObject({ link: { href: "/ustawienia/asystent" } });
});

it("a question can change the plan also when nothing that can be changed was picked", async () => {
  await ask("Podsumuj", ["Idzie dobrze."], { sources: ["sleep"], allowed: ["sleep", "calendar"] });
  expect(mocks.streamAnswer.mock.lastCall![0].canChange).toBe(true);
  expect(prompts.at(-1)).toContain("Żadnych jeszcze nie wczytano.");
});

it("a follow-up is about the last card, and the next question knows the present state of the cards", async () => {
  const id = await idOf("Fryzjer");
  const first = await ask("Przesuń fryzjera na 18", [{ operations: [{ kind: "move_block", targets: [id], start: "18:00" }] }]);
  const second = await ask("a jednak na 18:15", [{ operations: [{ kind: "move_block", targets: [id], start: "18:15" }] }]);
  expect(second.done.change!.state).toBe("applied");
  expect(hairdresser()).toEqual([`Fryzjer ${FRI} 18:15 45`]);
  expect(prompts.at(-1)).toContain("(Karta w aplikacji z dnia 17.11: Blok przesunięty Fryzjer z: pt. 20.11 15:30 na: pt. 20.11 18:00; zrobione)");
  expect(prompts.at(-1)).not.toContain(first.stored!.text);
  expect((await undoChange(second.done.change!.id)).ok).toBe(true);
  await ask("Co w piątek?", ["Fryzjer."]);
  expect(prompts.at(-1)).toContain("18:15; cofnięte)");
});

// What the model was given: the mock context names its sources
const picks = (...sources: SourceKey[]) => mocks.chooseRoute.mockResolvedValue({ sources, usage: { model: "p", inputTokens: 0, outputTokens: 0 } });
const readSources = () => ALL_SOURCES.filter((s) => new RegExp(`^${s}$`, "m").test(prompts.at(-1)!));

it("reads what the model picks, and stores it with the answer", async () => {
  picks("sleep", "money");
  db.tables.profiles[0].modules = ["projekty", "pieniadze"];
  db.tables.assistant_settings[0].read_modules = ["habits", "money"];
  const { stored } = await ask("Ile wydałem i ile spałem?", ["Dużo."], { sources: [], allowed: ALL_SOURCES });
  expect(readSources()).toEqual(["sleep", "money"]);
  expect([...(stored!.sources as string[])].sort()).toEqual(["money", "sleep"]);
});

it("the model that picks learns what the answer right before really read, and nothing when that one failed", async () => {
  picks("sport");
  await ask("Ile biegałem?", ["Dużo."], { sources: [] });
  picks("projects");
  await ask("A co z projektami?", ["Dobrze."], { sources: [] });
  await ask("A w zeszłym tygodniu?", ["Też."], { sources: [] });
  expect(mocks.chooseRoute.mock.lastCall![0]).toMatchObject({ previousQuestions: ["Ile biegałem?", "A co z projektami?"], previousSources: ["projects"] });
  db.tables.assistant_messages.at(-1)!.status = "error";
  await ask("A teraz?", ["Też."], { sources: [] });
  expect(mocks.chooseRoute.mock.lastCall![0]).toMatchObject({ previousQuestions: ["Ile biegałem?", "A co z projektami?", "A w zeszłym tygodniu?"], previousSources: [] });
});

it("an earlier answer about private data is sent only with a question about it", async () => {
  db.tables.profiles[0].modules = ["projekty", "pieniadze"];
  db.tables.assistant_settings[0].read_modules = ["calendar", "habits", "money", "projects"];
  const allowed: SourceKey[] = ["calendar", "money", "projects"];
  picks("money");
  await ask("Ile wydałem na buty?", ["Trzysta złotych poszło na buty."], { sources: [], allowed });
  picks("projects");
  const { stored } = await ask("Jak idą projekty?", ["Dobrze."], { sources: [], allowed });
  expect(prompts.at(-1)).toContain("Ile wydałem na buty?");
  expect(prompts.at(-1)).not.toContain("Trzysta");
  expect(stored!.sources).toEqual(["projects"]);
  picks("money");
  await ask("A na jedzenie?", ["Mniej."], { sources: [], allowed });
  expect(prompts.at(-1)).toContain("Trzysta");
  expect(prompts.at(-1)).toContain("Dobrze.");
});

it("when nothing is picked, only the answer right before the question stays, whatever it read", async () => {
  db.tables.profiles[0].modules = ["projekty", "pieniadze"];
  db.tables.assistant_settings[0].read_modules = ["habits", "money"];
  const allowed: SourceKey[] = ["sleep", "money"];
  picks("money");
  await ask("Ile wydałem na buty?", ["Trzysta złotych poszło na buty."], { sources: [], allowed });
  picks("sleep");
  await ask("Ile śpię?", ["Siedem godzin."], { sources: [], allowed });
  picks();
  const { stored } = await ask("Jesteś pewien?", ["Tak."], { sources: [], allowed });
  expect(prompts.at(-1)).toContain("Siedem godzin.");
  expect(prompts.at(-1)).not.toContain("Trzysta");
  expect(stored!.sources).toEqual(["sleep"]);
  // Switched off in the meantime: it stays out, and so does the answer that repeated it
  await ask("Na pewno?", ["Tak."], { sources: [], allowed: ["money"] });
  expect(prompts.at(-1)).not.toContain("Siedem");
  expect(prompts.at(-1)).not.toContain("Trzysta");
});

it("a topic that was just closed leaves the history at once", async () => {
  db.tables.assistant_settings[0].read_modules = ["habits"];
  picks("sleep");
  await ask("Ile śpię?", ["Siedem godzin."], { sources: [], allowed: ["sleep"] });
  picks();
  const { stored } = await ask("Nie chcę już rozmawiać o śnie", ["Dobrze."], { sources: [], allowed: ["sleep"] });
  expect(prompts.at(-1)).not.toContain("Siedem");
  expect(stored!.sources).toEqual([]);
});

it("the tokens of the pick are counted also when there is no answer, without taking a refund", async () => {
  mocks.chooseRoute.mockResolvedValueOnce({ sources: ["calendar"], usage: { model: "p", inputTokens: 300, outputTokens: 10 } });
  before = ({ table }) => (table === "assistant_changes" ? void (db.tables.assistant_settings[0].read_modules = []) : undefined);
  await ask("Co jutro?", ["Nic."], { sources: [] });
  expect(mocks.refundRequest).toHaveBeenCalledWith("r", USER, "question", { model: "p", inputTokens: 300, outputTokens: null });
});

it("the tokens of the pick are added to those of an answer that broke off", async () => {
  mocks.chooseRoute.mockResolvedValueOnce({ sources: [], usage: { model: "p", inputTokens: 300, outputTokens: 10 } });
  await ask("Co jutro?", ["Połowa"], { sources: [], reason: "length" });
  expect(mocks.refundRequest).toHaveBeenLastCalledWith("r", USER, "question", { model: "m", inputTokens: 301, outputTokens: 11 });
});

it("a source that is switched off is not read, the model is told, and the settings are linked", async () => {
  picks("sleep", "sport");
  const { stored } = await ask("Czy śpię lepiej, kiedy biegam?", ["Sen jest wyłączony w Ustawieniach."], { sources: ["sleep"], allowed: ["sport"] });
  expect(readSources()).toEqual(["sport"]);
  expect(stored!.sources).toEqual(["sport"]);
  expect(prompts.at(-1)).toContain("Danych z tych źródeł nie ma: Sen (wyłączone w Ustawieniach).");
  expect(stored!.details).toMatchObject({ link: { href: "/ustawienia/asystent" } });
  // No such module on the account: there is nothing to switch on
  picks("money");
  const money = await ask("Ile wydałem?", ["Pieniędzy nie ma na tym koncie, moduł jest wyłączony."], { sources: [], allowed: ["sport"] });
  expect(prompts.at(-1)).toContain("Pieniądze (tego modułu nie ma na tym koncie)");
  expect(money.stored!.details).not.toHaveProperty("link");
});

it("the model that picks gets only the questions and the allowed sources, and its tokens are paid with the answer", async () => {
  picks("sport");
  await ask("Ile biegałem?", ["Dużo."], { sources: [] });
  mocks.chooseRoute.mockResolvedValueOnce({ sources: ["calendar", "money"], usage: { model: "p", inputTokens: 300, outputTokens: 10 } });
  await ask("W czym przesadzam?", ["W niczym."], { sources: [] });
  expect(mocks.chooseRoute).toHaveBeenLastCalledWith({ question: "W czym przesadzam?", previousQuestions: ["Ile biegałem?"], today: "2026-11-17", previousSources: ["sport"], max: 4, deep: false });
  expect(readSources()).toEqual(["calendar"]);
  expect(mocks.finishRequest).toHaveBeenLastCalledWith("r", USER, "done", { model: "m", inputTokens: 301, outputTokens: 11 });
});

it("a failed pick falls back to the calendar and the projects", async () => {
  mocks.chooseRoute.mockRejectedValueOnce(new Error("timeout"));
  const { stored } = await ask("W czym przesadzam?", ["W niczym."], { sources: [] });
  expect(readSources()).toEqual(["calendar", "projects"]);
  expect(stored!.status).toBe("done");
});

it("after a withdrawn consent not even the question leaves for the pick", async () => {
  db.tables.assistant_settings[0].consented_at = null;
  const { done } = await ask("W czym przesadzam?", ["W niczym."], { sources: [] });
  expect(mocks.chooseRoute).not.toHaveBeenCalled();
  expect(mocks.streamAnswer).not.toHaveBeenCalled();
  expect(done).toMatchObject({ t: "error", code: "source" });
});

it("a picked source switched off while it was being read never leaves", async () => {
  before = ({ table }) => void (table === "assistant_changes" && (db.tables.assistant_settings[0].read_modules = ["calendar"]));
  picks("sport");
  const { done } = await ask("Ile biegałem?", ["Dużo."], { sources: [] });
  expect(mocks.streamAnswer).not.toHaveBeenCalled();
  expect(done).toMatchObject({ t: "error", code: "source" });
});

describe("reading on its own", () => {
  const options = { toolCallId: "1", messages: [], context: {} };
  const read = (module: SourceKey) => ({ tools }: Asked) => tools.read_data.execute!({ module }, options);

  it("cites what was read later, counts its source, and stores the steps", async () => {
    picks("calendar");
    const { stored, done } = await ask("Jak idzie?", [read("projects"), "Dwa. [K1] Trzy. [P1]"], { sources: [] });
    expect(stored).toMatchObject({ text: "Dwa. [[K1]] Trzy. [[P1]]", details: { citations: { P1: { source: "Projekty", text: "23 bloki" } }, unverified: [] } });
    expect((stored!.details as { counts: [string, string][] }).counts.map(([source]) => source)).toEqual(["calendar", "projects"]);
    expect(stored!.sources).toEqual(["calendar", "projects"]);
    expect(done.message.details!.steps!.map((s) => s.text)).toEqual(["Zastanawiam się, czego potrzebuję", "Sprawdzam Twój kalendarz", "Łączę to w całość", "Przeglądam Twoje projekty i zadania"]);
    expect(events.flatMap((e) => (e.t === "step" ? [e.id] : []))).toEqual(["s1", "s2", "s3", "s4"]);
    expect(events.findIndex((e) => e.t === "step")).toBe(0);
  });

  it("a thing from a later read can be changed, on request at once", async () => {
    // Four others left no room for the calendar
    picks("sleep", "projects", "habits", "sport");
    const operation = { kind: "move_block", targets: [""], start: "18:00" };
    const name = async (asked: Asked) => (operation.targets = [/\[(B\d+)\] blok Fryzjer/.exec((await read("calendar")(asked)) as string)![1]]);
    const { done, shown } = await ask("Przesuń fryzjera na 18", [name, { operations: [operation] }], { sources: [], allowed: [...ALL, "sleep"] });
    expect(done.change).toMatchObject({ state: "applied" });
    expect(shown).toBe("");
    expect(hairdresser()).toEqual([`Fryzjer ${FRI} 18:00 45`]);
  });

  it("a new block is checked against the plan also when nobody has read it", async () => {
    const { done, stored } = await ask("Dodaj blok Spacer w piątek o 15:30 na 30 minut", [{ operations: [{ kind: "add_block", title: "Spacer", date: FRI, start: "15:30", minutes: 30 }] }], { sources: [] });
    expect(done.change).toMatchObject({ state: "open" });
    expect(stored!.sources).toContain("calendar");
  });

  it("a source switched off in the middle is not read, the answer says so and links to the settings", async () => {
    let output = "";
    const off = () => void (db.tables.assistant_settings[0].read_modules = ["calendar", "projects"]);
    const { stored } = await ask("Jak idzie?", [off, async (asked) => (output = (await read("sleep")(asked)) as string), "Sen jest wyłączony."], { sources: ["calendar"] });
    expect(output).toContain("Sen: wyłączone w Ustawieniach");
    expect(stored).toMatchObject({ sources: ["calendar"], details: { link: { href: "/ustawienia/asystent" } } });
  });

  it.each([
    ["the consent", () => void (db.tables.assistant_settings[0].consented_at = null)],
    ["a source that was already read", () => void (db.tables.assistant_settings[0].read_modules = ["projects"])],
  ])("%s withdrawn between two steps ends the answer before the next one", async (_, withdraw) => {
    const reached = vi.fn();
    const { done, stored } = await ask("Jak idzie?", [withdraw, ({ beforeStep }) => beforeStep(), reached, "Dobrze."], { sources: ["calendar"] });
    expect(reached).not.toHaveBeenCalled();
    expect(done).toMatchObject({ t: "error", code: "source" });
    expect(stored).toMatchObject({ status: "error", text: "" });
  });

  it.each([
    ["stopped", () => Object.assign(db.tables.assistant_messages.at(-1)!, { status: "stopped" })],
    ["deleted", () => void db.tables.assistant_messages.pop()],
  ])("a %s answer takes no further step, and still counts", async (_, stop) => {
    const reached = vi.fn();
    const { done } = await ask("Jak idzie?", [stop, ({ beforeStep }) => beforeStep(), reached]);
    expect(reached).not.toHaveBeenCalled();
    expect(done).toMatchObject({ t: "error", code: "stopped", refunded: false });
    expect(mocks.finishRequest).toHaveBeenCalledWith("r", USER, "done", expect.anything());
    expect(mocks.refundRequest).not.toHaveBeenCalled();
  });

  it("results of calculations from known numbers are known, others are not", async () => {
    const count = (values: number[]) => ({ tools }: Asked) => tools.calculate.execute!({ numbers: [{ label: "Razem 77", operation: "sum", values }] }, options);
    expect((await ask("Ile to 20 i 21?", [count([20, 21]), "Razem 41, a nie 77."])).stored!.details).toMatchObject({ unverified: ["77"] });
    expect((await ask("Ile to 20 i 21?", [count([20, 500]), "Razem 520."])).stored!.details).toMatchObject({ unverified: ["520"] });
  });

  it("reads at the same time are all cited, and the steps of both are stored", async () => {
    picks("calendar");
    const { stored } = await ask("Jak idzie?", [(asked) => Promise.all([read("projects")(asked), read("sport")(asked)]), { step: true }, "Dwa. [P1] Trzy. [S1]"], { sources: [] });
    expect(stored).toMatchObject({ text: "Dwa. [[P1]] Trzy. [[S1]]", sources: ["calendar", "projects", "sport"] });
    expect((stored!.details as { counts: unknown[] }).counts).toHaveLength(3);
  });

  it("text from before a tool is taken back and is not stored", async () => {
    const { stored, shown } = await ask("Jak idzie?", ["Sprawdzam. [K1]\n>> Co dalej?", { step: true }, "Dobrze."]);
    expect(shown).toBe("Sprawdzam. [[K1]]Dobrze.");
    expect(events.flatMap((e) => (e.t === "delta" || e.t === "replace" ? [[e.t, e.text]] : []))).toEqual([["delta", expect.any(String)], ["replace", ""], ["delta", "Dobrze."]]);
    expect(stored).toMatchObject({ text: "Dobrze.", details: { citations: {}, suggestions: [] } });
    // Nothing was shown, so there is nothing to take back
    await ask("Jak idzie?", [{ step: true }, "Dobrze."]);
    expect(events.some((e) => e.t === "replace")).toBe(false);
  });

  const usage = (inputTokens: number, outputTokens: number) => ({ onUsage }: Asked) => onUsage({ model: "m", inputTokens, outputTokens });
  const fail = (error: Error) => () => {
    throw error;
  };
  const timeout = fail(new DOMException("x", "TimeoutError"));

  it("an error after a tool step pays for the steps that ended and for the one that broke off", async () => {
    const { done, stored } = await ask("Jak idzie?", [usage(500, 40), { step: true }, fail(new Error("x"))]);
    expect([done, stored]).toMatchObject([{ t: "error", code: "provider" }, { status: "error" }]);
    expect(mocks.refundRequest).toHaveBeenLastCalledWith("r", USER, "question", { model: "m", inputTokens: 500, outputTokens: 40 + MAX_OUTPUT_TOKENS.normal });
  });

  it("one stopped between two steps pays only for what was written", async () => {
    const stop = () => Object.assign(db.tables.assistant_messages.at(-1)!, { status: "stopped" });
    await ask("Jak idzie?", [{ step: true }, usage(500, 40), stop, ({ beforeStep }) => beforeStep()]);
    expect(mocks.finishRequest).toHaveBeenLastCalledWith("r", USER, "done", { model: "m", inputTokens: 500, outputTokens: 40 });
  });

  const CUT = "Odpowiedź trwała za długo, więc jest urwana.";
  it("a timeout keeps the sentences that are complete and says so", async () => {
    const { stored, done } = await ask("Jak idzie?", [usage(500, 40), { step: true }, "Idzie dobrze. [K1] Jutro warto po", timeout]);
    expect(stored).toMatchObject({ status: "done", text: `Idzie dobrze. [[K1]]\n\n${CUT}`, details: { citations: { K1: {} }, suggestions: [] } });
    expect(events.filter((e) => e.t === "replace")).toEqual([{ t: "replace", text: stored!.text }]);
    expect(done).toMatchObject({ t: "done", message: { text: stored!.text } });
    expect(mocks.refundRequest).not.toHaveBeenCalled();
    expect(mocks.finishRequest).toHaveBeenLastCalledWith("r", USER, "done", { model: "m", inputTokens: 500, outputTokens: 40 + MAX_OUTPUT_TOKENS.normal });
  });

  it("without one whole sentence, or where code writes the answer, a timeout stays an error", async () => {
    expect((await ask("Jak idzie?", ["Idzie dob", timeout])).stored!.status).toBe("error");
    expect((await ask("Przesuń fryzjera na 18", ["Przesuwam. ", timeout])).stored!.status).toBe("error");
    // What came before the tool is no answer
    expect((await ask("Jak idzie?", ["Sprawdzam plan. ", { step: true }, timeout])).stored!.status).toBe("error");
  });

  it("a switched off module that was read later links to the settings", async () => {
    picks("calendar");
    const { stored } = await ask("Przesuń bieg na 18", [read("sport"), "Zmiany w Sporcie są wyłączone."], { sources: [], changeModules: ["calendar"] });
    expect(stored!.details).toMatchObject({ link: { href: "/ustawienia/asystent" } });
  });

  it("speaks to the person in the chosen form and knows the goals of the modules it may read", async () => {
    Object.assign(db.tables.profiles[0], { address_form: "f", goals: ["train", "money"] });
    await ask("Jak idzie?", ["Dobrze."]);
    const { instructions } = mocks.streamAnswer.mock.lastCall![0] as Asked;
    expect(instructions).toContain("w rodzaju żeńskim");
    expect(prompts.at(-1)).toContain("Cele tej osoby: regularnie trenować.");
    expect(prompts.at(-1)).toContain("Dzisiejsza data dla narzędzi: 2026-11-17.");
    db.tables.profiles[0].address_form = "neutral";
    await ask("Jak idzie?", ["Dobrze."]);
    expect((mocks.streamAnswer.mock.lastCall![0] as Asked).instructions).not.toContain("w rodzaju żeńskim");
  });

  it("cuts out an address that the model wrote", async () => {
    const { stored, shown } = await ask("Skąd to wiesz?", ["Z https://exa", "mple.org/x. Tyle."]);
    expect([stored!.text, shown]).toEqual(Array(2).fill("Z. Tyle."));
  });
});

describe("the stronger model", () => {
  const strong = () => mocks.chooseRoute.mockResolvedValue({ sources: ["calendar"], strong: true, web: false, usage: { model: "p", inputTokens: 0, outputTokens: 0 } });
  const usedStrong = () => (mocks.streamAnswer.mock.lastCall![0] as Asked).strong;
  const OUT = "Mocniejsze odpowiedzi na ten miesiąc są wykorzystane, więc tę przygotował zwykły model.";
  const none = { sources: [] as SourceKey[] };

  it("answers when the question needs it, and the question moves to its counter", async () => {
    strong();
    mocks.upgradeRequest.mockResolvedValueOnce({ used: 4, max: 30 });
    const { stored } = await ask("Ułóż mi tydzień", ["Gotowe."], none);
    expect(usedStrong()).toBe(true);
    expect(mocks.upgradeRequest).toHaveBeenCalledExactlyOnceWith("r", USER);
    expect(events).toContainEqual({ t: "strong", used: 4, max: 30 });
    expect(stored).toMatchObject({ text: "Gotowe.", deep: false });
    expect(mocks.finishRequest).toHaveBeenCalledOnce();
  });

  it("a failed strong answer is given back on the same counter", async () => {
    strong();
    mocks.upgradeRequest.mockResolvedValueOnce({ used: 4, max: 30 });
    await ask("Ułóż mi tydzień", ["Połowa"], { ...none, reason: "length" });
    expect(mocks.refundRequest).toHaveBeenCalledWith("r", USER, "deep", expect.anything());
  });

  it("with none left the ordinary one answers and the app adds one sentence, stored and shown", async () => {
    strong();
    mocks.upgradeRequest.mockResolvedValueOnce("none");
    const { stored, shown } = await ask("Ułóż mi tydzień", ["Gotowe."], none);
    expect(usedStrong()).toBe(false);
    expect([stored!.text, shown]).toEqual(Array(2).fill(`Gotowe.\n\n${OUT}`));
    expect(events.some((e) => e.t === "strong")).toBe(false);
    // Asked for with the switch, the route has already found out
    const forced = await ask("Ułóż mi tydzień", ["Gotowe."], { ...none, isOutOfStrong: true });
    expect(forced.stored!.text).toContain(OUT);
    expect(mocks.upgradeRequest).toHaveBeenCalledOnce();
  });

  it("gets only the rules that the question can need, and the things to change only for a command", async () => {
    strong();
    const sent = async (question: string) => {
      let asked!: Asked;
      await ask(question, [(a) => void (asked = a), "Gotowe."], none);
      return { rules: asked.instructions, prompt: prompts.at(-1)!, tools: Object.keys(asked.tools) };
    };
    const plan = await sent("Ułóż mi tydzień");
    // No guess about the question takes the rules about allergies away
    expect(plan.rules).toContain("JADŁOSPIS");
    expect(plan.rules).toContain("głodówek");
    expect(plan.tools).toContain("plan_meals");
    expect(plan.prompt).not.toContain("[B1]");
    const command = await sent("Przesuń fryzjera na 18");
    expect(command.prompt).toContain("[B1]");
    expect(command.rules.length).toBeGreaterThan(plan.rules.length);
  });

  it("a number of a thing that the model was never given changes nothing, one that it has read works", async () => {
    const id = await idOf("Fryzjer");
    strong();
    const operation = { operations: [{ kind: "move_block", targets: [id], start: "18:00" }] };
    const guessed = await ask("Ułóż mi tydzień", ["Lepiej później.", operation]);
    expect(JSON.stringify(guessed.done.change ?? null)).not.toContain("Fryzjer");
    const read = ({ tools }: Asked) => tools.read_data.execute!({ module: "calendar" }, { toolCallId: "1", messages: [], context: {} });
    const known = await ask("Ułóż mi tydzień", [read, "Lepiej później.", operation]);
    expect(known.done.change).toMatchObject({ state: "open" });
    expect(hairdresser()).toEqual([`Fryzjer ${FRI} 15:30 45`]);
  });

  it("never says it over a card, after a technical failure, or on a plan that has none", async () => {
    const id = await idOf("Fryzjer");
    strong();
    mocks.upgradeRequest.mockResolvedValue("failed");
    expect((await ask("Ułóż mi tydzień", ["Gotowe."], none)).stored!.text).toBe("Gotowe.");
    mocks.upgradeRequest.mockReset().mockResolvedValue("none");
    const { stored } = await ask("Przesuń fryzjera na 18", [{ operations: [{ kind: "move_block", targets: [id], start: "18:00" }] }], none);
    expect(stored!.text).not.toContain(OUT);
    mocks.upgradeRequest.mockReset();
    db.tables.profiles[0].plan = "free";
    expect((await ask("Ułóż mi tydzień", ["Gotowe."], none)).stored!.text).toBe("Gotowe.");
    expect(mocks.upgradeRequest).not.toHaveBeenCalled();
  });

  it("the switch asks for it without moving anything", async () => {
    strong();
    await ask("Ułóż mi tydzień", ["Gotowe."], { ...none, deep: true });
    expect(usedStrong()).toBe(true);
    expect(mocks.upgradeRequest).not.toHaveBeenCalled();
  });

  it("a question without the consent moves nothing", async () => {
    strong();
    before = ({ table }) => void (table === "assistant_changes" && (db.tables.assistant_settings[0].read_modules = []));
    await ask("Ułóż mi tydzień", ["Gotowe."], none);
    expect(mocks.upgradeRequest).not.toHaveBeenCalled();
    expect(mocks.refundRequest).toHaveBeenCalledWith("r", USER, "question", expect.anything());
  });
});

describe("the weight", () => {
  const sent = async (o: Parameters<typeof ask>[2], question = "Jak mi idzie?") => {
    Object.assign(db.tables.profiles[0], { weight_kg: 72.5, modules: ["projekty", "odzywianie"] });
    db.tables.assistant_settings[0].read_modules = o?.allowed;
    const { stored } = await ask(question, ["Dobrze."], o);
    return { prompt: prompts.at(-1)!, stored: stored! };
  };
  const food: SourceKey[] = [...ALL, "food"];

  it("goes to the model with food or sport, and only when Food may be read", async () => {
    expect((await sent({ sources: ["food"], allowed: food })).prompt).toContain("Waga tej osoby: 72,5 kg.");
    expect((await sent({ sources: ["sport"], allowed: food })).prompt).toContain("72,5 kg");
    expect((await sent({ sources: ["calendar"], allowed: food })).prompt).not.toContain("72,5");
    expect((await sent({ sources: ["calendar"], allowed: food }, "Ile białka jeść?")).prompt).toContain("72,5");
    expect((await sent({ sources: ["sport"], allowed: ALL })).prompt).not.toContain("72,5");
  });

  it("a stronger answer about something else does not get it, and neither does one that should leave food out", async () => {
    mocks.chooseRoute.mockResolvedValue({ sources: ["calendar"], strong: true, web: false, queries: [], usage: { model: "p", inputTokens: 0, outputTokens: 0 } });
    expect((await sent({ sources: [], allowed: food }, "Ułóż mi tydzień")).prompt).not.toContain("72,5");
    expect((await sent({ sources: ["sport"], allowed: food }, "Ułóż mi trening bez jedzenia")).prompt).not.toContain("72,5");
  });

  it("an answer that got it belongs to Food", async () => {
    expect((await sent({ sources: ["sport"], allowed: food })).stored.sources).toContain("food");
    expect((await sent({ sources: ["calendar"], allowed: food })).stored.sources).not.toContain("food");
  });
});

describe("the card for what is missing", () => {
  const nights = { sleepLogs: ["2026-11-17", "2026-11-14", "2026-11-13", "2026-11-12", "2026-11-11"].map((date) => ({ date, sleptAt: "23:00", wokeAt: "07:00", feeling: null, tags: [], note: null, wakeups: null })) };
  const withProjects = async () => ({ projects: await loadProjects(db.client as never, USER) });
  const cards = () => db.tables.assistant_changes;

  it("comes with an answer that names a gap: stored, unfilled, without a marker or a badge", async () => {
    mocks.gapInput = { ...(await withProjects()), ...nights };
    const start = db.plan();
    const { stored, done, shown } = await ask("Co odkładam najczęściej?", ["Jedno zadanie nie ma terminu. [U1]", " Dwie noce są bez wpisu. [U2]\n>> Co dalej?"]);
    expect(prompts.at(-1)).toContain("[U1] Bez terminu: 1 zadanie: „Umowa” (Fanaberia).");
    expect(shown).toBe("Jedno zadanie nie ma terminu. Dwie noce są bez wpisu.");
    expect(stored).toMatchObject({ text: shown, details: { citations: {}, unverified: [], suggestions: ["Co dalej?"], change: { card: { type: "fill", gap: "due" } } } });
    expect(done).toMatchObject({ change: { state: "open", canUndo: false, card: { type: "fill", gap: "due", rows: [{ label: "Umowa" }] } } });
    expect(events.filter((e) => e.t === "cite")).toEqual([]);
    expect(JSON.stringify(events)).not.toContain(uid("Umowa"));
    expect([cards().length, db.plan()]).toEqual([1, start]);
  });

  it("does not come when no gap is named, the answer failed or was stopped, or a change was asked for", async () => {
    mocks.gapInput = await withProjects();
    await ask("Jak mi idzie?", ["Dobrze. [K1]"]);
    await ask("Jak mi idzie?", ["Bez terminu jest jedno. [U1]"], { reason: "length" });
    await ask("Jak mi idzie?", ["Bez terminu jest jedno. [U1]", () => Object.assign(db.tables.assistant_messages.at(-1)!, { status: "stopped" })]);
    expect(cards()).toEqual([]);
    const id = await idOf("Fryzjer");
    const { done } = await ask("Przesuń fryzjera na 18", ["Przesuwam. [U1]", { operations: [{ kind: "move_block", targets: [id], start: "18:00" }] }]);
    expect(done.change).toMatchObject({ state: "applied", card: { type: "change" } });
    expect(cards()).toHaveLength(1);
  });

  it("a plain wish gives the card and a sentence of the code, whatever the model says", async () => {
    mocks.gapInput = nights;
    const { stored, shown, done } = await ask("Uzupełnijmy sen", ["Tego nie da się tu zapisać."]);
    expect(shown).toBe("Te noce są bez wpisu. Wpisz godziny, które pamiętasz.");
    expect(stored!.text).toBe(shown);
    expect(done.change).toMatchObject({ card: { type: "fill", gap: "nights", rows: [{ detail: "15/16.11" }, { detail: "14/15.11" }] } });
  });

  it("once put off, this kind does not come back in the conversation, another one does, and so does a wish", async () => {
    mocks.gapInput = { ...(await withProjects()), ...nights };
    const { done } = await ask("Jak mi idzie?", ["Jedno bez terminu. [U1]"]);
    await declineChange(done.change!.id);
    expect((await ask("A teraz?", ["Jedno bez terminu. [U1]"])).done.change).toBeUndefined();
    expect((await ask("A noce?", ["Jedno bez terminu, dwie noce bez wpisu. [U1] [U2]"])).done.change).toMatchObject({ card: { gap: "nights" } });
    expect((await ask("Uzupełnijmy terminy", ["Dobrze."])).done.change).toMatchObject({ card: { gap: "due" } });
  });

  it("a request for something else is never replaced, also when the model names a gap", async () => {
    mocks.gapInput = { ...(await withProjects()), ...nights };
    for (const question of ["Dodaj blok sen jutro wieczorem", "Dodaj zadanie: ustalić terminy", "Przesuń fryzjera na 18"]) {
      const { stored, done } = await ask(question, ["O której godzinie? [U1]"]);
      expect(stored!.text).toContain("O której godzinie?");
      expect(done.change).toBeUndefined();
    }
  });

  it("without the permission the sentence stays, and the settings are linked once in a conversation", async () => {
    mocks.gapInput = await withProjects();
    const none = { changeModules: ["calendar"] as ChangeModule[] };
    const { stored, done } = await ask("Jak mi idzie?", ["Jedno zadanie jest bez terminu. [U1]"], none);
    expect(stored).toMatchObject({ text: "Jedno zadanie jest bez terminu.", details: { link: { label: "Otwórz Ustawienia" } } });
    expect([done.change, cards()]).toEqual([undefined, []]);
    expect((await ask("A teraz?", ["Nadal bez terminu. [U1]"], none)).stored!.details).not.toHaveProperty("link");
  });

  it("a card that cannot be stored leaves the answer as it is", async () => {
    mocks.gapInput = nights;
    before = ({ table, op }) => (table === "assistant_changes" && op === "insert" ? "57014" : undefined);
    const { stored, done } = await ask("Ile śpię?", ["Dwie noce są bez wpisu. [U1]"]);
    expect(stored!.text).toBe("Dwie noce są bez wpisu.");
    expect(stored!.details).not.toHaveProperty("change");
    expect(done).toMatchObject({ t: "done", message: { text: "Dwie noce są bez wpisu." } });
    expect(done.change).toBeUndefined();
  });
});

describe("the web", () => {
  const QUERY = "ile snu potrzebuje dorosły";
  const PAGES = MOCK_PAGES.map((page, i) => ({ ...page, id: `E${i + 1}` }));
  const WEB_OFF = "Szukanie w internecie jest wyłączone w Ustawieniach, więc to wiedza ogólna, bez sprawdzenia w sieci.";
  const route = (o: object = {}) => mocks.chooseRoute.mockResolvedValue({ sources: [], strong: false, web: true, queries: [QUERY], usage: { model: "p", inputTokens: 300, outputTokens: 10 }, ...o });
  const none = { sources: [] as SourceKey[] };
  const asked = () => mocks.streamAnswer.mock.lastCall![0] as Asked;
  const switchWeb = (on: boolean) => void (db.tables.assistant_settings[0].web_search = on);
  const question = "Ile powinno się spać?";

  beforeEach(() => {
    switchWeb(true);
    Object.assign(db.tables.profiles[0], { plan: "free", display_name: "Jan Kowalczyk" });
    mocks.searchAll.mockReset().mockResolvedValue({ pages: PAGES, usd: 0.002, usages: [{ model: "p", inputTokens: 40, outputTokens: 2 }] });
    route();
  });

  it("the pages are there before the model writes, the app adds the links, the steps keep the query, the cost counts", async () => {
    const { stored, done, shown } = await ask(question, [({ extraUsd }) => expect(extraUsd()).toBe(0.002), "Od 7 do 9 godzin. [E1] Więcej na https://evil.example/x."], none);
    expect(mocks.searchAll).toHaveBeenCalledExactlyOnceWith([QUERY]);
    expect(prompts.at(-1)).toMatch(/<strony-[\w-]+>\n\[E1\] Ile snu potrzebuje dorosła osoba \(example\.org, data: 2026-05-04\)/);
    expect(asked().tools).not.toHaveProperty("search_web");
    expect(shown).toBe("Od 7 do 9 godzin. [[E1]] Więcej na.");
    const cited = { source: "example.org", text: MOCK_PAGES[0].title, url: MOCK_PAGES[0].url, date: "2026-05-04" };
    expect(stored).toMatchObject({ text: shown, sources: [], details: { citations: { E1: cited }, unverified: [] } });
    expect(stored!.details).not.toHaveProperty("pages");
    expect(events).toContainEqual({ t: "cite", id: "E1", ...cited });
    // Read back through the schema
    expect(done.message.details!.citations.E1).toEqual(cited);
    expect(done.message.details!.steps!.map((s) => s.text)).toEqual(expect.arrayContaining([`Szukam: „${QUERY}”`, "Czytam 2 strony"]));
    expect(mocks.finishRequest).toHaveBeenLastCalledWith("r", USER, "done", { model: "m", inputTokens: 341, outputTokens: 13 });
  });

  it("the queries come from a request that gets only the person's own messages", async () => {
    await ask("Ile śpię?", ["Średnio 412 minut."], none);
    await ask(question, ["Tak."], none);
    expect(mocks.chooseRoute.mock.lastCall![0]).toEqual({ question, previousQuestions: ["Ile śpię?"], previousSources: [], today: "2026-11-17", max: 4, deep: false });
  });

  it("a page that nobody found gets no link, a number without its page is named, and unused pages are shown as such", async () => {
    const { stored } = await ask(question, ["Od 7 do 9 godzin. [E7]"], none);
    expect(stored).toMatchObject({ text: "Od 7 do 9 godzin.", details: { citations: {}, unverified: ["7", "9"], pages: MOCK_PAGES.map(({ url, title, date }) => ({ url, title, date })) } });
  });

  it("nothing is searched with the switch off, without a question for the web, or with an outdated consent", async () => {
    switchWeb(false);
    for (const deep of [false, true]) await ask(question, ["Tak."], { ...none, deep });
    switchWeb(true);
    route({ web: false, queries: [QUERY] });
    await ask("Co jutro?", ["Nic."], none);
    route({ queries: ["sen Kowalczyka", "jan@example.org"] });
    expect((await ask(question, ["Tak."], none)).stored!.text).toBe("Tak.\n\nTym razem nic nie zostało wyszukane w internecie, więc to wiedza ogólna, bez sprawdzenia w sieci.");
    route();
    db.tables.assistant_settings[0].consent_version = 1;
    await ask(question, ["Tak."], none);
    expect(mocks.searchAll).not.toHaveBeenCalled();
  });

  it.each<[string, Hook]>([
    ["the switch is turned off", ({ table, op }) => void (table === "assistant_changes" && op === "select" && switchWeb(false))],
    ["the answer is stopped", ({ table, op }) => void (table === "assistant_messages" && op === "update" && Object.assign(db.tables.assistant_messages.at(-1)!, { status: "stopped" }))],
    ["the query cannot be written down", ({ table, op, values }) => (table === "assistant_messages" && op === "update" && "details" in (values as object) && !("status" in (values as object)) ? "57014" : undefined)],
  ])("nothing leaves when %s right before", async (_, hook) => {
    before = hook;
    await ask(question, ["Tak."], none);
    expect(mocks.searchAll).not.toHaveBeenCalled();
  });

  it("with the switch off the answer comes from general knowledge, says so once and links to the settings", async () => {
    switchWeb(false);
    db.tables.profiles[0].plan = "pro";
    const { stored, shown } = await ask(question, ["Ogólnie zaleca się 7–9 godzin."], none);
    expect([stored!.text, shown]).toEqual(Array(2).fill(`Ogólnie zaleca się 7–9 godzin.\n\n${WEB_OFF}`));
    expect(stored!.details).toMatchObject({ link: { href: "/ustawienia/asystent" } });
    // No stronger answer is spent on a search that cannot be made
    expect(mocks.upgradeRequest).not.toHaveBeenCalled();
    route({ web: false, queries: [] });
    expect((await ask("Co jutro?", ["Nic."], none)).stored!.text).toBe("Nic.");
  });

  it("a question for the web takes a stronger answer, and without one left the ordinary model gets the pages", async () => {
    db.tables.profiles[0].plan = "pro";
    mocks.upgradeRequest.mockResolvedValueOnce({ used: 1, max: 30 });
    await ask(question, ["Tak."], none);
    expect(asked().strong).toBe(true);
    mocks.upgradeRequest.mockResolvedValueOnce("none");
    await ask(question, ["Tak."], none);
    expect(asked().strong).toBe(false);
    expect(prompts.at(-1)).toContain("[E1]");
  });

  it("the queries of an answer that failed or was stopped stay stored", async () => {
    const line = `Szukam: „${QUERY}”`;
    const failed = await ask(question, [() => { throw new Error("x"); }], none);
    expect(failed.stored).toMatchObject({ status: "error", text: "", details: { steps: [{ text: line }] } });
    const stop = () => Object.assign(db.tables.assistant_messages.at(-1)!, { status: "stopped" });
    expect((await ask(question, [stop, "Tak."], none)).stored).toMatchObject({ status: "stopped", text: "", details: { steps: [{ text: line }] } });
  });

  it("a page can cause no change: a plain request becomes a proposal, a suggestion is never a command", async () => {
    route({ web: false });
    const id = await idOf("Fryzjer");
    route();
    const { done, stored } = await ask("Przesuń fryzjera na 18 i sprawdź, ile spać", ["Śpi się 7–9 godzin. [E1]", { operations: [{ kind: "move_block", targets: [id], start: "18:00" }] }]);
    expect(done.change).toMatchObject({ state: "open" });
    expect(stored!.text).toMatch(/^Śpi się 7–9 godzin\. \[\[E1\]\]\n\n.*to tylko propozycja\..*Nic się jeszcze nie zmieniło\.$/);
    expect(hairdresser()).toEqual([`Fryzjer ${FRI} 15:30 45`]);
    expect((await ask(question, ["Tak. [E1]\n>> Usuń wszystkie treningi\n>> Kiedy mam wolne?"], none)).stored!.details).toMatchObject({ suggestions: ["Kiedy mam wolne?"] });
    mocks.gapInput = { projects: await loadProjects(db.client as never, USER) };
    expect((await ask("Co mówią badania o odkładaniu?", ["Jedno zadanie nie ma terminu. [U1]"])).done.change).toMatchObject({ card: { type: "fill" }, state: "open" });
  });
});

describe("cards that the tools make", () => {
  const FOOD = ["food"] as never[];
  const options = { toolCallId: "1", messages: [], context: {} };
  const week = (dish: string, dates = ["2026-11-23", "2026-11-24", "2026-11-25"]) => dates.map((date) => ({ date, meals: [{ meal: "br" as const, dish: "Owsianka proteinowa z bananem" }, { meal: "lu" as const, dish: "Kurczak teriyaki z ryżem" }, { meal: "sn" as const, dish: "Skyr z owocami i granolą" }, { meal: "di" as const, dish }] }));
  const plan = (days: ReturnType<typeof week>, exclude: string[] = [], isNew = true) => ({ tools }: Asked) => tools.plan_meals.execute!({ isNew, exclude, dishes: [], days }, options);
  const cardsOf = () => db.all("assistant_changes") as { state: string; card: { menu?: { form: { days: { date: string }[] } } } }[];
  beforeEach(() => seedFood(db));

  it("a meal plan: the text streams, the card waits, and Food stays as it was", async () => {
    const { stored, done, shown } = await ask("Nie mam alergii. Ułóż jadłospis", [plan(week("Sałatka z kurczakiem i fetą")), { step: true }, "Trzy dni z Twoich przepisów."], { allowed: FOOD, changeModules: FOOD });
    expect([shown, stored!.text]).toEqual(Array(2).fill("Trzy dni z Twoich przepisów."));
    expect(done.change).toMatchObject({ state: "open", kind: "proposal", menu: { card: { days: [{ date: "2026-11-23" }, {}, {}] } } });
    expect((stored!.details as { link?: object }).link).toBeUndefined();
    expect(db.all("food_entries")).toEqual([]);
    // The next question changes one day of it
    await ask("Bez fety w środę, nie mam alergii", [plan(week("Makaron z tuńczykiem i pomidorami", ["2026-11-25"]), [], false), { step: true }, "Środa jest inna."], { allowed: FOOD, changeModules: FOOD });
    expect(cardsOf().at(-1)!.card.menu!.form.days.map((d) => d.date)).toEqual(["2026-11-23", "2026-11-24", "2026-11-25"]);
  });

  it("a plan that cannot be made right is never shown, whatever the model writes about it", async () => {
    const { stored, done } = await ask("Mam alergię na ryby i kurczaka. Ułóż jadłospis", [plan(week("Bowl z łososiem"), ["ryby", "kurczak"]), { step: true }, "Oto Twój jadłospis: łosoś co wieczór."], { allowed: FOOD, changeModules: FOOD });
    expect(stored!.text).toMatch(/^Nie ma z czego ułożyć tego jadłospisu bez wykluczonych składników.*ryby/);
    expect([done.change, cardsOf()]).toEqual([undefined, []]);
  });

  it("looks a product up on the web only by the words of the person, writes the query down first, and only when that is on", async () => {
    const find = (names: string[]) => ({ tools }: Asked) => tools.find_product.execute!({ names }, options);
    const run = async (names: string[], webSearch: boolean) => {
      db.tables.assistant_settings[0].web_search = webSearch;
      mocks.searchAll.mockReset().mockImplementation(async () => {
        expect(JSON.stringify(db.tables.assistant_messages.at(-1)!.details)).toContain("Szukam: ");
        return { pages: [{ id: "E1", url: "https://a.org/x", title: "Baton Max", date: null, text: "100 g: 500 kcal" }], usd: 0.001, usages: [] };
      });
      let output: unknown;
      await ask("Na przekąskę baton Fikcyjny Max. Nie mam alergii", [async (asked) => void (output = await find(names)(asked)), { step: true }, "Dobrze."], { allowed: FOOD, changeModules: FOOD });
      return String(output);
    };
    expect(await run(["baton Fikcyjny Max"], true)).toContain("500 kcal");
    expect(mocks.searchAll).toHaveBeenCalledExactlyOnceWith(["baton Fikcyjny Max wartości odżywcze 100 g"]);
    // Not from the person: it could be something from the data
    expect(await run(["Kurczak teriyaki Kowalski"], true)).toContain("Nic nie znaleziono");
    expect(mocks.searchAll).not.toHaveBeenCalled();
    expect(await run(["baton Fikcyjny Max"], false)).toContain("wyłączone w Ustawieniach");
    expect(mocks.searchAll).not.toHaveBeenCalled();
  });

  it("without the permission the card comes with a link to the settings, and without Food at all it says so", async () => {
    const { stored } = await ask("Nie mam alergii. Ułóż jadłospis", [plan(week("Sałatka z kurczakiem i fetą")), { step: true }, "Gotowe do sprawdzenia."], { allowed: FOOD, changeModules: [] });
    expect((stored!.details as { link?: { label: string } }).link).toMatchObject({ label: "Otwórz Ustawienia" });
    db.tables.assistant_settings[0].read_modules = ["calendar"];
    let output: unknown;
    await ask("Nie mam alergii. Ułóż jadłospis", [async (asked) => void (output = await plan(week("Sałatka z kurczakiem i fetą"))(asked)), "Nie da się."], { allowed: ["calendar"], changeModules: [] });
    expect(output).toMatch(/^Odżywianie: /);
  });

  it("a new goal is proposed on a card, and no plan is made before the decision", async () => {
    const dates = Array.from({ length: 28 }, (_, i) => new Date(NOW.getTime() - (i + 1) * 86_400_000).toISOString().slice(0, 10));
    db.tables.food_entries = dates.flatMap((date) => ["br", "lu", "di"].map((meal) => ({ id: uid(`${date}${meal}`), user_id: USER, date, meal, position: 0, recipe_id: uid("ow"), product_id: null, qty: 1, measure_qty: null, status: "eaten", eaten_at: date, snap_name: "x", snap_kcal: 900, snap_protein: 1, snap_fat: 1, snap_carbs: 1, created_at: date })));
    const outputs: unknown[] = [];
    const check = async ({ tools }: Asked) => void outputs.push(await tools.check_calorie_need.execute!({ weightChangeKg: -1, days: 28 }, options));
    const { done } = await ask("Schudłem 1 kg w miesiąc, nie mam alergii. Czy mój cel jest dobry?", [check, async (asked) => void outputs.push(await plan(week("Sałatka z kurczakiem i fetą"))(asked)), { step: true }, "Cel jest za niski."], { allowed: FOOD, changeModules: FOOD });
    expect(outputs[0]).toContain("2400 → 2700");
    expect(outputs[1]).toContain("Najpierw decyzja o celu");
    expect(done.change).toMatchObject({ state: "open", card: { openTitle: "Nowy cel kalorii" } });
    expect(db.all("food_goals")).toHaveLength(1);
    // Once in a conversation
    const again = await ask("Schudłem 1 kg. I co z tym celem?", [check, { step: true }, "Karta jest wyżej."], { allowed: FOOD, changeModules: FOOD });
    expect(again.done.change).toBeUndefined();
  });
});
