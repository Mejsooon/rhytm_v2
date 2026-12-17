import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, from, rpc }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { countSecrets, createVault, resetVault, rewrapVault } from "./actions";

// Material of the right shape (16 B salt, 12 B iv, 48 B wrapped key)
const MATERIAL = {
  kdf: { alg: "PBKDF2-SHA-256" as const, iterations: 600000 as const, salt: "AAAAAAAAAAAAAAAAAAAAAA==" },
  wrapped_key: "A".repeat(64),
  wrap_iv: "A".repeat(16),
};
const ACTIVE = {
  user_id: "u1",
  status: "active",
  generation: 3,
  kdf: MATERIAL.kdf,
  wrapped_key: MATERIAL.wrapped_key,
  wrap_iv: MATERIAL.wrap_iv,
  created_at: "2026-11-21T10:00:00.000Z",
  updated_at: "2026-11-21T11:00:00.000Z",
};

let vaults: ReturnType<typeof fakeTable>;

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  vaults = fakeTable({ single: ACTIVE });
  from.mockImplementation((name: string) => (name === "vaults" ? vaults : fakeTable()));
});

describe("without a session", () => {
  it.each([
    ["createVault", () => createVault(MATERIAL)],
    ["rewrapVault", () => rewrapVault(MATERIAL, "x")],
    ["resetVault", () => resetVault()],
    ["countSecrets", () => countSecrets()],
  ])("%s redirects to /logowanie", async (_name, action) => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(action()).rejects.toThrow("REDIRECT:/logowanie");
  });
});

describe("createVault", () => {
  it("no row: INSERT with generation 1", async () => {
    vaults = fakeTable({ single: null });
    const result = await createVault(MATERIAL);
    expect(result).toEqual({ ok: true, generation: 1 });
    expect(vaults.insert).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: "u1", status: "active", generation: 1, wrapped_key: MATERIAL.wrapped_key }),
    );
  });

  it("the second time gives \"Sejf już istnieje.\"", async () => {
    const result = await createVault(MATERIAL);
    expect(result).toEqual({ ok: false, message: "Sejf już istnieje." });
    expect(vaults.insert).not.toHaveBeenCalled();
    expect(vaults.update).not.toHaveBeenCalled();
  });

  it("after a reset: UPDATE to active with the generation from the row (the reset already raised it)", async () => {
    vaults = fakeTable({ single: { ...ACTIVE, status: "reset", generation: 4 } });
    const result = await createVault(MATERIAL);
    expect(result).toEqual({ ok: true, generation: 4 });
    expect(vaults.update).toHaveBeenCalledWith(
      expect.objectContaining({ status: "active", kdf: MATERIAL.kdf, wrapped_key: MATERIAL.wrapped_key, wrap_iv: MATERIAL.wrap_iv }),
    );
    expect(vaults.eq).toHaveBeenCalledWith("status", "reset");
    expect(vaults.insert).not.toHaveBeenCalled();
  });

  it("rejects material of a wrong shape without a query", async () => {
    const result = await createVault({ ...MATERIAL, wrap_iv: "zle" });
    expect(result.ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });
});

describe("rewrapVault", () => {
  it("with an old updated_at gives the other tab error", async () => {
    // The UPDATE with the updated_at condition hits no row
    vaults = fakeTable({ single: null });
    const result = await rewrapVault(MATERIAL, "2026-01-01T00:00:00.000Z");
    expect(result).toEqual({ ok: false, message: "Sejf zmienił się w innej karcie. Odblokuj go ponownie." });
    expect(vaults.eq).toHaveBeenCalledWith("updated_at", "2026-01-01T00:00:00.000Z");
  });

  it("with the current updated_at saves the new material and returns the new updated_at", async () => {
    vaults = fakeTable({ single: { updated_at: "2026-11-21T12:00:00.000Z" } });
    const result = await rewrapVault(MATERIAL, ACTIVE.updated_at);
    expect(result).toEqual({ ok: true, updated_at: "2026-11-21T12:00:00.000Z" });
    expect(vaults.eq).toHaveBeenCalledWith("status", "active");
    expect(vaults.update).toHaveBeenCalledWith(
      expect.objectContaining({ kdf: MATERIAL.kdf, wrapped_key: MATERIAL.wrapped_key, wrap_iv: MATERIAL.wrap_iv }),
    );
  });
});

describe("resetVault and countSecrets", () => {
  it("resetVault returns cleared from the SQL function", async () => {
    rpc.mockResolvedValue({ data: 7, error: null });
    expect(await resetVault()).toEqual({ ok: true, cleared: 7 });
    expect(rpc).toHaveBeenCalledWith("reset_vault");
  });

  it("countSecrets returns passwords and notes separately from the SQL function", async () => {
    rpc.mockResolvedValue({ data: { passwords: 2, notes: 1 }, error: null });
    expect(await countSecrets()).toEqual({ ok: true, passwords: 2, notes: 1 });
    expect(rpc).toHaveBeenCalledWith("count_vault_secrets");
  });

  it("countSecrets rejects an answer of a wrong shape", async () => {
    rpc.mockResolvedValue({ data: 2, error: null });
    expect((await countSecrets()).ok).toBe(false);
    rpc.mockResolvedValue({ data: { passwords: "2", notes: 1 }, error: null });
    expect((await countSecrets()).ok).toBe(false);
  });

  it("an RPC error gives ok:false", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    expect((await resetVault()).ok).toBe(false);
    expect((await countSecrets()).ok).toBe(false);
  });
});

describe("error messages", () => {
  it("contain no iv/ct values and no text from the material", async () => {
    const secret = "SEKRETNYTEKST";
    vaults = fakeTable({ single: ACTIVE, error: { message: `boom ${secret} ${MATERIAL.wrapped_key}` } });
    rpc.mockResolvedValue({ data: null, error: { message: `boom ${secret}` } });
    const results = [
      await createVault(MATERIAL),
      await rewrapVault(MATERIAL, "x"),
      await resetVault(),
      await countSecrets(),
      await createVault({ ...MATERIAL, wrapped_key: secret }),
    ];
    for (const result of results) {
      expect(result.ok).toBe(false);
      const text = JSON.stringify(result);
      expect(text).not.toContain(secret);
      expect(text).not.toContain(MATERIAL.wrapped_key);
      expect(text).not.toContain(MATERIAL.wrap_iv);
    }
  });
});
