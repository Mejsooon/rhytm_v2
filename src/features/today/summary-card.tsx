"use client";

// Karta podsumowania na Dziś (NWToday, sekcja `hero`): wskaźnik łukowy z procentem zrobionych bloków,
// kafelki „Treningi / Bieg / Nawyki / Sen” i „Godziny w blokach”. Przełącznik Tydzień / Miesiąc.
import Link from "next/link";
import { useState } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Segment } from "@/components/controls";
import { DNI_PELNE, DNI_SKROT } from "@/features/calendar/mobile/pl";
import { isoWeekNumber, weekdayOf } from "@/features/calendar/view-range";
import { cn } from "@/lib/utils";
import { HoursChart } from "./hours-chart";
import type { DayHours, Kpi, RangeSummary } from "./model";

const MIESIACE_MIANOWNIK = ["Styczeń", "Luty", "Marzec", "Kwiecień", "Maj", "Czerwiec", "Lipiec", "Sierpień", "Wrzesień", "Październik", "Listopad", "Grudzień"];
const MIESIACE_SKROT = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];

// „pn 16 – nd 22 lis”
export function weekRangeLabel(od: IsoDate, doo: IsoDate): string {
  return `${DNI_SKROT[weekdayOf(od)]} ${Number(od.slice(8))} – ${DNI_SKROT[weekdayOf(doo)]} ${Number(doo.slice(8))} ${MIESIACE_SKROT[Number(doo.slice(5, 7)) - 1]}`;
}

const POLE = "text-xs text-muted-foreground tabular-nums";
const PILL: Record<Kpi["tone"], string> = {
  up: "bg-[#e3ede5] text-brand-foreground",
  dn: "bg-warning-soft text-warning-foreground",
  eq: "bg-subtle text-[#52525b]",
};

// Łuk 300°: < 50% terakota, 50–79% żółty, od 80% zieleń marki (kolor + kropka na końcu)
export function arcColors(pct: number) {
  return pct >= 80
    ? { arc: "#3f7350", dot: "#2f5239" }
    : pct >= 50
      ? { arc: "#eab308", dot: "#ca8a04" }
      : { arc: "#d9734e", dot: "#b4472a" };
}

function Gauge({ percent, label }: { percent: number | null; label: string }) {
  const pct = percent ?? 0;
  const { arc, dot } = arcColors(pct);
  const kat = ((120 + (300 * pct) / 100) * Math.PI) / 180;
  const ex = 100 + 80 * Math.cos(kat);
  const ey = 100 + 80 * Math.sin(kat);
  return (
    <div className="relative mt-1 h-[214px] w-[200px]">
      <svg width="200" height="188" viewBox="0 0 200 188" role="img" aria-label={label}>
        <circle cx="100" cy="100" r="80" fill="none" stroke="#f4f4f5" strokeWidth="14" strokeLinecap="round" pathLength="100" strokeDasharray="83.3 100" transform="rotate(120 100 100)" />
        {percent !== null && (
          <>
            <circle cx="100" cy="100" r="80" fill="none" stroke={arc} strokeWidth="14" strokeLinecap="round" pathLength="100" strokeDasharray={`${((83.3 * pct) / 100).toFixed(1)} 100`} transform="rotate(120 100 100)" />
            <circle cx={ex.toFixed(1)} cy={ey.toFixed(1)} r="5" fill="#fff" stroke={dot} strokeWidth="3" />
          </>
        )}
        <circle cx="100" cy="100" r="62" fill="none" stroke="rgba(0,0,0,.08)" strokeWidth="1" strokeDasharray="1.5 4" />
      </svg>
      <div aria-hidden="true" className="absolute top-[50px] left-[25px] flex h-[100px] w-[150px] flex-col items-center justify-center text-center leading-none">
        <span className="inline-flex items-baseline justify-center gap-0.5 text-[48px] leading-[48px] font-semibold tracking-[-0.04em] text-brand-foreground tabular-nums">
          {percent === null ? "—" : pct}
          {percent !== null && <i className="text-[22px] leading-[22px] font-semibold text-brand-foreground not-italic">%</i>}
        </span>
      </div>
    </div>
  );
}

function liczbaMnoga(n: number, f: [string, string, string]) {
  const d = n % 10;
  const s = n % 100;
  return n === 1 ? f[0] : d >= 2 && d <= 4 && (s < 12 || s > 14) ? f[1] : f[2];
}

export function SummaryCard({
  week,
  month,
  hours,
  today,
  nowMin,
  lead,
}: {
  week: RangeSummary;
  month: RangeSummary;
  hours: { days: DayHours[]; averageH: number };
  today: IsoDate;
  nowMin: number;
  // Zdanie nad kartą po lewej (np. „Wtorek, 17 listopada · 7 bloków w planie”)
  lead?: string;
}) {
  const [zakres, setZakres] = useState<"week" | "month">("week");
  const s = zakres === "week" ? week : month;
  const [, miesiac, dzien] = today.split("-").map(Number);
  const hm = `${String(Math.floor(nowMin / 60)).padStart(2, "0")}:${String(nowMin % 60).padStart(2, "0")}`;

  const tytul = zakres === "week" ? "Ten tydzień" : MIESIACE_MIANOWNIK[Number(s.range.from.slice(5, 7)) - 1];
  const od = s.range.from;
  const doo = s.range.to;
  const zakresTekst =
    zakres === "week"
      ? `${weekRangeLabel(od, doo)} · stan na ${DNI_PELNE[weekdayOf(today)].toLowerCase()} ${hm}`
      : `1 – ${Number(doo.slice(8))} ${MIESIACE_SKROT[Number(doo.slice(5, 7)) - 1]} · stan na ${dzien} ${MIESIACE_SKROT[miesiac - 1]}`;
  const odniesienie =
    zakres === "week" ? `tyg. ${isoWeekNumber(s.prev.from)}` : MIESIACE_SKROT[Number(s.prev.from.slice(5, 7)) - 1];
  const delta =
    s.deltaPoints === null
      ? "brak porównania"
      : `${s.deltaPoints > 0 ? "+" : s.deltaPoints < 0 ? "−" : ""}${Math.abs(s.deltaPoints)} pkt vs ${odniesienie}`;
  const opis = s.percent === null ? "Brak bloków do podsumowania" : `${s.percent}% bloków wykonanych, ${delta}`;
  const notatka =
    s.total === 0
      ? "Brak bloków do podsumowania."
      : `Zrobione ${s.done} z ${s.total} bloków.` +
        (s.skipped > 0 ? ` ${s.skipped} ${liczbaMnoga(s.skipped, ["pominięty", "pominięte", "pominiętych"])}` : "") +
        (s.running > 0 ? `${s.skipped > 0 ? "," : ""} ${s.running} w toku` : "") +
        (s.skipped > 0 || s.running > 0 ? "." : "");

  return (
    <section aria-labelledby="sum-t" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 mt-1 text-[#52525b]">{lead}</p>
        <Segment
          ariaLabel="Zakres podsumowania"
          value={zakres}
          onChange={setZakres}
          options={[
            { value: "week", label: "Tydzień" },
            { value: "month", label: "Miesiąc" },
          ]}
        />
      </div>
      <div className="grid grid-cols-[304px_minmax(0,1fr)] rounded-lg border border-border bg-white max-[1100px]:grid-cols-1">
        <div className="flex flex-col items-center gap-2 border-r border-black/[.07] bg-brand-soft px-6 py-5 max-[1100px]:border-r-0 max-[1100px]:border-b">
          <div className="flex flex-col gap-0.5 self-stretch">
            <span className="flex items-center gap-2">
              <h2 id="sum-t" className="m-0 text-[15px] font-semibold">{tytul}</h2>
              <span className="inline-flex h-5 items-center rounded-md bg-lime px-1.5 text-xs font-medium text-lime-foreground">w toku</span>
            </span>
            <span className={POLE}>{zakresTekst}</span>
          </div>
          <div className="relative">
            <Gauge percent={s.percent} label={opis} />
            <span className="absolute bottom-0 left-1/2 inline-flex h-[22px] -translate-x-1/2 items-center rounded-md bg-lime px-1.5 text-xs font-medium whitespace-nowrap text-lime-foreground tabular-nums">
              {delta}
            </span>
          </div>
          <p className="m-0 mt-1 text-center text-[13px] leading-[1.45] text-muted-foreground">{notatka}</p>
          <Link href="/kalendarz" className="text-[13px] text-brand-foreground underline-offset-[3px]">
            Zobacz pominięte bloki
          </Link>
        </div>
        <div className="flex min-w-0 flex-col">
          <div
            className="grid border-b border-black/[.07] bg-[#fafafa]"
            style={{ gridTemplateColumns: `repeat(${Math.min(s.kpis.length, 4)}, minmax(0, 1fr))` }}
          >
            {s.kpis.map((k) => (
              <div key={k.key} data-testid="kafelek" className="flex min-w-0 flex-col gap-1.5 px-5 py-4 [&+&]:border-l [&+&]:border-black/[.07]">
                <span className="text-[13px] font-medium text-[#52525b]">{k.label}</span>
                <span className="flex flex-wrap items-center gap-2">
                  <b className="text-2xl leading-[30px] font-semibold tracking-[-0.02em] tabular-nums">{k.value}</b>
                  <small className="text-sm text-muted-foreground">{k.unit}</small>
                  <span className={cn("inline-flex h-5 items-center rounded-md px-1.5 text-xs font-medium whitespace-nowrap tabular-nums", PILL[k.tone])}>
                    {k.delta}
                  </span>
                </span>
              </div>
            ))}
          </div>
          <HoursChart days={hours.days} averageH={hours.averageH} />
        </div>
      </div>
    </section>
  );
}

