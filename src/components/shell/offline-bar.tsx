"use client";

// Pasek „Jesteś offline” (tylko web, bez kolejki zmian). Po powrocie sieci „Znów online.” przez 4 s.
import * as React from "react";

function subskrybuj(zmiana: () => void) {
  window.addEventListener("online", zmiana);
  window.addEventListener("offline", zmiana);
  return () => {
    window.removeEventListener("online", zmiana);
    window.removeEventListener("offline", zmiana);
  };
}

export function OfflineBar() {
  // Na serwerze zakładamy, że jest sieć, żeby HTML się zgadzał
  const online = React.useSyncExternalStore(subskrybuj, () => navigator.onLine, () => true);
  const [powrot, setPowrot] = React.useState(false);
  // Poprzedni stan trzymany w stanie (nie w refie), żeby wykryć przejście offline → online w renderze
  const [bylOffline, setBylOffline] = React.useState(false);

  if (!online && !bylOffline) setBylOffline(true);
  if (online && bylOffline) {
    setBylOffline(false);
    setPowrot(true);
  }

  React.useEffect(() => {
    if (!powrot) return;
    const timer = window.setTimeout(() => setPowrot(false), 4000);
    return () => window.clearTimeout(timer);
  }, [powrot]);

  if (!online) {
    return (
      <div role="status" className="mx-6 mt-2 flex-none rounded-[8px] border border-[rgba(208,138,42,.35)] bg-[rgba(208,138,42,.07)] px-3 py-2.5 text-[13.5px] text-[#3f3f46]">
        Jesteś offline. Zmiany nie zapiszą się, dopóki nie wróci internet.
      </div>
    );
  }
  if (powrot) {
    return (
      <div role="status" className="mx-6 mt-2 flex-none rounded-[8px] border border-[rgba(63,115,80,.3)] bg-[rgba(63,115,80,.07)] px-3 py-2.5 text-[13.5px] text-[#3f3f46]">
        Znów online.
      </div>
    );
  }
  return null;
}
