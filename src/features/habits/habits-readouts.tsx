"use client";

// Odczyt nawyków i snu (CMHabits .sx-ro): sześć liczb z dymkiem „etykieta → wartość” po najechaniu i fokusie,
// znaczek zmiany obok wyniku z własnym dymkiem.
import { useState, type ReactNode } from "react";

import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Wynik, Znaczek } from "@/features/sport/sport-readouts";
import type { Readout } from "@/features/sport/stats-model";
import { cn } from "@/lib/utils";
import type { HabitReadout } from "./overview-model";

// Ta sama karta służy Pieniądzom: opisy są tam opcjonalne, a kolor linijki pod wynikiem podaje noteTone
export type ReadoutCardItem = Omit<HabitReadout, "note" | "sub" | "tri" | "tip"> & {
  // v to nazwa, nie liczba; wielkość zależy od szerokości karty, więc karta musi być kontenerem (MoneyReadouts)
  isName?: boolean;
  // v to „3:20”, a zmiana ma się przeliczyć
  isTime?: boolean;
  note?: string;
  // końcówka linijki, która się nie ucina
  noteEnd?: string;
  noteTone?: "up" | "down" | "warn";
  // Pasek w kolorze linijki pod wynikiem zamiast zielonego
  barTone?: boolean;
  // Czerwony wynik (Kosz: najbliższy znika za 3 dni albo szybciej)
  alarm?: boolean;
  // Własny pasek zamiast zwykłego (Odżywianie: zjedzone i plan)
  customBar?: ReactNode;
  sub?: string;
  tri?: Readout["tri"];
  tip: { rows: { k: string; v: string }[]; note?: string };
  // Karta jest przyciskiem (Hasła: filtr tabeli)
  onClick?: () => void;
  pressed?: boolean;
};

const OPIS = "truncate text-[13px] leading-5 text-[#52525b]";

export function ReadoutCard({ r, last }: { r: ReadoutCardItem; last: boolean }) {
  // Nad znaczkiem zmiany dymek karty milknie (makieta: .sx-roc:has(.cmp-tri:hover) .ro-tip)
  const [otwarta, setOtwarta] = useState(false);
  const [nadZnaczkiem, setNadZnaczkiem] = useState(false);
  const Karta = r.onClick ? "button" : "div";
  return (
    <Tooltip open={otwarta && !nadZnaczkiem} onOpenChange={setOtwarta}>
      <TooltipTrigger asChild>
        <Karta
          {...(r.onClick ? { type: "button" as const, onClick: r.onClick, "aria-pressed": r.pressed } : { tabIndex: 0, role: "group", "aria-label": r.k })}
          className={cn(
            "flex min-w-0 cursor-default flex-col gap-1.5 border-l border-black/[.07] px-6 py-5 outline-none first:rounded-l-[11px] first:border-l-0 last:rounded-r-[11px] hover:bg-[#fafaf8] focus-visible:bg-[#fafaf8] focus-visible:shadow-[inset_0_0_0_2px_#1f3a2b]",
            r.onClick &&
              "cursor-pointer text-left aria-pressed:bg-[#f4f4f3] aria-pressed:shadow-[inset_0_-2px_0_#18181b] aria-pressed:hover:bg-[#efefed] aria-pressed:focus-visible:shadow-[inset_0_0_0_2px_#1f3a2b]",
          )}
        >
          <span className="kk truncate">{r.k}</span>
          {r.isName ? (
            <b
              className="truncate leading-9 font-semibold tracking-[-.03em]"
              style={{ fontSize: `clamp(18px, calc(100cqi / ${r.v.length * 0.56}), 28px)` }}
            >
              {r.v}
            </b>
          ) : (
            <span className={cn("flex items-baseline [&_b]:font-mono", r.alarm && "[&_b]:text-[#b42318]")}>
              <Wynik v={r.v} u={r.u} czas={r.isTime} />
              {r.tri && (
                <span
                  className="ml-3 flex self-center"
                  onPointerEnter={() => setNadZnaczkiem(true)}
                  onPointerLeave={() => setNadZnaczkiem(false)}
                  onFocus={() => setNadZnaczkiem(true)}
                  onBlur={() => setNadZnaczkiem(false)}
                >
                  <Znaczek tri={r.tri} />
                </span>
              )}
            </span>
          )}
          {r.bar !== undefined && (
            <Progress
              value={r.bar}
              aria-label={r.k}
              className={cn(
                "bg-black/[.06] *:data-[slot=progress-indicator]:bg-[#3f7350] *:data-[slot=progress-indicator]:duration-700",
                r.barTone && r.noteTone === "down" && "*:data-[slot=progress-indicator]:bg-[#b42318]",
                r.barTone && r.noteTone === "warn" && "*:data-[slot=progress-indicator]:bg-[#c2410c]",
              )}
            />
          )}
          {r.customBar}
          {r.note && (
            <span
              className={cn(
                OPIS,
                r.noteEnd && "flex",
                r.k === "Ostatnia noc" && (r.note.startsWith("−") ? "text-[#b42318]" : "text-[#2f5239]"),
                r.noteTone && { up: "text-[#2f5239]", down: "text-[#b42318]", warn: "text-[#c2410c]" }[r.noteTone],
              )}
            >
              {r.noteEnd ? <span className="truncate">{r.note}</span> : r.note}
              {r.noteEnd && <span className="flex-none whitespace-pre">{r.noteEnd}</span>}
            </span>
          )}
          {/* Sam podpis bez drugiej linijki jest ciemniejszy, jak w makiecie */}
          {r.sub && (
            <span className={cn("flex min-w-0", r.note || r.tri ? "text-xs leading-5 text-muted-foreground" : OPIS, r.pressed && "text-[#18181b]")}>
              <span className="truncate">{r.sub}</span>
              {r.subEnd && <span className="flex-none whitespace-pre">{r.subEnd}</span>}
            </span>
          )}
        </Karta>
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        align={last ? "end" : "start"}
        alignOffset={12}
        // Radix dolicza 10 px strzałki: dymek zachodzi 6 px na kartę, jak w makiecie
        sideOffset={-16}
        className="flex max-w-[300px] min-w-[220px] flex-col gap-0.5 text-xs leading-4"
      >
        <b className="mb-1 font-mono text-[11px] font-medium tracking-[.06em] text-[#a1a1aa] uppercase">{r.k}</b>
        {r.tip.rows.map((x, i) => (
          <span key={i} className="flex items-baseline justify-between gap-5 py-0.5">
            <span title={x.k} className="max-w-[180px] flex-none truncate text-[#a1a1aa]">{x.k}</span>
            <em className="text-right font-medium text-[#fafafa] not-italic tabular-nums">{x.v}</em>
          </span>
        ))}
        {r.tip.note && (
          <span className={cn(r.tip.rows.length > 0 && "mt-1.5 border-t border-white/[.14] pt-1.5 text-[#a1a1aa]")}>{r.tip.note}</span>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

export function HabitsReadouts({ items }: { items: HabitReadout[] }) {
  return (
    <TooltipProvider>
      <section
        aria-label="Odczyt nawyków i snu"
        className="grid grid-cols-6 rounded-[12px] border border-black/[.07] bg-white shadow-xs max-[1100px]:grid-cols-3"
      >
        {items.map((r, i) => (
          <ReadoutCard key={r.k} r={r} last={i === items.length - 1} />
        ))}
      </section>
    </TooltipProvider>
  );
}
