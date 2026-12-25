import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

import type { DatabaseStore } from "@/features/pages/database-engine";
import { exportCsv } from "@/features/pages/page-model";

import { removeFile, sharedFile } from "~/auth/storage";

let isSharing = false;
// Handed to the system: save it to Files or send it on. `ids`: only these rows. False when it could not be written.
export async function shareCsv({ title, fields, rows }: DatabaseStore, ids: string[] | null): Promise<boolean> {
  // A second tap before the window of the system opens
  if (isSharing) return true;
  isSharing = true;
  let file: ReturnType<typeof sharedFile> | null = null;
  try {
    const { name, text } = exportCsv(title || "Baza danych", fields, rows, ids);
    file = sharedFile(name);
    await file.write(text);
    await Sharing.shareAsync(file.uri, { mimeType: "text/csv", UTI: "public.comma-separated-values-text" });
    return true;
  } catch {
    return false;
  } finally {
    isSharing = false;
    // On Android the other app may still be reading it. It goes at the next start or sign-out.
    if (file && Platform.OS !== "android") removeFile(file);
  }
}
