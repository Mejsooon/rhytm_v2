import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { insert, from } = vi.hoisted(() => {
  const insert = vi.fn();
  return { insert, from: vi.fn(() => ({ insert })) };
});
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ from }) }));

import { countPlan } from "./requests";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://test");
  vi.stubEnv("SUPABASE_SECRET_KEY", "test");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => void vi.unstubAllEnvs());

it("counts a made plan of this account as a finished request", async () => {
  insert.mockResolvedValue({ error: null });
  await countPlan("u1", "c1");
  expect(from).toHaveBeenCalledWith("assistant_requests");
  expect(insert).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ user_id: "u1", conversation_id: "c1", kind: "plan", status: "done" }));
});

it("never throws, because the card is there already", async () => {
  insert.mockResolvedValue({ error: { code: "23503" } });
  await countPlan("u1", "c1");
  insert.mockRejectedValue(new Error("down"));
  await countPlan("u1", "c1");
  vi.stubEnv("SUPABASE_SECRET_KEY", "");
  await countPlan("u1", "c1");
  expect(console.error).toHaveBeenCalledTimes(3);
});
