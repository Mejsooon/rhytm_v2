// Tabs of the same browser: "lock" = locked with the button or signed out, "reset" = the vault was removed. The key
// never goes this way. The name stays Polish, because tabs with an older version of the app listen to it.
export const VAULT_CHANNEL = "rhytm-sejf";

export function lockVaultTabs() {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(VAULT_CHANNEL);
  channel.postMessage("lock");
  channel.close();
}
