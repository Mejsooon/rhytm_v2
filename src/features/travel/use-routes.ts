"use client";

// One at a time: the public route server takes one request per second. A fetched route is saved with the point, so the
// next visit does not ask.
import { useEffect, useState } from "react";

import { loadRoute } from "./actions";
import { missingRoutes, type TripData } from "./model";
import type { SavedRoute } from "./routes";

const PAUSE_MS = 1000;
// The route server does not answer: straight lines stay until the next visit
const MAX_ERRORS = 2;

// saved: the state from the server (which we ask about), shown: what is on screen, with changes on the way
export function useRoutes(saved: TripData, shown: TripData): TripData {
  const [routes, setRoutes] = useState<Record<string, SavedRoute | null>>({});
  const [errors, setErrors] = useState(0);
  const nextMissing = errors < MAX_ERRORS ? missingRoutes(saved).find((b) => !(b.key in routes)) : undefined;
  const { key, pointId } = nextMissing ?? {};
  const tripId = saved.trip.id;

  useEffect(() => {
    if (!key || !pointId) return;
    let current = true;
    const t = setTimeout(async () => {
      const r = await loadRoute(tripId, pointId).catch(() => null);
      if (!current) return;
      setErrors((n) => (r ? 0 : n + 1));
      setRoutes((s) => ({ ...s, [key]: r, ...(r && { [r.key]: r }) }));
    }, Object.keys(routes).length ? PAUSE_MS : 0);
    return () => {
      current = false;
      clearTimeout(t);
    };
    // The length of the list changes together with the key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, pointId, tripId]);

  const fetched = missingRoutes(shown).filter((b) => routes[b.key]);
  if (!fetched.length) return shown;
  return { ...shown, points: shown.points.map((p) => ({ ...p, route: routes[fetched.find((b) => b.pointId === p.id)?.key ?? ""] ?? p.route })) };
}
