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
      <div role="status" className="flex-none bg-[#fef3c7] px-6 py-2 text-sm text-[#713f12] max-[799px]:hidden">
        Jesteś offline. Zmiany nie zapiszą się, dopóki nie wróci internet.
      </div>
    );
  }
  if (powrot) {
    return (
      <div role="status" className="flex-none bg-[#ecfdf3] px-6 py-2 text-sm text-[#15803d] max-[799px]:hidden">
        Znów online.
      </div>
    );
  }
  return null;
}
