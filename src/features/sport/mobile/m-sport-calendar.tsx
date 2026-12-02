"use client";

// „Kalendarz treningów” na telefonie (MNSportCalendar): nagłówek ze strzałką powrotu i „+”, miesiąc ze strzałkami
// (?miesiac= jak na webie), kropki rodzaju (pominięty czerwony, zaplanowany żółty), legenda i lista wybranego dnia.
import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";

import { Button } from "@/components/controls";
import { MIESIACE, type IsoDate } from "@/components/controls/calendar-math";
import { MIESIACE_DOP } from "@/features/calendar/mobile/pl";
import { cn } from "@/lib/utils";
import type { SportMonthData } from "../load-sport";
import { monthGrid, type SportItem } from "../model";
import { BIEG, SILA } from "../month-calendar";
import { sportStatus } from "../sport-table-model";
import { dlugosc, Litera, StatusMaly } from "./m-sport-list";
import { godzina, wynik } from "./m-sport-row";

const SKROTY = ["pn", "wt", "śr", "cz", "pt", "sb", "nd"];
const DNI_PELNE = ["Niedziela", "Poniedziałek", "Wtorek", "Środa", "Czwartek", "Piątek", "Sobota"];
const INNY = "#ca8a04";
const POMINIETY = "#dc2626";
const ZAPLANOWANY = "#fcd34d";
const LEGENDA: [string, string][] = [
  ["Bieg", BIEG],
  ["Siłownia", SILA],
  ["Inny sport", INNY],
  ["Pominięty", POMINIETY],
  ["Zaplanowany", ZAPLANOWANY],
];

// Kolor kropki: status ważniejszy od rodzaju
function kropka(i: SportItem, today: IsoDate) {
  const s = sportStatus(i, today);
  if (s === "skipped") return POMINIETY;
  if (s === "planned") return ZAPLANOWANY;
  return i.kind === "run" ? BIEG : i.kind === "gym" ? SILA : INNY;
}

const przesun = (month: string, o: number) => {
  const [r, m] = month.split("-").map(Number);
  const n = r * 12 + m - 1 + o;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
};

export function MSportCalendar({
  data,
  items,
  onOpen,
  onAdd,
  onBack,
}: {
  data: SportMonthData;
  items: SportItem[];
  onOpen: (item: SportItem) => void;
  onAdd: (date: IsoDate) => void;
  onBack: () => void;
}) {
  const { month, today, profile } = data;
  const [wybrany, setWybrany] = useState<IsoDate | null>(null);
  const dzien = wybrany?.startsWith(month) ? wybrany : today.startsWith(month) ? today : `${month}-01`;
  const tytul = `${MIESIACE[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
  const dop = MIESIACE_DOP[Number(month.slice(5, 7)) - 1];
  const naglowek = profile.weekStart === "mon" ? SKROTY : [SKROTY[6], ...SKROTY.slice(0, 6)];
  const wiersze = monthGrid(month, profile.weekStart).filter((w) => w.some((d) => d.startsWith(month)));
  const dnia = (d: IsoDate) => items.filter((i) => i.date === d).sort((a, b) => a.startMin - b.startMin);
  const tytulDnia = `${DNI_PELNE[new Date(`${dzien}T00:00:00Z`).getUTCDay()]}, ${Number(dzien.slice(8, 10))} ${MIESIACE[Number(dzien.slice(5, 7)) - 1].slice(0, 3)}`;

  // Druga linia wiersza dnia: godzina, status w toku, wynik albo czas
  const opis = (i: SportItem) => {
    const s = sportStatus(i, today);
    const w = i.planned ? (i.kind === "run" && i.distanceKm !== null ? `${String(i.distanceKm).replace(".", ",")} km` : dlugosc(i.durationMin)) : wynik(i, data);
    return [godzina(i.startMin), ...(s === "in_progress" ? ["w toku"] : []), ...(w !== "—" ? [w] : [])].join(" · ");
  };

  return (
    <div className="flex flex-col">
      <header className="grid grid-cols-[44px_1fr_44px] items-center px-2 py-1">
        {/* Z innego miesiąca wracamy też na /sport: lista liczy plany z wczytanego miesiąca */}
        {month === today.slice(0, 7) ? (
          <Button variant="ghost" icon aria-label="Wróć do listy" className="size-11" onClick={onBack}>
            <ChevronLeft size={22} aria-hidden="true" />
          </Button>
        ) : (
          <Button asChild variant="ghost" icon className="size-11">
            <Link href="/sport" aria-label="Wróć do listy" onClick={onBack}>
              <ChevronLeft size={22} aria-hidden="true" />
            </Link>
          </Button>
        )}
        <h1 className="m-0 text-center text-[17px] font-semibold">Kalendarz treningów</h1>
        <Button variant="ghost" icon aria-label="Dodaj trening" className="size-11" onClick={() => onAdd(dzien)}>
          <Plus size={22} aria-hidden="true" />
        </Button>
      </header>

      <section aria-label={tytul} className="px-4 pt-3">
        <div className="flex items-center justify-between pb-3">
          <h2 className="m-0 text-[22px] font-bold tracking-[-0.01em]">{tytul}</h2>
          <div className="flex text-[#3f7350]">
            <Link href={`/sport?miesiac=${przesun(month, -1)}`} aria-label="Poprzedni miesiąc" className="grid size-11 place-items-center rounded-lg text-inherit outline-none focus-visible:shadow-focus">
              <ChevronLeft size={20} aria-hidden="true" />
            </Link>
            <Link href={`/sport?miesiac=${przesun(month, 1)}`} aria-label="Następny miesiąc" className="grid size-11 place-items-center rounded-lg text-inherit outline-none focus-visible:shadow-focus">
              <ChevronRight size={20} aria-hidden="true" />
            </Link>
          </div>
        </div>
        <div data-testid="m-naglowek-dni" className="grid grid-cols-7 pb-1 text-center text-[13px] text-[#a1a1aa]">
          {naglowek.map((n) => (
            <span key={n}>{n}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-y-0.5">
          {wiersze.flat().map((d) => {
            const wMiesiacu = d.startsWith(month);
            if (!wMiesiacu) return <span key={d} />;
            const wpisy = dnia(d);
            const zaznaczony = d === dzien;
            return (
              <button
                key={d}
                type="button"
                aria-pressed={zaznaczony}
                aria-label={wpisy.length ? `${Number(d.slice(8, 10))} ${dop}: ${wpisy.map((i) => i.title).join(", ")}` : `${Number(d.slice(8, 10))} ${dop}`}
                onClick={() => setWybrany(d)}
                className={cn(
                  "mx-auto flex h-[52px] w-[50px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-0 bg-transparent p-0 text-[17px] text-foreground tabular-nums outline-none focus-visible:shadow-focus",
                  zaznaczony && "bg-[#18181b] font-semibold text-white",
                  !zaznaczony && d === today && "font-bold",
                )}
              >
                {Number(d.slice(8, 10))}
                <span className="flex h-1.5 gap-[3px]">
                  {wpisy.slice(0, 3).map((i) => (
                    <span key={i.key} data-plan={i.planned} className="size-1.5 rounded-full" style={{ background: kropka(i, today) }} />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-2 pt-4 text-[13px] text-muted-foreground">
          {LEGENDA.map(([t, k]) => (
            <span key={t} className="flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2 rounded-full" style={{ background: k }} />
              {t}
            </span>
          ))}
        </div>
      </section>

      <section aria-label={tytulDnia} className="flex flex-col gap-2.5 px-4 pt-5 pb-6">
        <div className="flex items-center justify-between">
          <h2 className="m-0 text-[17px] font-semibold">{tytulDnia}</h2>
          <button
            type="button"
            onClick={() => onAdd(dzien)}
            className="min-h-11 cursor-pointer border-0 bg-transparent px-1 text-[15px] text-[#3f7350] outline-none focus-visible:shadow-focus"
          >
            + Dodaj
          </button>
        </div>
        {dnia(dzien).length === 0 ? (
          <p className="m-0 rounded-2xl border border-border bg-white px-3.5 py-5 text-center text-muted-foreground">Dzień odpoczynku.</p>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-border bg-white">
            {dnia(dzien).map((i) => (
              <button
                key={i.key}
                type="button"
                onClick={() => onOpen(i)}
                className="flex w-full cursor-pointer items-center gap-3 border-0 border-b border-solid border-black/[.06] bg-transparent px-3.5 py-3 text-left text-foreground outline-none last:border-b-0 focus-visible:shadow-focus-inset"
              >
                <Litera item={i} />
                <span className="min-w-0 flex-1">
                  <b className="block truncate font-medium">{i.title}</b>
                  <span className="text-[13px] text-muted-foreground tabular-nums">{opis(i)}</span>
                </span>
                <StatusMaly item={i} today={today} />
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
