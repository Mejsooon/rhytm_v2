"use client";

// Odczyt Sportu (CMSport .sx-ro): cele tygodnia z paskiem zrobione / w planie i liczby miesiąca ze znaczkiem zmiany.
// Liczby przesuwają się po zmianie wartości; dymek znaczka działa też z klawiatury.
import { NumberTicker } from "@/components/ui/number-ticker";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { plPlural } from "./model";
import type { Readout } from "./stats-model";
import { formatNumber, type WeekGoal } from "./week-model";

const KARTA = "flex min-w-0 flex-col gap-1.5 border-l border-black/[.07] px-6 py-5 first:border-l-0";

// „19 260”, „42,4” → licznik w tym samym zapisie (odstępy tysięcy, miejsca po przecinku); „—” zostaje tekstem
// Data „15.12” też jest tekstem: ułamki mają przecinek
// `czas`: „3:20” też się przelicza, licznik idzie po minutach; „09:00” zachowuje zero
export function Wynik({ v, u, tri, czas = false }: { v: string; u: string; tri?: Readout["tri"]; czas?: boolean }) {
  const [godziny, minuty] = v.split(":");
  const n = czas ? Number(godziny) * 60 + Number(minuty) : v.includes(".") ? NaN : Number(v.replace(/\s/g, "").replace(",", "."));
  const miejsca = v.split(",")[1]?.length ?? 0;
  // Plus przy przyroście („+12,5”) zostaje w trakcie przesuwania liczby
  const zapis = (x: number) =>
    czas ? `${String(Math.floor(x / 60)).padStart(v.startsWith("0") ? godziny.length : 1, "0")}:${String(x % 60).padStart(2, "0")}` : (v.startsWith("+") ? "+" : "") + x.toFixed(miejsca).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return (
    <span className="flex min-w-0 items-baseline gap-1 whitespace-nowrap">
      <b className="text-[32px] leading-9 font-semibold tracking-[-.03em] tabular-nums">
        {Number.isNaN(n) ? v : <NumberTicker value={n} decimalPlaces={miejsca} format={zapis} />}
      </b>
      {u && <small className="min-w-0 truncate font-mono text-xs text-muted-foreground">{u}</small>}
      {tri && <Znaczek tri={tri} className="ml-2" />}
    </span>
  );
}

// .cmp-tri: znaczek zmiany obok wyniku z dymkiem po najechaniu albo fokusie (wymaga TooltipProvider)
export function Znaczek({
  tri,
  side = "bottom",
  className,
}: {
  tri: { dir: "up" | "dn" | "eq"; h: string; d: string };
  side?: "top" | "bottom";
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          role="img"
          aria-label={`${tri.h}: ${tri.d}`}
          className={cn(
            "inline-grid size-[18px] flex-none cursor-help place-items-center self-center rounded-[4px] outline-none focus-visible:shadow-[0_0_0_2px_#fff,0_0_0_4px_#3f7350]",
            tri.dir === "up"
              ? "bg-[rgba(63,115,80,.12)] text-[#2f5239]"
              : tri.dir === "dn"
                ? "bg-[rgba(208,138,42,.15)] text-[#b45309]"
                : "bg-black/5 text-muted-foreground",
            className,
          )}
        >
          {tri.dir === "eq" ? (
            // „=” rysowane dwiema kreskami
            <i aria-hidden="true" className="h-1.5 w-2 border-y-[1.5px] border-current" />
          ) : (
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className={cn(tri.dir === "dn" && "rotate-180")}>
              <path d="M5 1.5 9.2 8.5H.8z" fill="currentColor" />
            </svg>
          )}
        </span>
      </TooltipTrigger>
      <TooltipContent side={side} className="flex max-w-60 flex-col gap-0.5 text-xs leading-4">
        <b className="font-semibold text-white">{tri.h}</b>
        <span className="text-[#d4d4d8]">{tri.d}</span>
      </TooltipContent>
    </Tooltip>
  );
}

// Pasek zrobione / w planie (procenty szerokości)
function Pasek({ done, planned, label }: { done: number; planned: number; label: string }) {
  return (
    <span role="img" aria-label={label} className="relative block h-2 overflow-hidden rounded-full bg-black/[.06]">
      <i className="absolute inset-y-0 left-0 z-1 rounded-full bg-[#3f7350] transition-[width] duration-[800ms]" style={{ width: `${done}%` }} />
      <i className="absolute inset-y-0 rounded-full bg-[#c9dccd] transition-[left,width] duration-[800ms]" style={{ left: `${done}%`, width: `${planned}%` }} />
    </span>
  );
}

export function SportReadouts({ goals, month, label = "Odczyt tygodnia i miesiąca" }: { goals: WeekGoal[]; month: Readout[]; label?: string }) {
  return (
    <TooltipProvider>
      <section
        aria-label={label}
        className="grid rounded-[12px] border border-black/[.07] bg-white shadow-xs max-[1100px]:grid-cols-3!"
        style={{ gridTemplateColumns: `repeat(${goals.length + month.length}, minmax(0, 1fr))` }}
      >
        {goals.map((g) => {
          const km = g.key === "km" ? " km" : "";
          const razem = formatNumber(g.done + g.planned);
          const zrobione = Math.min(100, (g.done / g.goal) * 100);
          const cel = g.key === "own" ? plPlural(g.goal, "sesja", "sesje", "sesji") : `${formatNumber(g.goal)}${km}`;
          return (
            <div key={g.key} className={KARTA}>
              <span className="kk truncate">{`${g.label} · tydz.`}</span>
              <Wynik v={formatNumber(g.done)} u={`/ ${cel}`} />
              <Pasek done={zrobione} planned={Math.min(100 - zrobione, (g.planned / g.goal) * 100)} label={`${g.label}: ${formatNumber(g.done)} z ${formatNumber(g.goal)}${km}, w planie ${razem}${km}`} />
              <span className="truncate text-[13px] leading-5 text-[#52525b]">{`w planie ${razem}${km} z ${formatNumber(g.goal)}`}</span>
            </div>
          );
        })}
        {month.map((r) => (
          <div key={r.k} role="group" aria-label={r.k} className={KARTA}>
            <span className="kk truncate">{r.k}</span>
            <Wynik v={r.v} u={r.u} tri={r.tri} />
            {r.bar && <Pasek done={r.bar.done} planned={r.bar.planned} label={`${r.k}: ${r.v} ${r.u}, ${r.sub || r.note}`} />}
            {r.note && <span className="truncate text-[13px] leading-5 text-[#52525b]">{r.note}</span>}
            {r.sub && <span className="truncate text-xs leading-5 text-muted-foreground">{r.sub}</span>}
          </div>
        ))}
      </section>
    </TooltipProvider>
  );
}
