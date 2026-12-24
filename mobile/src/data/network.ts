import { addNetworkStateListener, getNetworkStateAsync, type NetworkState } from "expo-network";
import { useSyncExternalStore } from "react";

import { useToast } from "~/components/toast";

let online = true;
const listeners = new Set<() => void>();

function update({ isInternetReachable }: NetworkState) {
  // Unknown counts as online: a failed call will tell
  const next = isInternetReachable !== false;
  if (next === online) return;
  online = next;
  listeners.forEach((listener) => listener());
}

export const isOnline = () => online;

export function onNetwork(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useOnline = () => useSyncExternalStore(onNetwork, isOnline, isOnline);

export function watchNetwork(): () => void {
  getNetworkStateAsync().then(update, () => {});
  const subscription = addNetworkStateListener(update);
  return () => subscription.remove();
}

// For every button whose change does not wait in the queue
export function useNeedsInternet() {
  const toast = useToast();
  return (action: () => void) => () => (online ? action() : toast("Do tego potrzebujesz internetu."));
}
