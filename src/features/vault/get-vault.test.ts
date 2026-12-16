import { afterEach, expect, it, vi } from "vitest";

import { getVault } from "./get-vault";

afterEach(() => void vi.unstubAllGlobals());

it("odróżnia wygasłą sesję (401 albo przekierowanie z proxy) od zwykłego błędu", async () => {
  const odpowiedz = (o: object) => vi.stubGlobal("fetch", vi.fn(async () => o));
  for (const o of [{ status: 401, type: "basic", ok: false }, { status: 0, type: "opaqueredirect", ok: false }]) {
    odpowiedz(o);
    expect(await getVault()).toEqual({ ok: false, signedOut: true });
  }
  odpowiedz({ status: 500, type: "basic", ok: false });
  expect(await getVault()).toEqual({ ok: false });
  odpowiedz({ status: 200, type: "basic", ok: true, json: async () => ({ ok: true, userId: "u1", vault: null }) });
  expect(await getVault()).toMatchObject({ ok: true, userId: "u1" });
});
