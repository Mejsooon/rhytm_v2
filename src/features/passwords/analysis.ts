// Password analysis in the browser: decrypts, computes the strength and fingerprint, and drops the plain text. It
// leaves the notes alone.
import type { SecretValue } from "@/features/vault/crypto";
import { score, type Check, type Entry } from "./model";

export type Fingerprint = (text: string) => Promise<string>;

// The key lives only in memory and cannot be exported, so the fingerprints cannot be compared with a password
// dictionary
export async function createFingerprint(): Promise<Fingerprint> {
  const key = await crypto.subtle.generateKey({ name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return async (text) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)))));
}

// A lock in the meantime makes `decrypt` give only null, so "broken": the caller must discard a result from before the
// lock
export async function analyze(
  entries: Entry[],
  decrypt: (v: SecretValue) => Promise<string | null>,
  print: Fingerprint,
): Promise<Record<string, Check>> {
  const results = await Promise.all(
    entries.map(async (e): Promise<[string, Check]> => {
      const password = e.password === null ? "" : e.password === "broken" ? null : await decrypt(e.password);
      if (!password) return [e.id, { state: password === null ? "broken" : "none", score: 0, length: 0, print: "" }];
      return [e.id, { state: "ok", score: score(password), length: [...password].length, print: await print(password) }];
    }),
  );
  return Object.fromEntries(results);
}
