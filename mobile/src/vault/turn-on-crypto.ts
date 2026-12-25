import { TurboModuleRegistry } from "react-native";

// The vault code shared with the web uses WebCrypto, which a phone does not have. False where the app was built without
// it, as in Expo Go.
export function turnOnCrypto(): boolean {
  if (globalThis.crypto?.subtle) return true;
  // Asked first, because loading the library without its native part ends the app instead of throwing
  if (!TurboModuleRegistry.get("NitroModules")) return false;
  // What is there already stays: randomUUID from utils/random-id
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- not at start, see above
  const { subtle, getRandomValues } = require("react-native-quick-crypto");
  Object.defineProperty(globalThis, "crypto", { value: { ...globalThis.crypto, subtle, getRandomValues }, configurable: true, writable: true });
  return true;
}
