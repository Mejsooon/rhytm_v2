import { beforeEach, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from }) }));

import { GET } from "./route";

const MATERIAL = { kdf: { alg: "PBKDF2-SHA-256", iterations: 600000, salt: "c29s" }, wrapped_key: "A".repeat(64), wrap_iv: "A".repeat(16), generation: 3, created_at: "2026-11-21T10:00:00Z", updated_at: "2026-11-21T11:00:00Z" };
const DEFAULTS = { lockMin: 5, clearClipboard: true, askOnReveal: false };
let vaults: ReturnType<typeof fakeTable>;

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  vaults = fakeTable({ single: { status: "active", ...MATERIAL } });
  from.mockImplementation((table: string) => (table === "vaults" ? vaults : fakeTable()));
});

it("returns the active vault of the signed-in user and forbids caching it", async () => {
  const res = await GET();
  expect(await res.json()).toEqual({ ok: true, userId: "u1", settings: DEFAULTS, vault: MATERIAL });
  expect(res.headers.get("Cache-Control")).toBe("no-store");
  expect(vaults.eq).toHaveBeenCalledWith("user_id", "u1");
});

it("no row or a vault after a reset → vault: null", async () => {
  for (const single of [null, { ...MATERIAL, status: "reset" }]) {
    vaults = fakeTable({ single });
    expect(await (await GET()).json()).toMatchObject({ ok: true, vault: null });
  }
});

it("401 without a session, 500 on a database error", async () => {
  vaults = fakeTable({ error: { message: "boom" } });
  expect((await GET()).status).toBe(500);
  getUser.mockResolvedValue({ data: { user: null } });
  from.mockClear();
  expect((await GET()).status).toBe(401);
  expect(from).not.toHaveBeenCalled();
});
