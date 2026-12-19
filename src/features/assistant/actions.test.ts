import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";
import { memorySupabase, type Hook } from "@/test-utils/memory-supabase";

const { createClient, redirect } = vi.hoisted(() => ({ createClient: vi.fn(), redirect: vi.fn(() => { throw new Error("redirect"); }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect }));

import { deleteAllConversations, deleteConversation, openConversation, rateAnswer, saveConsent, setConversationSources, stopAnswer, withdrawConsent } from "./actions";
import type { ReadModule } from "./sources";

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

describe("consent", () => {
  const CONFLICT = { ok: false, message: "Zgody zmieniły się w innym oknie. Sprawdź i wybierz jeszcze raz." };
  let tables: Record<string, Record<string, unknown>[]>;
  let before: Hook | undefined;
  const consent = (modules: string[], rest: object = {}) => ({ user_id: "u1", consented_at: "2026-12-01T10:00:00.123456+00:00", consent_version: 1, read_modules: modules, ...rest });
  const stored = () => tables.assistant_settings.find((r) => r.user_id === "u1");
  function database(rows: object[]) {
    tables = {
      profiles: [{ user_id: "u1", assistant_enabled: true, plan: "free", modules: ["pieniadze"] }],
      assistant_settings: [...(rows as Record<string, unknown>[]), { user_id: "u2", consented_at: null, consent_version: null, read_modules: [] }],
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
    for (const rows of [[], [consent([], { consented_at: null })], [consent(["money"], { consent_version: 0 })]]) {
      database(rows);
      expect(await saveConsent([], null)).toEqual({ ok: true });
      expect(stored()).toMatchObject({ consented_at: expect.any(String), consent_version: 1, read_modules: [] });
      expect(tables.assistant_settings[tables.assistant_settings.length - (rows.length ? 1 : 2)]).toMatchObject({ user_id: "u2", consented_at: null });
    }
  });

  it("a withdrawal in another window is not undone, whichever way the switch goes", async () => {
    for (const next of [["calendar"], ["calendar", "habits", "money"]] as ReadModule[][]) {
      database([consent(["calendar", "money"])]);
      await withdrawConsent();
      expect(stored()).toMatchObject({ consented_at: null, read_modules: [] });
      expect(await saveConsent(next, ["calendar", "money"])).toEqual(CONFLICT);
      expect(stored()).toMatchObject({ consented_at: null, read_modules: [] });
    }
  });

  it("a module switched off in another window is not switched on again", async () => {
    database([consent(["calendar"])]);
    expect(await saveConsent(["calendar", "habits", "money"], ["calendar", "money"])).toEqual(CONFLICT);
    expect(stored()?.read_modules).toEqual(["calendar"]);
  });

  it("a change or a withdrawal between the read and the write wins", async () => {
    database([consent(["calendar", "money"])]);
    meanwhile(() => Object.assign(stored()!, { consented_at: null, read_modules: [] }));
    expect(await saveConsent(["calendar"], ["calendar", "money"])).toEqual(CONFLICT);
    expect(stored()?.consented_at).toBeNull();

    database([consent(["calendar", "money"])]);
    meanwhile(() => Object.assign(stored()!, consent(["money"], { consented_at: "2026-12-02T10:00:00+00:00" })));
    expect(await saveConsent(["calendar"], ["calendar", "money"])).toEqual(CONFLICT);
    expect(stored()?.read_modules).toEqual(["money"]);
  });

  it("the first run in two windows: the second choice does not replace the first, the same one is fine", async () => {
    database([]);
    expect(await saveConsent(["calendar"], null)).toEqual({ ok: true });
    expect(await saveConsent(["money"], null)).toEqual(CONFLICT);
    expect(await saveConsent(["calendar"], null)).toEqual({ ok: true });
    expect(stored()?.read_modules).toEqual(["calendar"]);

    // Both at the same moment: the insert of this one hits the primary key
    database([]);
    before = ({ table: name, op }) => {
      if (name !== "assistant_settings" || op !== "insert") return;
      before = undefined;
      tables.assistant_settings.push(consent(["calendar"]));
      return "23505";
    };
    expect(await saveConsent(["money"], null)).toEqual(CONFLICT);
    expect(stored()?.read_modules).toEqual(["calendar"]);
  });

  it("modules that are no longer on the account are neither compared nor kept", async () => {
    database([consent(["food", "money", "calendar"])]);
    expect(await saveConsent(["calendar", "food"], ["calendar", "money"])).toEqual({ ok: true });
    expect(stored()?.read_modules).toEqual(["calendar"]);
  });

  it("a read error saves nothing", async () => {
    database([consent(["calendar"])]);
    before = ({ op }) => (op === "select" ? "57014" : undefined);
    expect(await saveConsent([], ["calendar"])).toMatchObject({ ok: false });
    expect(stored()?.read_modules).toEqual(["calendar"]);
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
  const bad = [stopAnswer("x"), rateAnswer(ID, "best" as never), setConversationSources(ID, ["passwords" as never]), openConversation("x"), deleteConversation("x"), saveConsent(["passwords" as never], null), saveConsent([], ["passwords" as never])];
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
