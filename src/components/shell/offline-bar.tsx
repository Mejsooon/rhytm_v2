"use client";

import * as React from "react";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

export function OfflineBar() {
  // The server assumes a connection so that the HTML matches
  const online = React.useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  const [backOnline, setBackOnline] = React.useState(false);
  // Kept in state, not in a ref, to catch the offline → online change during render
  const [wasOffline, setWasOffline] = React.useState(false);

  if (!online && !wasOffline) setWasOffline(true);
  if (online && wasOffline) {
    setWasOffline(false);
    setBackOnline(true);
  }

  React.useEffect(() => {
    if (!backOnline) return;
    const timer = window.setTimeout(() => setBackOnline(false), 4000);
    return () => window.clearTimeout(timer);
  }, [backOnline]);

  if (!online) {
    return (
      <div role="status" className="mx-6 mt-2 flex-none rounded-[8px] border border-[rgba(208,138,42,.35)] bg-[rgba(208,138,42,.07)] px-3 py-2.5 text-[13.5px] text-[#3f3f46]">
        Jesteś offline. Zmiany nie zapiszą się, dopóki nie wróci internet.
      </div>
    );
  }
  if (backOnline) {
    return (
      <div role="status" className="mx-6 mt-2 flex-none rounded-[8px] border border-[rgba(63,115,80,.3)] bg-[rgba(63,115,80,.07)] px-3 py-2.5 text-[13.5px] text-[#3f3f46]">
        Znów online.
      </div>
    );
  }
  return null;
}
