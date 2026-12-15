"use client";

// Zajęte godziny z Kalendarza dla okien planowania i ostrzeżenie o kolizji (.sug)
import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";

import { loadMoveBusy } from "@/features/calendar/actions";
import { hhmm, type IsoDate } from "./model";
import type { BusyItem } from "./plan-times";

// undefined = jeszcze się wczytuje, null = nie udało się wczytać
export function useDayBusy(day: IsoDate, excludeKey: string | null): BusyItem[] | null | undefined {
  const [stan, setStan] = useState<{ day: IsoDate; busy: BusyItem[] | null } | null>(null);
  useEffect(() => {
    let aktywne = true;
    loadMoveBusy(excludeKey, day)
      .then((w) => aktywne && setStan({ day, busy: w.ok ? w.busy : null }))
      .catch(() => aktywne && setStan({ day, busy: null }));
    return () => {
      aktywne = false;
    };
  }, [excludeKey, day]);
  return stan?.day === day ? stan.busy : undefined;
}

export function ClashNote({ item }: { item: BusyItem }) {
  return (
    <div role="status" className="flex flex-none items-start gap-2 rounded-[10px] bg-[#fdf8e4] px-3 py-2.5 text-[13px] leading-[18px] text-[#5c4605]">
      <TriangleAlert aria-hidden="true" className="mt-px size-[15px] flex-none" />
      <span>{`O tej porze masz już „${item.title}” (${hhmm(item.startMin)}–${hhmm(item.endMin)}). Możesz zapisać mimo to.`}</span>
    </div>
  );
}
