import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), makeDailyCard: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: mocks.getUser } }) }));
vi.mock("@/features/assistant/returns/daily-card", () => ({ makeDailyCard: mocks.makeDailyCard }));

import { POST } from "./route";

const call = (type = "application/json") => POST(new Request("http://x/api/rozmowy/powrot", { method: "POST", headers: { "content-type": type }, body: "{}" }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => void vi.restoreAllMocks());

it("gives the card of the signed-in person, never from a cache", async () => {
  mocks.makeDailyCard.mockResolvedValueOnce({ id: "r1" }).mockResolvedValueOnce(null);
  const response = await call();
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({ card: { id: "r1" } });
  expect(mocks.makeDailyCard).toHaveBeenCalledWith(expect.anything(), "u1");
  expect(await (await call()).json()).toEqual({ card: null });
});

it("prepares nothing without a session or for a form of another site", async () => {
  expect((await call("text/plain")).status).toBe(415);
  mocks.getUser.mockResolvedValue({ data: { user: null } });
  expect((await call()).status).toBe(401);
  expect(mocks.makeDailyCard).not.toHaveBeenCalled();
});

it("logs a failure without its contents", async () => {
  mocks.makeDailyCard.mockRejectedValue(new TypeError("kładziesz się przed 23"));
  expect((await call()).status).toBe(500);
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("kładziesz");
});
