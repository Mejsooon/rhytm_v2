// The active vault and its settings for VaultProvider (why GET: get-vault.ts). The server knows only the key wrapped in
// the browser; it never sees the master password or the data key.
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

  const [vaultRow, { data: profile }] = await Promise.all([
    supabase.from("vaults").select("status, generation, kdf, wrapped_key, wrap_iv, created_at, updated_at").eq("user_id", user.id).maybeSingle(),
    // Settings read error = defaults (the vault must work then too)
    supabase.from("profiles").select("vault_lock_min, vault_clear_clipboard, vault_ask_on_reveal").eq("user_id", user.id).maybeSingle(),
  ]);
  if (vaultRow.error) return Response.json({ error: "read failed" }, { status: 500 });

  const { data } = vaultRow;
  const body: VaultResponse = {
    ok: true,
    userId: user.id,
    settings: {
      lockMin: (profile?.vault_lock_min as VaultSettings["lockMin"]) ?? DEFAULT_VAULT_SETTINGS.lockMin,
      clearClipboard: profile?.vault_clear_clipboard ?? DEFAULT_VAULT_SETTINGS.clearClipboard,
      askOnReveal: profile?.vault_ask_on_reveal ?? DEFAULT_VAULT_SETTINGS.askOnReveal,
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
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}
