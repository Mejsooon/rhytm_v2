// Zero-knowledge vault cryptography (WebCrypto). The master password and the data key never leave the browser.
// PBKDF2-SHA-256 (600,000 iterations, 16 B salt) → AES-GCM-256 wrapping key → wrapped AES-GCM-256 data key. A secret
// value: AES-GCM with a new 12 B IV on every save.

export type VaultKdf = { alg: "PBKDF2-SHA-256"; iterations: 600000; salt: string };
export type VaultMaterial = { kdf: VaultKdf; wrapped_key: string; wrap_iv: string };
export type SecretValue = { v: 1; g: number; iv: string; ct: string };

const ITERATIONS = 600000;
// Note: the base64 below comes from btoa(String.fromCharCode(...bytes)); spread is limited by the engine's argument
// count (around 100 thousand), so very long texts (hundreds of KB) would need encoding in chunks.
const BASE64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

// Checks the shape of a secret value: version, generation ≥ 1, iv = 12 B, ct ≥ 16 B (the GCM tag alone)
export function isSecretValue(x: unknown): x is SecretValue {
  if (typeof x !== "object" || x === null) return false;
  const o = x as Record<string, unknown>;
  if (o.v !== 1) return false;
  if (typeof o.g !== "number" || !Number.isInteger(o.g) || o.g < 1) return false;
  if (typeof o.iv !== "string" || typeof o.ct !== "string") return false;
  if (!BASE64_RE.test(o.iv) || !BASE64_RE.test(o.ct)) return false;
  if (atob(o.iv).length !== 12) return false;
  if (atob(o.ct).length < 16) return false;
  return true;
}

export function webCryptoAvailable(): boolean {
  return (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.subtle !== "undefined" &&
    typeof globalThis.crypto.getRandomValues === "function"
  );
}

// Creates a new vault: a random data key wrapped with a key derived from the password
export async function createVaultMaterial(
  password: string,
): Promise<{ material: VaultMaterial; key: CryptoKey }> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const wrapIv = crypto.getRandomValues(new Uint8Array(12));

  const passKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFC")), "PBKDF2", false, [
    "deriveKey",
  ]);
  const wrappingKey = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS },
    passKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["wrapKey", "unwrapKey"],
  );

  // The data key is extractable only while it is being wrapped
  const tempKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
    "encrypt",
    "decrypt",
  ]);
  const wrapped = await crypto.subtle.wrapKey("raw", tempKey, wrappingKey, { name: "AES-GCM", iv: wrapIv });

  // The returned data key cannot be exported (unwrapped again with extractable:false)
  const key = await crypto.subtle.unwrapKey(
    "raw",
    wrapped,
    wrappingKey,
    { name: "AES-GCM", iv: wrapIv },
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );

  return {
    material: {
      kdf: { alg: "PBKDF2-SHA-256", iterations: ITERATIONS, salt: btoa(String.fromCharCode(...salt)) },
      wrapped_key: btoa(String.fromCharCode(...new Uint8Array(wrapped))),
      wrap_iv: btoa(String.fromCharCode(...wrapIv)),
    },
    key,
  };
}

// Unwraps the data key with the password; null for a wrong password (the GCM tag does not match) or damaged material.
// `extractable`: only for the keychain of the phone app.
export async function unwrapDataKey(password: string, material: VaultMaterial, extractable = false): Promise<CryptoKey | null> {
  try {
    // The material comes from an untrusted server: its parameters are checked before WebCrypto is used
    if (material.kdf.alg !== "PBKDF2-SHA-256" || material.kdf.iterations !== ITERATIONS) return null;
    if (!BASE64_RE.test(material.kdf.salt) || atob(material.kdf.salt).length !== 16) return null;
    if (!BASE64_RE.test(material.wrap_iv) || atob(material.wrap_iv).length !== 12) return null;
    if (!BASE64_RE.test(material.wrapped_key)) return null;
    const salt = Uint8Array.from(atob(material.kdf.salt), (c) => c.charCodeAt(0));
    const wrapIv = Uint8Array.from(atob(material.wrap_iv), (c) => c.charCodeAt(0));
    const wrapped = Uint8Array.from(atob(material.wrapped_key), (c) => c.charCodeAt(0));

    const passKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFC")), "PBKDF2", false, [
      "deriveKey",
    ]);
    const wrappingKey = await crypto.subtle.deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS },
      passKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["wrapKey", "unwrapKey"],
    );

    return await crypto.subtle.unwrapKey(
      "raw",
      wrapped,
      wrappingKey,
      { name: "AES-GCM", iv: wrapIv },
      { name: "AES-GCM", length: 256 },
      extractable,
      ["encrypt", "decrypt"],
    );
  } catch {
    return null;
  }
}

// A change of the master password: the same data key, a new salt and a new wrapping iv; null for a wrong old password
export async function rewrapVault(
  oldPassword: string,
  newPassword: string,
  material: VaultMaterial,
): Promise<VaultMaterial | null> {
  let dataKey: CryptoKey;
  try {
    // The material comes from an untrusted server: its parameters are checked before WebCrypto is used
    if (material.kdf.alg !== "PBKDF2-SHA-256" || material.kdf.iterations !== ITERATIONS) return null;
    if (!BASE64_RE.test(material.kdf.salt) || atob(material.kdf.salt).length !== 16) return null;
    if (!BASE64_RE.test(material.wrap_iv) || atob(material.wrap_iv).length !== 12) return null;
    if (!BASE64_RE.test(material.wrapped_key)) return null;
    const oldSalt = Uint8Array.from(atob(material.kdf.salt), (c) => c.charCodeAt(0));
    const oldIv = Uint8Array.from(atob(material.wrap_iv), (c) => c.charCodeAt(0));
    const wrapped = Uint8Array.from(atob(material.wrapped_key), (c) => c.charCodeAt(0));

    const oldPassKey = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(oldPassword.normalize("NFC")),
      "PBKDF2",
      false,
      ["deriveKey"],
    );
    const oldWrappingKey = await crypto.subtle.deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt: oldSalt, iterations: ITERATIONS },
      oldPassKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["wrapKey", "unwrapKey"],
    );

    // extractable:true only locally in this function, so that the key can be wrapped again
    dataKey = await crypto.subtle.unwrapKey(
      "raw",
      wrapped,
      oldWrappingKey,
      { name: "AES-GCM", iv: oldIv },
      { name: "AES-GCM", length: 256 },
      true,
      ["encrypt", "decrypt"],
    );
  } catch {
    return null;
  }

  // The second half (wrapping with the new password) is NOT in try/catch on purpose: a WebCrypto error must throw here,
  // because null means only a wrong old password or bad material
  const newSalt = crypto.getRandomValues(new Uint8Array(16));
  const newIv = crypto.getRandomValues(new Uint8Array(12));
  const newPassKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(newPassword.normalize("NFC")), "PBKDF2", false, [
    "deriveKey",
  ]);
  const newWrappingKey = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: newSalt, iterations: ITERATIONS },
    newPassKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["wrapKey", "unwrapKey"],
  );
  const newWrapped = await crypto.subtle.wrapKey("raw", dataKey, newWrappingKey, { name: "AES-GCM", iv: newIv });

  return {
    kdf: { alg: "PBKDF2-SHA-256", iterations: ITERATIONS, salt: btoa(String.fromCharCode(...newSalt)) },
    wrapped_key: btoa(String.fromCharCode(...new Uint8Array(newWrapped))),
    wrap_iv: btoa(String.fromCharCode(...newIv)),
  };
}

// Encrypts text with the data key; a new 12 B iv on every call; g = vaults.generation
export async function encryptSecret(key: CryptoKey, text: string, generation: number): Promise<SecretValue> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  // The AAD ties the ciphertext to the generation: swapping g in the value breaks decryption
  const aad = new TextEncoder().encode(`rhytm-secret:v1:g${generation}`);
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, key, new TextEncoder().encode(text));
  return {
    v: 1,
    g: generation,
    iv: btoa(String.fromCharCode(...iv)),
    ct: btoa(String.fromCharCode(...new Uint8Array(ct))),
  };
}

// Decrypts a value; null when the tag does not match, the key is foreign or the data is damaged
export async function decryptSecret(key: CryptoKey, value: SecretValue): Promise<string | null> {
  try {
    const iv = Uint8Array.from(atob(value.iv), (c) => c.charCodeAt(0));
    const ct = Uint8Array.from(atob(value.ct), (c) => c.charCodeAt(0));
    const aad = new TextEncoder().encode(`rhytm-secret:v${value.v}:g${value.g}`);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: aad }, key, ct);
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}
