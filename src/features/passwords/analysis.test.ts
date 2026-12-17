import { describe, expect, it, vi } from "vitest";

import type { SecretValue } from "@/features/vault/crypto";
import { analyze, createFingerprint } from "./analysis";
import type { Entry } from "./model";

const secret = (ct: string): SecretValue => ({ v: 1, g: 1, iv: "", ct });
const entry = (id: string, password: Entry["password"]): Entry => ({
  id, version: "1", service: id, login: "", url: "", categoryId: "", password, note: secret("notatka"), changed: "2026-11-17", tfa: false,
});

describe("analyze", () => {
  it("the same password has the same fingerprint, and the result has no plain text and no note", async () => {
    const decrypt = vi.fn(async (v: SecretValue) => v.ct);
    const result = await analyze([entry("a", secret("Kanapa2024!")), entry("b", secret("Kanapa2024!")), entry("c", secret("spotify123"))], decrypt, await createFingerprint());
    expect(result.a).toMatchObject({ state: "ok", score: 3, length: 11 });
    expect(result.b.print).toBe(result.a.print);
    expect(result.c.print).not.toBe(result.a.print);
    expect(JSON.stringify(result)).not.toMatch(/Kanapa|spotify/);
    expect(decrypt).toHaveBeenCalledTimes(3);
  });

  it("no password, failed decryption and a bad value", async () => {
    const decrypt = vi.fn(async (v: SecretValue) => (v.ct === "puste" ? "" : null));
    const result = await analyze([entry("a", null), entry("b", secret("x")), entry("c", "broken"), entry("d", secret("puste"))], decrypt, await createFingerprint());
    expect(Object.values(result).map((c) => c.state)).toEqual(["none", "broken", "broken", "none"]);
    expect(decrypt).toHaveBeenCalledTimes(2);
  });
});

it("every fingerprint key is different", async () => {
  const [a, b] = await Promise.all([createFingerprint(), createFingerprint()]);
  expect(await a("hasło")).toBe(await a("hasło"));
  expect(await a("hasło")).not.toBe(await b("hasło"));
});
