"use client";

// Starts from the server value (the same HTML during hydration), then ticks every full minute; a new server value
// replaces it. After midnight only a refresh, so that yesterday's plan does not become a future one.
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { todayIso } from "@/components/controls/calendar-math";
import { minutesNow } from "@/features/calendar/load-calendar";
import type { SportClock } from "./model";

export function useSportClock({ today, nowMin, timezone }: { today: string; nowMin: number; timezone: string }): SportClock {
  const router = useRouter();
  const [now, setNow] = useState(nowMin);
  const [nowFor, setNowFor] = useState(nowMin);
  if (nowFor !== nowMin) {
    setNowFor(nowMin);
    setNow(nowMin);
  }
  useEffect(() => {
    const tick = () => {
      if (todayIso(timezone) !== today) router.refresh();
      else setNow(minutesNow(timezone));
    };
    let interval: number | undefined;
    const start = window.setTimeout(
      () => {
        tick();
        interval = window.setInterval(tick, 60_000);
      },
      60_000 - (Date.now() % 60_000),
    );
    return () => {
      window.clearTimeout(start);
      window.clearInterval(interval);
    };
  }, [timezone, today, router]);
  return useMemo(() => ({ today, nowMin: now }), [today, now]);
}
