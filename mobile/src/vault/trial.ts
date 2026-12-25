// Whether this phone and the web open the same vault. Made-up data only; it goes away with the first real vault screen.
import * as SecureStore from "expo-secure-store";

import { createFingerprint } from "@/features/passwords/analysis";
import { createVaultMaterial, decryptSecret, encryptSecret, rewrapVault, unwrapDataKey, type SecretValue, type VaultMaterial } from "@/features/vault/crypto";

import { turnOnCrypto } from "./turn-on-crypto";

const PASSWORD = "Testowe hasło główne 1!";
const NEXT_PASSWORD = "Inne hasło główne 2?";
const kdf = (salt: string) => ({ alg: "PBKDF2-SHA-256" as const, iterations: 600000 as const, salt });

// Written by the web code in a browser engine
export const FROM_WEB: { material: VaultMaterial; secret: SecretValue; text: string } = {
  material: { kdf: kdf("+LHCOnGb+F3bI8eG/fmKwQ=="), wrapped_key: "+OO1tM8jwtr3eghfAD+kPeG59JT6JoS6I0fmd/RYyjyy4OzxIcTb4bVSZsEUSu8V", wrap_iv: "g53C1WwcCkgNRJd5" },
  secret: { v: 1, g: 3, iv: "K6eNsRy9pvWboTfq", ct: "hnwwOLIvoTF+7AQF8ISGPsRjZBuyJ8uuT9t2H3/2MB3xYkyqodekn/ZjIYdWtq0=" },
  text: "Zażółć gęślą jaźń 🔐",
};
// What the web writes when its random bytes are 1, 2, 3…: the phone must write the same, byte for byte
const COUNTED: { material: VaultMaterial; secret: SecretValue; text: string } = {
  material: { kdf: kdf("AQIDBAUGBwgJCgsMDQ4PEA=="), wrapped_key: "cniTctu3xW95dBw9Uzq9ixv3SBjr5NCWWcFDUQ4bjtyo4LJtZHZdX1l4fgqn4vF1", wrap_iv: "ERITFBUWFxgZGhsc" },
  secret: { v: 1, g: 4, iv: "HR4fICEiIyQlJico", ct: "yPuaNBRvWbvrZd1U6Z8haBtISKRIohkWBAUOis1xU9f9a0d8OSSB3es=" },
  text: "Zapisane na telefonie ✓",
};

async function withCountedBytes<Result>(work: () => Promise<Result>): Promise<Result> {
  const real = globalThis.crypto;
  let last = 0;
  const getRandomValues = (bytes: Uint8Array) => bytes.map((_, i) => (bytes[i] = ++last));
  Object.defineProperty(globalThis, "crypto", { value: { subtle: real.subtle, randomUUID: () => real.randomUUID(), getRandomValues }, configurable: true, writable: true });
  try {
    return await work();
  } finally {
    Object.defineProperty(globalThis, "crypto", { value: real, configurable: true, writable: true });
  }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// null: not checked
export type Step = { name: string; isGood: boolean | null; detail: string };

// The vault code answers null to every error, so the reason is only visible here
async function probe(): Promise<boolean> {
  const { subtle } = globalThis.crypto;
  const text = new Uint8Array([1, 2, 3]);
  const salt = Uint8Array.from(atob(FROM_WEB.material.kdf.salt), (c) => c.charCodeAt(0));
  const password = await subtle.importKey("raw", text, "PBKDF2", false, ["deriveKey"]);
  const key = await subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 1000 }, password, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const how = { name: "AES-GCM", iv: salt.slice(0, 12), additionalData: text };
  return new Uint8Array(await subtle.decrypt(how, key, await subtle.encrypt(how, key, text))).join() === text.join();
}

let running: Promise<Step[]> | null = null;
// A second trial would take the counted bytes of the first one for the real ones, and leave them behind
export function runTrial(): Promise<Step[]> {
  running ??= runSteps().finally(() => (running = null));
  return running;
}

async function runSteps(): Promise<Step[]> {
  const steps: Step[] = [];
  const step = async (name: string, work: () => Promise<boolean | string>) => {
    const start = Date.now();
    try {
      const result = await work();
      steps.push({ name, isGood: result !== false, detail: typeof result === "string" ? result : `${Date.now() - start} ms` });
    } catch (error) {
      steps.push({ name, isGood: false, detail: error instanceof Error ? error.message : String(error) });
    }
  };

  let key: CryptoKey | null = null;
  const needsKey = () => {
    if (!key) throw new Error("bez otwartego sejfu nie da się sprawdzić");
    return key;
  };
  await step("Szyfrowanie w tej aplikacji", async () => turnOnCrypto());
  if (!steps[0].isGood) return steps;
  await step("Działania na kluczach", probe);
  await step("Sejf z webu otwiera się na telefonie", async () => {
    key = await unwrapDataKey(PASSWORD.normalize("NFD"), FROM_WEB.material);
    return !!key;
  });
  await step("Hasło z webu da się odczytać", async () => (await decryptSecret(needsKey(), FROM_WEB.secret)) === FROM_WEB.text);
  await step("Złe hasło główne nie otwiera", async () => !!needsKey() && (await unwrapDataKey(NEXT_PASSWORD, FROM_WEB.material)) === null);
  await step("Sejf z telefonu otworzy się w webie", () => withCountedBytes(async () => {
    const material = await rewrapVault(PASSWORD, NEXT_PASSWORD, FROM_WEB.material);
    return same(material, COUNTED.material) && same(await encryptSecret(needsKey(), COUNTED.text, COUNTED.secret.g), COUNTED.secret);
  }));
  await step("Nowy sejf na telefonie", async () => {
    const created = await createVaultMaterial(PASSWORD);
    const opened = await unwrapDataKey(PASSWORD, created.material);
    const [first, second] = [await encryptSecret(created.key, "test", 1), await encryptSecret(created.key, "test", 1)];
    return !!opened && first.iv !== second.iv && (await decryptSecret(opened, first)) === "test" && (await decryptSecret(opened, second)) === "test";
  });
  await step("Powtórzone hasła są rozpoznawane", async () => {
    const print = await createFingerprint();
    return (await print("a")) === (await print("a")) && (await print("a")) !== (await print("b"));
  });
  return steps;
}

const LOCKED_NAME = "vault-trial";
const LOCKED = { requireAuthentication: true, keychainService: LOCKED_NAME, authenticationPrompt: "Odblokuj sejf", keychainAccessible: SecureStore.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY };

export async function runFaceTrial(): Promise<Step> {
  const name = "Twarz albo odcisk palca";
  try {
    if (!SecureStore.canUseBiometricAuthentication()) return { name, isGood: null, detail: "brak ustawionego odcisku palca albo wystarczająco bezpiecznej twarzy" };
    await SecureStore.setItemAsync(LOCKED_NAME, "test", LOCKED);
    const isGood = (await SecureStore.getItemAsync(LOCKED_NAME, LOCKED)) === "test";
    return { name, isGood, detail: isGood ? "zapis i odczyt" : "zapisany klucz nie wrócił" };
  } catch (error) {
    // Also when the question was cancelled
    return { name, isGood: null, detail: error instanceof Error ? error.message : String(error) };
  } finally {
    await SecureStore.deleteItemAsync(LOCKED_NAME, LOCKED).catch(() => {});
  }
}
