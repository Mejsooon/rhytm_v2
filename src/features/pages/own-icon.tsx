"use client";

// All icons on screen ask for their addresses together, so one batch goes to the server; an address is remembered for
// an hour, as long as its signature lives.
import { useCallback, useEffect, useSyncExternalStore } from "react";

import { signFiles } from "./sign-files";

const HOUR = 3_600_000;
const urls = new Map<string, { url: string; since: number }>();
const queue = new Set<string>();
const inFlight = new Set<string>();
const listeners = new Set<() => void>();

function request(path: string) {
  const entry = urls.get(path);
  // 5 minutes to spare: the address does not expire while loading
  if (inFlight.has(path) || (entry && Date.now() - entry.since < HOUR - 300_000)) return;
  if (!queue.size) setTimeout(send, 0);
  queue.add(path);
}

async function send() {
  const all = [...queue];
  queue.clear();
  for (const path of all) inFlight.add(path);
  for (let i = 0; i < all.length; i += 200) {
    const result = await signFiles("page-icons", all.slice(i, i + 200)).catch(() => ({}));
    const since = Date.now();
    for (const [path, url] of Object.entries(result)) urls.set(path, { url, since });
  }
  for (const path of all) inFlight.delete(path);
  for (const notify of listeners) notify();
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => void listeners.delete(notify);
}

export function OwnIcon({ path, size }: { path: string; size: number }) {
  const url = useSyncExternalStore(subscribe, useCallback(() => urls.get(path)?.url, [path]), () => undefined);
  useEffect(() => request(path), [path]);

  // An empty place until the address arrives: the frame in PageIcon keeps the size
  if (!url) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a signed address from the private bucket
    <img
      src={url}
      alt=""
      width={size}
      height={size}
      draggable={false}
      className="block object-contain"
      style={{ width: size, height: size, borderRadius: size / 6 }}
      onError={() => {
        const entry = urls.get(path);
        // The signature expired: get a new address. A fresh address with an error means no file or no network, so no
        // loop
        if (entry?.url !== url || Date.now() - entry.since < 10_000) return;
        urls.delete(path);
        request(path);
      }}
    />
  );
}
