import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { CONSENT_VERSION } from "@/features/assistant/access";
import { memorySupabase, type Hook } from "@/test-utils/memory-supabase";
import { loadReturnCard } from "./load-return-card";

const TODAY = "2026-11-17";
let before: Hook | undefined;
let settings: Record<string, unknown>;
let profile: Record<string, unknown>;
const load = async () => {
  const card = { since: "2026-11-13", lead: "Raz.", body: "", question: "Dwa?", sources: [] };
  const db = memorySupabase({ profiles: [profile], assistant_settings: [settings], assistant_returns: [{ id: "r1", user_id: "u1", conversation_id: "c1", kind: "agreement", state: "ready", last_shown_on: TODAY, card }] }, { before: (q) => before?.(q) });
  return { result: await loadReturnCard(db as never, "u1"), tables: db.calls.map((c) => c.table) };
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-11-17T10:00:00Z"), toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  before = undefined;
  profile = { user_id: "u1", assistant_enabled: true, plan: "free", modules: [], timezone: "Europe/Warsaw" };
  settings = { user_id: "u1", consented_at: "2026-11-01T10:00:00Z", consent_version: CONSENT_VERSION, read_modules: [], change_modules: [], returns_on: true, habit_review_on: true, last_card_on: TODAY };
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("gives the card of today, or says that one may be prepared", async () => {
  expect((await load()).result).toMatchObject({ today: TODAY, card: { id: "r1", conversationId: "c1" }, mayPrepare: false });
  settings.last_card_on = "2026-11-16";
  expect((await load()).result).toMatchObject({ mayPrepare: true });
});

it("without the assistant or a consent it reads nothing more", async () => {
  profile.assistant_enabled = false;
  expect(await load()).toEqual({ result: null, tables: ["profiles", "assistant_settings"] });
  profile.assistant_enabled = true;
  settings.consented_at = null;
  expect(await load()).toEqual({ result: null, tables: ["profiles", "assistant_settings"] });
});

it("a failed read gives no card instead of an error", async () => {
  for (const table of ["assistant_settings", "assistant_returns"]) {
    before = (q) => (q.table === table ? "57014" : undefined);
    expect((await load()).result).toBeNull();
  }
});
