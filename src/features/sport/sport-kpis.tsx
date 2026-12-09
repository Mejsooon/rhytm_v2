"use client";

// Cztery karty liczb Sportu (CMSport .stats/.st): shadcn „section cards” (Card, Badge) z Magic UI NumberTicker.
// Wejście przez motion z opóźnieniem 120 + 40·i ms; zmiana ▲ zielona, ▼ czerwona, „nowe” / bez zmian żółte.
import { useId } from "react";
import { motion } from "motion/react";

import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { NumberTicker } from "@/components/ui/number-ticker";
import { wejscie } from "@/features/today/wejscie";
import { cn } from "@/lib/utils";
import { formatKm, formatVolume } from "./model";
import { czas } from "./overview-model";
import type { KpiCard } from "./sport-table-model";

const RuchomaKarta = motion.create(Card);

const TON = {
  up: "bg-[#ecf5ee] text-[#2f5239]",
  down: "bg-[#fdecec] text-[#b42318]",
  flat: "bg-[#fdf6dc] text-[#7a5a06]",
};

// Formaty liczb w NumberTicker wg karty (stałe, żeby licznik nie subskrybował się co render)
const FORMAT: Record<string, (v: number) => string> = {
  run: (v) => formatKm(v),
  gym: (v) => formatVolume(Math.round(v)),
  time: (v) => czas(Math.round(v) * 60),
  effort: (v) => `${String(Math.round(v * 10) / 10).replace(".", ",")}/10`,
};
const calkowita = (v: number) => String(Math.round(v));

export function SportKpis({ cards }: { cards: KpiCard[] }) {
  const id = useId();
  return (
    <div className="grid grid-cols-4 gap-3 max-[1100px]:grid-cols-2">
      {cards.map((k, i) => {
        const zmiana = k.badge ? { text: k.badge, dir: "flat" as const } : k.delta;
        return (
          <RuchomaKarta
            key={k.key}
            role="region"
            aria-labelledby={`${id}-${k.key}`}
            className="gap-1.5 rounded-[14px] border-[#ececef] bg-white px-4 py-[14px] shadow-[0_1px_2px_rgba(16,24,40,.04)]"
            {...wejscie((120 + i * 40) / 1000)}
          >
            <CardHeader className="flex flex-col gap-1.5 px-0">
              <CardDescription
                id={`${id}-${k.key}`}
                role="heading"
                aria-level={2}
                className="m-0 max-w-full overflow-hidden text-[13px] font-normal text-ellipsis whitespace-nowrap text-[#52525b]"
              >
                {k.label}
              </CardDescription>
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-2xl leading-[30px] font-semibold tracking-[-.02em] tabular-nums">
                  {k.valueText === "—" ? "—" : <NumberTicker value={k.value} format={FORMAT[k.key] ?? calkowita} decimalPlaces={1} />}
                  {k.unit && <small className="ml-0.5 text-[13px] font-medium text-[#71717a]">{k.unit}</small>}
                </CardTitle>
                {zmiana && (
                  <Badge className={cn("h-5 gap-[3px] rounded-[6px] border-0 px-1.5 py-0 text-xs font-medium tabular-nums", TON[zmiana.dir])}>
                    {`${zmiana.dir === "up" ? "▲ " : zmiana.dir === "down" ? "▼ " : ""}${zmiana.text}`}
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardFooter className="px-0 text-xs leading-4 text-[#71717a]">{k.caption}</CardFooter>
          </RuchomaKarta>
        );
      })}
    </div>
  );
}
