"use client";

import Link from "next/link";
import { Pencil } from "lucide-react";

import { formatDatePl } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { plPlural } from "@/features/sport/model";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { BookCover } from "./book-cover";
import { challenge, courseInitials, genreShare, hm, PLATFORM_ICON, weekLabel, type Course, type LearnData } from "./model";
import { Star } from "./stars";

const PANEL = "rounded-[12px] border border-black/[.07] bg-white shadow-xs animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const HEADER = "flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5";
const EMPTY = "m-0 px-6 py-4 text-[13px] leading-5 text-muted-foreground";
const NUMBER = "font-mono text-[12.5px] whitespace-nowrap tabular-nums";
const NO_GENRE = "#d4d4d8";

export function BooksSide({ data, onEditGenres, onFillGenres }: { data: LearnData; onEditGenres: () => void; onFillGenres: () => void }) {
  const year = data.today.slice(0, 4);
  const readCount = challenge(data).read.length;
  const genres = genreShare(data);
  // All books, not only this year's: "Uzupełnij" shows them
  const withoutGenre = data.books.filter((b) => !data.genres.some((g) => g.id === b.genreId)).length;
  const latest = data.books
    .filter((b) => b.status === "read")
    .sort((a, b) => (b.finishedOn ?? "").localeCompare(a.finishedOn ?? ""))
    .slice(0, 4);
  const courses = data.courses.filter((c) => c.status === "active");

  // From the seventh day on, a weekday alone would mean the nearest one, so the date stays
  const when = ({ nextBlock: block, due }: Course) => {
    if (block) {
      const day = block.date < addDays(data.today, 7) ? `${WEEKDAYS_SHORT[weekdayOf(block.date)]}.` : `${formatDatePl(block.date).slice(0, 5)},`;
      return `lekcja ${day} ${formatClockTime(Math.floor(block.startMin / 60), block.startMin % 60, data.clock)}`;
    }
    return due ? `do ${formatDatePl(due).slice(0, 5)}` : "bez terminu";
  };

  return (
    <aside className="flex min-w-0 flex-col gap-4">
      <section aria-labelledby="gn-t" className={cn(PANEL, "[animation-delay:100ms]")}>
        <div className={HEADER}>
          <span id="gn-t" className="kk whitespace-nowrap">
            {":: 05 · "}
            <b>Gatunki</b>
            {` · ${year}`}
          </span>
          <span className="flex items-center gap-2.5">
            <span className="kk whitespace-nowrap">
              <b>{readCount}</b>
              {plPlural(readCount, "książka", "książki", "książek").slice(String(readCount).length)}
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Edytuj gatunki"
              title="Edytuj gatunki"
              onClick={onEditGenres}
              className="-my-1.5 -mr-2 size-7 rounded-md text-muted-foreground hover:bg-[#f4f4f5] hover:text-[#18181b]"
            >
              <Pencil aria-hidden="true" className="size-3.5" />
            </Button>
          </span>
        </div>
        {genres.length === 0 ? (
          <p className={EMPTY}>{`Brak przeczytanych w ${year}.`}</p>
        ) : (
          <div className="px-6 py-4">
            <div aria-hidden="true" className="h-3 overflow-hidden rounded-full bg-black/5">
              <div className="flex h-full origin-left animate-[rh-sgin_.8s_cubic-bezier(.16,1,.3,1)_both] gap-0.5 [animation-delay:200ms]">
                {genres.map(({ genre, n }) => (
                  <i
                    key={genre?.id ?? ""}
                    className="block h-full transition-[width] duration-500"
                    style={{ width: `${(n / readCount) * 100}%`, background: genre?.color ?? NO_GENRE }}
                  />
                ))}
              </div>
            </div>
            <table className="mt-3 w-full table-fixed border-collapse text-sm">
              <tbody>
                {genres.map(({ genre, n, pct }) => (
                  <tr key={genre?.id ?? ""} className="border-t border-black/[.07] first:border-t-0">
                    <td className="h-10 truncate p-0 pr-2">
                      <i
                        aria-hidden="true"
                        className="mr-2.5 inline-block size-2 rounded-[2px] align-[1px]"
                        style={{ background: genre?.color ?? NO_GENRE }}
                      />
                      {genre?.name ?? "Bez gatunku"}
                    </td>
                    <td className={cn(NUMBER, "w-11 p-0 px-2 text-right")}>{n}</td>
                    <td className={cn(NUMBER, "w-11 p-0 pl-2 text-right")}>{`${pct}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {withoutGenre > 0 && (
          <div className="flex items-center justify-between gap-1.5 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 text-muted-foreground">
            <span>{`Bez gatunku: ${plPlural(withoutGenre, "książka", "książki", "książek")}`}</span>
            <button
              type="button"
              onClick={onFillGenres}
              className="cursor-pointer rounded-sm border-0 bg-transparent p-0 font-sans text-[13px] font-medium text-[#2f5239] underline underline-offset-3 outline-none focus-visible:shadow-focus"
            >
              Uzupełnij
            </button>
          </div>
        )}
      </section>

      <section aria-labelledby="rc-t" className={cn(PANEL, "[animation-delay:140ms]")}>
        <div className={HEADER}>
          <span id="rc-t" className="kk whitespace-nowrap">
            {":: 06 · "}
            <b>Ostatnio skończone</b>
          </span>
        </div>
        {latest.length === 0 ? (
          <p className={EMPTY}>Skończ książkę, żeby pojawiła się tutaj.</p>
        ) : (
          <ol className="m-0 list-none px-6 pt-1 pb-2">
            {latest.map((b) => (
              <li key={b.id} className="flex h-14 items-center gap-3 border-t border-black/[.07] first:border-t-0">
                <BookCover book={b} size="xs" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <b data-title className="truncate text-sm leading-[18px] font-medium" title={b.title}>
                    {b.title}
                  </b>
                  <span className="truncate text-xs leading-4 text-[#52525b]">
                    {[b.finishedOn && `${formatDatePl(b.finishedOn).slice(0, 6)}${b.finishedOn.slice(2, 4)}`, b.author].filter(Boolean).join(" · ")}
                  </span>
                </span>
                {b.rating > 0 && (
                  <span role="img" aria-label={`Ocena ${b.rating} z 5`} className={cn(NUMBER, "inline-flex items-center gap-[3px]")}>
                    <Star className="size-3 text-[#e2b53c]" />
                    {b.rating}
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="ck-t" className={cn(PANEL, "[animation-delay:180ms]")}>
        <div className={HEADER}>
          <span id="ck-t" className="kk whitespace-nowrap">
            {":: 07 · "}
            <b>Kursy w toku</b>
            {" · "}
            <b>{courses.length}</b>
          </span>
        </div>
        {courses.length === 0 ? (
          <p className={EMPTY}>Nie masz kursu w trakcie.</p>
        ) : (
          <ul className="m-0 list-none px-6 pt-1 pb-2">
            {courses.map((c) => (
              <li
                key={c.id}
                className="grid grid-cols-[30px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-t border-black/[.07] py-2.5 first:border-t-0"
              >
                <span
                  aria-hidden="true"
                  className="row-span-2 grid size-[30px] place-items-center rounded-md font-mono text-[11px] font-medium text-white"
                  style={{ background: PLATFORM_ICON[c.platform].color }}
                >
                  {courseInitials(c)}
                </span>
                <span className="flex min-w-0 flex-col">
                  <b className="truncate text-sm leading-5 font-medium" title={c.title}>
                    {c.title}
                  </b>
                  <span className="truncate text-xs leading-5 text-muted-foreground">{`${c.platform} · ${when(c)}`}</span>
                </span>
                <span className={NUMBER}>{`${c.done}/${c.lessons.length}`}</span>
                <Progress
                  value={Math.round((c.done / c.lessons.length) * 100)}
                  aria-label={`Postęp: ${c.title}`}
                  className="col-span-2 col-start-2 bg-black/[.06] *:data-[slot=progress-indicator]:animate-[rh-fill_.8s_cubic-bezier(.16,1,.3,1)_backwards] *:data-[slot=progress-indicator]:rounded-full *:data-[slot=progress-indicator]:bg-[#3f7350] *:data-[slot=progress-indicator]:duration-500"
                />
              </li>
            ))}
          </ul>
        )}
        <div className="flex min-h-11 items-center justify-between gap-3 border-t border-black/[.07] px-6 font-mono text-[11px] whitespace-nowrap text-muted-foreground">
          <span>{`kursy ${weekLabel(data.week)} · ${hm(data.week.reduce((a, d) => a + d.courses, 0))} h`}</span>
          <Link
            href="/nauka/kursy"
            className="rounded-sm font-sans text-[13px] font-medium text-[#2f5239] no-underline underline-offset-3 outline-none hover:underline focus-visible:shadow-focus"
          >
            Wszystkie kursy →
          </Link>
        </div>
      </section>
    </aside>
  );
}
