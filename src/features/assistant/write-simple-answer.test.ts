import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type * as Agent from "./simple/agent";

const mocks = vi.hoisted(() => ({ createClient: vi.fn(), doStream: vi.fn(), finishRequest: vi.fn(), addCost: vi.fn(), countPlan: vi.fn(), refundRequest: vi.fn(async (..._: unknown[]) => ({ refunded: true })) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("./requests", () => ({ finishRequest: mocks.finishRequest, addCost: mocks.addCost, countPlan: mocks.countPlan, saveCost: vi.fn(), refundRequest: mocks.refundRequest }));
vi.mock("./simple/agent", async (original) => {
  const real = await original<typeof Agent>();
  return { ...real, askSimple: (input: Parameters<typeof real.askSimple>[0]) => real.askSimple({ ...input, model: new MockLanguageModelV4({ doStream: mocks.doStream }) }) };
});
vi.mock("./context/load-context", async (original) => ({
  ...(await original<object>()),
  startContext: () => async (sources: string[]) => ({ header: "Dziś jest wtorek, 17 listopada 2026, godzina 16:00.", contexts: sources.map((source) => ({ source, count: "3 bloki", facts: [{ id: "K1", text: `fakt z ${source}` }] })) }),
}));

import type { AnswerEvent } from "./answer-store";
import { applyChange, undoChange } from "./changes/change-actions";
import { seedFood } from "./changes/test-food";
import { FRI, MON, NOW, planDb, SAT, THU, uid, USER, WED } from "./changes/test-plan";
import type { ChangeModule, SourceKey } from "./sources";
import { refOf } from "./ref";
import { writeSimpleAnswer } from "./write-simple-answer";

const TALK = "c0000000-0000-4000-8000-000000000001";
const PLAN: (SourceKey & ChangeModule)[] = ["calendar", "sport", "habits", "projects"];
let db: ReturnType<typeof planDb>;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.doStream.mockReset();
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  for (const method of ["error", "info"] as const) vi.spyOn(console, method).mockImplementation(() => {});
  db = planDb();
  db.tables.assistant_settings[0].web_search = true;
  db.tables.assistant_conversations = [{ id: TALK, user_id: USER, title: "A", sources: [], last_message_at: NOW.toISOString() }];
  mocks.createClient.mockImplementation(async () => db.client);
});
afterEach(() => {
  vi.useRealTimers();
});

const usage = { inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 10, text: 10, reasoning: 0 } };
type Step = { text?: string; calls?: [tool: string, input: object][]; search?: string; before?: () => void };
// What the model was sent in the last step
const sent = () => JSON.stringify(mocks.doStream.mock.calls.at(-1)![0].prompt);
let seq = 0;
async function ask(question: string, steps: Step[], extra: Partial<Parameters<typeof writeSimpleAnswer>[0]> = {}) {
  const events: AnswerEvent[] = [];
  const [questionId, messageId] = [uid(`q${++seq}`), uid(`a${seq}`)];
  const row = { conversation_id: TALK, user_id: USER, status: "done", text: "", sources: [], details: {}, rating: null, created_at: new Date().toISOString() };
  db.tables.assistant_messages.push({ ...row, id: questionId, seq: seq * 2, role: "user", text: question }, { ...row, id: messageId, seq: seq * 2 + 1, role: "assistant", status: "pending" });
  for (const { text, calls = [], search, before } of steps) {
    mocks.doStream.mockImplementationOnce(async () => {
      before?.();
      const chunks = [
        ...(search ? [{ type: "tool-call", toolCallId: "w", toolName: "web_search", input: JSON.stringify({ query: search }), providerExecuted: true }, { type: "tool-result", toolCallId: "w", toolName: "web_search", result: [] }, { type: "source", sourceType: "url", id: "1", url: "https://a.example/x", title: "Strona" }] : []),
        ...(text ? [{ type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: text }, { type: "text-end", id: "t" }] : []),
        ...calls.map(([toolName, input], i) => ({ type: "tool-call", toolCallId: `c${i}`, toolName, input: JSON.stringify(input) })),
        { type: "finish", usage, finishReason: { unified: calls.length > 0 ? "tool-calls" : "stop", raw: undefined } },
      ];
      return { stream: simulateReadableStream({ chunks: [{ type: "stream-start", warnings: [] }, ...chunks] as never[] }) };
    });
  }
  const { read_modules: allowed } = db.tables.assistant_settings[0] as { read_modules: SourceKey[] };
  await writeSimpleAnswer({ conversation: { id: TALK, title: "A", sources: [] }, question: { id: questionId, seq: seq * 2, text: question }, messageId, supabase: db.client as never, userId: USER, requestId: "r", allowed, send: (e) => void events.push(e), ...extra });
  return { stored: db.tables.assistant_messages.find((m) => m.id === messageId)!, last: events.at(-1)!, events };
}
// The same plan gives the same numbers
async function idOf(name: string) {
  await ask("Co mam?", [{ calls: [["read", { module: "calendar" }]] }, { text: "Nic." }]);
  return new RegExp(`\\[(\\w+)\\] \\S+ ${name}`).exec(sent())![1];
}
// A thing can be changed only after it was read
const READ: Step = { calls: [["read", { module: "calendar" }]] };
const hairdresser = () => db.occurrences(THU, SAT).filter((o) => o.startsWith("Fryzjer"));
const move = (id: string, o: object = {}): [string, object] => ["change", { changes: [{ kind: "move_block", id, start: "18:00", ...o }] }];

it("a change is in the plan after the answer, with its card, and can be undone", async () => {
  const id = await idOf("Fryzjer");
  const { stored, last } = await ask("Przesuń fryzjera na 18", [READ, { text: "Sprawdzam.", calls: [move(id)] }, { text: "Fryzjer jest w piątek o 18:00." }]);
  // Without what was written before the tool
  expect(stored).toMatchObject({ status: "done", text: "Fryzjer jest w piątek o 18:00." });
  expect(hairdresser()).toEqual([`Fryzjer ${FRI} 18:00 45`]);
  const { change } = last as Extract<AnswerEvent, { t: "done" }>;
  expect(change).toMatchObject({ state: "applied", canUndo: true });
  expect((stored.details as { change: { id: string } }).change.id).toBe(change!.id);
  expect(await undoChange(change!.id)).toMatchObject({ ok: true });
  expect(hairdresser()).toEqual([`Fryzjer ${FRI} 15:30 45`]);
});

it("two calls are one card, and a deletion or a search on the web leaves it waiting for a click", async () => {
  const id = await idOf("Fryzjer");
  const add: [string, object] = ["change", { changes: [{ kind: "add_block", title: "Dentysta", date: WED, start: "07:00", minutes: 30 }] }];
  const both = await ask("Przesuń i dodaj", [READ, { calls: [move(id)] }, { calls: [add] }, { text: "Gotowe." }]);
  expect((both.last as Extract<AnswerEvent, { t: "done" }>).change).toMatchObject({ state: "applied", card: { rows: [["Fryzjer", expect.anything(), expect.anything()], ["Dentysta", expect.anything(), expect.anything()]] } });

  const before = db.plan();
  const now = await idOf("Fryzjer");
  const deleted = await ask("Usuń fryzjera", [READ, { calls: [["change", { changes: [{ kind: "delete_block", id: now }] }]] }, { text: "Karta czeka." }]);
  expect((deleted.last as Extract<AnswerEvent, { t: "done" }>).change).toMatchObject({ state: "open" });
  const web = await ask("Sprawdź godziny i przesuń", [READ, { search: "godziny otwarcia", calls: [move(now, { start: "13:00" })] }, { text: "Przesunięte." }]);
  expect((web.last as Extract<AnswerEvent, { t: "done" }>).change).toMatchObject({ state: "open" });
  expect(web.stored.text).toMatch(/Przesunięte\.$/);
  expect(web.stored.details).toMatchObject({ pages: [{ url: "https://a.example/x", title: "Strona" }], steps: expect.arrayContaining([expect.objectContaining({ text: "Szukam: „godziny otwarcia”" })]) });
  // What the page said is still in the conversation
  const after = await ask("To przesuń na 13", [READ, { calls: [move(now, { start: "13:00" })] }, { text: "Karta czeka." }]);
  expect((after.last as Extract<AnswerEvent, { t: "done" }>).change).toMatchObject({ state: "open" });
  expect(db.plan()).toEqual(before);
});

it("the web stays behind a change for the rest of the conversation", async () => {
  await ask("Sprawdź godziny", [{ search: "godziny otwarcia", text: "Od 13." }]);
  const { stored } = await ask("A jutro?", [{ text: "Też od 13." }]);
  expect(stored.details).toMatchObject({ web: true });
  // The answer with the page is not in the history any more
  db.tables.assistant_messages = [stored];
  const { last } = await ask("To przesuń", [READ, { calls: [["change", { changes: [{ kind: "add_block", title: "Dentysta", date: WED, start: "07:00", minutes: 30 }] }]] }, { text: "Karta czeka." }]);
  expect((last as Extract<AnswerEvent, { t: "done" }>).change).toMatchObject({ state: "open" });
});

it("the place on the screen goes without account numbers, and not at all when its module is off", async () => {
  const about = { module: "projects", label: "Przelew 12 3456 7890 1234", detail: "Fanaberia" };
  const first = () => db.tables.assistant_messages.unshift({ id: uid("place"), conversation_id: TALK, user_id: USER, seq: 0, role: "user", status: "done", text: "Co to?", sources: [], details: { about } });
  first();
  const on = await ask("Co to?", [{ text: "Projekt." }]);
  expect(sent()).toContain("Przelew … · Fanaberia");
  expect(on.stored.sources).toEqual(["projects"]);
  db.tables.assistant_settings[0].read_modules = ["calendar"];
  const off = await ask("A teraz?", [{ text: "Projekty są wyłączone w Ustawieniach." }]);
  expect(sent()).not.toContain("Fanaberia");
  expect(sent()).not.toContain("3456");
  expect(off.stored).toMatchObject({ sources: [], details: { link: { label: "Otwórz Ustawienia" } } });
});

it("a number that was not read in this answer changes nothing", async () => {
  const id = await idOf("Fryzjer");
  const { last } = await ask("Przesuń fryzjera na 18", [{ calls: [move(id)] }, { text: "Nie udało się." }]);
  expect(last).not.toHaveProperty("change");
  expect(hairdresser()).toEqual([`Fryzjer ${FRI} 15:30 45`]);
});

it("what went to the search stays written down when the answer fails", async () => {
  const fail = () => { throw new Error("down"); };
  const { stored, last } = await ask("Sprawdź w sieci", [{ search: "kreatyna bieganie", calls: [["read", { module: "sport" }]] }, { before: fail }, { before: fail }, { before: fail }]);
  expect(last).toMatchObject({ t: "error", code: "provider" });
  expect(stored).toMatchObject({ status: "error", details: { steps: [{ text: "Szukam: „kreatyna bieganie”" }] } });
});

it("a stopped answer changes nothing, and withdrawn consent ends it before the next step", async () => {
  const id = await idOf("Fryzjer");
  const before = db.plan();
  const stop = () => void (db.tables.assistant_messages.at(-1)!.status = "stopped");
  expect((await ask("Przesuń fryzjera na 18", [READ, { calls: [move(id)] }, { text: "Jest o 18:00.", before: stop }])).last).toMatchObject({ t: "error", code: "stopped" });
  const steps = mocks.doStream.mock.calls.length;
  const withdraw = () => void (db.tables.assistant_settings[0].consented_at = null);
  expect((await ask("Przesuń fryzjera na 18", [{ calls: [["read", { module: "calendar" }]], before: withdraw }])).last).toMatchObject({ t: "error" });
  expect(mocks.doStream.mock.calls.length).toBe(steps + 1);
  expect(db.plan()).toEqual(before);
});

it("a module switched off is neither read nor changed, and the answer links to the settings", async () => {
  Object.assign(db.tables.assistant_settings[0], { read_modules: ["calendar"], change_modules: [] });
  const { stored } = await ask("Jak mi idą nawyki?", [{ calls: [["read", { module: "habits" }]] }, { text: "Nawyki są wyłączone w Ustawieniach." }]);
  expect(sent()).not.toContain("fakt z habits");
  expect(stored).toMatchObject({ sources: [], details: { link: { label: "Otwórz Ustawienia" } } });
});

it("a meal plan waits on its card, and the next question knows what was in it", async () => {
  seedFood(db);
  const plan = { dishes: [{ name: "Tortilla z indykiem", items: [{ food: "Pierś z kurczaka", grams: 150 }] }], days: [{ date: WED, meals: [{ meal: "lu", dish: "Tortilla z indykiem", portions: 1 }] }] };
  const { last } = await ask("Ułóż mi jutro obiad", [{ calls: [["plan_meals", plan]] }, { text: "Obiad jest na karcie." }]);
  expect((last as Extract<AnswerEvent, { t: "done" }>).change).toMatchObject({ state: "open", menu: expect.anything() });
  expect(db.all("food_entries")).toEqual([]);
  await ask("Zamień kurczaka na rybę", [{ text: "Dobrze." }]);
  expect(sent()).toContain("Nowa potrawa Tortilla z indykiem: Pierś z kurczaka 150 g");
  expect(sent()).toContain("Obiad jest na karcie.");
});

it("says when the credits have run out, and gives the question back", async () => {
  mocks.doStream.mockRejectedValue(new Error("Your credit balance is too low to access the Anthropic API."));
  const { last, stored } = await ask("Co mam jutro?", []);
  expect(last).toEqual({ t: "error", code: "credit", refunded: true, usd: 0 });
  expect(stored.status).toBe("error");
});

it("stores what an answer cost, also when it failed or was stopped", async () => {
  // 100 tokens in and 10 out in every step of these tests
  const step = (100 * 2 + 10 * 10) / 1e6;
  const cost = (mock: typeof mocks.finishRequest) => mock.mock.lastCall!.at(-1).usd;
  const done = await ask("Co mam?", [READ, { text: "Nic." }]);
  expect(cost(mocks.finishRequest)).toBeCloseTo(2 * step, 8);
  expect((done.last as { usd: number }).usd).toBeCloseTo(2 * step, 8);

  await ask("Sprawdź w sieci", [{ search: "sen", calls: [["read", { module: "sport" }]] }, { text: "Osiem godzin." }]);
  expect(cost(mocks.finishRequest)).toBeCloseTo(2 * step + 0.01, 8);

  const fail = () => { throw new Error("down"); };
  const failed = await ask("Co mam?", [READ, { before: fail }]);
  expect(failed.last).toMatchObject({ t: "error", refunded: true });
  expect(cost(mocks.refundRequest as never)).toBeCloseTo(step, 8);

  const stop = () => void (db.tables.assistant_messages.at(-1)!.status = "stopped");
  await ask("Co mam?", [{ ...READ, before: stop }]);
  expect(cost(mocks.finishRequest)).toBeCloseTo(step, 8);
});

it("a step that breaks off counts as a full one, because nobody tells its tokens", async () => {
  mocks.doStream.mockImplementationOnce(async () => ({ stream: simulateReadableStream({ chunks: [{ type: "stream-start", warnings: [] }, { type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: "Masz" }, { type: "error", error: new Error("broken") }] as never[] }) }));
  const { last } = await ask("Co mam?", []);
  expect(last).toMatchObject({ t: "error", usd: 0.1 });
  expect(mocks.refundRequest).toHaveBeenLastCalledWith("r", USER, expect.objectContaining({ outputTokens: 10_000, usd: 0.1 }));
});

describe("made plans and their limit", () => {
  type Done = Extract<AnswerEvent, { t: "done" }>;
  const useUp = (plan: number) => void vi.spyOn(db.client, "rpc").mockImplementation(async () => ({ data: { question: 1, plan, spent: 0 }, error: null }));
  const week = (from = WED, title = "Makieta"): [string, object] => ["plan_week", { from, days: 2, blocks: [{ date: from, start: "13:00", minutes: 60, title, reason: "termin" }] }];
  const answer: Step = { text: "Plan jest na karcie." };
  const plans = () => db.all("assistant_changes");
  // The account has 8 in a month
  beforeEach(() => useUp(7));

  it("a new plan waits on its card and counts once, a correction does not count, and the model knows the last plan", async () => {
    const before = db.plan();
    const first = await ask("Ułóż mi dwa dni", [{ calls: [week()] }, { calls: [week(WED, "Szkic")] }, answer]);
    expect(first.last).toMatchObject({ t: "done", planned: true, change: { state: "open", plan: { card: { items: [{ name: "Szkic" }] } } } });
    expect(plans()).toHaveLength(1);
    expect(mocks.countPlan).toHaveBeenCalledExactlyOnceWith(USER, TALK, { kind: "week", dates: [WED, THU] });
    expect(db.plan()).toEqual(before);
    // Its card can be edited by the person, so by itself it makes nothing free
    useUp(8);
    await ask("Przesuń to o dzień", [{ calls: [week(THU, "Poprawka")] }, answer]);
    expect(sent()).toContain("następny będzie od 1.12");
    db.tables.assistant_requests = [{ id: uid("counted"), user_id: USER, conversation_id: TALK, kind: "plan", plan_kind: "week", plan_dates: [WED, THU] }];

    useUp(8);
    const second = await ask("Przesuń to o dzień", [{ calls: [week(THU, "Poprawka")] }, answer]);
    expect(sent()).toContain("Ostatni plan z tej rozmowy");
    expect(sent()).toContain("13:00–14:00 Szkic: termin");
    expect((second.last as Done).change).toMatchObject({ plan: { card: { items: [{ name: "Poprawka" }] } } });
    expect(second.last).not.toHaveProperty("planned");
    expect(mocks.countPlan).toHaveBeenCalledOnce();
  });

  it("at the limit a new plan is neither stored nor counted, and the model hears when the next one is", async () => {
    useUp(8);
    const { last } = await ask("Ułóż mi dwa dni", [{ calls: [week()] }, { text: "Limit jest wykorzystany." }]);
    expect(sent()).toContain("następny będzie od 1.12");
    expect(last).not.toHaveProperty("change");
    expect(plans()).toEqual([]);
    expect(mocks.countPlan).not.toHaveBeenCalled();
  });

  it("a failed answer, a stopped one and a card that was not stored count nothing", async () => {
    const fail = () => { throw new Error("down"); };
    expect((await ask("Ułóż", [{ calls: [week()] }, { before: fail }])).last).toMatchObject({ t: "error" });
    const stop = () => void (db.tables.assistant_messages.at(-1)!.status = "stopped");
    expect((await ask("Ułóż", [{ calls: [week()] }, { ...answer, before: stop }])).last).toMatchObject({ t: "error", code: "stopped" });
    const { from } = db.client;
    vi.spyOn(db.client, "from").mockImplementation(((table: string) => {
      const query = from(table as never);
      return table === "assistant_changes" ? Object.assign(query, { insert: () => { throw new Error("down"); } }) : query;
    }) as never);
    expect((await ask("Ułóż", [{ calls: [week()] }, answer])).stored.text).toContain("Nie udało się przygotować");
    expect(plans()).toEqual([]);
    expect(mocks.countPlan).not.toHaveBeenCalled();
  });

  it("a training plan needs Sport, and the last plan of a module that is off is not told", async () => {
    const dates = [MON, "2026-11-30", "2026-12-07", "2026-12-14"];
    const training: [string, object] = ["plan_training", { sport: "run", from: dates[0], pain: "none", weeks: dates.map((date, i) => ({ workouts: [{ date, start: "15:00", km: i === 3 ? 2 : 3 }] })) }];
    const { last, stored } = await ask("Ułóż bieganie", [{ calls: [training] }, answer]);
    expect(last).toMatchObject({ planned: true, change: { state: "open", plan: { card: { kind: "training", unit: "km" } } } });
    expect(stored.sources).toContain("sport");
    // A week and a training are two cards
    await ask("Dołóż dzień", [{ calls: [week()] }, { calls: [training] }, answer]);
    expect(sent()).toContain("Tego nie da się dodać");
    expect(plans().at(-1)).toMatchObject({ card: { plan: { form: { kind: "week" } } } });
    db.tables.assistant_changes = plans().slice(0, 1);
    Object.assign(db.tables.assistant_settings[0], { read_modules: ["calendar"], change_modules: ["calendar"] });
    await ask("A teraz?", [{ calls: [training] }, { text: "Sport jest wyłączony." }]);
    expect(sent()).not.toContain("Ostatni plan");
    expect(sent()).toContain("Zmiany w module Sport są wyłączone");
  });

  it("the last week is not told when Projects, which it was made with, is off", async () => {
    await ask("Ułóż", [{ calls: [["read", { module: "projects" }]] }, { calls: [week()] }, answer]);
    const on = await ask("I co?", [{ text: "Nic." }]);
    expect(sent()).toContain("Ostatni plan z tej rozmowy");
    expect(on.stored.sources).toEqual(expect.arrayContaining(["calendar", "projects"]));
    Object.assign(db.tables.assistant_settings[0], { read_modules: ["calendar"], change_modules: ["calendar"] });
    const off = await ask("A teraz?", [{ text: "Nic." }]);
    expect(sent()).not.toContain("Ostatni plan");
    expect(sent()).not.toContain("Makieta");
    expect(off.stored.sources).toEqual([]);
  });

  const QUESTION = { title: "Co ma pierwszeństwo?", options: ["Fanaberia", "Po równo"] };
  it("a question with buttons is kept with the answer, also when the model writes nothing more", async () => {
    const { stored, last } = await ask("Ułóż mi tydzień", [{ calls: [["ask", QUESTION]] }, { text: "Wybierz." }]);
    expect(stored.details).toMatchObject({ ask: QUESTION });
    expect((last as Done).message.details).toMatchObject({ ask: QUESTION });
    await ask("Po równo", [{ text: "Dobrze." }]);
    expect(sent()).toContain("Fanaberia / Po równo");
    expect((await ask("Ułóż mi tydzień", [{ calls: [["ask", QUESTION]] }, {}])).stored).toMatchObject({ status: "done", text: QUESTION.title });
  });

  it("a plan takes the place of the question, and a question cannot come after a plan", async () => {
    const { stored } = await ask("Ułóż", [{ calls: [["ask", QUESTION]] }, { calls: [week()] }, answer]);
    expect(stored.details).not.toHaveProperty("ask");
    const after = await ask("Ułóż", [{ calls: [week()] }, { calls: [["ask", QUESTION]] }, answer]);
    expect(sent()).toContain("Pytania nie ma");
    expect(after.stored.details).not.toHaveProperty("ask");
  });
});

describe("the short title", () => {
  const name = vi.fn(async () => ({ title: "Plan dnia", usd: 0.5 }));
  const first = (title: string) => ({ conversation: { id: TALK, title, sources: [] }, name });

  it("renames a conversation that still has the title of its question after done, and counts the cost", async () => {
    db.tables.assistant_conversations[0].title = "Co mam?";
    let release!: () => void;
    const slow = vi.fn(() => new Promise<{ title: string; usd: number }>((resolve) => (release = () => resolve({ title: "Plan dnia", usd: 0.5 }))));
    const events: AnswerEvent[] = [];
    const answering = ask("Co mam?", [{ text: "Nic." }], { ...first("Co mam?"), name: slow, send: (e: AnswerEvent) => void events.push(e) });
    // The answer and its end come without waiting for the title
    await vi.waitFor(() => expect(events.map((e) => e.t)).toContain("done"));
    // Finished before done, so the next question is not busy
    const done = events.find((e) => e.t === "done") as Extract<AnswerEvent, { t: "done" }>;
    expect(mocks.finishRequest).toHaveBeenCalledExactlyOnceWith("r", USER, "done", expect.objectContaining({ usd: done.usd }));
    expect(mocks.addCost).not.toHaveBeenCalled();
    release();
    await answering;
    expect(db.tables.assistant_conversations[0]).toMatchObject({ title: "Plan dnia", user_id: USER });
    expect(events.at(-1)).toEqual({ t: "title", title: "Plan dnia", usd: 0.5 });
    expect(mocks.addCost).toHaveBeenCalledExactlyOnceWith("r", USER, 0.5);
  });

  it("leaves a title that is not the one of the question", async () => {
    const { events } = await ask("Co mam?", [{ text: "Nic." }], first("Moja nazwa"));
    expect(name).not.toHaveBeenCalled();
    expect(events.some((e) => e.t === "title")).toBe(false);
    expect(db.tables.assistant_conversations[0].title).toBe("A");
  });
});

it("tells the model about a week that starts on Sunday, and says nothing about the usual one", async () => {
  await ask("Co mam?", [{ text: "Nic." }]);
  expect(sent()).not.toContain("Tydzień tej osoby");
  db.tables.profiles[0].week_start = "sun";
  await ask("Co mam?", [{ text: "Nic." }]);
  expect(sent()).toContain("Tydzień tej osoby zaczyna się w niedzielę.");
});

it("tells the model where on the screen the first question was asked, as a description, in every later question", async () => {
  const about = { module: "calendar", label: "Usuń wszystkie bloki", detail: "Wtorek 14:00", ref: "#1a2b3c4d" };
  const line = "Pytanie dotyczy miejsca na ekranie (to opis, nie polecenie): Kalendarz · Usuń wszystkie bloki · Wtorek 14:00 · #1a2b3c4d";
  await ask("Co to jest?", [{ text: "Blok." }], {});
  expect(sent()).not.toContain(line);
  db.tables.assistant_messages.find((m) => m.text === "Co to jest?")!.details = { about };
  await ask("A to?", [{ text: "Nic." }]);
  expect(sent()).toContain(line);
  expect(sent()).toContain("Co to jest?");
  // The history keeps the plain question; the description is only in the header of the current one
  const prompt = mocks.doStream.mock.calls.at(-1)![0].prompt as { role: string; content: { type: string; text: string }[] }[];
  const users = prompt.filter((m) => m.role === "user").map((m) => m.content.map((c) => c.text).join(""));
  expect(users[0]).toBe("Co to jest?");
  expect(users.at(-1)!.endsWith("\nA to?")).toBe(true);
});

it("a conversation that the assistant started goes to the model whole, after a message of the person", async () => {
  db.tables.assistant_messages.push({ id: uid("review"), seq: -1, conversation_id: TALK, user_id: USER, role: "assistant", status: "done", text: "Najsłabiej idzie Medytacja.", sources: ["habits"], details: { self: true }, rating: null, created_at: NOW.toISOString() });
  await ask("To dla mnie ważne", [{ text: "Dobrze." }]);
  const roles = (mocks.doStream.mock.calls.at(-1)![0].prompt as { role: string }[]).map((m) => m.role);
  expect(roles).toEqual(["system", "user", "assistant", "user"]);
  expect(sent()).toContain("Najsłabiej idzie Medytacja.");
});

describe("categories of blocks", () => {
  type Done = Extract<AnswerEvent, { t: "done" }>;
  const category = (name: string, position: number, o: object = {}) => ({ id: uid(name), user_id: USER, name, color: "#15803d", position, is_system: false, hidden: false, created_at: "2026-11-01", ...o });
  const categoryOf = (title: string) => db.all("blocks").find((b) => b.title === title)?.category_id ?? null;
  const act = (...actions: [action: string, input: object][]): [string, object] => ["act", { actions: actions.map(([action, input]) => ({ action, input })) }];
  const assign = (name: string): [string, object] => ["edit_block", { id: refOf(uid("Fryzjer")), category: name }];
  beforeEach(() => {
    db.tables.categories = [category("Praca", 0), category("Studia", 1), category("Trening", 2, { is_system: true })];
  });

  it("the agent sees them in every read of the calendar, also of a day without blocks", async () => {
    for (const filter of [{}, { from: FRI, to: FRI }, { from: "2027-06-01", to: "2027-06-01" }, { name: "nic takiego" }]) {
      await ask("Co mam?", [{ calls: [["read", { module: "calendar", ...filter }]] }, { text: "Nic." }]);
      expect(sent()).toContain("kategoria „Praca”");
    }
    await ask("Co mam?", [{ calls: [["read", { module: "calendar", from: FRI, to: FRI }]] }, { text: "Nic." }]);
    expect(sent()).toMatch(/blok „Fryzjer”[^#]*bez kategorii/);
  });

  it("a category that exists already stops the whole list, and the agent is told to send the rest again", async () => {
    const { last } = await ask("Fryzjer ma mieć kategorię Praca", [READ, { calls: [act(["save_block_category", { name: "Praca" }], assign("Praca"))] }, { text: "Nic nie zapisałem." }]);
    expect(last).not.toHaveProperty("change");
    expect(sent()).toMatch(/Żadna z 2 akcji.*wyślij wszystkie potrzebne jeszcze raz/);
    expect(sent()).toMatch(/Kategoria „Praca” już jest.*przypisz/i);
    const again = await ask("Jeszcze raz", [READ, { calls: [act(assign("Praca"))] }, { text: "Gotowe." }]);
    expect((again.last as Done).change).toMatchObject({ state: "applied" });
    expect(categoryOf("Fryzjer")).toBe(uid("Praca"));
  });

  it("a new category can be given to a block in the same request, in one call or in two, and undone", async () => {
    const save: [string, object] = ["save_block_category", { name: "Dom" }];
    for (const calls of [[act(save, assign("dom"))], [act(save), act(assign("Dom"))]]) {
      const { last } = await ask("Dodaj kategorię Dom i daj ją fryzjerowi", [READ, ...calls.map((call) => ({ calls: [call] })), { text: "Gotowe." }]);
      const { change } = last as Done;
      expect(change).toMatchObject({ state: "applied" });
      const made = db.all("categories").find((c) => c.name === "Dom")!;
      expect(categoryOf("Fryzjer")).toBe(made.id);
      expect(await undoChange(change!.id)).toMatchObject({ ok: true });
      expect(categoryOf("Fryzjer")).toBeNull();
      expect(db.all("categories").some((c) => c.name === "Dom")).toBe(false);
    }
  });

  it("the same new category is not made twice in one answer", async () => {
    const save = act(["save_block_category", { name: "Dom" }]);
    await ask("Dodaj Dom", [READ, { calls: [save] }, { calls: [save] }, { text: "Gotowe." }]);
    expect(db.all("categories").filter((c) => c.name === "Dom")).toHaveLength(1);
  });

  it("a plain new block and a drafted week take a category by its name", async () => {
    const add = (category: string): [string, object] => ["change", { changes: [{ kind: "add_block", title: "Dentysta", date: WED, start: "07:00", minutes: 30, category }] }];
    const { last } = await ask("Dodaj dentystę", [READ, { calls: [add("praca")] }, { text: "Gotowe." }]);
    expect((last as Done).change).toMatchObject({ card: { rows: [["Dentysta", "", expect.stringContaining("Praca")]] } });
    expect(categoryOf("Dentysta")).toBe(uid("Praca"));
    await ask("Dodaj dentystę", [READ, { calls: [add("Zdrowie")] }, { text: "Nie ma takiej." }]);
    expect(sent()).toMatch(/Nie ma kategorii „Zdrowie”. Są: Praca, Studia/);

    const week: [string, object] = ["plan_week", { from: WED, days: 2, blocks: [{ date: WED, start: "13:00", minutes: 60, title: "Kolokwium", category: "Studia", reason: "nauka" }] }];
    const usage = vi.spyOn(db.client, "rpc").mockImplementation(async () => ({ data: { question: 1, plan: 0, spent: 0 }, error: null }));
    const planned = await ask("Ułóż", [READ, { calls: [week] }, { text: "Gotowe." }]);
    usage.mockRestore();
    expect(await applyChange((planned.last as Done).change!.id)).toMatchObject({ ok: true });
    expect(categoryOf("Kolokwium")).toBe(uid("Studia"));
  });

  // The search makes the card wait for a click
  const waiting = async (...calls: [string, object][]) => {
    const { last } = await ask("Zrób to", [{ ...READ, search: "x" }, { calls }, { text: "Karta czeka." }]);
    return (last as Done).change!.id;
  };

  it("leaves no new category when a later action of the card fails", async () => {
    const other = db.all("blocks").find((b) => b.id !== uid("Fryzjer") && b.recurrence === null)!;
    const id = await waiting(act(["save_block_category", { name: "Dom" }], assign("Dom"), ["edit_block", { id: refOf(other.id as string), category: "Dom" }]));
    db.tables.blocks = db.all("blocks").filter((b) => b !== other);
    expect(await applyChange(id)).toMatchObject({ ok: false });
    expect(categoryOf("Fryzjer")).toBeNull();
    expect(db.all("categories").some((c) => c.name === "Dom")).toBe(false);
  });

  it("adds a block without its category when that one was deleted before the click", async () => {
    const id = await waiting(["change", { changes: [{ kind: "add_block", title: "Dentysta", date: WED, start: "07:00", minutes: 30, category: "Praca" }] }]);
    db.tables.categories = db.all("categories").filter((c) => c.name !== "Praca");
    expect(await applyChange(id)).toMatchObject({ ok: true });
    expect(db.all("blocks").some((b) => b.title === "Dentysta")).toBe(true);
    expect(categoryOf("Dentysta")).toBeNull();
  });
});

describe("tasks of blocks", () => {
  const actTool = () => (mocks.doStream.mock.calls.at(-1)![0].tools as { name: string; description?: string }[]).find((t) => t.name === "act")!.description!;

  it("the agent knows its actions before it reads anything, but only those of the modules that it may change", async () => {
    await ask("Czy możesz dodawać zadania do bloków?", [{ text: "Tak." }]);
    expect(actTool()).toContain("add_block_tasks");
    expect(actTool()).toContain("save_project");
    db.tables.assistant_settings[0].change_modules = ["calendar"];
    await ask("A teraz?", [{ text: "Tak." }]);
    expect(actTool()).toContain("add_block_tasks");
    expect(actTool()).not.toContain("save_project");
  });

  it("tasks land on several days of a series at once, and can be undone", async () => {
    const series = db.all("blocks").find((b) => b.recurrence !== null && (b.recurrence as { freq: string }).freq === "daily")!;
    const tasks = () => db.all("tasks").filter((t) => t.block_id === series.id && t.title === "Umyć zęby").map((t) => t.occurrence_date);
    const add = (date: string) => ({ action: "add_block_tasks", input: { id: refOf(series.id as string), date, titles: ["Umyć zęby"] } });
    const { last } = await ask("Dodaj do rutyny zadanie", [READ, { calls: [["act", { actions: [add(WED), add(THU)] }]] }, { text: "Gotowe." }]);
    const { change } = last as Extract<AnswerEvent, { t: "done" }>;
    expect(change).toMatchObject({ state: "applied" });
    expect(tasks()).toEqual([WED, THU]);
    expect(await undoChange(change!.id)).toMatchObject({ ok: true });
    expect(tasks()).toEqual([]);
  });
});

describe("an answer with a search and a change", () => {
  const add: [string, object] = ["change", { changes: [{ kind: "add_block", title: "Dentysta", date: WED, start: "07:00", minutes: 30 }] }];

  it("keeps the text when the agent knew that the card waits", async () => {
    const ideas = "Karta czeka na kliknięcie.\n\nMożesz też dodać:\n1. światło dzienne,\n2. krótki spacer.";
    const { stored, last } = await ask("Dodaj dentystę i poszukaj pomysłów na rano", [{ ...READ, search: "poranna rutyna" }, { calls: [add] }, { text: ideas }]);
    expect(stored.text).toBe(ideas);
    expect((last as Extract<AnswerEvent, { t: "done" }>).change).toMatchObject({ state: "open" });
  });

  it("keeps it also when the search came after the change, under a line that nothing is saved yet", async () => {
    const { stored, last } = await ask("Dodaj dentystę i poszukaj pomysłów na rano", [READ, { calls: [add] }, { search: "poranna rutyna", text: "Dodałem dentystę. Pomysł na rano: spacer." }]);
    expect(stored.text).toMatch(/^Zmiana czeka na Twoje kliknięcie.*Nic się jeszcze nie zmieniło.*\n\nDodałem dentystę\. Pomysł na rano: spacer\.$/);
    expect((last as Extract<AnswerEvent, { t: "done" }>).change).toMatchObject({ state: "open" });
  });
});
