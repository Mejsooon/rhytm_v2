import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import * as SecureStore from "expo-secure-store";

// Values too long for the keychain lie encrypted in files; the keychain holds only their key, which never leaves this
// phone, also in a backup.
const KEY_NAME = "storage-key";
const KEYCHAIN = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

let key: Promise<AESEncryptionKey> | null = null;

// A new key only when there is none. A failed reading throws, so it does not replace a key that is still good.
async function loadKey(): Promise<AESEncryptionKey> {
  const saved = await SecureStore.getItemAsync(KEY_NAME, KEYCHAIN);
  if (saved) return AESEncryptionKey.import(saved, "hex");
  const created = await AESEncryptionKey.generate();
  await SecureStore.setItemAsync(KEY_NAME, await created.encoded("hex"), KEYCHAIN);
  return created;
}

function getKey() {
  key ??= loadKey().catch((error) => {
    key = null;
    throw error;
  });
  return key;
}

const fileFor = (name: string) => new File(Paths.document, `${name}.bin`);
// Written first, then put in place of the old one, so that a killed app never leaves half a file
const draftFor = (name: string) => new File(Paths.document, `${name}.tmp`);

// One at a time: a reading in the middle of a save would find no session
let last: Promise<unknown> = Promise.resolve();
function inTurn<Result>(work: () => Promise<Result>): Promise<Result> {
  const turn = last.then(work, work);
  last = turn.catch(() => {});
  return turn;
}

export type StoredFile = { name: string; lastModified: number };

export const storage = {
  getItem: (name: string) =>
    inTurn(async () => {
      // A whole draft is newer than the file it did not replace in time
      for (const file of [draftFor(name), fileFor(name)]) {
        if (!file.exists) continue;
        const secret = await getKey();
        try {
          return new TextDecoder().decode(await aesDecryptAsync(AESSealedData.fromCombined(await file.bytes()), secret));
        } catch {
          // Damaged, or from a phone whose key did not come along
        }
      }
      return null;
    }),
  setItem: (name: string, value: string) =>
    inTurn(async () => {
      const sealed = await aesEncryptAsync(new TextEncoder().encode(value), await getKey());
      const bytes = await sealed.combined();
      const draft = draftFor(name);
      draft.create({ overwrite: true });
      await draft.write(bytes);
      await draft.move(fileFor(name), { overwrite: true });
    }),
  removeItem: (name: string) =>
    inTurn(async () => {
      for (const file of [draftFor(name), fileFor(name)]) if (file.exists) file.delete();
    }),
  removeAll: (prefix: string, isKept: (file: StoredFile) => boolean = () => false) =>
    inTurn(async () => {
      for (const file of new Directory(Paths.document).list()) {
        if (file instanceof File && file.name.startsWith(prefix) && !isKept({ name: file.name.replace(/\.(bin|tmp)$/, ""), lastModified: file.lastModified ?? 0 })) file.delete();
      }
    }),
};

export const exportFile = () => new File(Paths.cache, "rhytm-export.json");

const sharedFiles = () => new Directory(Paths.cache, "shared");
// A file handed over to another app under its own name
export function sharedFile(name: string) {
  sharedFiles().create({ intermediates: true, idempotent: true });
  return new File(sharedFiles(), name);
}

// Without the encryption of the others, so they do not outlive their use
export function removeFile(file: File) {
  try {
    if (file.exists) file.delete();
  } catch {
    // Tried again at the next start
  }
}
// The export holds everything
export const removeExport = () => removeFile(exportFile());
export function removeSharedFiles() {
  removeExport();
  try {
    if (sharedFiles().exists) sharedFiles().delete();
  } catch {
    // Tried again at the next start
  }
}
