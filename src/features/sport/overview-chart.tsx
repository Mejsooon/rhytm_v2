"use client";

// Karta wykresu przeglądu (S2Sport): okres, liczba z porównaniem, kafle i słupki z dymkiem po najechaniu.
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button, Card, Segment, StatusBadge } from "@/components/controls";
import { type IsoDate } from "@/components/controls/calendar-math";
import { cn } from "@/lib/utils";
import type { SportItem } from "./model";
import { periodRange, periodSummary, shiftPeriod, type Dane, type Filtr, type Okres } from "./overview-model";

const liczba = (n: number) => n.toLocaleString("pl-PL", { maximumFractionDigits: 1 });

export function OverviewChart({
  items,
  filtr,
  today,
  okres,
  kotwica,
  onChange,
  dane,
}: {
  // Aktywności po filtrze
  items: SportItem[];
  filtr: Filtr;
  today: IsoDate;
  okres: Okres;
  kotwica: IsoDate;
  onChange: (okres: Okres, kotwica: IsoDate) => void;
  dane: Dane;
}) {
  const [dymek, setDymek] = useState<number | null>(null);
  const { profile } = dane;
  const zakres = periodRange(okres, kotwica, profile.weekStart);
  const maWczesniejsze = items.some((i) => i.date < zakres.from);
  const { razem, jednostka, zmiana, kafle, slupki } = periodSummary(items, filtr, okres, kotwica, today, dane);
  const wKm = filtr === "all" || filtr === "run";
  // Linia celu km: w miesiącu cel tygodnia, w roku przeliczony na miesiąc
  const cel = wKm && profile.kmGoalOn && okres !== "tydzien" ? (okres === "rok" ? Math.round((profile.weeklyKmGoal * 52) / 12) : profile.weeklyKmGoal) : null;
  const max = Math.max(1, (cel ?? 0) * 1.1, ...slupki.map((b) => Math.max(b.done, b.plan)));
  const wysokosc = (v: number) => (v / max) * 150;
  const wOkresieTekst =
    okres === "miesiac" ? `w miesiącu` : okres === "rok" ? `w ${zakres.title}` : "w tygodniu";

  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" icon aria-label="Poprzedni okres" disabled={!maWczesniejsze} onClick={() => onChange(okres, shiftPeriod(okres, kotwica, -1))}>
            <ChevronLeft size={16} aria-hidden="true" />
          </Button>
          <h2 className="m-0 text-base font-semibold">{zakres.title}</h2>
          <Button variant="ghost" size="sm" icon aria-label="Następny okres" disabled={zakres.to >= today} onClick={() => onChange(okres, shiftPeriod(okres, kotwica, 1))}>
            <ChevronRight size={16} aria-hidden="true" />
          </Button>
        </div>
        <Segment
          ariaLabel="Okres"
          value={okres}
          onChange={(v) => onChange(v, today)}
          options={[
            { value: "tydzien", label: "Tydzień" },
            { value: "miesiac", label: "Miesiąc" },
            { value: "rok", label: "Rok" },
          ]}
        />
      </div>
      <div className="mt-3 flex flex-wrap items-baseline gap-2.5">
        <b data-testid="suma-okresu" className="text-[40px] leading-none font-semibold tracking-[-0.03em] tabular-nums">
          {liczba(razem)}
        </b>
        <span className="text-muted-foreground">{`${jednostka} ${wOkresieTekst}`}</span>
        <StatusBadge tone={zmiana.tone} className="ml-1 tabular-nums before:hidden">
          {zmiana.tekst}
        </StatusBadge>
      </div>
      <div className="mt-4 grid grid-cols-4 gap-3">
        {kafle.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <div className="text-xs text-muted-foreground">{k}</div>
            <div className="truncate text-lg font-semibold tabular-nums">{v}</div>
          </div>
        ))}
      </div>
      <div className="relative mt-5 flex h-[170px] items-end gap-2 border-b border-border" onMouseLeave={() => setDymek(null)}>
        {cel !== null && (
          <>
            <div className="absolute inset-x-0 border-t border-dashed border-[#15803d]" style={{ bottom: wysokosc(cel) }} />
            <span className="absolute right-0" style={{ bottom: wysokosc(cel) + 4 }}>
              <StatusBadge tone="green">{`cel ${liczba(cel)} km`}</StatusBadge>
            </span>
          </>
        )}
        {slupki.map((b, i) => {
          const duch = b.done === 0 && b.plan > 0;
          return (
            <div key={b.label} className="flex h-full min-w-0 flex-1 items-end" onMouseEnter={() => setDymek(i)}>
              <button
                type="button"
                aria-label={`${b.label}: ${b.opis}`}
                onFocus={() => setDymek(i)}
                onBlur={() => setDymek(null)}
                className={cn(
                  "mx-auto block w-full max-w-[56px] cursor-default rounded-t-[6px] rounded-b-[2px] border-0 p-0 outline-none",
                  duch && "box-border border-[1.5px] border-dashed border-[#a3a3a3] bg-black/[.02]",
                  dymek === i && "shadow-[0_0_0_2px_#fff,0_0_0_3.5px_#18181b]",
                )}
                style={{
                  height: wysokosc(duch ? b.plan : b.done),
                  minHeight: b.done > 0 || duch ? 3 : 0,
                  // Bieżący okres ciemny, osiągnięty cel zielony, reszta jasna
                  background: duch ? undefined : b.trwa ? "#18181b" : cel !== null && b.done >= cel ? "#15803d" : "rgba(0,0,0,.12)",
                }}
              />
            </div>
          );
        })}
        {dymek !== null && slupki[dymek] && (
          <div
            role="tooltip"
            className="pointer-events-none absolute top-0 z-10 box-border w-[190px] rounded-[8px] border border-border bg-white px-2.5 py-1.5 text-xs leading-[1.4] shadow-lg"
            style={{ left: `clamp(0px, calc(${((dymek + 0.5) / slupki.length) * 100}% - 95px), calc(100% - 190px))` }}
          >
            <div className="font-semibold">{slupki[dymek].label}</div>
            <div className="mt-0.5 text-muted-foreground tabular-nums">{slupki[dymek].opis}</div>
          </div>
        )}
      </div>
      <div className="mt-1.5 flex gap-2 text-center text-[11px] text-muted-foreground">
        {slupki.map((b) => (
          <span key={b.label} className="min-w-0 flex-1 truncate">
            {b.label}
          </span>
        ))}
      </div>
    </Card>
  );
}
