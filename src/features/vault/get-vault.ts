import type { VaultMaterial } from "./crypto";
import type { VaultSettings } from "./settings";

// vault: null when there is no row or its status is "reset"
export type VaultResponse = {
  ok: true;
  userId: string;
  settings: VaultSettings;
  vault: (VaultMaterial & { generation: number; created_at: string; updated_at: string }) | null;
};

// The user's active vault. A plain GET, not a Server Action: Next runs actions one after another, so a read on every
// entry held up the first save, and refreshing the tab in that time lost it. signedOut: the session has expired (the
// route answers 401 or the proxy redirects).
export async function getVault(): Promise<VaultResponse | { ok: false; signedOut?: true }> {
  const response = await fetch("/api/sejf", { cache: "no-store", redirect: "manual" });
  if (response.status === 401 || response.type === "opaqueredirect") return { ok: false, signedOut: true };
  return response.ok ? ((await response.json()) as VaultResponse) : { ok: false };
}
