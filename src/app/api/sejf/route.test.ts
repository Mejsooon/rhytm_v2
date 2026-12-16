import { beforeEach, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from }) }));

import { GET } from "./route";

const MATERIAL = { kdf: { alg: "PBKDF2-SHA-256", iterations: 600000, salt: "c29s" }, wrapped_key: "A".repeat(64), wrap_iv: "A".repeat(16), generation: 3, created_at: "2026-11-21T10:00:00Z", updated_at: "2026-11-21T11:00:00Z" };
const DOMYSLNE = { lockMin: 5, clearClipboard: true, askOnReveal: false };
let vaults: ReturnType<typeof fakeTable>;

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  vaults = fakeTable({ single: { status: "active", ...MATERIAL } });
  from.mockImplementation((nazwa: string) => (nazwa === "vaults" ? vaults : fakeTable()));
});

it("oddaje aktywny sejf zalogowanego i nie pozwala go zapamiętać", async () => {
  const odp = await GET();
  expect(await odp.json()).toEqual({ ok: true, userId: "u1", settings: DOMYSLNE, vault: MATERIAL });
  expect(odp.headers.get("Cache-Control")).toBe("no-store");
  expect(vaults.eq).toHaveBeenCalledWith("user_id", "u1");
});

it("brak wiersza albo sejf po resecie → vault: null", async () => {
  for (const single of [null, { ...MATERIAL, status: "reset" }]) {
    vaults = fakeTable({ single });
    expect(await (await GET()).json()).toMatchObject({ ok: true, vault: null });
  }
});

it("bez sesji 401, błąd bazy 500", async () => {
  vaults = fakeTable({ error: { message: "boom" } });
  expect((await GET()).status).toBe(500);
  getUser.mockResolvedValue({ data: { user: null } });
  from.mockClear();
  expect((await GET()).status).toBe(401);
  expect(from).not.toHaveBeenCalled();
});
