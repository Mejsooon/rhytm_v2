import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ rpc: vi.fn(), updates: [] as { values: unknown; filters: [string, unknown][]; error: { code: string } | null }[], updateError: null as { code: string } | null, insert: vi.fn() }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: state.rpc,
    from: (table: string) => ({
      insert: (values: unknown) => state.insert(table, values),
      update: (values: unknown) => {
        const call = { values, filters: [] as [string, unknown][], error: state.updateError };
        state.updates.push(call);
        const chain = { eq: (column: string, value: unknown) => (call.filters.push([column, value]), chain), then: (resolve: (reply: { error: unknown }) => void) => resolve({ error: call.error }) };
        return chain;
      },
    }),
  }),
}));

import { countPlan, reserveReturn, settleReturn } from "./requests";

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost";
  process.env.SUPABASE_SECRET_KEY = "test";
  state.rpc.mockReset();
  state.insert.mockReset();
  state.updates = [];
  state.updateError = null;
});

describe("reserveReturn", () => {
  it("passes the account and the conversation and returns the booking", async () => {
    state.rpc.mockResolvedValue({ data: { ok: true, id: "r1" }, error: null });
    expect(await reserveReturn("u1", "c1")).toEqual({ ok: true, id: "r1" });
    expect(state.rpc).toHaveBeenCalledWith("reserve_assistant_return", { p_user: "u1", p_conversation: "c1" });
  });

  it.each(["disabled", "today", "cost"])("returns the refusal %s", async (reason) => {
    state.rpc.mockResolvedValue({ data: { ok: false, reason }, error: null });
    expect(await reserveReturn("u1", "c1")).toEqual({ ok: false, reason });
  });

  it("tells a conversation deleted meanwhile from another error", async () => {
    state.rpc.mockResolvedValue({ data: null, error: { code: "23503" } });
    expect(await reserveReturn("u1", "c1")).toEqual({ ok: false, reason: "missing" });
    state.rpc.mockResolvedValue({ data: null, error: { code: "57014" } });
    await expect(reserveReturn("u1", "c1")).rejects.toThrow("57014");
    state.rpc.mockResolvedValue({ data: { ok: false, reason: "busy" }, error: null });
    await expect(reserveReturn("u1", "c1")).rejects.toThrow();
  });
});

describe("settleReturn", () => {
  it("writes the real cost to the return row of this account only", async () => {
    await settleReturn("r1", "u1", { model: "m", inputTokens: 10, outputTokens: 5, usd: 0.03 });
    expect(state.updates).toEqual([{ values: { model: "m", input_tokens: 10, output_tokens: 5, cost_usd: 0.03 }, filters: [["id", "r1"], ["user_id", "u1"], ["kind", "return"]], error: null }]);
  });

  it("never throws", async () => {
    state.updateError = { code: "XX000" };
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(settleReturn("r1", "u1", { model: "m", inputTokens: 1, outputTokens: 1, usd: 0.01 })).resolves.toBeUndefined();
    delete process.env.SUPABASE_SECRET_KEY;
    await expect(settleReturn("r1", "u1", { model: "m", inputTokens: 1, outputTokens: 1, usd: 0.01 })).resolves.toBeUndefined();
  });
});

describe("countPlan", () => {
  const PLAN = { kind: "run" as const, dates: ["2026-11-23"] };
  it("counts a made plan of this account as a finished request", async () => {
    state.insert.mockResolvedValue({ error: null });
    await countPlan("u1", "c1", PLAN);
    expect(state.insert).toHaveBeenCalledExactlyOnceWith("assistant_requests", expect.objectContaining({ user_id: "u1", conversation_id: "c1", kind: "plan", status: "done", plan_kind: "run", plan_dates: ["2026-11-23"] }));
  });

  it("still counts when the conversation was deleted meanwhile", async () => {
    state.insert.mockReset();
    state.insert.mockResolvedValueOnce({ error: { code: "23503" } }).mockResolvedValueOnce({ error: null });
    await countPlan("u1", "c1", PLAN);
    expect(state.insert).toHaveBeenLastCalledWith("assistant_requests", expect.objectContaining({ conversation_id: null, kind: "plan" }));
    expect(state.insert).toHaveBeenCalledTimes(2);
  });

  it("never throws, because the card is there already", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    log.mockClear();
    state.insert.mockResolvedValue({ error: { code: "23503" } });
    await countPlan("u1", "c1", PLAN);
    state.insert.mockRejectedValue(new Error("down"));
    await countPlan("u1", "c1", PLAN);
    delete process.env.SUPABASE_SECRET_KEY;
    await countPlan("u1", "c1", PLAN);
    expect(log).toHaveBeenCalledTimes(3);
  });
});
