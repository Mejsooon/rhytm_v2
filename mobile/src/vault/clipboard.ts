import { getStringAsync, setStringAsync } from "expo-clipboard";
import { AppState, Platform } from "react-native";

import { CLIPBOARD_MS } from "@/features/vault/clipboard-timeout";

let copied: { text: string; until: number; onCleared: () => void } | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

// `isFocused`: Android gives the clipboard only to a focused window, and an empty text to any other
async function clear(isFocused = false) {
  const own = copied;
  if (!own || Date.now() < own.until) return;
  if (AppState.currentState !== "active") return;
  // The iPhone has already removed it by itself, and looking would make it ask about pasting
  if (Platform.OS === "ios") {
    copied = null;
    return own.onCleared();
  }
  const now = await getStringAsync().catch(() => "");
  if (copied !== own || (now === "" && !isFocused)) return;
  copied = null;
  // Something copied later is not ours to remove
  if (now === own.text) await setStringAsync("").catch(() => {});
  if (now === own.text || now === "") own.onCleared();
}

// shortcut: on Android the text stays until the app is opened again, because no timer works in the background
AppState.addEventListener("change", (state) => void (state === "active" && clear()));
if (Platform.OS === "android") AppState.addEventListener("focus", () => void clear(true));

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
