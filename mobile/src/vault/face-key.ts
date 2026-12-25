import * as SecureStore from "expo-secure-store";

// The data key of the vault, which only a face or a fingerprint set up now can read. Never in a backup.
const NAME = "vault-key";
const KEYCHAIN: SecureStore.SecureStoreOptions = { requireAuthentication: true, keychainService: NAME, authenticationPrompt: "Odblokuj sejf", keychainAccessible: SecureStore.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY };

export function canUseFace(): boolean {
  try {
    return SecureStore.canUseBiometricAuthentication();
  } catch {
    return false;
  }
}

export const forgetFaceKey = () => SecureStore.deleteItemAsync(NAME, KEYCHAIN).catch(() => {});

// Removed first, because changing it would ask for the face
export async function saveFaceKey(value: string): Promise<boolean> {
  await forgetFaceKey();
  return SecureStore.setItemAsync(NAME, value, KEYCHAIN).then(
    () => true,
    () => false,
  );
}

// "gone": never saved, or a face or a finger was added since. "cancelled": also when it was not recognized.
export async function readFaceKey(): Promise<{ value: string } | "gone" | "cancelled"> {
  try {
    const value = await SecureStore.getItemAsync(NAME, KEYCHAIN);
    return value === null ? "gone" : { value };
  } catch {
    return "cancelled";
  }
}
