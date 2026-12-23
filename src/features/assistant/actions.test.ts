import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";
import { memorySupabase, type Hook } from "@/test-utils/memory-supabase";

const { createClient, redirect } = vi.hoisted(() => ({ createClient: vi.fn(), redirect: vi.fn(() => { throw new Error("redirect"); }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect }));

import { deleteAllConversations, deleteConversation, dropReturn, editMemory, forgetMemories, forgetMemory, openConversation, rateAnswer, restoreMemories, saveAddressForm, saveChangeModules, saveConsent, saveTalkSwitch, saveWebSearch, setConversationSources, setReturn, stopAnswer, waitForData, withdrawConsent } from "./actions";
import { loadAccess } from "./access";
import type { ReadModule } from "./sources";

const uid = (n: number) => `c0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ID = "c0000000-0000-4000-8000-000000000001";
let table: ReturnType<typeof fakeTable>;
const from = vi.fn(() => table);
const setup = (result: Parameters<typeof fakeTable>[0] = { data: [{ id: ID }] }, user: object | null = { id: "u1" }) => {
  table = fakeTable(result);
  from.mockClear();
  createClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user } }) }, from });
};
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  setup();
});

it("stop changes only an own answer that is still being written", async () => {
  expect(await stopAnswer(ID)).toEqual({ ok: true });
  expect(table.update).toHaveBeenCalledWith({ status: "stopped", text: "" });
  expect(table.eq.mock.calls).toEqual([["id", ID], ["user_id", "u1"], ["status", "pending"]]);
  setup({ data: [] });
  expect(await stopAnswer(ID)).toMatchObject({ ok: false });
});

it("rates only a finished answer", async () => {
  expect(await rateAnswer(ID, null)).toEqual({ ok: true });
  expect(table.eq.mock.calls).toEqual([["id", ID], ["user_id", "u1"], ["role", "assistant"], ["status", "done"]]);
});

it("saves only a known form of address, on the own profile", async () => {
  setup({ data: [{ user_id: "u1" }] });
  expect(await saveAddressForm("f")).toEqual({ ok: true });
  expect(from).toHaveBeenCalledWith("profiles");
  expect(table.update).toHaveBeenCalledWith({ address_form: "f" });
  expect(table.eq.mock.calls).toEqual([["user_id", "u1"]]);
  expect(await saveAddressForm("x" as never)).toMatchObject({ ok: false });
  expect(table.update).toHaveBeenCalledOnce();
});

describe("consent", () => {
  const CONFLICT = { ok: false, message: "Zgody zmieniły się w innym oknie. Sprawdź i wybierz jeszcze raz." };
  let tables: Record<string, Record<string, unknown>[]>;
  let before: Hook | undefined;
  const consent = (modules: string[], rest: object = {}) => ({ user_id: "u1", consented_at: "2026-12-01T10:00:00.123456+00:00", consent_version: 7, read_modules: modules, change_modules: [], ...rest });
  const stored = () => tables.assistant_settings.find((r) => r.user_id === "u1");
  function database(rows: object[]) {
    tables = {
      profiles: [{ user_id: "u1", assistant_enabled: true, plan: "free", modules: ["pieniadze"] }],
      assistant_settings: [...(rows as Record<string, unknown>[]), { user_id: "u2", consented_at: null, consent_version: null, read_modules: [], change_modules: [] }],
    };
    before = undefined;
    const db = memorySupabase(tables, { before: (q) => before?.(q) });
    createClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) }, from: db.from });
  }
  // Another window acts between the read and the write of this one
  const meanwhile = (change: () => void) => {
    before = ({ table: name, op }) => {
      if (name !== "assistant_settings" || op === "select") return;
      before = undefined;
      change();
    };
  };

  it("is created only where there is none, also an empty one", async () => {
    for (const rows of [[], [consent([], { consented_at: null })], [consent(["money"], { consent_version: 1 })]]) {
      database(rows);
      expect(await saveConsent([], null, 7)).toEqual({ ok: true });
      expect(stored()).toMatchObject({ consented_at: expect.any(String), consent_version: 7, read_modules: [] });
      expect(tables.assistant_settings[tables.assistant_settings.length - (rows.length ? 1 : 2)]).toMatchObject({ user_id: "u2", consented_at: null });
    }
  });

  it("a withdrawal in another window is not undone, whichever way the switch goes", async () => {
    for (const next of [["calendar"], ["calendar", "habits", "money"]] as ReadModule[][]) {
      database([consent(["calendar", "money"])]);
      await withdrawConsent();
      expect(stored()).toMatchObject({ consented_at: null, read_modules: [] });
      expect(await saveConsent(next, ["calendar", "money"], 7)).toEqual(CONFLICT);
      expect(stored()).toMatchObject({ consented_at: null, read_modules: [] });
    }
  });

  it("a module switched off in another window is not switched on again", async () => {
    database([consent(["calendar"])]);
    expect(await saveConsent(["calendar", "habits", "money"], ["calendar", "money"], 7)).toEqual(CONFLICT);
    expect(stored()?.read_modules).toEqual(["calendar"]);
  });

  it("a change or a withdrawal between the read and the write wins", async () => {
    database([consent(["calendar", "money"])]);
    meanwhile(() => Object.assign(stored()!, { consented_at: null, read_modules: [] }));
    expect(await saveConsent(["calendar"], ["calendar", "money"], 7)).toEqual(CONFLICT);
    expect(stored()?.consented_at).toBeNull();

    database([consent(["calendar", "money"])]);
    meanwhile(() => Object.assign(stored()!, consent(["money"], { consented_at: "2026-12-02T10:00:00+00:00" })));
    expect(await saveConsent(["calendar"], ["calendar", "money"], 7)).toEqual(CONFLICT);
    expect(stored()?.read_modules).toEqual(["money"]);
  });

  it("the first run in two windows: the second choice does not replace the first, the same one is fine", async () => {
    database([]);
    expect(await saveConsent(["calendar"], null, 7)).toEqual({ ok: true });
    expect(await saveConsent(["money"], null, 7)).toEqual(CONFLICT);
    expect(await saveConsent(["calendar"], null, 7)).toEqual({ ok: true });
    expect(stored()?.read_modules).toEqual(["calendar"]);

    // Both at the same moment: the insert of this one hits the primary key
    database([]);
    before = ({ table: name, op }) => {
      if (name !== "assistant_settings" || op !== "insert") return;
      before = undefined;
      tables.assistant_settings.push(consent(["calendar"]));
      return "23505";
    };
    expect(await saveConsent(["money"], null, 7)).toEqual(CONFLICT);
    expect(stored()?.read_modules).toEqual(["calendar"]);
  });

  it("modules that are no longer on the account are neither compared nor kept", async () => {
    database([consent(["food", "money", "calendar"])]);
    expect(await saveConsent(["calendar", "food"], ["calendar", "money"], 7)).toEqual({ ok: true });
    expect(stored()?.read_modules).toEqual(["calendar"]);
  });

  describe("to change", () => {
    const changing = (modules: string[], changes: string[]) => consent(modules, { change_modules: changes });

    it("the first run allows only the chosen modules that can be changed, or none, whatever was stored before", async () => {
      for (const rows of [[], [consent(["sport"], { consent_version: 1, change_modules: ["sport"] })]]) {
        for (const allow of [true, false]) {
          database(rows.map((row) => ({ ...row })));
          expect(await saveConsent(["calendar", "habits", "money"], null, 7, allow)).toEqual({ ok: true });
          expect(stored()).toMatchObject({ read_modules: ["calendar", "habits", "money"], change_modules: allow ? ["calendar", "habits", "money"] : [] });
        }
      }
    });

    it("the first run in two windows does not add or drop the permission", async () => {
      database([]);
      await saveConsent(["calendar"], null, 7, true);
      expect(await saveConsent(["calendar"], null, 7, false)).toEqual(CONFLICT);
      expect(await saveConsent(["calendar"], null, 7, true)).toEqual({ ok: true });
      expect(stored()?.change_modules).toEqual(["calendar"]);
    });

    it("reading switched off ends changing, other modules keep it", async () => {
      database([changing(["calendar", "habits", "sport"], ["calendar", "sport"])]);
      expect(await saveConsent(["calendar", "money"], ["calendar", "sport", "habits"], 7)).toEqual({ ok: true });
      expect(stored()).toMatchObject({ read_modules: ["calendar", "money"], change_modules: ["calendar"] });
      await withdrawConsent();
      expect(stored()?.change_modules).toEqual([]);
    });

    it("saves the list and leaves reading alone", async () => {
      database([changing(["calendar", "sport"], ["calendar"])]);
      expect(await saveChangeModules(["sport", "calendar"], ["calendar"])).toEqual({ ok: true });
      expect(stored()).toMatchObject({ consent_version: 7, read_modules: ["calendar", "sport"], change_modules: ["calendar", "sport"] });
      // The reply was lost and the save comes again
      expect(await saveChangeModules(["sport", "calendar"], ["calendar"])).toEqual({ ok: true });
    });

    it("needs a current consent and reading", async () => {
      for (const row of [null, consent([], { consented_at: null }), consent(["sport"], { consent_version: 1 }), consent(["calendar"])]) {
        database(row ? [row] : []);
        expect(await saveChangeModules(["sport"], [])).toEqual(CONFLICT);
        expect(stored()?.change_modules ?? []).toEqual([]);
      }
      // Projects can be read by the stored consent, but they are not on the account
      database([consent(["projects"])]);
      await saveChangeModules(["projects"], []);
      expect(stored()?.change_modules).toEqual([]);
    });

    it("a change in another window wins, also between the read and the write", async () => {
      database([changing(["calendar", "sport"], [])]);
      expect(await saveChangeModules(["calendar", "sport"], ["calendar"])).toEqual(CONFLICT);
      expect(stored()?.change_modules).toEqual([]);

      const later = { consented_at: "2026-12-02T10:00:00+00:00" };
      database([changing(["calendar", "sport"], ["calendar"])]);
      meanwhile(() => Object.assign(stored()!, later, { change_modules: [] }));
      expect(await saveChangeModules(["calendar", "sport"], ["calendar"])).toEqual(CONFLICT);
      expect(stored()?.change_modules).toEqual([]);

      // Changing was ended in another window while this one saves what may be read
      database([changing(["calendar", "sport"], ["calendar"])]);
      meanwhile(() => Object.assign(stored()!, later, { change_modules: [] }));
      expect(await saveConsent(["calendar"], ["calendar", "sport"], 7)).toEqual({ ok: true });
      expect(stored()).toMatchObject({ read_modules: ["calendar"], change_modules: [] });
    });

    it("what may be changed: stored, read, on the account and with a current consent", async () => {
      const changeModules = async (row: object) => {
        database([row]);
        return (await loadAccess((await createClient()) as never, "u1")).changeModules;
      };
      const all = ["projects", "habits", "sport", "calendar"];
      expect(await changeModules(changing(["calendar", "sport", "projects"], all))).toEqual(["calendar", "sport"]);
      expect(await changeModules(consent(all, { change_modules: all, consent_version: 1 }))).toEqual([]);
      expect(await changeModules(consent(all, { change_modules: all, consented_at: null }))).toEqual([]);
    });
  });

  describe("to search the web", () => {
    const searching = (modules: string[], web: boolean) => consent(modules, { web_search: web });

    it("is off unless chosen on the first run, whatever an older consent said", async () => {
      for (const rows of [[], [consent(["sport"], { consent_version: 1, web_search: true })]]) {
        for (const web of [true, false]) {
          database(rows.map((row) => ({ ...row })));
          expect(await saveConsent(["calendar"], null, 7, false, web)).toEqual({ ok: true });
          expect(stored()).toMatchObject({ consent_version: 7, read_modules: ["calendar"], web_search: web });
        }
      }
      database([]);
      await saveConsent([], null, 7);
      expect(stored()?.web_search).toBe(false);
    });

    it("the first run in two windows does not add or drop it", async () => {
      database([]);
      await saveConsent(["calendar"], null, 7, false, false);
      expect(await saveConsent(["calendar"], null, 7, false, true)).toEqual(CONFLICT);
      expect(stored()?.web_search).toBe(false);
    });

    it("is switched alone, stays when other things change, and ends with the consent", async () => {
      database([searching(["calendar", "sport"], false)]);
      expect(await saveWebSearch(true, false)).toEqual({ ok: true });
      expect(stored()).toMatchObject({ web_search: true, read_modules: ["calendar", "sport"], consent_version: 7 });
      // The reply was lost and the save comes again
      expect(await saveWebSearch(true, false)).toEqual({ ok: true });
      await saveConsent(["calendar"], ["calendar", "sport"], 7);
      await saveChangeModules(["calendar"], []);
      expect(stored()).toMatchObject({ web_search: true, read_modules: ["calendar"], change_modules: ["calendar"] });
      await withdrawConsent();
      expect(stored()?.web_search).toBe(false);
    });

    it("a window opened earlier neither gives it without a consent nor switches it on again", async () => {
      for (const row of [null, consent([], { consented_at: null }), consent(["sport"], { consent_version: 1 })]) {
        database(row ? [row] : []);
        expect(await saveWebSearch(true, false)).toEqual(CONFLICT);
        expect(stored()?.web_search ?? false).toBe(false);
      }
      // This window shows it on, another one has switched it off
      database([searching(["calendar"], false)]);
      expect(await saveWebSearch(true, true)).toEqual(CONFLICT);
      expect(stored()?.web_search).toBe(false);
      // Withdrawn between the read and the write
      database([searching(["calendar"], false)]);
      meanwhile(() => Object.assign(stored()!, { consented_at: null, read_modules: [] }));
      expect(await saveWebSearch(true, false)).toEqual(CONFLICT);
      expect(stored()?.web_search).toBe(false);
      expect(await saveWebSearch("x" as never, false)).toMatchObject({ ok: false });
    });

    it("may be used only with a current consent", async () => {
      const webSearch = async (row: object) => {
        database([row]);
        return (await loadAccess((await createClient()) as never, "u1")).webSearch;
      };
      expect(await webSearch(searching([], true))).toBe(true);
      expect(await webSearch(searching([], false))).toBe(false);
      expect(await webSearch(consent([]))).toBe(false);
      expect(await webSearch(consent([], { web_search: true, consent_version: 1 }))).toBe(false);
      expect(await webSearch(consent([], { web_search: true, consented_at: null }))).toBe(false);
    });
  });

  describe("the switches of returns and memory", () => {
    const keys = [["returnsOn", "returns_on"], ["habitReviewOn", "habit_review_on"], ["memoryOn", "memory_on"]] as const;

    it("each changes its own column of the own row and leaves the consent as it was", async () => {
      for (const [key, column] of keys) {
        database([consent(["calendar"], { returns_on: true, habit_review_on: true, memory_on: true })]);
        const given = stored()!.consented_at;
        expect(await saveTalkSwitch(key, false)).toEqual({ ok: true });
        expect(stored()).toMatchObject({ [column]: false, consented_at: given, consent_version: 7, read_modules: ["calendar"] });
        expect(keys.filter(([, other]) => stored()![other] === false)).toEqual([[key, column]]);
        expect(tables.assistant_settings.find((r) => r.user_id === "u2")).not.toHaveProperty(column);
      }
    });

    it("refuses an unknown switch, a value that is not a boolean, and an account without settings", async () => {
      database([consent(["calendar"], { memory_on: true })]);
      expect(await saveTalkSwitch("webSearch" as never, true)).toMatchObject({ ok: false });
      expect(await saveTalkSwitch("memoryOn", "no" as never)).toMatchObject({ ok: false });
      expect(stored()?.memory_on).toBe(true);
      database([]);
      expect(await saveTalkSwitch("memoryOn", false)).toMatchObject({ ok: false });
    });

    it("count only with a current consent", async () => {
      const read = async (row: object) => {
        database([row]);
        const { returnsOn, habitReviewOn, memoryOn } = await loadAccess((await createClient()) as never, "u1");
        return [returnsOn, habitReviewOn, memoryOn];
      };
      expect(await read(consent([], { returns_on: true, habit_review_on: false, memory_on: true }))).toEqual([true, false, true]);
      expect(await read(consent([], { returns_on: true, habit_review_on: true, memory_on: true, consent_version: 1 }))).toEqual([false, false, false]);
      expect(await read(consent([], { returns_on: true, habit_review_on: true, memory_on: true, consented_at: null }))).toEqual([false, false, false]);
    });
  });

  it("to a text that is not the current one is refused", async () => {
    database([consent(["calendar"])]);
    for (const version of [1, 6, 8, false as never]) expect(await saveConsent(["calendar", "money"], ["calendar"], version)).toMatchObject({ ok: false, message: expect.stringContaining("Treść zgody") });
    expect(stored()?.read_modules).toEqual(["calendar"]);
  });

  it("a read error saves nothing", async () => {
    database([consent(["calendar"])]);
    before = ({ op }) => (op === "select" ? "57014" : undefined);
    expect(await saveConsent([], ["calendar"], 7)).toMatchObject({ ok: false });
    expect(stored()?.read_modules).toEqual(["calendar"]);
  });
});

describe("returns and memory", () => {
  const OTHER = "c0000000-0000-4000-8000-000000000002";
  type Row = Record<string, unknown>;
  let tables: Record<string, Row[]>;
  let failing: string | null;
  // Before the next update of a return
  let meanwhile: (() => void) | null;
  const need = { rows: [{ key: "nights", have: 3, need: 10 }, { key: "blocks", have: 25, need: 20 }], expectedOn: null };
  const agreement = (o: Row = {}): Row => ({ id: "r1", user_id: "u1", conversation_id: ID, message_id: "m", kind: "agreement", text: "bieg", due_on: "2026-11-20", state: "ready", habit_id: null, card: {}, answer_message_id: "x", days_shown: 2, last_shown_on: "2026-11-17", ...o });
  const shown = () => tables.assistant_returns.map((r) => [r.user_id, r.kind, r.text, r.due_on, r.state]);
  beforeEach(() => {
    // Already Wednesday in Warsaw, still Tuesday in UTC
    vi.useFakeTimers({ now: new Date("2026-11-17T23:30:00Z"), toFake: ["Date"] });
    failing = null;
    meanwhile = null;
    const message = (id: string, seq: number, role: string, text: string, details: object = {}, user_id = "u1", sources: string[] = []) => ({ id, seq, role, text, details, user_id, conversation_id: ID, status: "done", sources, rating: null, created_at: "2026-11-17T10:00:00Z" });
    tables = {
      profiles: [{ user_id: "u1", timezone: "Europe/Warsaw" }],
      assistant_messages: [message("q0", 1, "user", "Dawne"), message("q1", 2, "user", "😀".repeat(201)), message(ID, 3, "assistant", "Jeszcze nie wiem.", { citations: {}, counts: [], suggestions: [], unverified: [], need }, "u1", ["sleep"]), message(OTHER, 4, "assistant", "x", { citations: {}, counts: [], suggestions: [], unverified: [], need }, "u2")],
      assistant_returns: [],
      assistant_habit_reviews: [],
      assistant_memories: [{ id: ID, user_id: "u1", text: "Ma psa" }, { id: OTHER, user_id: "u2", text: "Cudze" }],
    };
    const db = memorySupabase(tables, { before: ({ table: name, op }) => {
      if (name === "assistant_returns" && op === "update") {
        meanwhile?.();
        meanwhile = null;
      }
      return failing === `${op} ${name}` ? "57014" : undefined;
    }, defaults: () => ({ state: "waiting" }) });
    createClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) }, from: db.from });
  });
  afterEach(() => void vi.useRealTimers());

  it("a day is set by hand, from tomorrow on the clock of the person", async () => {
    for (const date of ["2026-11-18", "2027-05-18", "2026-02-30"]) expect(await setReturn(ID, date), date).toMatchObject({ ok: false });
    expect(await setReturn(ID, "2026-11-19")).toEqual({ ok: true });
    expect(shown()).toEqual([["u1", "agreement", "", "2026-11-19", "waiting"]]);
    // It goes by the title, which was made from the first answer
    expect(tables.assistant_returns[0].sources).toEqual(["sleep"]);
  });

  it("another day moves the open agreement and forgets what was prepared", async () => {
    tables.assistant_returns.push(agreement({ user_id: "u2", id: "r2" }), agreement());
    await setReturn(ID, "2026-12-01");
    expect(shown()).toEqual([["u2", "agreement", "bieg", "2026-11-20", "ready"], ["u1", "agreement", "bieg", "2026-12-01", "waiting"]]);
    expect(tables.assistant_returns[1]).toMatchObject({ message_id: "m", card: null, answer_message_id: null, days_shown: 0, last_shown_on: null });
  });

  it("a day set over a return for data keeps its question and what that was made from", async () => {
    tables.assistant_returns.push(agreement({ kind: "data", due_on: null, state: "waiting", text: "Ile śpię?", sources: ["sleep"] }));
    await setReturn(ID, "2026-12-01");
    expect(tables.assistant_returns.map((r) => [r.kind, r.state, r.text, r.sources])).toEqual([["data", "dropped", "Ile śpię?", ["sleep"]], ["agreement", "waiting", "Ile śpię?", ["sleep"]]]);
  });

  it("waiting for data takes what the answer has said is missing, and replaces the open return", async () => {
    tables.assistant_returns.push(agreement());
    expect(await waitForData(ID)).toEqual({ ok: true });
    expect(tables.assistant_returns.map((r) => r.state)).toEqual(["dropped", "waiting"]);
    expect(tables.assistant_returns[1]).toMatchObject({ user_id: "u1", conversation_id: ID, message_id: ID, kind: "data", needs: ["nights", "blocks"], text: "😀".repeat(200), expires_on: "2027-01-17", sources: ["sleep"] });
    expect(tables.assistant_returns[1].due_on ?? null).toBeNull();
    // Not a card with missing data, or not an own one
    tables.assistant_messages[2].details = {};
    for (const id of [ID, OTHER, "x"]) expect(await waitForData(id)).toMatchObject({ ok: false });
    expect(tables.assistant_returns).toHaveLength(2);
  });

  it("a dropped return stays dropped, with the reviewed habit left out", async () => {
    tables.assistant_returns.push(agreement({ kind: "review", habit_id: "h1" }));
    tables.assistant_habit_reviews.push({ user_id: "u1", habit_id: "h1", skip: false }, { user_id: "u2", habit_id: "h1", skip: false });
    expect(await dropReturn(ID)).toEqual({ ok: true });
    expect(tables.assistant_returns[0].state).toBe("dropped");
    expect(tables.assistant_habit_reviews.map((r) => r.skip)).toEqual([true, false]);
  });

  it("a return closed in another window meanwhile is neither moved nor dropped again", async () => {
    for (const run of [() => setReturn(ID, "2026-12-01"), () => waitForData(ID)]) {
      tables.assistant_returns = [agreement()];
      meanwhile = () => void (tables.assistant_returns[0].state = "done");
      await run();
      expect(tables.assistant_returns[0]).toMatchObject({ state: "done", due_on: "2026-11-20", days_shown: 2 });
    }
  });

  it("a failed save is told and loses nothing", async () => {
    tables.assistant_returns.push(agreement());
    failing = "insert assistant_returns";
    expect(await waitForData(ID)).toMatchObject({ ok: false });
    expect(tables.assistant_returns.map((r) => r.state)).toEqual(["ready"]);
    failing = "update assistant_returns";
    expect(await setReturn(ID, "2026-12-01")).toMatchObject({ ok: false });
    expect(await dropReturn(ID)).toMatchObject({ ok: false });
  });

  it("a memory is corrected and forgotten only on the own account", async () => {
    expect(await editMemory(ID, "  Ma psa\ni kota ")).toEqual({ ok: true });
    for (const text of [" ", "x".repeat(161)]) expect(await editMemory(ID, text)).toMatchObject({ ok: false });
    expect(await editMemory(OTHER, "x")).toMatchObject({ ok: false });
    await forgetMemory(OTHER);
    expect(tables.assistant_memories.map((m) => m.text)).toEqual(["Ma psa i kota", "Cudze"]);
    expect(await forgetMemory(ID)).toEqual({ ok: true });
    // The last one was added in another window
    tables.assistant_memories.push({ id: uid(5), user_id: "u1", text: "x" }, { id: uid(6), user_id: "u1", text: "Nowe" });
    for (const ids of [[], ["x"]]) expect(await forgetMemories(ids)).toMatchObject({ ok: false });
    expect(await forgetMemories([uid(5), OTHER])).toEqual({ ok: true });
    expect(tables.assistant_memories.map((m) => m.text)).toEqual(["Cudze", "Nowe"]);
  });

  describe("restoring what was forgotten", () => {
    const GONE = "c0000000-0000-4000-8000-000000000003";
    const row = (id: string, o: object = {}) => ({ id, text: "Ma psa", messageId: OTHER, conversationId: ID, conversationTitle: "Pies", createdAt: "2026-11-13T10:00:00.123456+00:00", ...o });
    beforeEach(() => {
      tables.assistant_conversations = [{ id: ID, user_id: "u1" }, { id: OTHER, user_id: "u2" }];
      tables.assistant_memories = [{ id: OTHER, user_id: "u2", text: "Cudze" }];
    });

    it("puts the same row back, and only an own conversation that still exists", async () => {
      expect(await restoreMemories([row(ID), row(GONE, { conversationId: GONE }), row(uid(4), { conversationId: OTHER })])).toEqual({ ok: true });
      expect(tables.assistant_memories.slice(1)).toEqual([
        expect.objectContaining({ id: ID, user_id: "u1", text: "Ma psa", message_id: OTHER, conversation_id: ID, created_at: "2026-11-13T10:00:00.123456+00:00" }),
        expect.objectContaining({ id: GONE, conversation_id: null }),
        expect.objectContaining({ id: uid(4), conversation_id: null }),
      ]);
      // Again after a lost reply, and with the number of a foreign one
      expect(await restoreMemories([row(ID, { text: "Inne" }), row(OTHER)])).toEqual({ ok: true });
      expect(tables.assistant_memories).toHaveLength(4);
      expect(tables.assistant_memories.map((m) => m.text)).toEqual(["Cudze", "Ma psa", "Ma psa", "Ma psa"]);
    });

    it("never goes above 50 and takes nothing malformed", async () => {
      tables.assistant_memories.push(...Array.from({ length: 49 }, (_, n) => ({ id: uid(n + 10), user_id: "u1", text: "x" })));
      expect(await restoreMemories([row(ID), row(GONE)])).toMatchObject({ ok: false, message: expect.stringContaining("50") });
      for (const rows of [[], [row("x")], [row(ID, { text: " " })], [row(ID, { text: "x".repeat(161) })], [row(ID, { createdAt: "dziś" })], Array.from({ length: 51 }, (_, n) => row(uid(n + 10)))]) expect(await restoreMemories(rows)).toMatchObject({ ok: false });
      expect(tables.assistant_memories).toHaveLength(50);
      expect(await restoreMemories([row(ID)])).toEqual({ ok: true });
    });

    it("a failed save is told", async () => {
      failing = "insert assistant_memories";
      expect(await restoreMemories([row(ID)])).toMatchObject({ ok: false });
    });
  });
});

it("every change is limited to the own account", async () => {
  for (const run of [() => setConversationSources(ID, ["sleep", "sleep"]), () => openConversation(ID), () => deleteConversation(ID), deleteAllConversations, withdrawConsent]) {
    setup();
    expect(await run()).toEqual({ ok: true });
    expect(table.eq).toHaveBeenCalledWith("user_id", "u1");
  }
});

it("bad input writes nothing", async () => {
  const bad = [stopAnswer("x"), rateAnswer(ID, "best" as never), setConversationSources(ID, ["passwords" as never]), openConversation("x"), deleteConversation("x"), saveConsent(["passwords" as never], null, 7), saveConsent([], ["passwords" as never], 7), saveChangeModules(["vault" as never], []), saveChangeModules([], ["passwords" as never])];
  for (const result of await Promise.all(bad)) expect(result.ok).toBe(false);
  expect(from).not.toHaveBeenCalled();
});

it("reports a database error, and asks to sign in without a session", async () => {
  setup({ error: { code: "57014" } });
  expect(await deleteAllConversations()).toMatchObject({ ok: false });
  setup({}, null);
  await expect(deleteAllConversations()).rejects.toThrow("redirect");
  expect(from).not.toHaveBeenCalled();
});
