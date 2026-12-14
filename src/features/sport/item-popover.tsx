"use client";

// Dymek treningu w kalendarzu Sportu (CMSport .popv): sport, tytuł, termin, stan, fakty, wysiłek, notatka
// i akcje zależne od stanu. Otwiera go przycisk treningu w kalendarzu (Popover jest w month-calendar).
import type { ReactNode } from "react";
import Link from "next/link";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PopoverContent } from "@/components/ui/popover";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { sessionBurn } from "./kcal";
import {
  estimateMinutes,
  FEELINGS,
  formatDuration,
  formatKm,
  formatPace,
  SKIP_REASONS,
  sportStatus,
  type SportClock,
  type SportItem,
  type SportStatus,
} from "./model";
import type { Dane } from "./overview-model";
import { SportIcon, sportColor } from "./sport-icon";
import { gymResult } from "./sport-table-model";

// Akcje treningu z historii (tabela i dymek); zapisy robi ekran
export type HistoryActions = {
  onOpen: (item: SportItem) => void;
  onDelete: (items: SportItem[]) => void;
  onResult: (item: SportItem, mode: "save" | "done") => void;
  onReschedule: (item: SportItem) => void;
  onSkip: (item: SportItem) => void;
  onMissed: (item: SportItem) => void;
  onMove: (item: SportItem) => void;
  onRestore: (item: SportItem) => void;
};

// .pill z makiety: 4 px, kwadratowa kropka
export const PLAKIETKA =
  "inline-flex h-6 flex-none items-center gap-1.5 rounded-[4px] px-[9px] text-xs font-medium whitespace-nowrap before:size-1.5 before:rounded-[2px] before:bg-current";
export const REKORD = "bg-[#fdf4d7] text-[#7a5a06] before:hidden";
const STAN_PLAKIETKI: Record<SportStatus, { t: string; c: string }> = {
  done: { t: "Zrobiony", c: "bg-[#ecf5ee] text-[#2f5239]" },
  live: { t: "Trwa", c: "bg-[#ecf5ee] text-[#2f5239]" },
  toConfirm: { t: "Do potwierdzenia", c: "bg-[#fdf4d7] text-[#7a5a06]" },
  planned: { t: "Zaplanowany", c: "bg-[#f4f4f5] text-[#52525b]" },
  missed: { t: "Niezrobiony", c: "bg-[#fdecec] text-[#b42318]" },
};

const godzina = (min: number, zegar: "24" | "12") => formatClockTime(Math.floor((min % 1440) / 60), min % 60, zegar);

export function StatusPill({ item, status, zegar, className, children }: { item: SportItem; status: SportStatus; zegar: "24" | "12"; className?: string; children?: ReactNode }) {
  return (
    <span className={cn(PLAKIETKA, STAN_PLAKIETKI[status].c, className)}>
      {STAN_PLAKIETKI[status].t}
      {status === "live" && `, do ${godzina(item.startMin + item.durationMin, zegar)}`}
      {children}
    </span>
  );
}

// Pasek wysiłku: od 8 pomarańczowy, od 6 bursztynowy, niżej zielony
export function EffortBar({ value, className }: { value: number | null; className?: string }) {
  return (
    <span aria-hidden="true" className={cn("block h-1.5 w-14 overflow-hidden rounded-full bg-[#f0f0f2]", className)}>
      {value !== null && (
        <i className="block h-full rounded-full" style={{ width: `${value * 10}%`, background: value >= 8 ? "#c2410c" : value >= 6 ? "#e2a23b" : "#6b9a78" }} />
      )}
    </span>
  );
}

export function ItemPopover({
  item,
  dane,
  clock,
  record,
  busy,
  side = "right",
  align = "start",
  onClose,
  ...akcje
}: HistoryActions & {
  item: SportItem;
  dane: Dane;
  clock: SportClock;
  record: boolean;
  // Zapis w toku: przyciski zmian zablokowane
  busy: boolean;
  side?: "left" | "right";
  align?: "start" | "end";
  onClose: () => void;
}) {
  const { clock: zegar } = dane.profile;
  const status = sportStatus(item, clock);
  const zrobiony = status === "done";
  const { bg, ink } = sportColor(item.kind, item.color);
  // „wtorek, 17 listopada”
  const dzien = new Intl.DateTimeFormat("pl-PL", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${item.date}T00:00:00Z`));
  const notatka = [item.feeling && FEELINGS[item.feeling], item.note?.trim()].filter(Boolean).join(" · ");

  // Zrobiony bez końca i bez czasu ma tylko domyślną długość bloku, więc nie ma czasu do pokazania
  const czas = zrobiony && (item.durationS !== null || item.endLocal !== null) ? formatDuration(item.durationS ?? item.durationMin * 60) : "—";
  const szablon = dane.templates.find((t) => t.id === item.templateId);
  // Wystąpienie szablonu trzyma w kalendarzu stałe 90 min: plan liczymy z czasu ćwiczeń. Własne sporty mają średnie MET, jak nieznane.
  const spalone = sessionBurn(
    item.sessionId === null && szablon ? { ...item, durationMin: estimateMinutes(szablon.items) } : item,
    clock,
    dane.profile.weightKg,
    [],
  );
  const kcal =
    !zrobiony && (status !== "planned" || (item.kind === "run" && item.distanceKm === null))
      ? "—"
      : spalone.missing
        ? spalone.missing === "time"
          ? "uzupełnij czas"
          : "uzupełnij wagę"
        : `${zrobiony ? "" : "plan "}≈ ${spalone.kcal}`;
  let fakty: [string, string][];
  if (item.kind === "run") {
    // Tempo planu z długości bloku, a bez końca bloku nieznane
    const sekundy = zrobiony ? item.durationS : item.endLocal !== null ? item.durationMin * 60 : null;
    fakty = [
      ["Dystans", item.distanceKm === null ? "—" : `${zrobiony ? "" : "plan "}${formatKm(item.distanceKm)} km`],
      ["Tempo", item.distanceKm && sekundy ? `${formatPace(sekundy / item.distanceKm)} /km` : "—"],
      ["Czas", czas],
      ["Kcal", kcal],
    ];
  } else if (item.kind === "gym") {
    const { sets, volume } = gymResult(item, dane);
    fakty = [
      ["Serie", sets ?? "—"],
      ["Objętość", volume ?? "—"],
      ["Czas", czas],
      ["Kcal", kcal],
    ];
  } else {
    fakty = [
      ["Czas", czas],
      ["Kcal", kcal],
      ["Dystans", item.distanceKm === null ? "—" : `${zrobiony ? "" : "plan "}${formatKm(item.distanceKm)} km`],
      ["Sport", item.title],
    ];
  }

  // Przyciski wg stanu; pierwszy jest główny, poza zrobionym i niezrobionym
  const przyciski: { napis: string; akcja: () => void; wyglad?: "default" | "outline" | "ghost" }[] = [];
  if (zrobiony) {
    if (item.kind !== "gym") przyciski.push({ napis: "Edytuj", akcja: () => akcje.onOpen(item) });
    przyciski.push({ napis: "Usuń", akcja: () => akcje.onDelete([item]), wyglad: "ghost" });
  } else if (status === "planned") {
    przyciski.push(
      { napis: item.kind === "gym" ? "Zacznij trening" : "Zapisz wynik", akcja: () => akcje.onResult(item, "save"), wyglad: "default" },
      { napis: "Zmień termin", akcja: () => akcje.onReschedule(item) },
      { napis: "Pomiń", akcja: () => akcje.onSkip(item), wyglad: "ghost" },
    );
  } else if (status === "missed") {
    przyciski.push(
      // Tylko trening z przyciskiem „Pomiń” ma dokąd wrócić, i tylko gdy jego dzień jeszcze nie minął
      item.skippedAt && item.date >= clock.today
        ? { napis: "Przywróć do planu", akcja: () => akcje.onRestore(item) }
        : { napis: "Przenieś na inny dzień", akcja: () => akcje.onMove(item) },
      { napis: "Zapisz wynik", akcja: () => akcje.onResult(item, "save") },
    );
  } else {
    przyciski.push(
      { napis: "Oznacz jako zrobiony", akcja: () => akcje.onResult(item, "done"), wyglad: "default" },
      { napis: "Zapisz wynik", akcja: () => akcje.onResult(item, "save") },
      { napis: "Niezrobione", akcja: () => akcje.onMissed(item), wyglad: "ghost" },
    );
  }

  return (
    <PopoverContent
      aria-label={item.title}
      side={side}
      align={align}
      collisionPadding={12}
      onCloseAutoFocus={(e) => {
        // Otwarty jest już dymek innego treningu: oddanie fokusu zamknęłoby go od razu
        if (document.querySelector("[data-slot=popover-content]")) e.preventDefault();
      }}
      className="flex max-h-(--radix-popover-content-available-height) w-[300px] flex-col items-start overflow-y-auto border-black/[.07] p-3.5"
    >
      <div className="flex flex-wrap items-center gap-1.5 pr-7">
        <SportIcon kind={item.kind} color={item.color} className="size-[26px]" />
        <span className={PLAKIETKA} style={{ background: bg, color: ink }}>
          {item.kind === "run" ? "Bieg" : item.kind === "gym" ? "Siłownia" : item.title}
        </span>
        {record && <span className={cn(PLAKIETKA, REKORD)}>rekord</span>}
      </div>
      <h3 className="m-0 mt-2 mb-0.5 text-base leading-[22px] font-medium wrap-anywhere">{item.title}</h3>
      <span className="font-mono text-[12.5px] leading-[18px] text-[#52525b] tabular-nums">
        {`${dzien} · `}
        <span className="whitespace-nowrap">{`${godzina(item.startMin, zegar)}–${godzina(item.startMin + item.durationMin, zegar)}`}</span>
      </span>
      <StatusPill item={item} status={status} zegar={zegar} className="mt-2">
        {item.skipReason && ` · ${SKIP_REASONS[item.skipReason].toLowerCase()}`}
      </StatusPill>
      <dl className="m-0 mt-3 grid w-full grid-cols-2 gap-2 rounded-[10px] bg-[#fafafa] p-2.5">
        {fakty.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-[11px] leading-4 text-[#71717a]">{k}</dt>
            <dd className="m-0 mt-px truncate font-mono text-[12.5px] leading-5 font-medium tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {item.difficulty !== null && (
        <div className="mt-2.5 flex w-full items-center gap-2 text-xs">
          <span className="text-[#52525b]">Wysiłek</span>
          <EffortBar value={item.difficulty} className="flex-1" />
          <span className="font-mono tabular-nums">{`${item.difficulty}/10`}</span>
        </div>
      )}
      {notatka && <p className="m-0 mt-2.5 w-full border-l-2 border-[#e4e4e7] px-2.5 py-2 text-[13px] leading-[18px] wrap-anywhere text-[#3f3f46]">{notatka}</p>}
      <div className="mt-3 flex w-full flex-wrap gap-1.5 border-t border-[#f0f0f2] pt-3">
        {zrobiony && item.kind === "gym" && (
          <Button asChild size="sm" variant="outline" className="border-black/10 text-[13.5px]">
            <Link href={`/sport/trening/${item.sessionId}`}>Podsumowanie</Link>
          </Button>
        )}
        {przyciski.map(({ napis, akcja, wyglad = "outline" }) => (
          <Button
            key={napis}
            size="sm"
            variant={wyglad}
            className={cn("border-black/10 text-[13.5px]", napis === "Usuń" && "text-[#b42318] hover:text-[#b42318]")}
            disabled={busy}
            onClick={() => {
              onClose();
              akcja();
            }}
          >
            {napis}
          </Button>
        ))}
      </div>
      {/* Na końcu, żeby fokus po otwarciu dostała pierwsza akcja */}
      <Button variant="ghost" size="icon-xs" aria-label="Zamknij" className="absolute top-2.5 right-2.5 size-[26px] text-[#52525b]" onClick={onClose}>
        <X aria-hidden="true" className="size-3.5" />
      </Button>
    </PopoverContent>
  );
}
