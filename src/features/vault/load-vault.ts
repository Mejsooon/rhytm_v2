import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";
import type { VaultMaterial } from "./crypto";
import type { VaultResponse } from "./get-vault";
import { DEFAULT_VAULT_SETTINGS, type VaultSettings } from "./settings";

// The server knows only the key wrapped on the device; it never sees the master password or the data key. null = the
// read failed.
export async function loadVault(supabase: SupabaseClient<Database>, userId: string): Promise<VaultResponse | null> {
  const [{ data, error }, { data: profile }] = await Promise.all([
    supabase.from("vaults").select("status, generation, kdf, wrapped_key, wrap_iv, created_at, updated_at").eq("user_id", userId).maybeSingle(),
    // Settings read error = defaults (the vault must work then too)
    supabase.from("profiles").select("vault_lock_min, vault_clear_clipboard, vault_ask_on_reveal").eq("user_id", userId).maybeSingle(),
  ]);
  if (error) return null;
  return {
    ok: true,
    userId,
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
}
