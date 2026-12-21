"use client";

import { ChangeBadge } from "@/components/change-badge";
import { NumberTicker } from "@/components/ui/number-ticker";
import { TooltipProvider } from "@/components/ui/tooltip";
import { plPlural } from "./model";
import type { Readout } from "./stats-model";
import { formatNumber, type WeekGoal } from "./week-model";

const CARD = "flex min-w-0 flex-col gap-1.5 border-l border-black/[.07] px-6 py-5 first:border-l-0";

// "19 260", "42,4" → a counter with the same format (thousands spaces, decimal places); "—" stays text. A date such as
// "15.12" is text too: fractions have a comma. `isTime`: "3:20" counts as well, in minutes; "09:00" keeps its zero
export function ReadoutValue({ v, u, tri, isTime = false }: { v: string; u: string; tri?: Readout["tri"]; isTime?: boolean }) {
  const [hours, minutes] = v.split(":");
  const n = isTime ? Number(hours) * 60 + Number(minutes) : v.includes(".") ? NaN : Number(v.replace(/\s/g, "").replace(",", "."));
  const decimals = v.split(",")[1]?.length ?? 0;
  // The plus of a gain ("+12,5") stays while the number moves
  const format = (x: number) =>
    isTime ? `${String(Math.floor(x / 60)).padStart(v.startsWith("0") ? hours.length : 1, "0")}:${String(x % 60).padStart(2, "0")}` : (v.startsWith("+") ? "+" : "") + x.toFixed(decimals).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return (
    <span className="flex min-w-0 items-baseline gap-1 whitespace-nowrap">
      <b className="text-[32px] leading-9 font-semibold tracking-[-.03em] tabular-nums">
        {Number.isNaN(n) ? v : <NumberTicker value={n} decimalPlaces={decimals} format={format} />}
      </b>
      {u && <small className="min-w-0 truncate font-mono text-xs text-muted-foreground">{u}</small>}
      {tri && <ChangeBadge tri={tri} className="ml-2" />}
    </span>
  );
}

function GoalBar({ done, planned, label }: { done: number; planned: number; label: string }) {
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
          const total = formatNumber(g.done + g.planned);
          const doneShare = Math.min(100, (g.done / g.goal) * 100);
          const goalText = g.key === "own" ? plPlural(g.goal, "sesja", "sesje", "sesji") : `${formatNumber(g.goal)}${km}`;
          return (
            <div key={g.key} className={CARD}>
              <span className="kk truncate">{`${g.label} · tydz.`}</span>
              <ReadoutValue v={formatNumber(g.done)} u={`/ ${goalText}`} />
              <GoalBar done={doneShare} planned={Math.min(100 - doneShare, (g.planned / g.goal) * 100)} label={`${g.label}: ${formatNumber(g.done)} z ${formatNumber(g.goal)}${km}, w planie ${total}${km}`} />
              <span className="truncate text-[13px] leading-5 text-[#52525b]">{`w planie ${total}${km} z ${formatNumber(g.goal)}`}</span>
            </div>
          );
        })}
        {month.map((r) => (
          <div key={r.k} role="group" aria-label={r.k} className={CARD}>
            <span className="kk truncate">{r.k}</span>
            <ReadoutValue v={r.v} u={r.u} tri={r.tri} />
            {r.bar && <GoalBar done={r.bar.done} planned={r.bar.planned} label={`${r.k}: ${r.v} ${r.u}, ${r.sub || r.note}`} />}
            {r.note && <span className="truncate text-[13px] leading-5 text-[#52525b]">{r.note}</span>}
            {r.sub && <span className="truncate text-xs leading-5 text-muted-foreground">{r.sub}</span>}
          </div>
        ))}
      </section>
    </TooltipProvider>
  );
}
