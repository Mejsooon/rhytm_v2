// Uploads go from the browser straight to the private `page-images` bucket.
import { createClient } from "@/lib/supabase/client";
import { formatNumber } from "./page-model";

const MAX_BYTES = 5 * 1024 * 1024;
const EXTENSIONS: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
export const IMAGE_ACCEPT = Object.keys(EXTENSIONS).join(",");

// null = the file is fine, otherwise a message
export function rowImageError(file: File): string | null {
  if (!file.type.startsWith("image/")) return "Tu dodasz tylko zdjęcie.";
  if (!(file.type in EXTENSIONS)) return "Zdjęcie musi być w formacie PNG, JPG, WebP albo GIF.";
  if (file.size > MAX_BYTES) return `Zdjęcie ma ${formatNumber(Math.ceil(file.size / 104857.6) / 10)} MB, a limit to 5 MB.`;
  return null;
}

// signFiles gives the address to show
export async function uploadRowImage(file: File): Promise<{ ok: true; path: string } | { ok: false; message: string }> {
  const message = rowImageError(file);
  if (message) return { ok: false, message };
  const problem = { ok: false as const, message: "Nie udało się wgrać zdjęcia. Spróbuj ponownie." };
  try {
    const supabase = createClient();
    const { data } = await supabase.auth.getSession();
    if (!data.session) return problem;
    const path = `${data.session.user.id}/${crypto.randomUUID()}.${EXTENSIONS[file.type]}`;
    const { error } = await supabase.storage.from("page-images").upload(path, file, { contentType: file.type });
    return error ? problem : { ok: true, path };
  } catch {
    return problem;
  }
}
