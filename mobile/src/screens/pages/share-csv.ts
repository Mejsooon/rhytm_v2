import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

import type { DatabaseStore } from "@/features/pages/database-engine";
import { exportCsv } from "@/features/pages/page-model";

import { removeExport, sharedFile } from "~/auth/storage";

// Handed to the system: save it to Files or send it on. `ids`: only these rows. False when it could not be written.
export async function shareCsv({ title, fields, rows }: DatabaseStore, ids: string[] | null): Promise<boolean> {
  const { name, text } = exportCsv(title || "Baza danych", fields, rows, ids);
  try {
    const file = sharedFile(name);
    await file.write(text);
    await Sharing.shareAsync(file.uri, { mimeType: "text/csv", UTI: "public.comma-separated-values-text" });
    return true;
  } catch {
    return false;
  } finally {
    // On Android the other app may still be reading it. It goes at the next start or sign-out.
    if (Platform.OS !== "android") removeExport();
  }
}
