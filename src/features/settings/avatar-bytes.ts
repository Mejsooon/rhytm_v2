import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";
import { saveAvatar, type AvatarResult } from "./actions";

const MAX_BYTES = 2 * 1024 * 1024;
// By the first bytes, because nothing else says what was really sent
const TYPES = [
  { start: "ffd8ff", extension: "jpg", name: "image/jpeg" },
  { start: "89504e470d0a1a0a", extension: "png", name: "image/png" },
];

// The browser uploads the photo by itself; the phone sends it here, in base64
export async function savePhotoBytes(supabase: SupabaseClient<Database>, userId: string, base64: string): Promise<AvatarResult> {
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length > MAX_BYTES) return { ok: false, error: "Plik jest za duży (maks. 2 MB)." };
  const type = TYPES.find(({ start }) => bytes.toString("hex", 0, start.length / 2) === start);
  if (!type) return { ok: false, error: "Wybierz zdjęcie PNG albo JPG." };
  const path = `${userId}/${crypto.randomUUID()}.${type.extension}`;
  const { error } = await supabase.storage.from("avatars").upload(path, bytes, { contentType: type.name });
  return error ? { ok: false, error: "Nie udało się wgrać zdjęcia." } : saveAvatar(path);
}
