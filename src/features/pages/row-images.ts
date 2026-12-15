// Zdjęcia w treści wiersza: sprawdzenie pliku i wysłanie z przeglądarki prosto do prywatnego bucketu `page-images` (r. 21).
import { createClient } from "@/lib/supabase/client";
import { formatNumber } from "./page-model";

const MAX_BYTES = 5 * 1024 * 1024;
const ROZSZERZENIA: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
// Do <input type="file" accept>
export const IMAGE_ACCEPT = Object.keys(ROZSZERZENIA).join(",");

// null = plik w porządku, inaczej komunikat
export function rowImageError(file: File): string | null {
  if (!file.type.startsWith("image/")) return "Tu dodasz tylko zdjęcie.";
  if (!(file.type in ROZSZERZENIA)) return "Zdjęcie musi być w formacie PNG, JPG, WebP albo GIF.";
  if (file.size > MAX_BYTES) return `Zdjęcie ma ${formatNumber(Math.ceil(file.size / 104857.6) / 10)} MB, a limit to 5 MB.`;
  return null;
}

// Wysyła zdjęcie; `path` wpisz w blok { t: "img", path }. Adres do pokazania daje akcja signImages.
export async function uploadRowImage(file: File): Promise<{ ok: true; path: string } | { ok: false; message: string }> {
  const message = rowImageError(file);
  if (message) return { ok: false, message };
  const blad = { ok: false as const, message: "Nie udało się wgrać zdjęcia. Spróbuj ponownie." };
  try {
    const supabase = createClient();
    const { data } = await supabase.auth.getSession();
    if (!data.session) return blad;
    const path = `${data.session.user.id}/${crypto.randomUUID()}.${ROZSZERZENIA[file.type]}`;
    const { error } = await supabase.storage.from("page-images").upload(path, file, { contentType: file.type });
    return error ? blad : { ok: true, path };
  } catch {
    return blad;
  }
}
