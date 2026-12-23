import { createClient } from "@/lib/supabase/client";

const MAX_BYTES = 2 * 1024 * 1024;

// File type -> extension in the path `<uid>/<random>.<ext>` (matches the validation in actions.ts)
const EXTENSIONS: Record<string, "png" | "jpg" | "webp"> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

// null = the file is OK, otherwise a message for the user
export function validateAvatarFile(file: File): string | null {
  if (!(file.type in EXTENSIONS))
    return "Wybierz zdjęcie PNG, JPG albo WebP.";
  if (file.size > MAX_BYTES) return "Plik jest za duży (maks. 2 MB).";
  return null;
}

// Uploads the photo to the private `avatars` bucket (the user's own folder). A new name each time: a signed address of the
// previous photo must not open the new one
export async function uploadAvatar(
  file: File,
  userId: string,
): Promise<{ path: string } | { error: string }> {
  const failure = { error: "Nie udało się wgrać zdjęcia." };
  const ext = EXTENSIONS[file.type];
  if (!ext) return failure;
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  try {
    const { error } = await createClient()
      .storage.from("avatars")
      .upload(path, file, { contentType: file.type });
    if (error) return failure;
    return { path };
  } catch {
    return failure;
  }
}
