import { getStringAsync, setStringAsync } from "expo-clipboard";
import { AppState } from "react-native";

import { CLIPBOARD_MS } from "@/features/vault/clipboard-timeout";

let copied: { text: string; until: number; onCleared: () => void } | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

async function clear() {
  const own = copied;
  if (!own || Date.now() < own.until) return;
  // The iPhone has already removed it by itself, and Android lets an app clear only while it is on the screen
  if (AppState.currentState !== "active") return;
  copied = null;
  // Something copied later is not ours to remove
  const now = await getStringAsync().catch(() => null);
  if (now === own.text) await setStringAsync("").catch(() => {});
  if (now === own.text || now === "") own.onCleared();
}

// shortcut: on Android the text stays until the app is opened again, because no timer works in the background
AppState.addEventListener("change", (state) => void (state === "active" && clear()));

// `clears`: gone after half a minute, also from the clipboard history of the keyboard
export async function copySecret(text: string, clears: boolean, onCleared: () => void): Promise<boolean> {
  const until = Date.now() + CLIPBOARD_MS;
  const isCopied = await setStringAsync(text, { android: { isSensitive: true }, ios: { localOnly: true, ...(clears && { expiresAt: new Date(until) }) } }).catch(() => false);
  if (!isCopied) return false;
  clearTimeout(timer);
  copied = clears ? { text, until, onCleared } : null;
  if (clears) timer = setTimeout(() => void clear(), CLIPBOARD_MS);
  return true;
}
