import { addNetworkStateListener, getNetworkStateAsync, type NetworkState } from "expo-network";
import { useSyncExternalStore } from "react";

import { useToast } from "~/components/toast";

const BACK_MS = 4000;

let online = true;
// "back" for a moment after "offline"
let notice: "offline" | "back" | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const noticeListeners = new Set<() => void>();

function update({ isInternetReachable }: NetworkState) {
  // Unknown counts as online: a failed call will tell
  const next = isInternetReachable !== false;
  if (next === online) return;
  online = next;
  notice = online ? "back" : "offline";
  clearTimeout(timer);
  if (online) {
    timer = setTimeout(() => {
      notice = null;
      noticeListeners.forEach((listener) => listener());
    }, BACK_MS);
  }
  listeners.forEach((listener) => listener());
  noticeListeners.forEach((listener) => listener());
}

export const isOnline = () => online;

export function onNetwork(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function onNotice(listener: () => void): () => void {
  noticeListeners.add(listener);
  return () => void noticeListeners.delete(listener);
}

const currentNotice = () => notice;
export const useNetworkNotice = () => useSyncExternalStore(onNotice, currentNotice, currentNotice);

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
