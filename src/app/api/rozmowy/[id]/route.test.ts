import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUser, loadAccess, loadConversation, loadUsage } = vi.hoisted(() => ({ getUser: vi.fn(), loadAccess: vi.fn(), loadConversation: vi.fn(), loadUsage: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser } }) }));
vi.mock("@/features/assistant/access", () => ({ loadAccess }));
vi.mock("@/features/assistant/load-conversations", () => ({ loadConversation, loadUsage }));

import { GET } from "./route";

const get = () => GET(new Request("http://x/api/rozmowy/c1"), { params: Promise.resolve({ id: "c1" }) });

beforeEach(() => {
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  loadAccess.mockResolvedValue({ enabled: true });
  loadConversation.mockResolvedValue({ id: "c1", messages: [] });
  loadUsage.mockResolvedValue({ question: 3 });
});

describe("GET /api/rozmowy/[id]", () => {
  it("gives the account's conversation with the usage", async () => {
    const response = await get();
    expect(await response.json()).toEqual({ conversation: { id: "c1", messages: [] }, usage: { question: 3 } });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(loadConversation).toHaveBeenCalledWith(expect.anything(), "u1", "c1");
  });

  it("no session, no such conversation, no assistant, a read error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    loadConversation.mockResolvedValueOnce(null);
    expect((await get()).status).toBe(404);
    loadAccess.mockResolvedValueOnce({ enabled: false });
    expect((await get()).status).toBe(404);
    loadUsage.mockRejectedValueOnce(new Error("x"));
    expect((await get()).status).toBe(500);
    getUser.mockResolvedValueOnce({ data: { user: null } });
    expect((await get()).status).toBe(401);
  });
});
