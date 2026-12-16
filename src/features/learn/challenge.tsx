"use client";

// 02 · Wyzwanie (CMLearnBooks .rch): półka z grzbietami przeczytanych i pustymi miejscami do celu, linia tempa,
// cel na rok i dwanaście miesięcy.
import { MIESIACE } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { MIESIACE_DOP } from "@/features/calendar/pl";
import { plPlural } from "@/features/sport/model";
import { KROK } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { okladka } from "./book-cover";
import { BEZ_AUTORA, challenge, type LearnData } from "./model";

const GRZBIET =
  "relative flex min-w-0 flex-1 cursor-default items-center justify-center py-2 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3f7350]";
const KROK_CELU = cn(KROK, "rounded-md border-black/10 font-mono text-[12.5px] shadow-xs");

export function Challenge({ data, onGoal }: { data: LearnData; onGoal: (n: number) => void }) {
  const rok = data.today.slice(0, 4);
  const { read, goal, expected, missing, perMonth, months } = challenge(data);
  const gotowe = read.length >= goal;
  const miejsca = Math.max(goal, read.length);
  const biezacy = Number(data.today.slice(5, 7)) - 1;
  // Linia tempa liczona po grzbietach (6 px wcięcia półki z każdej strony)
  const czesc = Math.min(1, expected / miejsca);
  const tempo = `6px + (100% - 12px) * ${czesc.toFixed(4)}`;

  return (
    <section aria-labelledby="bh-t" className="rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-black/[.07] px-6 py-2.5">
        <span id="bh-t" className="kk whitespace-nowrap">
          {":: 02 · "}
          <b>{`Wyzwanie ${rok}`}</b>
          {" · "}
          <b>{read.length}</b>
          {" z "}
          <b>{goal}</b>
          {goal === 1 ? " książki" : " książek"}
        </span>
        <span role="group" aria-label="Cel na rok" className="inline-flex items-center gap-2.5">
          <span className="kk whitespace-nowrap">Cel na rok</span>
          <span className="inline-flex items-center gap-1.5">
            <Button variant="outline" aria-label="Zmniejsz cel" disabled={goal <= 1} onClick={() => onGoal(goal - 1)} className={KROK_CELU}>
              −
            </Button>
            <b aria-live="polite" className="min-w-7 text-center font-mono text-sm font-medium tabular-nums">
              {goal}
            </b>
            {/* Przejęty cel może być większy niż 60; przycisk już go nie podnosi */}
            <Button variant="outline" aria-label="Zwiększ cel" disabled={goal >= 60} onClick={() => onGoal(goal + 1)} className={KROK_CELU}>
              +
            </Button>
          </span>
        </span>
      </div>

      <div className="flex items-center justify-between gap-3 px-6 pt-4">
        <span className="truncate text-[13px] leading-[18px] text-[#52525b]">
          {gotowe
            ? "Możesz podnieść poprzeczkę na przyszły rok."
            : `Do końca roku ${plPlural(goal - read.length, "książka", "książki", "książek")} · ok. ${String(perMonth).replace(".", ",")} miesięcznie`}
        </span>
        <span
          className={cn(
            "inline-flex h-6 flex-none items-center rounded-md border px-2 font-mono text-[11.5px] font-medium whitespace-nowrap transition-colors duration-300",
            gotowe
              ? "border-[#1d3527] bg-[#1d3527] text-[#f6e7a6]"
              : missing > 0
                ? "border-[#f0e0a8] bg-[#fdf6e3] text-[#7a5c0c]"
                : "border-[#d5e6da] bg-[#eef5f0] text-[#2f5239]",
          )}
        >
          {gotowe ? "Cel osiągnięty!" : missing > 0 ? `Brakuje ${missing} do tempa` : "Idziesz zgodnie z planem"}
        </span>
      </div>

      <TooltipProvider>
        {/* Powyżej 24 miejsc grzbiety byłyby za wąskie: półka przewija się w karcie */}
        <div className={cn("px-6 pt-[34px] pb-1.5", miejsca > 24 && "overflow-x-auto")}>
          <div
            role="group"
            aria-label={`Półka ${rok}`}
            className="relative flex h-[150px] items-end gap-1.5 px-1.5"
            // Przy małym celu grzbiet nie robi się szerszy niż książka
            style={{ maxWidth: miejsca * 110, minWidth: miejsca > 24 ? miejsca * 31 : undefined }}
          >
            {Array.from({ length: miejsca }, (_, i) => {
              const b = read.at(i);
              const opis = b
                ? [
                    `Skończona ${Number(b.finishedOn!.slice(8))} ${MIESIACE_DOP[Number(b.finishedOn!.slice(5, 7)) - 1]}`,
                    b.pages && `${b.pages} str.`,
                    b.rating > 0 && "★".repeat(b.rating),
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : i === read.length
                  ? "Następna skończona książka trafi tutaj"
                  : "Jeszcze puste";
              return (
                <Tooltip key={b?.id ?? `miejsce ${i}`}>
                  <TooltipTrigger asChild>
                    {b ? (
                      <span
                        tabIndex={0}
                        role="img"
                        aria-label={`${b.title}, ${b.author || BEZ_AUTORA}. ${opis}`}
                        className={cn(GRZBIET, "group/grzbiet")}
                        style={{ height: Math.round(104 + Math.min(1, (b.pages ?? 0) / 700) * 44) }}
                      >
                        {/* Podnosi się sam rysunek, miejsce zostaje: przy dolnej krawędzi dymek nie miga */}
                        <span
                          className="absolute inset-0 flex origin-bottom items-center justify-center py-2 animate-[rh-grow_.6s_cubic-bezier(.16,1,.3,1)_backwards] rounded-[3px_3px_1px_1px] text-white shadow-[inset_-3px_0_0_rgba(0,0,0,.14),inset_2px_0_0_rgba(255,255,255,.12)] transition-[translate] duration-200 ease-[cubic-bezier(.16,1,.3,1)] group-hover/grzbiet:-translate-y-1.5 group-focus-visible/grzbiet:-translate-y-1.5 before:absolute before:inset-x-[3px] before:top-2.5 before:h-0.5 before:rounded-[1px] before:bg-white/28 after:absolute after:inset-x-[3px] after:bottom-3 after:h-0.5 after:rounded-[1px] after:bg-white/28"
                          style={{ background: okladka(b.id), animationDelay: `${150 + i * 60}ms` }}
                        >
                          <span className="max-h-full min-h-0 rotate-180 truncate text-[11px] leading-4 font-medium tracking-[.01em] [writing-mode:vertical-rl]">
                            {b.title}
                          </span>
                        </span>
                      </span>
                    ) : (
                      // Puste miejsce nie jest przystankiem Tab: dymek tylko po najechaniu
                      <span
                        role="img"
                        aria-label={`Miejsce na książkę ${i + 1} z ${miejsca}. ${opis}`}
                        className={cn(
                          GRZBIET,
                          "h-28 rounded-[3px] font-mono text-[11px] font-medium",
                          i === read.length
                            ? "bg-[repeating-linear-gradient(135deg,#f6faf7_0_6px,#eef5f0_6px_12px)] text-[#3f7350] shadow-[inset_0_0_0_1.5px_#3f7350]"
                            : "bg-[repeating-linear-gradient(135deg,#fafafa_0_6px,#f4f4f5_6px_12px)] text-muted-foreground shadow-[inset_0_0_0_1px_rgba(0,0,0,.12)]",
                        )}
                      >
                        {i + 1}
                      </span>
                    )}
                  </TooltipTrigger>
                  <TooltipContent side="top" sideOffset={4} className="flex w-max max-w-[300px] min-w-[180px] flex-col gap-0.5 text-xs leading-[18px]">
                    <b className="font-mono text-[11px] font-medium text-[#fafafa]">{b ? b.title : `Miejsce ${i + 1} z ${miejsca}`}</b>
                    {b && <span className="text-[#a1a1aa]">{b.author || BEZ_AUTORA}</span>}
                    <span className={b ? "text-[#e4e4e7]" : "text-[#a1a1aa]"}>{opis}</span>
                  </TooltipContent>
                </Tooltip>
              );
            })}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-[18px] -bottom-1.5 z-2 border-l-[1.5px] border-dashed border-[#d0682a] transition-[left] duration-500"
              style={{ left: `calc(${tempo})` }}
            />
            {/* Napis przesuwa się względem kreski razem z tempem: na początku roku jest po prawej, pod koniec po lewej,
                więc nie wychodzi poza półkę (najwęższa, na 1 książkę, ma 110 px i też go mieści) */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-[26px] z-2 rounded-[4px] bg-white px-1 font-mono text-[11px] leading-5 font-medium tracking-[.06em] whitespace-nowrap text-[#b54708] uppercase transition-[left,translate] duration-500"
              style={{ left: `calc(${tempo})`, translate: `${(-czesc * 100).toFixed(1)}%` }}
            >
              tempo na dziś
            </span>
            <span aria-hidden="true" className="absolute inset-x-[-12px] -bottom-1.5 h-1.5 rounded-[2px] bg-[#d6d3cd]" />
          </div>
        </div>
      </TooltipProvider>

      <ol aria-label="Przeczytane w miesiącach" className="m-0 grid list-none grid-cols-12 gap-1.5 px-6 pt-[18px] pb-5">
        {months.map((ksiazki, m) => (
          <li
            key={m}
            title={`${MIESIACE[m]}: ${ksiazki.map((b) => b.title).join(", ") || (m > biezacy ? "przed Tobą" : "nic nie skończone")}`}
            className={cn(
              "flex flex-col items-center gap-0.5 rounded-md border border-black/[.07] bg-[#fcfcfb] pt-1.5 pb-[5px]",
              m === biezacy && "border-[#cfe3d5] bg-[#eef5f0]",
              m > biezacy && "border-dashed bg-transparent",
            )}
          >
            <span className={cn("font-mono text-[11px] leading-5 font-medium tracking-[.07em] text-muted-foreground uppercase", m === biezacy && "text-[#2f5239]")}>
              {MIESIACE[m].slice(0, 3)}
            </span>
            <b className={cn("font-mono text-sm leading-5 font-medium tabular-nums", (m > biezacy || (m < biezacy && ksiazki.length === 0)) && "text-muted-foreground")}>
              {m > biezacy ? "–" : ksiazki.length}
            </b>
          </li>
        ))}
      </ol>
    </section>
  );
}
