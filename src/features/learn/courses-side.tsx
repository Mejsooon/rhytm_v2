"use client";

// Courses: the blocks under the buttons beside the title and the section "Nauka, ostatnie 7 dni" at the bottom (they used
// to stand in a right column)
import { useState } from "react";
import Link from "next/link";
import { Award, Plus } from "lucide-react";

import { formatDatePl, MONTHS } from "@/components/controls/calendar-math";
import { HeadingPanel, HeadingPanelButton } from "@/components/page-heading";
import { SectionCard } from "@/components/section-card";
import { Progress } from "@/components/ui/progress";
import { WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { weekdayOf } from "@/features/calendar/view-range";
import { plPlural } from "@/features/sport/model";
import { ReadoutValue } from "@/features/sport/sport-readouts";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { NO_AUTHOR, bookPct, deadlines, hm, hmLong, weekLabel, type Course, type LearnData } from "./model";

const EMPTY = "m-0 px-5 py-4 text-[13px] leading-5 text-muted-foreground";
export const PANEL_FOOTER = "flex min-h-11 items-center justify-between gap-3 border-t border-black/[.07] px-5 py-2.5 font-mono text-xs leading-5 whitespace-nowrap text-muted-foreground";
const FOOTER = "m-0 flex items-center justify-between gap-3 border-t border-black/[.07] px-6 py-3 font-mono text-xs leading-5 whitespace-nowrap text-muted-foreground";
export const LINK =
  "cursor-pointer rounded-sm border-0 bg-transparent p-0 font-sans text-[13px] font-medium text-[#2f5239] no-underline underline-offset-3 outline-none hover:underline focus-visible:shadow-focus";
const STEP = "grid size-[30px] cursor-pointer place-items-center border-0 bg-white p-0 text-[15px] text-[#3f3f46] outline-none hover:bg-black/[.04] focus-visible:shadow-focus-inset disabled:cursor-default disabled:text-muted-foreground";
const TILE = "flex h-10 w-10 flex-none flex-col items-center justify-center gap-0.5 rounded-[3px] border font-mono leading-none";
const FULL_BAR = 150;

const dueIn = (days: number) => (days < 0 ? "po terminie" : days === 0 ? "dziś" : days === 1 ? "jutro" : `za ${plPlural(days, "dzień", "dni", "dni")}`);

export function StudyWeek({ data, onGoal }: { data: LearnData; onGoal: (hours: number) => void }) {
  const courses = data.week.reduce((a, d) => a + d.courses, 0);
  const reading = data.week.reduce((a, d) => a + d.reading, 0);
  const total = courses + reading;
  const goal = data.goalHours * 60;
  const noHabit = data.readingHabits.length === 0 && reading === 0;
  const scale = Math.max(FULL_BAR, ...data.week.map((d) => d.courses + d.reading));

  return (
    <SectionCard
      num="04"
      name="Nauka, ostatnie 7 dni"
      side={
        <span
          className={cn(
            "inline-flex h-6 items-center rounded-md px-[9px] text-xs font-medium tabular-nums transition-colors duration-300",
            total >= goal ? "bg-[#ecf5ee] text-[#2f5239]" : "bg-[#f4f4f5] text-[#52525b]",
          )}
        >
          {`${Math.round((total / goal) * 100)}%`}
        </span>
      }
    >
      <div className="grid grid-cols-[250px_minmax(0,1fr)] items-stretch gap-8 px-6 py-5">
        <div className="flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2 [&_b]:text-[36px] [&_b]:leading-10">
            <ReadoutValue v={hm(total)} u={`/ ${data.goalHours} h`} isTime />
            <span role="group" aria-label="Cel tygodnia" className="inline-flex flex-none items-center overflow-hidden rounded-md border border-black/10 bg-white shadow-xs">
              <button type="button" aria-label="Zmniejsz cel" disabled={data.goalHours <= 1} onClick={() => onGoal(data.goalHours - 1)} className={STEP}>
                −
              </button>
              <span aria-live="polite" className="grid h-[30px] min-w-12 place-items-center border-x border-black/10 font-mono text-xs tabular-nums">
                {`${data.goalHours} h`}
              </span>
              <button type="button" aria-label="Zwiększ cel" disabled={data.goalHours >= 40} onClick={() => onGoal(data.goalHours + 1)} className={STEP}>
                +
              </button>
            </span>
          </div>
          <div className="flex flex-col gap-2 font-mono text-xs leading-5 tracking-[.06em] whitespace-nowrap text-muted-foreground uppercase [&_b]:font-medium [&_b]:text-[#18181b]">
            <span className="inline-flex items-center gap-1.5">
              <i aria-hidden="true" className="size-2 rounded-[2px] bg-[#3f7350]" />
              Kursy <b>{hm(courses)}</b>
            </span>
            {!noHabit && (
              <span className="inline-flex items-center gap-1.5">
                <i aria-hidden="true" className="size-2 rounded-[2px] bg-[#a9c7b2]" />
                Czytanie <b>{hm(reading)}</b>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <i aria-hidden="true" className="w-3 border-t border-dashed border-[#71717a]" />
              norma
            </span>
          </div>
        </div>

        <div
          role="img"
          aria-label={`Nauka w 7 dniach do dziś: ${hm(total)} z ${data.goalHours} h, kursy ${hm(courses)}, czytanie ${hm(reading)}`}
          className="relative grid h-[150px] grid-cols-7 gap-3"
        >
          {/* 18 px under the bars are for the weekdays */}
          <span
            className="pointer-events-none absolute inset-x-0 z-1 border-t border-dashed border-[#71717a] transition-[bottom] duration-500 ease-[cubic-bezier(.16,1,.3,1)]"
            style={{ bottom: `calc(18px + (100% - 18px) * ${Math.min(1, goal / 7 / scale).toFixed(4)})` }}
          />
          {data.week.map((d, i) => {
            const today = d.date === data.today;
            return (
              <div key={d.date} className="flex h-full min-w-0 flex-col items-center gap-1.5">
                <span
                  className={cn(
                    "flex w-full flex-1 flex-col-reverse gap-0.5 overflow-hidden rounded-[4px] bg-black/[.035]",
                    today && "shadow-[inset_0_0_0_1px_rgba(63,115,80,.45)]",
                  )}
                >
                  {[
                    { min: d.courses, color: "#3f7350" },
                    { min: d.reading, color: "#a9c7b2" },
                  ].map(
                    ({ min, color }, j) =>
                      min > 0 && (
                        <i
                          key={color}
                          className="block w-full flex-none origin-bottom animate-[rh-grow_.7s_cubic-bezier(.16,1,.3,1)_both] rounded-[3px] transition-[height] duration-500 ease-[cubic-bezier(.16,1,.3,1)]"
                          style={{ height: `${((min / scale) * 100).toFixed(1)}%`, background: color, animationDelay: `${200 + i * 50 + j * 80}ms` }}
                        />
                      ),
                  )}
                </span>
                <em className={cn("h-3 font-mono text-xs leading-3 tracking-[.06em] uppercase not-italic", today ? "font-medium text-[#18181b]" : "text-muted-foreground")}>
                  {today ? "dziś" : WEEKDAYS_SHORT[weekdayOf(d.date)]}
                </em>
              </div>
            );
          })}
        </div>
      </div>
      {noHabit && (
        <div className={FOOTER}>
          <span>Czytanie: brak nawyku</span>
          <Link href="/nawyki?nowy=czytanie" className={LINK}>
            Dodaj nawyk
          </Link>
        </div>
      )}
      <p className={FOOTER}>{`${total >= goal ? `ponad cel ${hm(total - goal)}` : `zostało ${hm(goal - total)}`} · ${weekLabel(data.week)} · z Książkami`}</p>
    </SectionCard>
  );
}

export function TermsPanel({ data, onOpen, onAddTerm }: { data: LearnData; onOpen: (c: Course) => void; onAddTerm: () => void }) {
  const [all, setAll] = useState(false);
  const terms = deadlines(data.courses, data.today);
  // A term belongs to an unfinished course
  const canAdd = data.courses.some((c) => c.status !== "fin");
  return (
    <HeadingPanel
      label="Terminy"
      count={terms.length}
      emptyReason={terms.length === 0 && !canAdd ? "Dodasz je do kursu, który nie jest ukończony" : undefined}
      ask={{ detail: terms.map((t) => `${t.term?.name ?? t.course.title} ${formatDatePl(t.date).slice(0, 5)}`).join(", ") || "brak terminów" }}
      className="w-[400px]"
      title={<b>Terminy</b>}
      side={
        <span className="flex items-center gap-3">
          <span className="kk-12">{terms.length}</span>
          <HeadingPanelButton
            variant="ghost"
            size="icon-sm"
            aria-label="Dodaj termin"
            title="Dodaj termin"
            disabled={!canAdd}
            onClick={onAddTerm}
            className="-my-1.5 -mr-2 size-7 rounded-md text-[#18181b] hover:bg-[#f4f4f5]"
          >
            <Plus aria-hidden="true" className="size-3.5" />
          </HeadingPanelButton>
        </span>
      }
    >
      {terms.length === 0 ? (
        <p className={EMPTY}>Brak terminów.</p>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-1 px-5 pt-2 pb-3">
          {(all ? terms : terms.slice(0, 4)).map(({ course: c, term, date, startMin, days }) => {
            const soon = days >= 0 && days <= 7;
            const name = term?.name ?? c.title;
            const description = term
              ? `${c.title}${startMin !== null ? ` · ${formatClockTime(Math.floor(startMin / 60), startMin % 60, data.clock)}` : ""}`
              : `ukończ kurs · ${c.status === "plan" ? "nie zaczęty" : `zostało ${plPlural(c.lessons.length - c.done, "lekcja", "lekcje", "lekcji")}`}`;
            return (
              <li
                key={term?.id ?? c.id}
                className="relative -mx-2 grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-[#fafafa]"
              >
                <span className={cn(TILE, soon ? "border-[#ecd77d] bg-[#fffbea]" : "border-black/[.07]")}>
                  <em className="text-xs tracking-[.06em] text-muted-foreground uppercase not-italic">{MONTHS[Number(date.slice(5, 7)) - 1].slice(0, 3)}</em>
                  <b className="text-[15px] font-medium">{date.slice(8)}</b>
                </span>
                <span className="flex min-w-0 flex-col">
                  <HeadingPanelButton
                    variant="ghost"
                    aria-label={`Otwórz kurs: ${name}, ${description}`}
                    title={name}
                    onClick={() => onOpen(c)}
                    className="h-auto justify-start truncate rounded-none p-0 text-left text-sm leading-5 font-medium after:absolute after:inset-0 after:rounded-md hover:bg-transparent focus-visible:ring-0 focus-visible:after:shadow-focus-inset"
                  >
                    {name}
                  </HeadingPanelButton>
                  <span className="truncate text-xs leading-4 text-[#52525b]">{description}</span>
                </span>
                <span
                  className={cn(
                    "inline-flex h-[22px] items-center rounded-md px-2 font-mono text-xs font-medium whitespace-nowrap",
                    days < 0 ? "bg-[#fdecec] text-[#b42318]" : soon ? "bg-[#fdf4d7] text-[#7a5a06]" : "bg-[#f4f4f5] text-[#52525b]",
                  )}
                >
                  {dueIn(days)}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {terms.length > 4 && (
        <div className={PANEL_FOOTER}>
          <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={LINK}>
            {all ? "Pokaż mniej" : `Pokaż wszystkie (${terms.length})`}
          </button>
        </div>
      )}
    </HeadingPanel>
  );
}

export function CertificatesPanel({ data }: { data: LearnData }) {
  const finished = data.courses.filter((c) => c.status === "fin").sort((a, b) => (b.finishedOn ?? "").localeCompare(a.finishedOn ?? ""));
  return (
    <HeadingPanel
      label="Certyfikaty"
      count={finished.length}
      emptyReason={finished.length === 0 ? "Pojawią się po ukończeniu kursu" : undefined}
      ask={{ detail: finished.map((c) => c.title).join(", ") }}
      className="w-[400px]"
      title={
        <>
          <b>Certyfikaty</b>
          {` · ${finished.length}`}
        </>
      }
    >
      <ol className="m-0 flex list-none flex-col gap-1 px-5 pt-2 pb-3">
        {finished.map((c) => (
          <li key={c.id} className="-mx-2 grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-[#fafafa]">
            <span aria-hidden="true" className={cn(TILE, "border-[#f0e0b0] bg-[#fdf6e3] text-[#9a7412]")}>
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
    </HeadingPanel>
  );
}

export function ReadingPanel({ data }: { data: LearnData }) {
  const books = data.books.filter((b) => b.status === "now");
  const reading = data.week.reduce((a, d) => a + d.reading, 0);
  return (
    <HeadingPanel
      label="Czytam teraz"
      count={books.length}
      emptyReason={books.length === 0 ? "Pojawią się, gdy zaczniesz książkę" : undefined}
      ask={{ detail: books.map((b) => `${b.title} ${bookPct(b) ?? 0}%`).join(", ") }}
      className="w-[400px]"
      title={
        <>
          <b>Czytam teraz</b>
          {` · ${books.length}`}
        </>
      }
    >
      {books.map((b, i) => (
        <div key={b.id} className={cn("flex flex-col gap-0.5 px-5 py-3", i > 0 && "border-t border-black/[.07]")}>
          <b title={b.title} className="truncate text-sm leading-5 font-medium">
            {b.title}
          </b>
          <span className="truncate text-xs leading-4 text-[#52525b]">{b.author || NO_AUTHOR}</span>
          <span className="mt-1.5 flex items-center gap-2.5">
            <Progress
              value={bookPct(b) ?? 0}
              aria-label={`Postęp: ${b.title}`}
              className="min-w-0 flex-1 bg-black/[.06] *:data-[slot=progress-indicator]:rounded-full *:data-[slot=progress-indicator]:bg-[#a9c7b2]"
            />
            <span className="flex-none font-mono text-xs leading-5 text-[#52525b] tabular-nums">
              {b.pages ? `${b.page} / ${b.pages} · ${bookPct(b)}%` : `${bookPct(b) ?? 0}%`}
            </span>
          </span>
        </div>
      ))}
      <div className={PANEL_FOOTER}>
        <span>
          {"czytanie · "}
          <b className="font-medium text-[#18181b]">{hmLong(reading)}</b>
        </span>
        <Link href="/nauka" className={LINK}>
          Wszystkie książki →
        </Link>
      </div>
    </HeadingPanel>
  );
}
