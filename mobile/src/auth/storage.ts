import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from "expo-crypto";
import { File, Paths } from "expo-file-system";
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

export const storage = {
  async getItem(name: string): Promise<string | null> {
    const file = fileFor(name);
    if (!file.exists) return null;
    const secret = await getKey();
    try {
      return new TextDecoder().decode(await aesDecryptAsync(AESSealedData.fromCombined(await file.bytes()), secret));
    } catch {
      // A damaged file, or one from a phone whose key did not come along
      return null;
    }
  },
  async setItem(name: string, value: string): Promise<void> {
    const sealed = await aesEncryptAsync(new TextEncoder().encode(value), await getKey());
    const bytes = await sealed.combined();
    const file = fileFor(name);
    file.create({ overwrite: true });
    await file.write(bytes);
  },
  async removeItem(name: string): Promise<void> {
    const file = fileFor(name);
    if (file.exists) file.delete();
  },
};
