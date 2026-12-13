import { describe, expect, it, vi } from "vitest";

import type { SecretValue } from "@/features/vault/crypto";
import { analyze, createFingerprint } from "./analysis";
import type { Entry } from "./model";

const sekret = (ct: string): SecretValue => ({ v: 1, g: 1, iv: "", ct });
const wpis = (id: string, password: Entry["password"]): Entry => ({
  id, version: "1", service: id, login: "", url: "", categoryId: "", password, note: sekret("notatka"), changed: "2026-11-17", tfa: false,
});

describe("analyze", () => {
  it("to samo hasło ma ten sam odcisk, a w wyniku nie ma jawnego tekstu ani notatki", async () => {
    const decrypt = vi.fn(async (v: SecretValue) => v.ct);
    const w = await analyze([wpis("a", sekret("Kanapa2024!")), wpis("b", sekret("Kanapa2024!")), wpis("c", sekret("spotify123"))], decrypt, await createFingerprint());
    expect(w.a).toMatchObject({ state: "ok", score: 3, length: 11 });
    expect(w.b.print).toBe(w.a.print);
    expect(w.c.print).not.toBe(w.a.print);
    expect(JSON.stringify(w)).not.toMatch(/Kanapa|spotify/);
    expect(decrypt).toHaveBeenCalledTimes(3);
  });

  it("brak hasła, nieudane odszyfrowanie i zła wartość", async () => {
    const decrypt = vi.fn(async (v: SecretValue) => (v.ct === "puste" ? "" : null));
    const w = await analyze([wpis("a", null), wpis("b", sekret("x")), wpis("c", "broken"), wpis("d", sekret("puste"))], decrypt, await createFingerprint());
    expect(Object.values(w).map((c) => c.state)).toEqual(["none", "broken", "broken", "none"]);
    expect(decrypt).toHaveBeenCalledTimes(2);
  });
});

it("każdy klucz odcisku jest inny", async () => {
  const [a, b] = await Promise.all([createFingerprint(), createFingerprint()]);
  expect(await a("hasło")).toBe(await a("hasło"));
  expect(await a("hasło")).not.toBe(await b("hasło"));
});
