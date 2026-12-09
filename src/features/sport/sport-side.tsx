"use client";

// Prawa kolumna Sportu (CMSport <aside class="col">): „Teraz” (trwający trening), „Dziś zrobione” albo
// „Następny trening”; „Nadchodzące” w tym tygodniu (ReUI Timeline, Zmień termin / Pomiń); „Rekordy” (shadcn Item).
import { useId } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { CalendarDays, Check, CircleX, Trophy } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Progress } from "@/components/ui/progress";
import { Timeline, TimelineContent, TimelineDate, TimelineItem, TimelineTitle } from "@/components/ui/timeline";
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { wejscie } from "@/features/today/wejscie";
import { cn } from "@/lib/utils";
import { formatDuration, formatKm, formatPace, type SportItem } from "./model";
import { czas, weekStartOf, type Dane, type Rekord } from "./overview-model";
import { SportIcon, sportColor } from "./sport-icon";
import { runningInfo, upcoming } from "./sport-table-model";

const RuchomaKarta = motion.create(Card);
const KARTA = "gap-0 rounded-[14px] border-[#ececef] bg-white py-0 shadow-[0_1px_2px_rgba(16,24,40,.04)]";
const NAGLOWEK = "flex items-center justify-between gap-2 px-[18px] pt-4";
const H2 = "m-0 inline-flex items-center gap-2 text-[15px] leading-5 font-semibold";
const PLAKIETKA = "h-6 gap-1.5 rounded-full border-0 px-[9px] text-xs font-medium tabular-nums";
const KROPKA = <i aria-hidden="true" className="size-1.5 rounded-full bg-current" />;
const BTN = "h-8 flex-1 rounded-[8px] text-[13px] shadow-none";
const SPORT_REKORDU = { run: "bieg", gym: "siłownia" } as const;

export function SportSide({
  items,
  dane,
  today,
  nowMin,
  running,
  own,
  monthName,
  records,
  onResult,
  onReschedule,
  onSkip,
  onOpenRecord,
}: {
  items: SportItem[];
  dane: Dane;
  today: IsoDate;
  nowMin: number;
  // Trwający trening z karty celu (null: nic nie trwa)
  running: SportItem | null;
  // „Twój sport”: zamiast „Teraz” zawsze „Następny trening”
  own: boolean;
  monthName: string;
  records: Rekord[];
  // „Zapisz wynik” i „Oznacz jako zrobiony” trwającego treningu
  onResult: (i: SportItem) => void;
  onReschedule: (i: SportItem) => void;
  onSkip: (i: SportItem) => void;
  onOpenRecord: (r: Rekord) => void;
}) {
  const id = useId();
  const teraz = own ? null : running;
  const zrobioneDzis = items.filter((i) => !i.planned && i.date === today).sort((a, b) => a.startMin - b.startMin).at(-1) ?? null;
  const plan = upcoming(items, dane, today, nowMin);
  const koniecTygodnia = addDays(weekStartOf(today, dane.profile.weekStart), 6);
  const tydzien = plan.filter((u) => u.item.date <= koniecTygodnia);
  const nastepny = !teraz && !zrobioneDzis ? (plan[0] ?? null) : null;

  const info = teraz ? runningInfo(teraz, nowMin) : null;
  const planTeraz =
    teraz && info
      ? teraz.kind === "run" && teraz.distanceKm
        ? `${info.range} · plan ${String(teraz.distanceKm).replace(".", ",")} km w tempie ${formatPace((teraz.durationMin * 60) / teraz.distanceKm)}`
        : info.range
      : "";
  // „10,0 km · 5:30 /km · 55:00 · trudność 7/10”; bez dystansu sam czas
  const wynikDzis = zrobioneDzis
    ? [
        ...(zrobioneDzis.kind === "run" && zrobioneDzis.distanceKm && zrobioneDzis.durationS
          ? [`${formatKm(zrobioneDzis.distanceKm)} km`, `${formatPace(zrobioneDzis.durationS / zrobioneDzis.distanceKm)} /km`, formatDuration(zrobioneDzis.durationS)]
          : [czas(zrobioneDzis.durationS ?? zrobioneDzis.durationMin * 60)]),
        ...(zrobioneDzis.difficulty !== null ? [`trudność ${zrobioneDzis.difficulty}/10`] : []),
      ].join(" · ")
    : "";

  return (
    <aside aria-label="Plan i rekordy" className="flex min-w-0 flex-col gap-5">
      {teraz && info && (
        <RuchomaKarta
          role="region"
          aria-labelledby={`${id}-teraz`}
          className={`${KARTA} bg-[linear-gradient(180deg,#f6faf7,#fff_60%)]`}
          {...wejscie(0.1)}
        >
          <div className={NAGLOWEK}>
            <h2 id={`${id}-teraz`} className={H2}>
              <span
                aria-hidden="true"
                className="relative size-2 flex-none rounded-full bg-[#3f7350] after:absolute after:-inset-1 after:rounded-full after:border-2 after:border-[#3f7350] after:opacity-35 motion-safe:after:animate-[rh-pulse_1.8s_cubic-bezier(.16,1,.3,1)_infinite]"
              />
              Teraz
            </h2>
            <Badge className={`${PLAKIETKA} bg-[#ecf5ee] text-[#2f5239]`}>
              {KROPKA}
              {`trwa · ${info.until}`}
            </Badge>
          </div>
          <div className="flex items-center gap-3 px-[18px] pt-3.5 pb-3">
            <SportIcon kind={teraz.kind} color={teraz.color} size={20} className="size-[42px] rounded-[11px]" />
            <div className="min-w-0">
              <b className="block text-base leading-[22px] font-semibold">{teraz.title}</b>
              <span className="block text-xs text-muted-foreground tabular-nums">{planTeraz}</span>
            </div>
          </div>
          <Progress
            value={info.percent}
            aria-label={`Minęło ${info.elapsedMin} z ${teraz.durationMin} minut`}
            className="mx-[18px] h-1.5 w-auto bg-[#e7efe9] [&>*]:bg-[#3f7350]"
          />
          <div className="flex justify-between px-[18px] pt-1.5 text-xs text-muted-foreground tabular-nums">
            <span>{info.elapsedLabel}</span>
            <span>{info.remainingLabel}</span>
          </div>
          {/* Do zadania 6 oba przyciski otwierają obecne okno wyniku (bieg: RunDialog, siłownia: dziennik) */}
          <div className="flex gap-2 px-[18px] pt-3.5 pb-4">
            <Button className={BTN} onClick={() => onResult(teraz)}>
              Zapisz wynik
            </Button>
            <Button variant="outline" className={`${BTN} bg-white`} onClick={() => onResult(teraz)}>
              Oznacz jako zrobiony
            </Button>
          </div>
        </RuchomaKarta>
      )}

      {!teraz && zrobioneDzis && (
        <RuchomaKarta role="region" aria-labelledby={`${id}-dzis`} className={`${KARTA} bg-[linear-gradient(180deg,#f6faf7,#fff_60%)] pb-3.5`} {...wejscie(0.1)}>
          <div className={NAGLOWEK}>
            <h2 id={`${id}-dzis`} className={H2}>
              Dziś zrobione
            </h2>
            <Badge className={`${PLAKIETKA} bg-[#ecf5ee] text-[#2f5239]`}>
              {KROPKA}
              zapisano
            </Badge>
          </div>
          <div className="flex items-center gap-3 px-[18px] pt-3.5 pb-3">
            <span
              aria-hidden="true"
              className="grid size-[42px] flex-none place-items-center rounded-[11px]"
              style={{ background: sportColor(zrobioneDzis.kind, zrobioneDzis.color).bg, color: sportColor(zrobioneDzis.kind, zrobioneDzis.color).ink }}
            >
              <Check size={20} />
            </span>
            <div className="min-w-0">
              <b className="block text-base leading-[22px] font-semibold">{zrobioneDzis.title}</b>
              <span className="block text-xs text-muted-foreground tabular-nums">{wynikDzis}</span>
            </div>
          </div>
        </RuchomaKarta>
      )}

      {nastepny && (
        <RuchomaKarta role="region" aria-labelledby={`${id}-nast`} className={`${KARTA} bg-[linear-gradient(180deg,#f6faf7,#fff_60%)]`} {...wejscie(0.1)}>
          <div className={NAGLOWEK}>
            <h2 id={`${id}-nast`} className={H2}>
              Następny trening
            </h2>
            <Badge className={`${PLAKIETKA} bg-[#f4f4f5] text-[#52525b]`}>
              {KROPKA}
              {nastepny.dateLabel}
            </Badge>
          </div>
          <div className="flex items-center gap-3 px-[18px] pt-3.5 pb-3">
            <SportIcon kind={nastepny.item.kind} color={nastepny.item.color} size={20} className="size-[42px] rounded-[11px]" />
            <div className="min-w-0">
              <b className="block text-base leading-[22px] font-semibold">{nastepny.title}</b>
              <span className="block truncate text-xs text-muted-foreground tabular-nums">{nastepny.meta}</span>
            </div>
          </div>
          <div className="flex gap-2 px-[18px] pt-1 pb-4">
            <Button variant="outline" className={`${BTN} bg-white`} onClick={() => onReschedule(nastepny.item)}>
              Zmień termin
            </Button>
            <Button variant="ghost" className={BTN} onClick={() => onSkip(nastepny.item)}>
              Pomiń
            </Button>
          </div>
        </RuchomaKarta>
      )}

      <RuchomaKarta role="region" aria-labelledby={`${id}-nad`} className={KARTA} {...wejscie(0.14)}>
        <div className={NAGLOWEK}>
          <h2 id={`${id}-nad`} className={H2}>
            Nadchodzące
            <span aria-hidden="true" className="inline-grid h-5 min-w-5 place-items-center rounded-[6px] bg-[#f4f4f5] px-1.5 text-xs font-medium text-[#52525b] tabular-nums">
              {tydzien.length}
            </span>
          </h2>
          <Link href={`/kalendarz?widok=tydzien&data=${today}`} className="text-xs text-foreground underline underline-offset-2">
            Plan tygodnia
          </Link>
        </div>
        {tydzien.length === 0 ? (
          <p className="m-0 px-[18px] pt-2.5 pb-4 text-xs text-muted-foreground">Nic więcej w tym tygodniu. Zaplanuj trening z menu „Dodaj trening”.</p>
        ) : (
          <Timeline role="list" aria-label="Nadchodzące treningi" className="px-2.5 pt-2.5 pb-3">
            {tydzien.map((u, k) => (
              <TimelineItem
                key={u.key}
                step={k + 1}
                role="listitem"
                className={cn(
                  "grid grid-cols-[40px_30px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-[10px] p-2 hover:bg-[#fafafa] group-data-[orientation=vertical]/timeline:ms-0 group-data-[orientation=vertical]/timeline:not-last:pb-2",
                  u.first && "bg-[#fdf8e4] hover:bg-[#fdf8e4]",
                )}
              >
                <TimelineDate dateTime={u.item.date} className="mb-0 flex flex-col items-center text-[11px] leading-[13px] font-normal text-[#71717a] tabular-nums">
                  <b className="text-[17px] leading-5 font-semibold text-foreground">{u.dayNum}</b>
                  {u.weekday}
                </TimelineDate>
                <SportIcon kind={u.item.kind} color={u.item.color} />
                <div className="flex min-w-0 flex-col">
                  <TimelineTitle className="truncate font-medium text-foreground">{u.title}</TimelineTitle>
                  <TimelineContent className="truncate text-xs tabular-nums">{u.meta}</TimelineContent>
                </div>
                <div className="flex gap-0.5 opacity-55 transition-opacity group-focus-within/timeline-item:opacity-100 group-hover/timeline-item:opacity-100">
                  <Button variant="ghost" size="icon" className="size-[30px] rounded-[8px]" aria-label={`Zmień termin: ${u.title}`} title="Zmień termin" onClick={() => onReschedule(u.item)}>
                    <CalendarDays size={14} aria-hidden="true" />
                  </Button>
                  <Button variant="ghost" size="icon" className="size-[30px] rounded-[8px]" aria-label={`Pomiń: ${u.title}`} title="Pomiń" onClick={() => onSkip(u.item)}>
                    <CircleX size={14} aria-hidden="true" />
                  </Button>
                </div>
              </TimelineItem>
            ))}
          </Timeline>
        )}
      </RuchomaKarta>

      <RuchomaKarta role="region" aria-labelledby={`${id}-rek`} className={KARTA} {...wejscie(0.18)}>
        <div className={NAGLOWEK}>
          <h2 id={`${id}-rek`} className={H2}>
            Rekordy
          </h2>
          <span className="text-xs text-muted-foreground">{monthName}</span>
        </div>
        {records.length === 0 ? (
          <p className="m-0 px-[18px] pt-2.5 pb-4 text-xs text-muted-foreground">Jeszcze bez rekordów w tym miesiącu.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-3 px-[18px] pt-2.5 pb-4">
            {records.map((r) => {
              const wpis = items.find((i) => i.key === r.itemKey);
              // „12,0 km · najdłuższy bieg” / „Długi bieg · bieg”; inny sport: „Rower · 12.11” jak w makiecie
              const wartosc = `${r.value} · ${r.label.charAt(0).toLowerCase()}${r.label.slice(1)}`;
              const data = `${r.date.slice(8, 10)}.${r.date.slice(5, 7)}`;
              const podpis = wpis
                ? wpis.kind === "other"
                  ? `${wpis.title} · ${data}`
                  : `${wpis.title} · ${SPORT_REKORDU[wpis.kind]}`
                : r.kind === "other"
                  ? "inny sport"
                  : SPORT_REKORDU[r.kind];
              return (
                <Item key={r.key} asChild size="sm" className="grid grid-cols-[30px_minmax(0,1fr)_auto] gap-2.5 rounded-none p-0">
                  <li>
                    <ItemMedia className="size-[30px] rounded-[8px] bg-[#fdf6dc] text-[#8a6408] group-has-[[data-slot=item-description]]/item:translate-y-0 group-has-[[data-slot=item-description]]/item:self-center">
                      <Trophy size={15} aria-hidden="true" />
                    </ItemMedia>
                    <ItemContent className="min-w-0 gap-0">
                      <ItemTitle className="w-full min-w-0">
                        {r.kind === "gym" ? (
                          <Link href={`/sport/cwiczenia/${r.key}`} className="truncate font-medium text-foreground no-underline hover:underline">
                            {wartosc}
                          </Link>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onOpenRecord(r)}
                            className="cursor-pointer truncate border-0 bg-transparent p-0 text-left font-medium text-foreground hover:underline focus-visible:shadow-focus focus-visible:outline-none"
                          >
                            {wartosc}
                          </button>
                        )}
                      </ItemTitle>
                      <ItemDescription className="truncate text-xs leading-4">{podpis}</ItemDescription>
                    </ItemContent>
                    <ItemActions className="text-xs text-muted-foreground tabular-nums">{data}</ItemActions>
                  </li>
                </Item>
              );
            })}
          </ul>
        )}
      </RuchomaKarta>
    </aside>
  );
}

