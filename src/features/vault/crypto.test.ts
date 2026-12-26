// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  createVaultMaterial,
  decryptSecret,
  encryptSecret,
  isSecretValue,
  rewrapVault,
  unwrapDataKey,
  webCryptoAvailable,
} from "./crypto";

// PBKDF2 with 600,000 iterations takes a while, hence the extra time
const TIMEOUT = 30_000;

// Test data (not real passwords)
const MASTER_PASSWORD = "testowe-haslo-glowne-1";
const OTHER_PASSWORD = "zupelnie-inne-haslo-2";

function b64Len(s: string): number {
  return atob(s).length;
}

describe("vault crypto", () => {
  it("webCryptoAvailable returns true in an environment with crypto.subtle", () => {
    expect(webCryptoAvailable()).toBe(true);
  });

  it(
    "creates material with the PBKDF2-SHA-256 kdf, 600000 iterations, a 16 B salt and a 12 B iv",
    async () => {
      const { material } = await createVaultMaterial(MASTER_PASSWORD);
      expect(material.kdf.alg).toBe("PBKDF2-SHA-256");
      expect(material.kdf.iterations).toBe(600000);
      expect(b64Len(material.kdf.salt)).toBe(16);
      expect(b64Len(material.wrap_iv)).toBe(12);
      expect(b64Len(material.wrapped_key)).toBeGreaterThan(32);
    },
    TIMEOUT,
  );

  it(
    "the right password unwraps the key, a wrong one gives null",
    async () => {
      const { material, key } = await createVaultMaterial(MASTER_PASSWORD);
      const value = await encryptSecret(key, "tajne", 1);
      const unwrapped = await unwrapDataKey(MASTER_PASSWORD, material);
      expect(unwrapped).not.toBeNull();
      expect(await decryptSecret(unwrapped!, value)).toBe("tajne");
      expect(await unwrapDataKey(OTHER_PASSWORD, material)).toBeNull();
    },
    TIMEOUT,
  );

  it(
    "encrypts and decrypts Polish letters and emoji; every save has a different iv",
    async () => {
      const { key } = await createVaultMaterial(MASTER_PASSWORD);
      const text = "Zażółć gęślą jaźń 🔐✨";
      const a = await encryptSecret(key, text, 3);
      const b = await encryptSecret(key, text, 3);
      expect(a.v).toBe(1);
      expect(a.g).toBe(3);
      expect(a.iv).not.toBe(b.iv);
      expect(a.ct).not.toBe(b.ct);
      expect(await decryptSecret(key, a)).toBe(text);
      expect(await decryptSecret(key, b)).toBe(text);
    },
    TIMEOUT,
  );

  it(
    "decryptSecret returns null for a changed ct, a foreign key and damaged base64",
    async () => {
      const { key } = await createVaultMaterial(MASTER_PASSWORD);
      const { key: foreignKey } = await createVaultMaterial(OTHER_PASSWORD);
      const value = await encryptSecret(key, "tajne", 1);

      // changes the first byte of the ciphertext
      const bytes = Uint8Array.from(atob(value.ct), (c) => c.charCodeAt(0));
      bytes[0] ^= 0xff;
      const tampered = { ...value, ct: btoa(String.fromCharCode(...bytes)) };

      expect(await decryptSecret(key, tampered)).toBeNull();
      expect(await decryptSecret(foreignKey, value)).toBeNull();
      expect(await decryptSecret(key, { ...value, ct: "%%%nie-base64%%%" })).toBeNull();
      expect(await decryptSecret(key, { ...value, iv: "!!!" })).toBeNull();
    },
    TIMEOUT,
  );

  it(
    "rewrapVault: the new password unwraps the same key (old values decrypt), the old password no longer does",
    async () => {
      const { material, key } = await createVaultMaterial(MASTER_PASSWORD);
      const value = await encryptSecret(key, "tajne", 1);

      const rewrapped = await rewrapVault(MASTER_PASSWORD, OTHER_PASSWORD, material);
      expect(rewrapped).not.toBeNull();
      expect(rewrapped!.kdf.salt).not.toBe(material.kdf.salt);
      expect(rewrapped!.kdf.iterations).toBe(600000);
      expect(b64Len(rewrapped!.kdf.salt)).toBe(16);
      expect(b64Len(rewrapped!.wrap_iv)).toBe(12);

      const newKey = await unwrapDataKey(OTHER_PASSWORD, rewrapped!);
      expect(newKey).not.toBeNull();
      expect(await decryptSecret(newKey!, value)).toBe("tajne");
      expect(await unwrapDataKey(MASTER_PASSWORD, rewrapped!)).toBeNull();

      // a wrong old password gives null
      expect(await rewrapVault("zle-stare-haslo", OTHER_PASSWORD, material)).toBeNull();
    },
    TIMEOUT,
  );

  it(
    "the data key cannot be exported (exportKey throws)",
    async () => {
      const { material, key } = await createVaultMaterial(MASTER_PASSWORD);
      await expect(crypto.subtle.exportKey("raw", key)).rejects.toThrow();
      const unwrapped = await unwrapDataKey(MASTER_PASSWORD, material);
      await expect(crypto.subtle.exportKey("raw", unwrapped!)).rejects.toThrow();
      expect(key.extractable).toBe(false);
    },
    TIMEOUT,
  );

  it(
    "material from an untrusted server: a wrong alg, iterations, salt, iv or base64 gives null",
    async () => {
      const { material } = await createVaultMaterial(MASTER_PASSWORD);
      const bytes = (n: number) => btoa("x".repeat(n));
      const badCases = [
        { ...material, kdf: { ...material.kdf, iterations: 1000 } },
        { ...material, kdf: { ...material.kdf, alg: "PBKDF2-SHA-1" } },
        { ...material, kdf: { ...material.kdf, salt: bytes(8) } },
        { ...material, wrap_iv: bytes(8) },
        { ...material, wrapped_key: bytes(48) },
        { ...material, wrapped_key: "%%%" },
        { ...material, kdf: { ...material.kdf, salt: "%%%" } },
        { ...material, wrap_iv: "%%%" },
      ] as unknown as (typeof material)[];
      for (const m of badCases) {
        expect(await unwrapDataKey(MASTER_PASSWORD, m)).toBeNull();
        expect(await rewrapVault(MASTER_PASSWORD, OTHER_PASSWORD, m)).toBeNull();
      }
    },
    TIMEOUT,
  );

  it(
    "decryptSecret returns null for a swapped g (AAD)",
    async () => {
      const { key } = await createVaultMaterial(MASTER_PASSWORD);
      const value = await encryptSecret(key, "tajne", 1);
      expect(await decryptSecret(key, { ...value, g: 2 })).toBeNull();
      expect(await decryptSecret(key, value)).toBe("tajne");
    },
    TIMEOUT,
  );

  it(
    "a password created in NFC unlocks when typed in NFD",
    async () => {
      const nfc = "zażółć-gęślą-jaźń-12".normalize("NFC");
      const nfd = nfc.normalize("NFD");
      expect(nfd).not.toBe(nfc);
      const { material, key } = await createVaultMaterial(nfc);
      const value = await encryptSecret(key, "tajne", 1);
      const unwrapped = await unwrapDataKey(nfd, material);
      expect(unwrapped).not.toBeNull();
      expect(await decryptSecret(unwrapped!, value)).toBe("tajne");
      const rewrapped = await rewrapVault(nfd, OTHER_PASSWORD, material);
      expect(rewrapped).not.toBeNull();
    },
    TIMEOUT,
  );

  // Written before the app changed its name. If this fails, saved passwords no longer open: bring back the old text in
  // additionalData instead of updating the values here.
  it(
    "opens a secret saved before the app changed its name",
    async () => {
      const material = {
        kdf: { alg: "PBKDF2-SHA-256" as const, iterations: 600000 as const, salt: "qG2VYlBzDznV5bgUGQKJ/Q==" },
        wrapped_key: "c0iv0Fh4jpK6p8o5YKM8QZqVdA3Itz+0toByWHTIZvJ0tFD49+ZfLciIJwIDr1uB",
        wrap_iv: "y2lHWM4CYV5r+Izn",
      };
      const saved = { v: 1 as const, g: 2, iv: "YkKYdlfGePImZyYi", ct: "q83bRbYScjV36g4Y/OW8WT8qqIcukKiKdAuSHHtmSipuH7FqEqqZE8kMSw==" };
      const key = await unwrapDataKey(MASTER_PASSWORD, material);
      expect(key).not.toBeNull();
      expect(await decryptSecret(key!, saved)).toBe("zapisane-przed-zmiana-nazwy");
    },
    TIMEOUT,
  );

  it("isSecretValue rejects a string, a missing g and an iv of another length", () => {
    const iv12 = btoa("a".repeat(12));
    const ct = btoa("b".repeat(20));
    expect(isSecretValue({ v: 1, g: 1, iv: iv12, ct })).toBe(true);
    expect(isSecretValue("tekst")).toBe(false);
    expect(isSecretValue(null)).toBe(false);
    expect(isSecretValue({ v: 1, iv: iv12, ct })).toBe(false);
    expect(isSecretValue({ v: 1, g: 0, iv: iv12, ct })).toBe(false);
    expect(isSecretValue({ v: 2, g: 1, iv: iv12, ct })).toBe(false);
    expect(isSecretValue({ v: 1, g: 1, iv: btoa("a".repeat(11)), ct })).toBe(false);
    expect(isSecretValue({ v: 1, g: 1, iv: iv12, ct: btoa("b".repeat(15)) })).toBe(false);
    expect(isSecretValue({ v: 1, g: 1, iv: iv12, ct: "%%%" })).toBe(false);
  });
});
