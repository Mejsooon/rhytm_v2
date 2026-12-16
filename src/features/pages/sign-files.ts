import { createClient } from "@/lib/supabase/client";

// Adresy prywatnych plików ważne godzinę (ścieżka → adres); brak ścieżki w wyniku = pliku nie ma. Cudzych plików nie
// podpisze polityka bucketu (folder użytkownika). Prosto z przeglądarki, nie przez Server Action: akcje Next idą po kolei,
// więc strona pełna zdjęć wstrzymywałaby zapisy.
export async function signFiles(bucket: "page-images" | "page-icons", paths: string[]): Promise<Record<string, string>> {
  const { data, error } = await createClient().storage.from(bucket).createSignedUrls(paths, 3600);
  if (error) throw error;
  return Object.fromEntries(data.flatMap((x) => (x.path && x.signedUrl ? [[x.path, x.signedUrl]] : [])));
}
