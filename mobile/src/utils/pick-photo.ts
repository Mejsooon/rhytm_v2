import { File } from "expo-file-system";
import { fetch } from "expo/fetch";
import { launchImageLibraryAsync, UIImagePickerPreferredAssetRepresentationMode } from "expo-image-picker";

import type { PhotoType } from "@/features/phone/contract";

import { run } from "~/auth/session";

const MOST_BYTES = 5 * 1024 * 1024;
const TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const isGoodType = (type: string | undefined): type is PhotoType => TYPES.has(type ?? "");
const FAILED = "Nie udało się wgrać zdjęcia. Spróbuj ponownie.";

export type Photo = { path: string; url: string; name: string };

// null: nothing was chosen. A string: what went wrong.
export async function pickPhoto(onStart: () => void): Promise<Photo | string | null> {
  try {
    // Compatible: the iPhone keeps photos as HEIC, which the browser of the web may not show
    const chosen = (await launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8, preferredAssetRepresentationMode: UIImagePickerPreferredAssetRepresentationMode.Compatible })).assets?.[0];
    if (!chosen) return null;
    const file = new File(chosen.uri);
    if (!isGoodType(chosen.mimeType)) return "Zdjęcie musi być w formacie PNG, JPG, WebP albo GIF.";
    const size = file.size ?? 0;
    if (size > MOST_BYTES) return `Zdjęcie ma ${String(Math.ceil(size / 104857.6) / 10).replace(".", ",")} MB, a limit to 5 MB.`;
    onStart();
    const place = await run("photoPlace", chosen.mimeType);
    if (!place.ok || !("result" in place)) return FAILED;
    if (!place.result.ok) return place.result.message;
    const { path, address } = place.result;
    const sent = await fetch(address, { method: "PUT", body: file, headers: { "content-type": chosen.mimeType } });
    if (!sent.ok) return FAILED;
    const signed = await run("photoUrl", path);
    if (!signed.ok || !("result" in signed) || !signed.result.ok) return FAILED;
    return { path, url: signed.result.url, name: chosen.fileName ?? "" };
  } catch {
    return FAILED;
  }
}
