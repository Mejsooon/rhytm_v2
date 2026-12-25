import { File } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

import { APP_HEADERS, ORIGIN } from "~/api/call";
import { getAccessToken } from "~/auth/session";
import { exportFile, removeExport } from "~/auth/storage";

// The export the web gives, kept on the phone until it is handed over. Its size, or null when it could not be read.
export async function prepareExport(): Promise<number | null> {
  const token = await getAccessToken();
  if (!token) return null;
  try {
    removeExport();
    const target = exportFile();
    await File.downloadFileAsync(`${ORIGIN}/api/eksport`, target, { headers: { ...APP_HEADERS, Authorization: `Bearer ${token}` } });
    return target.size;
  } catch {
    removeExport();
    return null;
  }
}

// Handed to the system: save it to Files or send it on
export async function shareExport(): Promise<boolean> {
  try {
    await Sharing.shareAsync(exportFile().uri, { mimeType: "application/json", UTI: "public.json" });
    return true;
  } catch {
    return false;
  } finally {
    // On Android the other app may still be reading it. It goes at the next start or sign-out.
    if (Platform.OS !== "android") removeExport();
  }
}
