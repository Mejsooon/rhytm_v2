"use client";

// Prawa kolumna kursów (CMLearnCourses, aside): 04 tydzień nauki z celem, 05 terminy, 06 certyfikaty, 07 czytane książki.
import { useState } from "react";
import Link from "next/link";
import { Award, Plus } from "lucide-react";

import { formatDatePl, MIESIACE } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { DNI_SKROT } from "@/features/calendar/pl";
import { weekdayOf } from "@/features/calendar/view-range";
import { plPlural } from "@/features/sport/model";
import { Wynik } from "@/features/sport/sport-readouts";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { BEZ_AUTORA, bookPct, deadlines, hm, hmLong, weekLabel, type Course, type LearnData } from "./model";

const PANEL = "rounded-[12px] border border-black/[.07] bg-white shadow-xs animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const NAGLOWEK = "flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5";
const PUSTO = "m-0 px-6 py-4 text-[13px] leading-5 text-muted-foreground";
const STOPKA = "m-0 flex items-center justify-between gap-3 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 whitespace-nowrap text-muted-foreground";
export const LINK =
  "cursor-pointer rounded-sm border-0 bg-transparent p-0 font-sans text-[13px] font-medium text-[#2f5239] no-underline underline-offset-3 outline-none hover:underline focus-visible:shadow-focus";
const KROK = "grid size-[30px] cursor-pointer place-items-center border-0 bg-white p-0 text-[15px] text-[#3f3f46] outline-none hover:bg-black/[.04] focus-visible:shadow-focus-inset disabled:cursor-default disabled:text-muted-foreground";
const KWADRAT = "flex h-10 w-10 flex-none flex-col items-center justify-center gap-0.5 rounded-[3px] border font-mono leading-none";
const PELNY_SLUPEK = 150;

const zaIle = (dni: number) => (dni < 0 ? "po terminie" : dni === 0 ? "dziś" : dni === 1 ? "jutro" : `za ${plPlural(dni, "dzień", "dni", "dni")}`);

export function CoursesSide({
  data,
  onGoal,
  onOpen,
  onAddTerm,
}: {
  data: LearnData;
  onGoal: (hours: number) => void;
  onOpen: (c: Course) => void;
  onAddTerm: () => void;
}) {
  const kursy = data.week.reduce((a, d) => a + d.courses, 0);
  const czytanie = data.week.reduce((a, d) => a + d.reading, 0);
  const razem = kursy + czytanie;
  const cel = data.goalHours * 60;
  const bezNawyku = data.readingHabits.length === 0 && czytanie === 0;
  const skala = Math.max(PELNY_SLUPEK, ...data.week.map((d) => d.courses + d.reading));

  const [wszystkie, setWszystkie] = useState(false);
  const terminy = deadlines(data.courses, data.today);
  const ukonczone = data.courses.filter((c) => c.status === "fin").sort((a, b) => (b.finishedOn ?? "").localeCompare(a.finishedOn ?? ""));
  const czytane = data.books.filter((b) => b.status === "now");

  return (
    <aside className="flex min-w-0 flex-col gap-4">
      <section aria-labelledby="wk-t" className={cn(PANEL, "[animation-delay:100ms]")}>
        <div className={NAGLOWEK}>
          <span id="wk-t" className="kk whitespace-nowrap">
            {":: 04 · "}
            <b>Nauka w tym tygodniu</b>
          </span>
          <span
            className={cn(
              "inline-flex h-6 items-center rounded-md px-[9px] text-xs font-medium tabular-nums transition-colors duration-300",
              razem >= cel ? "bg-[#ecf5ee] text-[#2f5239]" : "bg-[#f4f4f5] text-[#52525b]",
            )}
          >
            {`${Math.round((razem / cel) * 100)}%`}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 px-6 pt-4">
          <Wynik v={hm(razem)} u={`/ ${data.goalHours} h`} czas />
          <span role="group" aria-label="Cel tygodnia" className="inline-flex items-center overflow-hidden rounded-md border border-black/10 bg-white shadow-xs">
            <button type="button" aria-label="Zmniejsz cel" disabled={data.goalHours <= 1} onClick={() => onGoal(data.goalHours - 1)} className={KROK}>
              −
            </button>
            <span aria-live="polite" className="grid h-[30px] min-w-12 place-items-center border-x border-black/10 font-mono text-xs tabular-nums">
              {`${data.goalHours} h`}
            </span>
            <button type="button" aria-label="Zwiększ cel" disabled={data.goalHours >= 40} onClick={() => onGoal(data.goalHours + 1)} className={KROK}>
              +
            </button>
          </span>
        </div>

        <div
          role="img"
          aria-label={`Nauka w 7 dniach do dziś: ${hm(razem)} z ${data.goalHours} h, kursy ${hm(kursy)}, czytanie ${hm(czytanie)}`}
          className="relative mx-6 mt-4 grid h-[132px] grid-cols-7 gap-2"
        >
          {/* Norma na dzień; pod słupkami 18 px na dni tygodnia */}
          <span
            className="pointer-events-none absolute inset-x-0 z-1 border-t border-dashed border-[#71717a] transition-[bottom] duration-500 ease-[cubic-bezier(.16,1,.3,1)]"
            style={{ bottom: `calc(18px + (100% - 18px) * ${Math.min(1, cel / 7 / skala).toFixed(4)})` }}
          />
          {data.week.map((d, i) => {
            const dzis = d.date === data.today;
            return (
              <div key={d.date} className="flex h-full min-w-0 flex-col items-center gap-1.5">
                <span
                  className={cn(
                    "flex w-full flex-1 flex-col-reverse gap-0.5 overflow-hidden rounded-[4px] bg-black/[.035]",
                    dzis && "shadow-[inset_0_0_0_1px_rgba(63,115,80,.45)]",
                  )}
                >
                  {[
                    { min: d.courses, kolor: "#3f7350" },
                    { min: d.reading, kolor: "#a9c7b2" },
                  ].map(
                    ({ min, kolor }, j) =>
                      min > 0 && (
                        <i
                          key={kolor}
                          className="block w-full flex-none origin-bottom animate-[rh-grow_.7s_cubic-bezier(.16,1,.3,1)_both] rounded-[3px] transition-[height] duration-500 ease-[cubic-bezier(.16,1,.3,1)]"
                          style={{ height: `${((min / skala) * 100).toFixed(1)}%`, background: kolor, animationDelay: `${200 + i * 50 + j * 80}ms` }}
                        />
                      ),
                  )}
                </span>
                <em className={cn("h-3 font-mono text-[11px] leading-3 tracking-[.06em] uppercase not-italic", dzis ? "font-medium text-[#18181b]" : "text-muted-foreground")}>
                  {dzis ? "dziś" : DNI_SKROT[weekdayOf(d.date)]}
                </em>
              </div>
            );
          })}
        </div>
        <div className="flex gap-3.5 px-6 pt-3.5 pb-4 font-mono text-[11px] leading-5 tracking-[.06em] whitespace-nowrap text-muted-foreground uppercase [&_b]:font-medium [&_b]:text-[#18181b]">
          <span className="inline-flex items-center gap-1.5">
            <i aria-hidden="true" className="size-2 rounded-[2px] bg-[#3f7350]" />
            Kursy <b>{hm(kursy)}</b>
          </span>
          {!bezNawyku && (
            <span className="inline-flex items-center gap-1.5">
              <i aria-hidden="true" className="size-2 rounded-[2px] bg-[#a9c7b2]" />
              Czytanie <b>{hm(czytanie)}</b>
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <i aria-hidden="true" className="w-3 border-t border-dashed border-[#71717a]" />
            norma
          </span>
        </div>
        {bezNawyku && (
          <div className={STOPKA}>
            <span>Czytanie: brak nawyku</span>
            <Link href="/nawyki?nowy=czytanie" className={LINK}>
              Dodaj nawyk
            </Link>
          </div>
        )}
        <p className={STOPKA}>{`${razem >= cel ? `ponad cel ${hm(razem - cel)}` : `zostało ${hm(cel - razem)}`} · ${weekLabel(data.week)} · z Książkami`}</p>
      </section>

      <section aria-labelledby="tm-t" className={cn(PANEL, "[animation-delay:140ms]")}>
        <div className={NAGLOWEK}>
          <span id="tm-t" className="kk whitespace-nowrap">
            {":: 05 · "}
            <b>Terminy</b>
          </span>
          <span className="flex items-center gap-3">
            <span className="kk">{terminy.length}</span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Dodaj termin"
              title="Dodaj termin"
              // Termin należy do nieukończonego kursu
              disabled={data.courses.every((c) => c.status === "fin")}
              onClick={onAddTerm}
              className="-my-1.5 -mr-2 size-7 rounded-md text-[#18181b] hover:bg-[#f4f4f5]"
            >
              <Plus aria-hidden="true" className="size-3.5" />
            </Button>
          </span>
        </div>
        {terminy.length === 0 ? (
          <p className={PUSTO}>Brak terminów.</p>
        ) : (
          <ol className="m-0 flex list-none flex-col gap-1 px-6 pt-2 pb-3">
            {(wszystkie ? terminy : terminy.slice(0, 4)).map(({ course: c, term, date, startMin, days }) => {
              const blisko = days >= 0 && days <= 7;
              const nazwa = term?.name ?? c.title;
              const opis = term
                ? `${c.title}${startMin !== null ? ` · ${formatClockTime(Math.floor(startMin / 60), startMin % 60, data.clock)}` : ""}`
                : `ukończ kurs · ${c.status === "plan" ? "nie zaczęty" : `zostało ${plPlural(c.lessons.length - c.done, "lekcja", "lekcje", "lekcji")}`}`;
              return (
                <li
                  key={term?.id ?? c.id}
                  className="relative -mx-2 grid animate-[rh-rise_.4s_cubic-bezier(.16,1,.3,1)_both] grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-[#fafafa]"
                >
                  <span className={cn(KWADRAT, blisko ? "border-[#ecd77d] bg-[#fffbea]" : "border-black/[.07]")}>
                    <em className="text-[11px] tracking-[.06em] text-muted-foreground uppercase not-italic">{MIESIACE[Number(date.slice(5, 7)) - 1].slice(0, 3)}</em>
                    <b className="text-[15px] font-medium">{date.slice(8)}</b>
                  </span>
                  <span className="flex min-w-0 flex-col">
                    {/* Klika się cały wiersz */}
                    <button
                      type="button"
                      aria-label={`Otwórz kurs: ${nazwa}, ${opis}`}
                      title={nazwa}
                      onClick={() => onOpen(c)}
                      className="cursor-pointer truncate border-0 bg-transparent p-0 text-left text-sm leading-5 font-medium outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:shadow-focus-inset"
                    >
                      {nazwa}
                    </button>
                    <span className="truncate text-xs leading-4 text-[#52525b]">{opis}</span>
                  </span>
                  <span
                    className={cn(
                      "inline-flex h-[22px] items-center rounded-md px-2 font-mono text-[11.5px] font-medium whitespace-nowrap",
                      days < 0 ? "bg-[#fdecec] text-[#b42318]" : blisko ? "bg-[#fdf4d7] text-[#7a5a06]" : "bg-[#f4f4f5] text-[#52525b]",
                    )}
                  >
                    {zaIle(days)}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        {terminy.length > 4 && (
          <div className={STOPKA}>
            <button type="button" aria-expanded={wszystkie} onClick={() => setWszystkie(!wszystkie)} className={LINK}>
              {wszystkie ? "Pokaż mniej" : `Pokaż wszystkie (${terminy.length})`}
            </button>
          </div>
        )}
      </section>

      <section aria-labelledby="cf-t" className={cn(PANEL, "[animation-delay:180ms]")}>
        <div className={NAGLOWEK}>
          <span id="cf-t" className="kk whitespace-nowrap">
            {":: 06 · "}
            <b>Certyfikaty</b>
            {` · ${ukonczone.length}`}
          </span>
        </div>
        {ukonczone.length === 0 ? (
          <p className={PUSTO}>Ukończ kurs, żeby pojawił się tutaj.</p>
        ) : (
          <ol className="m-0 flex list-none flex-col gap-1 px-6 pt-2 pb-3">
            {ukonczone.map((c) => (
              <li
                key={c.id}
                className="-mx-2 grid animate-[rh-rise_.4s_cubic-bezier(.16,1,.3,1)_both] grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-[#fafafa]"
              >
                <span aria-hidden="true" className={cn(KWADRAT, "border-[#f0e0b0] bg-[#fdf6e3] text-[#9a7412]")}>
                  <Award className="size-4" />
                </span>
                <span className="flex min-w-0 flex-col">
                  <b title={c.title} className="truncate text-[13px] leading-[18px] font-medium">
                    {c.title}
                  </b>
                  <span className="truncate text-xs leading-4 text-[#52525b]">{c.platform}</span>
                </span>
                {c.finishedOn && <span className="font-mono text-xs text-muted-foreground tabular-nums">{formatDatePl(c.finishedOn).slice(0, 5)}</span>}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="ct-t" className={cn(PANEL, "[animation-delay:220ms]")}>
        <div className={NAGLOWEK}>
          <span id="ct-t" className="kk whitespace-nowrap">
            {":: 07 · "}
            <b>Czytam teraz</b>
            {` · ${czytane.length}`}
          </span>
        </div>
        {czytane.length === 0 && <p className={PUSTO}>Nie masz książki w trakcie.</p>}
        {czytane.map((b, i) => (
          <div key={b.id} className={cn("flex flex-col gap-0.5 px-6 py-3", i > 0 && "border-t border-black/[.07]")}>
            <b title={b.title} className="truncate text-sm leading-5 font-medium">
              {b.title}
            </b>
            <span className="truncate text-xs leading-4 text-[#52525b]">{b.author || BEZ_AUTORA}</span>
            <span className="mt-1.5 flex items-center gap-2.5">
              <Progress
                value={bookPct(b) ?? 0}
                aria-label={`Postęp: ${b.title}`}
                className="min-w-0 flex-1 bg-black/[.06] *:data-[slot=progress-indicator]:animate-[rh-fill_.8s_cubic-bezier(.16,1,.3,1)_backwards] *:data-[slot=progress-indicator]:rounded-full *:data-[slot=progress-indicator]:bg-[#a9c7b2]"
              />
              <span className="flex-none font-mono text-xs leading-5 text-[#52525b] tabular-nums">
                {b.pages ? `${b.page} / ${b.pages} · ${bookPct(b)}%` : `${bookPct(b) ?? 0}%`}
              </span>
            </span>
          </div>
        ))}
        <div className={STOPKA}>
          <span>
            {"czytanie · "}
            <b className="font-medium text-[#18181b]">{hmLong(czytanie)}</b>
          </span>
          <Link href="/nauka" className={LINK}>
            Wszystkie książki →
          </Link>
        </div>
      </section>
    </aside>
  );
}
