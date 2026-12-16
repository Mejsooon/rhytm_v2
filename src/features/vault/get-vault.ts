import type { VaultMaterial } from "./crypto";
import type { VaultSettings } from "./settings";

// vault: null, gdy brak wiersza albo status „reset”
export type VaultResponse = {
  ok: true;
  userId: string;
  settings: VaultSettings;
  vault: (VaultMaterial & { generation: number; created_at: string; updated_at: string }) | null;
};

// Aktywny sejf użytkownika. Zwykły GET, nie Server Action: akcje Next idą po kolei, więc odczyt przy każdym wejściu
// wstrzymywał pierwszy zapis, a odświeżenie karty w tym czasie go gubiło.
// signedOut: sesja wygasła (trasa odpowiada 401 albo proxy przekierowuje).
export async function getVault(): Promise<VaultResponse | { ok: false; signedOut?: true }> {
  const odp = await fetch("/api/sejf", { cache: "no-store", redirect: "manual" });
  if (odp.status === 401 || odp.type === "opaqueredirect") return { ok: false, signedOut: true };
  return odp.ok ? ((await odp.json()) as VaultResponse) : { ok: false };
}
