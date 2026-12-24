import { addNetworkStateListener, getNetworkStateAsync, type NetworkState } from "expo-network";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

import { useToast } from "~/components/toast";

const BACK_MS = 4000;

let online = true;
// "back" for a moment after "offline"
let notice: "offline" | "back" | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const noticeListeners = new Set<() => void>();

function update({ isConnected, isInternetReachable }: NetworkState) {
  // Android calls a VPN or a filtered network unreachable, though it works. In doubt online: a failed call will tell.
  const next = isConnected !== false || isInternetReachable === true;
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
  let heard = 0;
  const ask = () => {
    const before = heard;
    // A slow answer is older than what the listener said in the meantime
    getNetworkStateAsync().then((state) => before === heard && update(state), () => {});
  };
  ask();
  const subscription = addNetworkStateListener((state) => {
    heard += 1;
    update(state);
  });
  const app = AppState.addEventListener("change", (state) => state === "active" && ask());
  return () => {
    subscription.remove();
    app.remove();
  };
}

// For every button whose change does not wait in the queue
export function useNeedsInternet() {
  const toast = useToast();
  return (action: () => void) => () => (online ? action() : toast("Do tego potrzebujesz internetu."));
}
