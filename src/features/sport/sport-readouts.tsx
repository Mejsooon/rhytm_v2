"use client";

import { ChangeBadge } from "@/components/change-badge";
import { NumberTicker } from "@/components/ui/number-ticker";
import type { Readout } from "./stats-model";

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
