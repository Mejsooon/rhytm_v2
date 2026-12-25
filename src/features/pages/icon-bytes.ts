import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

const MAX_BYTES = 1024 * 1024;
const SIZE = 128;
const FORMATS = ["png", "jpeg", "webp", "svg"];
const WRONG_FILE = { ok: false as const, message: "Ten plik nie pasuje. Dodaj PNG, JPG, WebP albo SVG." };

// At most 128 × 128 px with the proportions kept. Only pixels reach the storage, so the scripts of an SVG do not.
export async function iconPngBytes(bytes: Buffer): Promise<Buffer | null> {
  try {
    // Loaded here: a failure must not take down the other functions of the phone
    const { default: sharp } = await import("sharp");
    const image = sharp(bytes, { limitInputPixels: 50_000_000 });
    const { format } = await image.metadata();
    if (!FORMATS.includes(format)) return null;
    // SVG is sharp at any size, so a small one is enlarged; photos are only reduced
    return await image.rotate().resize({ width: SIZE, height: SIZE, fit: "inside", withoutEnlargement: format !== "svg" }).png().toBuffer();
  } catch {
    return null;
  }
}

// The browser draws and uploads the icon by itself; the phone sends the file here, in base64
export async function saveIconBytes(supabase: SupabaseClient<Database>, userId: string, base64: string): Promise<{ ok: true; path: string } | { ok: false; message: string }> {
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length > MAX_BYTES) return { ok: false, message: "Plik ma ponad 1 MB. Wybierz mniejszy." };
  const png = await iconPngBytes(bytes);
  if (!png) return WRONG_FILE;
  const path = `${userId}/${crypto.randomUUID()}.png`;
  const { error } = await supabase.storage.from("page-icons").upload(path, png, { contentType: "image/png" });
  return error ? { ok: false, message: "Nie udało się wgrać ikony. Spróbuj ponownie." } : { ok: true, path };
}
