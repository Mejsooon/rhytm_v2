"use client";

// Zegar stanów treningów: start z wartości serwera (ten sam HTML przy hydratacji), potem co pełną minutę; nowa wartość
// z serwera go zastępuje. Po północy tylko odświeżenie, żeby wczorajszy plan nie stał się przyszłym.
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { todayIso } from "@/components/controls/calendar-math";
import { minutesNow } from "@/features/calendar/load-calendar";
import type { SportClock } from "./model";

export function useSportClock({ today, nowMin, timezone }: { today: string; nowMin: number; timezone: string }): SportClock {
  const router = useRouter();
  const [teraz, setTeraz] = useState(nowMin);
  const [terazDla, setTerazDla] = useState(nowMin);
  if (terazDla !== nowMin) {
    setTerazDla(nowMin);
    setTeraz(nowMin);
  }
  useEffect(() => {
    const tik = () => {
      if (todayIso(timezone) !== today) router.refresh();
      else setTeraz(minutesNow(timezone));
    };
    let interwal: number | undefined;
    const start = window.setTimeout(
      () => {
        tik();
        interwal = window.setInterval(tik, 60_000);
      },
      60_000 - (Date.now() % 60_000),
    );
    return () => {
      window.clearTimeout(start);
      window.clearInterval(interwal);
    };
  }, [timezone, today, router]);
  return useMemo(() => ({ today, nowMin: teraz }), [today, teraz]);
}
