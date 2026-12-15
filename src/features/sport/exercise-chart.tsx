"use client";

// Wykres szczegółów ćwiczenia (CMExerciseDetail .ec): linia z gradientem, punkty z wyróżnionym najlepszym,
// po najechaniu albo fokusie pionowa linia i dymek z seriami. Jeden punkt rysuje się na środku.
import { useState } from "react";

import { cn } from "@/lib/utils";

export type ChartPoint = {
  id: string;
  label: string; // oś X, „12.11”
  date: string; // dymek, „czw. 12.11”
  value: number;
  detail: string; // serie treningu, „70×6 · 72,5×5”
};

const KOLOR = "#c2410c";

export function ExerciseChart({ points, format, bare }: { points: ChartPoint[]; format: (v: number) => string; bare: (v: number) => string }) {
  const [wskazany, setWskazany] = useState<number | null>(null);
  const n = points.length;
  const wartosci = points.map((p) => p.value);
  const min = Math.min(...wartosci);
  const max = Math.max(...wartosci);
  // Zapas 25% rozstępu, a dla płaskiej linii stały, żeby nie dzielić przez zero
  const zapas = (max - min) * 0.25 || Math.max(Math.abs(max) * 0.05, 1);
  const dol = min - zapas;
  const gora = max + zapas;
  const x = (i: number) => (n === 1 ? 0.5 : i / (n - 1));
  const y = (v: number) => 1 - (v - dol) / (gora - dol);
  const linia = points.map((p, i) => `${i ? "L" : "M"}${(x(i) * 600).toFixed(1)} ${(y(p.value) * 220).toFixed(1)}`).join(" ");
  const najlepszy = wartosci.indexOf(max);
  const tip = wskazany !== null && wskazany < n ? wskazany : null;
  const oznaczenia = [...new Set([0, Math.floor(n / 3), Math.floor((n * 2) / 3), n - 1])];

  return (
    <div>
      <div className="grid grid-cols-[44px_minmax(0,1fr)] gap-2 px-6 pt-4" onMouseLeave={() => setWskazany(null)}>
        <div aria-hidden="true" className="-mt-[7px] flex h-[220px] flex-col justify-between font-mono text-[11px] text-muted-foreground tabular-nums">
          {[gora, dol + ((gora - dol) * 2) / 3, dol + (gora - dol) / 3, dol].map((v, i) => (
            <span key={i}>{bare(v)}</span>
          ))}
        </div>
        <div className="relative h-[220px]">
          <svg
            viewBox="0 0 600 220"
            preserveAspectRatio="none"
            role="img"
            aria-label={`Wykres: ${points.map((p) => `${p.label} ${format(p.value)}`).join(", ")}`}
            className="block h-[220px] w-full overflow-visible"
          >
            <defs>
              <linearGradient id="ex-g" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={KOLOR} stopOpacity=".14" />
                <stop offset="1" stopColor={KOLOR} stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0, 73, 147].map((v) => (
              <line key={v} x1="0" x2="600" y1={v} y2={v} stroke="rgba(0,0,0,.06)" vectorEffect="non-scaling-stroke" />
            ))}
            <line x1="0" x2="600" y1="220" y2="220" stroke="rgba(0,0,0,.12)" vectorEffect="non-scaling-stroke" />
            {n > 1 && <path d={`${linia} L600 220 L0 220 Z`} fill="url(#ex-g)" />}
            {n > 1 && <path d={linia} fill="none" stroke={KOLOR} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
            {tip !== null && (
              <line x1={x(tip) * 600} x2={x(tip) * 600} y1="0" y2="220" stroke="#18181b" strokeOpacity=".35" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
            )}
          </svg>
          {points.map((p, i) => (
            <span
              key={p.id}
              data-testid="punkt-wykresu"
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute -mt-[4.5px] -ml-[4.5px] size-[9px] rounded-full transition-transform motion-reduce:transition-none",
                i === najlepszy && n > 1 ? "bg-[#f6e7a6] shadow-[0_0_0_2px_#8a6408]" : "bg-white shadow-[0_0_0_2px_#c2410c]",
                tip === i && "scale-150",
              )}
              style={{ left: `${x(i) * 100}%`, top: `${y(p.value) * 100}%` }}
            />
          ))}
          {points.map((p, i) => {
            const od = i === 0 ? 0 : (x(i - 1) + x(i)) / 2;
            const doX = i === n - 1 ? 1 : (x(i) + x(i + 1)) / 2;
            return (
              <button
                key={p.id}
                type="button"
                aria-label={`${p.label}: ${format(p.value)}`}
                onMouseEnter={() => setWskazany(i)}
                onFocus={() => setWskazany(i)}
                onBlur={() => setWskazany(null)}
                className="absolute inset-y-0 cursor-crosshair rounded-[6px] border-0 bg-transparent p-0 outline-none focus-visible:shadow-focus"
                style={{ left: `${od * 100}%`, width: `${(doX - od) * 100}%` }}
              />
            );
          })}
          {tip !== null && (
            <div
              role="tooltip"
              className="pointer-events-none absolute top-1.5 z-10 w-[190px] rounded-[8px] border border-black/[.07] bg-white px-3 py-2.5 text-[#18181b] shadow-lg"
              style={{ left: `clamp(100px, ${x(tip) * 100}%, calc(100% - 100px))`, transform: "translateX(-50%)" }}
            >
              <b className="mb-1.5 block text-[13px] tabular-nums">{points[tip].date}</b>
              <div className="flex items-center gap-2 text-xs leading-5 text-[#3f3f46]">
                <i aria-hidden="true" className="size-2 rounded-[2px]" style={{ background: KOLOR }} />
                <span className="tabular-nums">{format(points[tip].value)}</span>
              </div>
              {points[tip].detail && <div className="text-xs leading-4 text-muted-foreground tabular-nums">{points[tip].detail}</div>}
            </div>
          )}
        </div>
      </div>
      <div aria-hidden="true" className={cn("flex pt-2 pr-6 pb-5 pl-[76px] font-mono text-[11px] text-muted-foreground tabular-nums", n === 1 ? "justify-center" : "justify-between")}>
        {oznaczenia.map((i) => (
          <span key={points[i].id} className={cn(tip === i && "text-foreground")}>
            {points[i].label}
          </span>
        ))}
      </div>
    </div>
  );
}
