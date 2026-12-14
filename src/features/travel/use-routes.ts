"use client";

// Dociąga brakujące trasy wyjazdu, po jednej: publiczny serwer tras przyjmuje jedno pytanie na sekundę.
// Pobrana trasa zapisuje się przy punkcie, więc następne wejście już nie pyta.
import { useEffect, useState } from "react";

import { loadRoute } from "./actions";
import { missingRoutes, type TripData } from "./model";
import type { SavedRoute } from "./routes";

const PRZERWA_MS = 1000;
// Serwer tras nie odpowiada: zostają proste linie do następnego wejścia
const MAKS_BLEDOW = 2;

// saved: stan z serwera (o niego pytamy), shown: to, co widać, razem ze zmianami w drodze
export function useRoutes(saved: TripData, shown: TripData): TripData {
  const [trasy, setTrasy] = useState<Record<string, SavedRoute | null>>({});
  const [bledy, setBledy] = useState(0);
  const brak = bledy < MAKS_BLEDOW ? missingRoutes(saved).find((b) => !(b.key in trasy)) : undefined;
  const { key, pointId } = brak ?? {};
  const tripId = saved.trip.id;

  useEffect(() => {
    if (!key || !pointId) return;
    let aktualne = true;
    const t = setTimeout(async () => {
      const r = await loadRoute(tripId, pointId).catch(() => null);
      if (!aktualne) return;
      setBledy((n) => (r ? 0 : n + 1));
      setTrasy((s) => ({ ...s, [key]: r, ...(r && { [r.key]: r }) }));
    }, Object.keys(trasy).length ? PRZERWA_MS : 0);
    return () => {
      aktualne = false;
      clearTimeout(t);
    };
    // Długość listy zmienia się razem z kluczem
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, pointId, tripId]);

  const nowe = missingRoutes(shown).filter((b) => trasy[b.key]);
  if (!nowe.length) return shown;
  return { ...shown, points: shown.points.map((p) => ({ ...p, route: trasy[nowe.find((b) => b.pointId === p.id)?.key ?? ""] ?? p.route })) };
}
