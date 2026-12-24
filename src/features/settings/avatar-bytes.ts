import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";
import { saveAvatar, type AvatarResult } from "./actions";

const MAX_BYTES = 2 * 1024 * 1024;

// The browser uploads the photo by itself; the phone sends it here, always as a JPEG in base64
export async function savePhotoBytes(supabase: SupabaseClient<Database>, userId: string, base64: string): Promise<AvatarResult> {
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length > MAX_BYTES) return { ok: false, error: "Plik jest za duży (maks. 2 MB)." };
  if (bytes.subarray(0, 3).toString("hex") !== "ffd8ff") return { ok: false, error: "Wybierz zdjęcie PNG albo JPG." };
  const path = `${userId}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from("avatars").upload(path, bytes, { contentType: "image/jpeg" });
  return error ? { ok: false, error: "Nie udało się wgrać zdjęcia." } : saveAvatar(path);
}
