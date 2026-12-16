"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

const sciezkaIkony = z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.png$/);

// Adresy własnych ikon ważne godzinę (ścieżka → adres); brak ścieżki w wyniku = pliku nie ma.
// Cudzych plików nie podpisze polityka bucketu `page-icons` (folder użytkownika).
export async function signIcons(paths: string[]): Promise<{ ok: true; urls: Record<string, string> } | { ok: false; message: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const blad = { ok: false as const, message: "Nie udało się wczytać ikon." };
  const lista = z.array(sciezkaIkony).max(200).safeParse(paths);
  if (!lista.success) return blad;
  if (!lista.data.length) return { ok: true, urls: {} };
  const { data, error } = await supabase.storage.from("page-icons").createSignedUrls(lista.data, 3600);
  if (error) return blad;
  return { ok: true, urls: Object.fromEntries(data.flatMap((x) => (x.path && x.signedUrl ? [[x.path, x.signedUrl]] : []))) };
}
