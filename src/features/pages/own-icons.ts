import { createClient } from "@/lib/supabase/client";

const TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
export const OWN_ICON_ACCEPT = TYPES.join(",");
const SIZE = 128;

// null = the file is fine, otherwise a message
export function ownIconError(file: File): string | null {
  if (!TYPES.includes(file.type)) return "Ten plik nie pasuje. Dodaj PNG, JPG, WebP albo SVG.";
  if (file.size > 1024 * 1024) return "Plik ma ponad 1 MB. Wybierz mniejszy.";
  return null;
}

// At most 128 × 128 px with the proportions kept. <img> draws the SVG, so its scripts do not run and only pixels reach
// the storage.
export async function iconPng(file: File): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise((ok, reject) => {
      image.onload = ok;
      image.onerror = reject;
      image.src = url;
    });
    // An SVG without dimensions may report 0 × 0
    const width = image.naturalWidth || SIZE;
    const height = image.naturalHeight || SIZE;
    // SVG is sharp at any size, so a small one is enlarged; photos are only reduced
    const scale = file.type === "image/svg+xml" ? SIZE / Math.max(width, height) : Math.min(1, SIZE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Store `path` as `own:<path>`
export async function uploadOwnIcon(file: File): Promise<{ ok: true; path: string } | { ok: false; message: string }> {
  const message = ownIconError(file);
  if (message) return { ok: false, message };
  const png = await iconPng(file);
  if (!png) return { ok: false, message: "Nie udało się odczytać tego pliku. Wybierz inny." };
  const problem = { ok: false as const, message: "Nie udało się wgrać ikony. Spróbuj ponownie." };
  try {
    const supabase = createClient();
    const { data } = await supabase.auth.getSession();
    if (!data.session) return problem;
    const path = `${data.session.user.id}/${crypto.randomUUID()}.png`;
    const { error } = await supabase.storage.from("page-icons").upload(path, png, { contentType: "image/png" });
    return error ? problem : { ok: true, path };
  } catch {
    return problem;
  }
}

// Newest first; an empty list when offline
export async function listOwnIcons(): Promise<string[]> {
  try {
    const supabase = createClient();
    const { data: session } = await supabase.auth.getSession();
    if (!session.session) return [];
    const folder = session.session.user.id;
    // shortcut: the 200 newest icons, load more on scroll when someone has more
    const { data } = await supabase.storage.from("page-icons").list(folder, { limit: 200, sortBy: { column: "created_at", order: "desc" } });
    return (data ?? []).filter((p) => p.name.endsWith(".png")).map((p) => `${folder}/${p.name}`);
  } catch {
    return [];
  }
}
