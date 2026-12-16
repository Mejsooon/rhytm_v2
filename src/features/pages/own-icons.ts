// Pliki „Twoje ikony”: zamiana na mały PNG w przeglądarce i wysłanie do prywatnego bucketu `page-icons` (r. 20).
import { createClient } from "@/lib/supabase/client";

const TYPY = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
// Do <input type="file" accept>
export const OWN_ICON_ACCEPT = TYPY.join(",");
const BOK = 128;

// null = plik w porządku, inaczej komunikat
export function ownIconError(file: File): string | null {
  if (!TYPY.includes(file.type)) return "Ten plik nie pasuje. Dodaj PNG, JPG, WebP albo SVG.";
  if (file.size > 1024 * 1024) return "Plik ma ponad 1 MB. Wybierz mniejszy.";
  return null;
}

// Najwyżej 128 × 128 px z zachowaniem proporcji. SVG rysuje <img>, więc jego skrypty się nie wykonują,
// a do magazynu trafiają same piksele.
export async function iconPng(file: File): Promise<Blob | null> {
  const adres = URL.createObjectURL(file);
  try {
    const obraz = new Image();
    await new Promise((ok, zle) => {
      obraz.onload = ok;
      obraz.onerror = zle;
      obraz.src = adres;
    });
    // SVG bez wymiarów może zgłosić 0 × 0
    const w = obraz.naturalWidth || BOK;
    const h = obraz.naturalHeight || BOK;
    // SVG jest ostre w każdym rozmiarze, więc mały powiększamy; zdjęcia tylko zmniejszamy
    const skala = file.type === "image/svg+xml" ? BOK / Math.max(w, h) : Math.min(1, BOK / Math.max(w, h));
    const plotno = document.createElement("canvas");
    plotno.width = Math.max(1, Math.round(w * skala));
    plotno.height = Math.max(1, Math.round(h * skala));
    const rysik = plotno.getContext("2d");
    if (!rysik) return null;
    rysik.imageSmoothingQuality = "high";
    rysik.drawImage(obraz, 0, 0, plotno.width, plotno.height);
    return await new Promise<Blob | null>((gotowe) => plotno.toBlob(gotowe, "image/png"));
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(adres);
  }
}

// Wysyła plik; `path` zapisz jako `own:<path>`
export async function uploadOwnIcon(file: File): Promise<{ ok: true; path: string } | { ok: false; message: string }> {
  const message = ownIconError(file);
  if (message) return { ok: false, message };
  const png = await iconPng(file);
  if (!png) return { ok: false, message: "Nie udało się odczytać tego pliku. Wybierz inny." };
  const blad = { ok: false as const, message: "Nie udało się wgrać ikony. Spróbuj ponownie." };
  try {
    const supabase = createClient();
    const { data } = await supabase.auth.getSession();
    if (!data.session) return blad;
    const path = `${data.session.user.id}/${crypto.randomUUID()}.png`;
    const { error } = await supabase.storage.from("page-icons").upload(path, png, { contentType: "image/png" });
    return error ? blad : { ok: true, path };
  } catch {
    return blad;
  }
}

// Ścieżki ikon użytkownika od najnowszej; bez sieci pusta lista
export async function listOwnIcons(): Promise<string[]> {
  try {
    const supabase = createClient();
    const { data: sesja } = await supabase.auth.getSession();
    if (!sesja.session) return [];
    const folder = sesja.session.user.id;
    // shortcut: 200 najnowszych ikon, dalej potrzebne doczytywanie przy przewijaniu
    const { data } = await supabase.storage.from("page-icons").list(folder, { limit: 200, sortBy: { column: "created_at", order: "desc" } });
    return (data ?? []).filter((p) => p.name.endsWith(".png")).map((p) => `${folder}/${p.name}`);
  } catch {
    return [];
  }
}
