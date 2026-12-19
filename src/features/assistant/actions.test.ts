import { beforeEach, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { createClient, redirect } = vi.hoisted(() => ({ createClient: vi.fn(), redirect: vi.fn(() => { throw new Error("redirect"); }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect }));

import { deleteAllConversations, deleteConversation, openConversation, rateAnswer, saveConsent, setConversationSources, stopAnswer, withdrawConsent } from "./actions";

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

it("an empty consent is a consent, and withdrawing clears the modules", async () => {
  expect(await saveConsent([])).toEqual({ ok: true });
  expect(table.upsert).toHaveBeenCalledWith({ user_id: "u1", consented_at: expect.any(String), consent_version: 1, read_modules: [] }, { onConflict: "user_id" });
  expect(await withdrawConsent()).toEqual({ ok: true });
  expect(table.update).toHaveBeenCalledWith({ consented_at: null, read_modules: [] });
});

it("every change is limited to the own account", async () => {
  for (const run of [() => setConversationSources(ID, ["sleep", "sleep"]), () => openConversation(ID), () => deleteConversation(ID), deleteAllConversations, withdrawConsent]) {
    setup();
    expect(await run()).toEqual({ ok: true });
    expect(table.eq).toHaveBeenCalledWith("user_id", "u1");
  }
});

it("bad input writes nothing", async () => {
  const bad = [stopAnswer("x"), rateAnswer(ID, "best" as never), setConversationSources(ID, ["passwords" as never]), openConversation("x"), deleteConversation("x"), saveConsent(["passwords" as never])];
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
