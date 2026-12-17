import { afterEach, expect, it, vi } from "vitest";

import { getVault } from "./get-vault";

afterEach(() => void vi.unstubAllGlobals());

it("tells an expired session (401 or a proxy redirect) from an ordinary error", async () => {
  const respondWith = (o: object) => vi.stubGlobal("fetch", vi.fn(async () => o));
  for (const o of [{ status: 401, type: "basic", ok: false }, { status: 0, type: "opaqueredirect", ok: false }]) {
    respondWith(o);
    expect(await getVault()).toEqual({ ok: false, signedOut: true });
  }
  respondWith({ status: 500, type: "basic", ok: false });
  expect(await getVault()).toEqual({ ok: false });
  respondWith({ status: 200, type: "basic", ok: true, json: async () => ({ ok: true, userId: "u1", vault: null }) });
  expect(await getVault()).toMatchObject({ ok: true, userId: "u1" });
});
