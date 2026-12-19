import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Hook } from "@/test-utils/memory-supabase";
import type { AnswerPart } from "./model";

const mocks = vi.hoisted(() => ({ createClient: vi.fn(), streamAnswer: vi.fn(), chooseSources: vi.fn(), gapInput: {} as object, finishRequest: vi.fn(), refundRequest: vi.fn(async () => ({ refunded: true })) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("./model", () => ({ streamAnswer: mocks.streamAnswer, chooseSources: mocks.chooseSources }));
vi.mock("./requests", () => ({ finishRequest: mocks.finishRequest, refundRequest: mocks.refundRequest }));
vi.mock("./context/load-context", async (original) => ({
  ...(await original<object>()),
  startContext: () => async (sources: string[]) => ({ header: "Dziś jest wtorek, 17 listopada 2026, godzina 16:00.", contexts: sources.map((source) => ({ source, label: source, count: "", facts: [{ id: "K1", text: "23 bloki" }] })), links: [], gapInput: { clock: { today: "2026-11-17", nowMin: 960 }, calendar: null, projects: null, habits: null, sleepLogs: null, ...mocks.gapInput } }),
}));

import { loadProjects } from "@/features/projects/load-projects";
import { declineChange, undoChange } from "./changes/change-actions";
import { FRI, NOW, planDb, SAT, THU, uid, USER } from "./changes/test-plan";
import { ALL_SOURCES } from "./eval/picks";
import type { ChangeModule, SourceKey } from "./sources";
import { writeAnswer, type AnswerEvent } from "./write-answer";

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
  mocks.chooseSources.mockResolvedValue({ sources: [], usage: { model: "p", inputTokens: 0, outputTokens: 0 } });
  db = planDb({ before: (query) => before?.(query) });
  db.tables.assistant_conversations = [{ id: TALK, user_id: USER, title: "A", sources: ALL, last_message_at: NOW.toISOString() }];
  mocks.createClient.mockImplementation(async () => db.client);
});
afterEach(() => void vi.useRealTimers());

type Say = string | (() => void) | { operations: unknown[] };
let seq = 0;
// One question with what the model answers; a function runs in the middle of the stream
async function ask(question: string, says: Say[], { sources = ALL, allowed = ALL, changeModules = ALL, deep = false, reason }: { reason?: string; sources?: SourceKey[]; allowed?: SourceKey[]; changeModules?: ChangeModule[]; deep?: boolean } = {}) {
  events = [];
  db.tables.assistant_settings[0].change_modules = changeModules;
  const [questionId, messageId] = [uid(`q${++seq}`), uid(`a${seq}`)];
  const row = { conversation_id: TALK, user_id: USER, status: "done", text: "", deep, sources: [], details: {}, rating: null, created_at: new Date().toISOString() };
  db.tables.assistant_messages.push({ ...row, id: questionId, seq: seq * 2, role: "user", text: question }, { ...row, id: messageId, seq: seq * 2 + 1, role: "assistant", status: "pending" });
  mocks.streamAnswer.mockImplementationOnce(async function* ({ messages }: { messages: { content: string }[] }): AsyncGenerator<AnswerPart> {
    prompts.push(messages.map((m) => m.content).join("\n---\n"));
    let called = false;
    for (const part of says) {
      if (typeof part === "string") yield { type: "text", text: part };
      else if (typeof part === "function") part();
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

it("a deep analysis and a conversation without a source that can be changed get no tool", async () => {
  await ask("Podsumuj", ["Idzie dobrze."], { deep: true });
  expect(mocks.streamAnswer.mock.lastCall![0].canChange).toBe(false);
  await ask("Podsumuj", ["Idzie dobrze."], { sources: ["sleep"] });
  expect(mocks.streamAnswer.mock.lastCall![0].canChange).toBe(false);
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
const picks = (...sources: SourceKey[]) => mocks.chooseSources.mockResolvedValue({ sources, usage: { model: "p", inputTokens: 0, outputTokens: 0 } });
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
  expect(mocks.chooseSources.mock.lastCall![0]).toMatchObject({ previousQuestion: "A co z projektami?", previousSources: ["projects"] });
  db.tables.assistant_messages.at(-1)!.status = "error";
  await ask("A teraz?", ["Też."], { sources: [] });
  expect(mocks.chooseSources.mock.lastCall![0]).toMatchObject({ previousQuestion: "A w zeszłym tygodniu?", previousSources: [] });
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
  mocks.chooseSources.mockResolvedValueOnce({ sources: ["calendar"], usage: { model: "p", inputTokens: 300, outputTokens: 10 } });
  before = ({ table }) => (table === "assistant_changes" ? void (db.tables.assistant_settings[0].read_modules = []) : undefined);
  await ask("Co jutro?", ["Nic."], { sources: [] });
  expect(mocks.refundRequest).toHaveBeenCalledWith("r", USER, "question", { model: "p", inputTokens: 300, outputTokens: null });
});

it("the tokens of the pick are added to those of an answer that broke off", async () => {
  mocks.chooseSources.mockResolvedValueOnce({ sources: [], usage: { model: "p", inputTokens: 300, outputTokens: 10 } });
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
  mocks.chooseSources.mockResolvedValueOnce({ sources: ["calendar", "money"], usage: { model: "p", inputTokens: 300, outputTokens: 10 } });
  await ask("W czym przesadzam?", ["W niczym."], { sources: [] });
  expect(mocks.chooseSources).toHaveBeenLastCalledWith({ question: "W czym przesadzam?", previousQuestion: "Ile biegałem?", previousSources: ["sport"], max: 4, deep: false });
  expect(readSources()).toEqual(["calendar"]);
  expect(mocks.finishRequest).toHaveBeenLastCalledWith("r", USER, "done", { model: "m", inputTokens: 301, outputTokens: 11 });
});

it("a failed pick falls back to the calendar and the projects", async () => {
  mocks.chooseSources.mockRejectedValueOnce(new Error("timeout"));
  const { stored } = await ask("W czym przesadzam?", ["W niczym."], { sources: [] });
  expect(readSources()).toEqual(["calendar", "projects"]);
  expect(stored!.status).toBe("done");
});

it("after a withdrawn consent not even the question leaves for the pick", async () => {
  db.tables.assistant_settings[0].consented_at = null;
  const { done } = await ask("W czym przesadzam?", ["W niczym."], { sources: [] });
  expect(mocks.chooseSources).not.toHaveBeenCalled();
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
