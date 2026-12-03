"use client";

// Wiersz treningu na telefonie (MNSport): litera rodzaju, nazwa z plakietką rekordu, podtytuł, wynik ze statusem
// i akcje pod „⋯” albo po przesunięciu w lewo (plan: Termin / Pomiń / Usuń; reszta: Usuń).
import { useRef } from "react";
import { CalendarDays, MoreHorizontal, SkipForward, Trash2 } from "lucide-react";

import { StatusBadge } from "@/components/controls";
import type { IsoDate } from "@/components/controls/calendar-math";
import { cn } from "@/lib/utils";
import type { SportMonthData } from "../load-sport";
import { formatDuration, formatKm, formatPace, type SportItem } from "../model";
import { STATUS_TON } from "../sport-cards";
import { sportStatus } from "../sport-table-model";
import { wynik } from "./m-sport-row";

export const STATUS_MALE = { planned: "zaplanowany", in_progress: "w toku", done: "zrobiony", skipped: "pominięty" } as const;
const DNI_KROTKO = ["nd", "pn", "wt", "śr", "cz", "pt", "sb"];
export const dzienKr = (d: IsoDate) => `${DNI_KROTKO[new Date(`${d}T00:00:00Z`).getUTCDay()]} ${Number(d.slice(8, 10))}.${d.slice(5, 7)}`;

// Czas planu: „1 h”, „1 h 30 min”, „45 min”
export const dlugosc = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}` : `${min} min`);

// Litera i kolory rodzaju z makiet (bieg B, siłownia S, inny sport — pierwsza litera nazwy)
export function Litera({ item, size = "size-11" }: { item: SportItem; size?: string }) {
  const [tlo, tekst, litera] =
    item.kind === "run"
      ? ["#fef6e0", "#92400e", "B"]
      : item.kind === "gym"
        ? ["#f4f4f5", "#3f3f46", "S"]
        : ["#fef3c7", "#713f12", (item.title.trim()[0] ?? "I").toUpperCase()];
  return (
    <span aria-hidden="true" className={cn("grid flex-none place-items-center rounded-xl text-[15px] font-semibold", size)} style={{ background: tlo, color: tekst }}>
      {litera}
    </span>
  );
}

// Żółta plakietka „rekord” (jak karta Rekordy na webie)
export const REKORD =
  "inline-flex h-5 flex-none items-center gap-[5px] rounded-md bg-[#fef3c7] px-[7px] text-xs font-medium text-[#713f12] before:size-1.5 before:rounded-full before:bg-current before:content-['']";

// Plakietka statusu małymi literami z kropką (jak na webie: szary / niebieski / zielony / czerwony)
export function StatusMaly({ item, today }: { item: SportItem; today: IsoDate }) {
  const s = sportStatus(item, today);
  return (
    <StatusBadge tone={STATUS_TON[s]} className={s === "planned" ? "before:size-1.5 before:flex-none before:rounded-full before:bg-current before:content-['']" : undefined}>
      {STATUS_MALE[s]}
    </StatusBadge>
  );
}

// Podtytuł wiersza: dzień, a potem tempo i czas biegu, „Siłownia” z czasem albo kcal innego sportu
export function podtytul(i: SportItem): string {
  const czesci = [dzienKr(i.date)];
  if (i.kind === "run" && !i.planned && i.distanceKm && i.durationS) czesci.push(`${formatPace(i.durationS / i.distanceKm)} /km`, formatDuration(i.durationS));
  else if (i.kind === "gym") czesci.push("Siłownia", ...(i.durationS !== null ? [formatDuration(i.durationS)] : []));
  else if (i.kind === "other" && i.kcal !== null) czesci.push(`≈ ${i.kcal} kcal`);
  return czesci.join(" · ");
}

// Liczba po prawej: plan biegu „plan 10,0 km”, plan innego sportu „1 h”, reszta jak w kalendarzu
export function wynikWiersza(i: SportItem, data: SportMonthData): string {
  if (i.planned && i.kind === "run" && i.distanceKm !== null) return `plan ${formatKm(i.distanceKm)} km`;
  if (i.planned && i.kind === "other") return dlugosc(i.durationMin);
  return wynik(i, data);
}

const AKCJA = "flex w-[76px] cursor-pointer flex-col items-center justify-center gap-1 border-0 text-[13px] font-semibold text-white outline-none focus-visible:shadow-focus-inset";

export function MSportRow({
  item,
  data,
  record,
  open,
  onToggle,
  onOpen,
  onReschedule,
  onSkip,
  onDelete,
}: {
  item: SportItem;
  data: SportMonthData;
  record: boolean;
  open: boolean;
  onToggle: (open: boolean) => void;
  onOpen: (i: SportItem) => void;
  onReschedule: (i: SportItem) => void;
  onSkip: (i: SportItem) => void;
  onDelete: (i: SportItem) => void;
}) {
  const plan = sportStatus(item, data.today) === "planned";
  // Początek gestu przesunięcia (bez śledzenia palca — makieta przeskakuje)
  const start = useRef<number | null>(null);
  const szerokosc = plan ? 228 : 76;

  return (
    <div className="relative overflow-hidden border-b border-black/[.06] bg-white last:border-b-0">
      {open && (
        <div className="absolute inset-y-0 right-0 flex">
          {plan && (
            <>
              <button type="button" className={AKCJA} style={{ background: "#52525b" }} onClick={() => onReschedule(item)}>
                <CalendarDays size={18} aria-hidden="true" />
                Termin
              </button>
              <button type="button" className={AKCJA} style={{ background: "#a16207" }} onClick={() => onSkip(item)}>
                <SkipForward size={18} aria-hidden="true" />
                Pomiń
              </button>
            </>
          )}
          <button type="button" className={AKCJA} style={{ background: "#dc2626" }} onClick={() => onDelete(item)}>
            <Trash2 size={18} aria-hidden="true" />
            Usuń
          </button>
        </div>
      )}
      <div
        className="relative z-[1] flex items-center gap-3 bg-white py-3 pr-2.5 pl-3.5 transition-transform duration-150"
        style={open ? { transform: `translateX(-${szerokosc}px)` } : undefined}
        onTouchStart={(e) => {
          start.current = e.touches[0].clientX;
        }}
        onTouchEnd={(e) => {
          if (start.current === null) return;
          const dx = e.changedTouches[0].clientX - start.current;
          start.current = null;
          if (dx < -40) onToggle(true);
          else if (dx > 40) onToggle(false);
        }}
      >
        <Litera item={item} />
        <button
          type="button"
          onClick={() => (open ? onToggle(false) : onOpen(item))}
          className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5 border-0 bg-transparent p-0 text-left text-foreground outline-none focus-visible:shadow-focus"
        >
          <b className="flex items-center gap-1.5 overflow-hidden font-medium whitespace-nowrap">
            <span className="truncate">{item.title}</span>
            {record && (
              <span className={REKORD}>rekord</span>
            )}
          </b>
          <span className="truncate text-[13px] text-muted-foreground tabular-nums">{podtytul(item)}</span>
        </button>
        <span className="flex flex-none flex-col items-end gap-1 text-[15px] font-semibold whitespace-nowrap tabular-nums">
          {wynikWiersza(item, data)}
          <StatusMaly item={item} today={data.today} />
        </span>
        <button
          type="button"
          aria-label={`Akcje: ${item.title}`}
          aria-expanded={open}
          onClick={() => onToggle(!open)}
          className="grid size-11 flex-none cursor-pointer place-items-center rounded-lg border-0 bg-transparent p-0 text-[#a1a1aa] outline-none focus-visible:shadow-focus"
        >
          <MoreHorizontal size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
