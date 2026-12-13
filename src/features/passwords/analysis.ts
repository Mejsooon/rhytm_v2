// Analiza haseł w przeglądarce: odszyfrowuje, liczy siłę i odcisk, a jawny tekst porzuca. Notatek nie rusza.
import type { SecretValue } from "@/features/vault/crypto";
import { score, type Check, type Entry } from "./model";

export type Fingerprint = (text: string) => Promise<string>;

// Klucz żyje tylko w pamięci i nie da się go wyeksportować, więc odcisków nie da się porównać ze słownikiem haseł
export async function createFingerprint(): Promise<Fingerprint> {
  const key = await crypto.subtle.generateKey({ name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return async (text) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)))));
}

// Blokada w trakcie daje z `decrypt` same null, czyli „broken”: wynik sprzed blokady wywołujący musi odrzucić
export async function analyze(
  entries: Entry[],
  decrypt: (v: SecretValue) => Promise<string | null>,
  print: Fingerprint,
): Promise<Record<string, Check>> {
  const wyniki = await Promise.all(
    entries.map(async (e): Promise<[string, Check]> => {
      const haslo = e.password === null ? "" : e.password === "broken" ? null : await decrypt(e.password);
      if (!haslo) return [e.id, { state: haslo === null ? "broken" : "none", score: 0, length: 0, print: "" }];
      return [e.id, { state: "ok", score: score(haslo), length: [...haslo].length, print: await print(haslo) }];
    }),
  );
  return Object.fromEntries(wyniki);
}
