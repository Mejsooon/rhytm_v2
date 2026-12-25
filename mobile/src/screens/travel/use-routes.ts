import { useIsFocused } from "expo-router";
import { useEffect, useState } from "react";

import { missingRoutes, type TripSummary } from "@/features/travel/model";

import { run } from "~/auth/session";

import { useTravel } from "./provider";

const PAUSE_MS = 1000;
// The route server does not answer: straight lines stay until the next visit
const MAX_ERRORS = 2;

// One at a time, as on the web: the public route server takes one request per second. The server saves each route
// with its point, so the next visit does not ask. The plan stays under the map, so only the screen in front asks, and
// both show what came.
export function useRoutes(trip: TripSummary): TripSummary {
  const { routes, addRoutes } = useTravel();
  const isInFront = useIsFocused();
  const [errors, setErrors] = useState(0);
  const missing = missingRoutes(trip);
  const next = isInFront && errors < MAX_ERRORS ? missing.find(({ key }) => !(key in routes)) : undefined;
  const { key, pointId } = next ?? {};
  const isFirst = Object.keys(routes).length === 0;
  const tripId = trip.trip.id;
  useEffect(() => {
    if (!key || !pointId) return;
    let isLeft = false;
    const timer = setTimeout(
      () =>
        void run("loadRoute", tripId, pointId).then((answer) => {
          const route = answer.ok && "result" in answer ? answer.result : null;
          if (!isLeft) setErrors((count) => (route ? 0 : count + 1));
          // The place could have changed in the meantime: the answer has its own key
          if (route || !isLeft) addRoutes({ [key]: null, ...(route && { [route.key]: route }) });
        }),
      isFirst ? 0 : PAUSE_MS,
    );
    return () => {
      isLeft = true;
      clearTimeout(timer);
    };
  }, [key, pointId, tripId, isFirst, addRoutes]);
  const fetched = new Map(missing.flatMap((one) => (routes[one.key] ? [[one.pointId, routes[one.key]]] : [])));
  return fetched.size ? { ...trip, points: trip.points.map((point) => ({ ...point, route: fetched.get(point.id) ?? point.route })) } : trip;
}
