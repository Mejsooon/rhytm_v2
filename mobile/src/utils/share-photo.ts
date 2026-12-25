import { File } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

import { removeFile, sharedFile } from "~/auth/storage";

let isSharing = false;
// Handed to the system, which saves it to Photos or Files. False when it did not work.
export async function sharePhoto(url: string, name: string): Promise<boolean> {
  // A second tap before the window of the system opens
  if (isSharing) return true;
  isSharing = true;
  const extension = /\.(png|jpg|webp|gif)(?=\?|$)/.exec(url)?.[1] ?? "jpg";
  const plain = name.replace(/\.[^.]*$/, "").normalize("NFD").replace(/[^\w -]/g, "").trim().slice(0, 60);
  let file: File | null = null;
  try {
    file = await File.downloadFileAsync(url, sharedFile(`${plain || "zdjecie"}.${extension}`), { idempotent: true });
    await Sharing.shareAsync(file.uri);
    return true;
  } catch {
    return false;
  } finally {
    isSharing = false;
    // On Android the other app may still be reading it. It goes at the next start or sign-out.
    if (file && Platform.OS !== "android") removeFile(file);
  }
}
