"use client";

// Dymek treningu w kalendarzu miesiąca Sportu (CMSport, `.popv`): ikona, plakietka sportu, „rekord”, tytuł,
// termin, plakietka stanu, fakty, pasek wysiłku, notatka i akcje zależne od stanu. Stoi obok komórki dnia
// (position: absolute): pon.–pt. w prawo, sob.–niedz. w lewo; od 4. tygodnia do góry.
import type { CSSProperties } from "react";
import Link from "next/link";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { IsoDate } from "@/components/controls/calendar-math";
import { DNI_PELNE, MIESIACE_DOP } from "@/features/calendar/mobile/pl";
import { weekdayOf } from "@/features/calendar/view-range";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import type { GymSessionInput } from "./actions";
import { formatDuration, formatKm, formatPace, formatVolume, plPlural, sessionVolume, type SportItem } from "./model";
import type { Dane } from "./overview-model";
import { SportIcon, sportColor } from "./sport-icon";
import { gymSetCount, runningInfo, sportStatus } from "./sport-table-model";

// Okno biegu: edycja sesji albo nowy bieg w danym dniu i godzinie
export type RunRequest = { sessionId: string } | { date: IsoDate; start: string };

// Pigułki stanu z makiety (.pill ok / bad / gr)
export const PILL = "inline-flex h-6 items-center gap-1.5 rounded-full px-[9px] text-xs font-medium whitespace-nowrap";
export const STAN = {
  done: { t: "Zrobiony", c: "bg-[#ecf5ee] text-[#2f5239]" },
  in_progress: { t: "Trwa", c: "bg-[#ecf5ee] text-[#2f5239]" },
  skipped: { t: "Pominięty", c: "bg-[#fdecec] text-[#b42318]" },
  planned: { t: "Zaplanowany", c: "bg-[#f4f4f5] text-[#52525b]" },
} as const;
// Kolor paska wysiłku: ≥ 8 pomarańczowo-czerwony, ≥ 6 bursztynowy, niżej zielony
export const kolorWysilku = (w: number) => (w >= 8 ? "#c2410c" : w >= 6 ? "#e2a23b" : "#6b9a78");
// .btn s / .btn p s / .btn s g dg z makiety
const BTN = "h-[30px] rounded-[8px] px-2.5 text-[13px] font-medium shadow-none";
const BTN_S = `${BTN} border-[#e4e4e7] bg-white hover:bg-[#f4f4f5]`;
const BTN_P = `${BTN} bg-[#18181b] text-white hover:bg-[#27272a]`;

export function ItemPopover({
  item,
  dane,
  today,
  nowMin,
  record,
  openLeft,
  openUp,
  onClose,
  onEdit,
  onResult,
  onStartGym,
  onReschedule,
  onSkip,
  onRestore,
  onDelete,
}: {
  item: SportItem;
  dane: Dane;
  today: IsoDate;
  nowMin: number;
  record: boolean;
  openLeft: boolean;
  openUp: boolean;
  onClose: () => void;
  // Zrobiony bieg / inny sport: okno edycji
  onEdit: (item: SportItem) => void;
  // „Zapisz wynik” i „Oznacz jako zrobiony” (do zadania 6 to samo okno)
  onResult: (item: SportItem) => void;
  onStartGym: (input: GymSessionInput) => void;
  onReschedule: (item: SportItem) => void;
  onSkip: (item: SportItem) => void;
  onRestore: (item: SportItem) => void;
  onDelete: (item: SportItem) => void;
}) {
  const stan = sportStatus(item, today, nowMin);
  const kolor = sportColor(item.kind, item.color);
  const godzina = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, dane.profile.clock);
  const koniec = Math.min(item.startMin + item.durationMin, 1440);
  // „wtorek, 17 listopada · 16:00–17:00”
  const kiedy = `${DNI_PELNE[weekdayOf(item.date)].toLowerCase()}, ${Number(item.date.slice(8, 10))} ${MIESIACE_DOP[Number(item.date.slice(5, 7)) - 1]} · ${godzina(item.startMin)}–${godzina(koniec)}`;
  const zrobiony = stan === "done";
  const czas = zrobiony ? formatDuration(item.durationS ?? item.durationMin * 60) : "—";
  const sport = item.kind === "run" ? "Bieg" : item.kind === "gym" ? "Siłownia" : item.title;

  let fakty: [string, string][];
  if (item.kind === "run") {
    const km = item.distanceKm;
    // Tempo planu = długość bloku / km (spec, decyzja 1)
    const tempo = km ? (item.planned ? (item.durationMin * 60) / km : item.durationS ? item.durationS / km : null) : null;
    fakty = [
      ["Dystans", km === null ? "—" : `${item.planned ? "plan " : ""}${formatKm(km)} km`],
      ["Tempo", tempo ? `${formatPace(tempo)} /km` : "—"],
      ["Czas", czas],
      ["Kcal", zrobiony && item.kcal !== null ? `≈ ${item.kcal}` : "—"],
    ];
  } else if (item.kind === "gym") {
    const serie = dane.setsHistory.find((x) => x.sessionId === item.sessionId)?.sets ?? [];
    const zMasaCiala = new Set(dane.exercises.filter((e) => e.bodyweight).map((e) => e.id));
    const n = gymSetCount(item, dane);
    fakty = [
      ["Serie", n > 0 ? plPlural(n, "seria", "serie", "serii") : "—"],
      ["Objętość", zrobiony && serie.length > 0 ? `${formatVolume(sessionVolume(serie, zMasaCiala, dane.profile.weightKg))} kg` : "—"],
      ["Czas", czas],
      ["Szablon", dane.templates.find((t) => t.id === item.templateId)?.name ?? "—"],
    ];
  } else {
    fakty = [
      ["Czas", czas],
      ["Kcal", item.kcal !== null ? `≈ ${item.kcal}` : "—"],
      ["Dystans", item.distanceKm !== null ? `${String(item.distanceKm).replace(".", ",")} km` : "—"],
      ["Sport", item.title],
    ];
  }

  const start = `${String(Math.floor(item.startMin / 60)).padStart(2, "0")}:${String(item.startMin % 60).padStart(2, "0")}`;
  const zamknijI = (f: (i: SportItem) => void) => () => {
    onClose();
    f(item);
  };

  return (
    <div
      role="dialog"
      aria-label={item.title}
      className={cn(
        "absolute z-30 box-border w-[300px] cursor-default rounded-[12px] border border-[#e4e4e7] bg-white p-3.5 text-left text-[13px] text-foreground shadow-[0_16px_40px_rgba(16,24,40,.16)]",
        "motion-safe:animate-[rh-pop_.25s_cubic-bezier(.16,1,.3,1)_both]",
      )}
      style={{
        ...(openLeft ? { right: "calc(100% - 6px)" } : { left: "calc(100% - 6px)" }),
        ...(openUp ? { bottom: 6 } : { top: 6 }),
        transformOrigin: `${openUp ? "bottom" : "top"} ${openLeft ? "right" : "left"}`,
      }}
    >
      <button
        type="button"
        aria-label="Zamknij"
        onClick={onClose}
        className="absolute top-2.5 right-2.5 grid size-[26px] cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent text-[#52525b] hover:bg-[#f4f4f5]"
      >
        <X size={14} aria-hidden="true" />
      </button>
      <div className="flex items-center gap-1.5 pr-7">
        <SportIcon kind={item.kind} color={item.color} className="size-[26px] rounded-[7px]" />
        <span className={PILL} style={{ background: kolor.bg, color: kolor.ink }}>
          <i aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          {sport}
        </span>
        {record && <span className={cn(PILL, "bg-[#fdf4d7] text-[#7a5a06]")}>rekord</span>}
      </div>
      <h3 className="m-0 mt-2 mb-0.5 text-base leading-[22px] font-semibold">{item.title}</h3>
      <span className="text-[13px] text-[#52525b] tabular-nums">{kiedy}</span>
      <div className="mt-2">
        <span className={cn(PILL, STAN[stan].c)}>
          <i aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          {stan === "in_progress" ? `Trwa, ${runningInfo(item, nowMin).until}` : STAN[stan].t}
        </span>
      </div>
      <dl className="m-0 mt-3 grid grid-cols-2 gap-2 rounded-[10px] bg-[#fafafa] p-2.5">
        {fakty.map(([k, v]) => (
          <div key={k}>
            <dt className="text-[11px] text-[#71717a]">{k}</dt>
            <dd className="m-0 mt-px text-[13px] font-medium tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {item.difficulty !== null && (
        <div className="mt-2.5 flex items-center gap-2">
          <span className="text-xs text-[#52525b]">Wysiłek</span>
          <span aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#f0f0f2]">
            <i className="block h-full rounded-full" style={{ width: `${item.difficulty * 10}%`, background: kolorWysilku(item.difficulty) } as CSSProperties} />
          </span>
          <span className="text-xs tabular-nums">{`${item.difficulty}/10`}</span>
        </div>
      )}
      {item.note?.trim() && <p className="m-0 mt-2.5 border-l-2 border-[#e4e4e7] px-2.5 py-2 text-[13px] text-[#3f3f46]">{item.note}</p>}

      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#f0f0f2] pt-3">
        {stan === "done" && (
          <>
            {item.kind === "gym" && item.sessionId ? (
              <Button asChild variant="outline" className={BTN_S}>
                <Link href={`/sport/trening/${item.sessionId}`}>Podsumowanie</Link>
              </Button>
            ) : (
              <Button variant="outline" className={BTN_S} onClick={zamknijI(onEdit)}>
                Edytuj
              </Button>
            )}
            <Button variant="ghost" className={`${BTN} text-[#b42318] hover:bg-[#f4f4f5] hover:text-[#b42318]`} onClick={zamknijI(onDelete)}>
              Usuń
            </Button>
          </>
        )}
        {stan === "planned" && (
          <>
            {item.kind !== "gym" ? (
              <Button className={BTN_P} onClick={zamknijI(onResult)}>
                Zapisz wynik
              </Button>
            ) : item.sessionId ? (
              <Button asChild className={BTN_P}>
                <Link href={`/sport/trening/${item.sessionId}`}>Zacznij trening</Link>
              </Button>
            ) : (
              <Button className={BTN_P} onClick={() => onStartGym({ date: item.date, start, templateId: item.templateId ?? undefined })}>
                Zacznij trening
              </Button>
            )}
            <Button variant="outline" className={BTN_S} onClick={zamknijI(onReschedule)}>
              Zmień termin
            </Button>
            <Button variant="ghost" className={`${BTN} hover:bg-[#f4f4f5]`} onClick={zamknijI(onSkip)}>
              Pomiń
            </Button>
          </>
        )}
        {stan === "in_progress" && (
          <>
            <Button className={BTN_P} onClick={zamknijI(onResult)}>
              Oznacz jako zrobiony
            </Button>
            <Button variant="outline" className={BTN_S} onClick={zamknijI(onResult)}>
              Zapisz wynik
            </Button>
          </>
        )}
        {/* Tylko jawnie pominięty (skipped_at); plan z minionego dnia nie ma czego przywracać */}
        {stan === "skipped" && item.skippedAt && (
          <Button variant="outline" className={BTN_S} onClick={zamknijI(onRestore)}>
            Przywróć do planu
          </Button>
        )}
      </div>
    </div>
  );
}
