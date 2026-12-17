// Aktywny sejf i jego ustawienia dla VaultProvider (dlaczego GET: get-vault.ts). Serwer zna wyłącznie klucz owinięty
// w przeglądarce; hasła głównego ani klucza danych nie widzi.
import type { VaultMaterial } from "@/features/vault/crypto";
import type { VaultResponse } from "@/features/vault/get-vault";
import { DEFAULT_VAULT_SETTINGS, type VaultSettings } from "@/features/vault/settings";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });

  const [sejf, { data: profil }] = await Promise.all([
    supabase.from("vaults").select("status, generation, kdf, wrapped_key, wrap_iv, created_at, updated_at").eq("user_id", user.id).maybeSingle(),
    // Błąd odczytu ustawień = domyślne (sejf ma działać także wtedy)
    supabase.from("profiles").select("vault_lock_min, vault_clear_clipboard, vault_ask_on_reveal").eq("user_id", user.id).maybeSingle(),
  ]);
  if (sejf.error) return Response.json({ error: "read failed" }, { status: 500 });

  const { data } = sejf;
  const odpowiedz: VaultResponse = {
    ok: true,
    userId: user.id,
    settings: {
      lockMin: (profil?.vault_lock_min as VaultSettings["lockMin"]) ?? DEFAULT_VAULT_SETTINGS.lockMin,
      clearClipboard: profil?.vault_clear_clipboard ?? DEFAULT_VAULT_SETTINGS.clearClipboard,
      askOnReveal: profil?.vault_ask_on_reveal ?? DEFAULT_VAULT_SETTINGS.askOnReveal,
    },
    vault:
      data?.status === "active"
        ? {
            kdf: data.kdf as unknown as VaultMaterial["kdf"],
            wrapped_key: data.wrapped_key,
            wrap_iv: data.wrap_iv,
            generation: data.generation,
            created_at: data.created_at,
            updated_at: data.updated_at,
          }
        : null,
  };
  return Response.json(odpowiedz, { headers: { "Cache-Control": "no-store" } });
}
