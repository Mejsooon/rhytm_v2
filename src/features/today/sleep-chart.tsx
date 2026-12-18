"use client";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { addDays } from "@/features/calendar/view-range";
import { sleepMinutes, type SleepLog } from "@/features/habits/sleep";
import { cn } from "@/lib/utils";

const hm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
const HEIGHT = 96;
const SCALE = 9 * 60;

export function SleepChart({
  logs,
  goalMin,
  today,
  num = "06",
  onAdd,
}: {
  logs: SleepLog[];
  goalMin: number;
  today: IsoDate;
  num?: string;
  onAdd: () => void;
}) {
  const nights = Array.from({ length: 14 }, (_, i) => {
    const date = addDays(today, i - 13);
    const log = logs.find((x) => x.date === date);
    return { date, min: log ? sleepMinutes(log.sleptAt, log.wokeAt) : null };
  });
  const logged = nights.map((n) => n.min).filter((m): m is number => m !== null);
  const average = logged.length ? Math.round(logged.reduce((s, m) => s + m, 0) / logged.length) : null;
  const prog = goalMin - 30;

  return (
    <section aria-labelledby="sl-t" className="min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4">
        <span className="kk whitespace-nowrap" id="sl-t">
          :: {num} · <b>Sen</b>
        </span>
        {average === null ? (
          <span className="kk">cel {hm(goalMin)}</span>
        ) : (
          <span className="kk">
            14 nocy · śr. <b className="font-mono">{hm(average)}</b>
          </span>
        )}
      </div>
      {average === null ? (
        <div className="flex flex-col items-start gap-1.5 px-6 py-5">
          <b className="text-[15px] font-semibold">Zapisz pierwszą noc</b>
          <p className="m-0 max-w-[520px] text-[13.5px] text-muted-foreground">
            Godzina zaśnięcia i pobudki. Wykres 14 nocy pojawi się po kilku wpisach.
          </p>
          <Button variant="outline" size="sm" className="mt-1.5 h-8 px-3" onClick={onAdd}>
            Zapisz sen
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2 px-6 py-4">
          <div
            role="img"
            aria-label={`Długość snu z 14 nocy, linia to cel ${hm(goalMin)}`}
            className="relative grid grid-cols-[repeat(14,1fr)] items-end gap-1.5"
            style={{ height: HEIGHT }}
          >
            {nights.map((n, i) => (
              <span
                key={n.date}
                title={n.min === null ? "brak wpisu" : `${i === 13 ? "ostatnia noc" : n.date.slice(8) + "." + n.date.slice(5, 7)} · ${hm(n.min)} h`}
                className={cn(
                  "block rounded-t-[4px] bg-[#cfd6e2]",
                  n.min !== null && n.min < prog && "bg-[#e3c79c]",
                  i === 13 && "bg-[#3f7350]",
                )}
                style={{ height: n.min === null ? 0 : Math.min(HEIGHT, Math.round((n.min / SCALE) * HEIGHT)) }}
              />
            ))}
            <span
              aria-hidden="true"
              className="absolute inset-x-0 border-t border-dashed border-[#6b6b73]"
              style={{ bottom: Math.round((goalMin / SCALE) * HEIGHT) }}
            />
          </div>
          <span className="kk">
            <span className="text-[#e3c79c]">■</span> krócej niż {hm(prog)} · <span className="text-[#3f7350]">■</span> ostatnia noc
          </span>
        </div>
      )}
    </section>
  );
}
