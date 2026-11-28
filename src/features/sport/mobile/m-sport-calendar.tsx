"use client";

// Zakładka „Kalendarz” (CMSportCalendar): miesiąc z kropkami (pusta = plan), legenda i lista wybranego dnia.
// Makieta nie ma strzałek miesiąca; miesiąc idzie z ?miesiac= jak na webie.
import { useState } from "react";

import { Card } from "@/components/controls";
import { MIESIACE, type IsoDate } from "@/components/controls/calendar-math";
import { MIESIACE_DOP } from "@/features/calendar/mobile/pl";
import { weekdayOf } from "@/features/calendar/view-range";
import { cn } from "@/lib/utils";
import type { SportMonthData } from "../load-sport";
import { monthGrid, type SportItem } from "../model";
import { BIEG, SILA } from "../month-calendar";
import { DNI, godzina, Ikona, kolor, wynik } from "./m-sport-row";

const SKROTY = ["pn", "wt", "śr", "cz", "pt", "sb", "nd"];

export function MSportCalendar({
  data,
  items,
  onOpen,
  onAdd,
}: {
  data: SportMonthData;
  // Aktywności po filtrze
  items: SportItem[];
  onOpen: (item: SportItem) => void;
  onAdd: (date: IsoDate) => void;
}) {
  const { month, today, profile } = data;
  const [wybrany, setWybrany] = useState<IsoDate | null>(null);
  const dzien = wybrany?.startsWith(month) ? wybrany : today.startsWith(month) ? today : `${month}-01`;
  const nazwa = MIESIACE[Number(month.slice(5, 7)) - 1];
  const tytul = `${nazwa.charAt(0).toUpperCase()}${nazwa.slice(1)} ${month.slice(0, 4)}`;
  const dopelniacz = (d: IsoDate) => `${Number(d.slice(8, 10))} ${MIESIACE_DOP[Number(d.slice(5, 7)) - 1]}`;
  const tytulDnia = `${DNI[weekdayOf(dzien)]} ${dopelniacz(dzien)}`;
  const naglowek = profile.weekStart === "mon" ? SKROTY : [SKROTY[6], ...SKROTY.slice(0, 6)];
  const wiersze = monthGrid(month, profile.weekStart).filter((w) => w.some((d) => d.startsWith(month)));
  const dnia = (d: IsoDate) => items.filter((i) => i.date === d);
  const inne = new Map(items.filter((i) => i.kind === "other" && i.date.startsWith(month) && i.title !== "Bieg" && i.title !== "Siłownia").map((i) => [i.title, kolor(i)]));
  const legenda: [string, string][] = [["Bieg", BIEG], ["Siłownia", SILA], ...inne];

  return (
    <>
      <Card className="px-2.5 pt-3 pb-2.5" role="region" aria-label={tytul}>
        <div className="flex items-center justify-between px-1.5 pb-2">
          <b className="font-semibold">{tytul}</b>
          <span className="text-xs text-muted-foreground">stuknij dzień</span>
        </div>
        <div data-testid="m-naglowek-dni" className="grid grid-cols-7 pb-1 text-center text-[11px] text-muted-foreground">
          {naglowek.map((n) => (
            <span key={n}>{n}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-0.5">
          {wiersze.flat().map((d) => {
            const wMiesiacu = d.startsWith(month);
            const wpisy = wMiesiacu ? dnia(d) : [];
            return (
              <button
                key={d}
                type="button"
                disabled={!wMiesiacu}
                aria-pressed={wMiesiacu && d === dzien}
                aria-label={wpisy.length ? `${dopelniacz(d)}: ${wpisy.map((i) => i.title).join(", ")}` : dopelniacz(d)}
                onClick={() => setWybrany(d)}
                className={cn(
                  "flex h-12 cursor-pointer flex-col items-center justify-center gap-1 rounded-[10px] border-0 bg-transparent p-0 outline-none focus-visible:shadow-focus disabled:cursor-default",
                  wMiesiacu && d === dzien && "bg-black/[.05]",
                )}
              >
                <span
                  className={cn(
                    "grid size-6 place-items-center rounded-full text-[13px] tabular-nums",
                    d === today && wMiesiacu ? "bg-primary font-semibold text-white" : wMiesiacu ? "text-foreground" : "text-[#c4c4c4]",
                  )}
                >
                  {Number(d.slice(8, 10))}
                </span>
                <span className="flex h-1.5 gap-[3px]">
                  {wpisy.slice(0, 4).map((i) => (
                    <span
                      key={i.key}
                      data-plan={i.planned}
                      className="box-border size-1.5 rounded-full"
                      style={i.planned ? { border: `1.5px solid ${kolor(i)}` } : { background: kolor(i) }}
                    />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-3 px-1.5 pt-2.5 text-xs text-muted-foreground">
          {legenda.map(([t, k]) => (
            <span key={t} className="flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2 rounded-full" style={{ background: k }} />
              {t}
            </span>
          ))}
        </div>
      </Card>

      <Card className="overflow-hidden" role="region" aria-label={tytulDnia}>
        <div className="flex items-center justify-between px-3.5">
          <h2 className="m-0 py-3 text-sm font-semibold">{tytulDnia}</h2>
          <button
            type="button"
            onClick={() => onAdd(dzien)}
            className="min-h-11 cursor-pointer border-0 bg-transparent px-1 text-xs text-muted-foreground underline outline-none focus-visible:shadow-focus"
          >
            + dodaj
          </button>
        </div>
        {dnia(dzien).length === 0 && <p className="m-0 border-t border-border px-3.5 py-5 text-center text-muted-foreground">Dzień odpoczynku.</p>}
        {dnia(dzien).map((i) => (
          <button
            key={i.key}
            type="button"
            onClick={() => onOpen(i)}
            className="flex w-full cursor-pointer items-center gap-3 border-0 border-t border-solid border-border bg-transparent px-3.5 py-2.5 text-left text-sm text-foreground outline-none focus-visible:shadow-focus-inset"
          >
            <Ikona item={i} />
            <span className="min-w-0 flex-1">
              <b className="block truncate font-medium">{i.title}</b>
              <span className="text-xs text-muted-foreground tabular-nums">{`${DNI[weekdayOf(i.date)]} ${i.date.slice(8, 10)}.${i.date.slice(5, 7)} · ${godzina(i.startMin)}`}</span>
            </span>
            <span className="font-medium tabular-nums">{wynik(i, data)}</span>
          </button>
        ))}
      </Card>
    </>
  );
}
