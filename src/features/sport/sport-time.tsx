"use client";

// Muted colors (MUTED); the full ones stay on icons. prefers-reduced-motion turns the animations off (globals.css).
import { useMemo } from "react";
import Link from "next/link";

import { MONTHS } from "@/components/controls/calendar-math";
import { SECTION_LINK, SectionCard } from "@/components/section-card";
import { cn } from "@/lib/utils";
import { formatMinutes, type SportClock, type SportItem } from "./model";
import { MUTED, timeBySport } from "./stats-model";

const hoursText = (min: number) =>
  `${(Math.round(min / 6) / 10).toFixed(1).replace(".", ",")} h`;
const mutedColor = (c: string) => MUTED[c] ?? c;

export function SportTime({
  items,
  weekStart,
  clock,
}: {
  items: SportItem[];
  weekStart: "mon" | "sun";
  clock: SportClock;
}) {
  const { month, weeks, avgMin, max } = useMemo(
    () => timeBySport(items, weekStart, clock),
    [items, weekStart, clock],
  );
  const monthLabel = MONTHS[Number(clock.today.slice(5, 7)) - 1];
  const total = month.reduce((a, s) => a + s.minutes, 0);
  // The tallest bar is 150 px; without any time all stay empty
  const maxMinutes = Math.max(1, ...weeks.map((w) => w.minutes));

  return (
    <SectionCard
      num="03"
      name="Czas wg sportu"
      meta={
        <>
          {monthLabel} <b>{hoursText(total).replace(" h", "")}</b> h · 8 tygodni
        </>
      }
      side={
        <Link href="/sport/bieg" className={SECTION_LINK}>
          Statystyki biegu →
        </Link>
      }
    >
      <div className="grid grid-cols-[360px_minmax(0,1fr)] items-start gap-12 px-6 pt-5 pb-6">
        <div>
          <div
            role="img"
            aria-label={
              month.length > 0
                ? `Czas wg sportu w miesiącu ${monthLabel}: ${month.map((s) => `${s.name} ${s.pct}%`).join(", ")}`
                : `Czas wg sportu w miesiącu ${monthLabel}: brak zrobionych treningów`
            }
            className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-black/5"
          >
            {month.map((s) => (
              <i
                key={s.name}
                title={`${s.name} · ${formatMinutes(s.minutes)}`}
                className="block h-full origin-left animate-[rh-sgin_.8s_cubic-bezier(.16,1,.3,1)_both]"
                style={{ width: `${s.pct}%`, background: mutedColor(s.color) }}
              />
            ))}
          </div>
          {month.length > 0 ? (
            <table className="mt-3 w-full border-collapse text-sm">
              <tbody>
                {month.map((s) => (
                  <tr
                    key={s.name}
                    className="border-t border-black/[.07] first:border-t-0"
                  >
                    <td className="h-10 pr-2">
                      <i
                        className="mr-2.5 inline-block size-2 rounded-[3px] align-[1px]"
                        style={{ background: mutedColor(s.color) }}
                      />
                      {s.name}
                    </td>
                    <td className="h-10 px-2 text-right font-mono text-sm tabular-nums">
                      {formatMinutes(s.minutes)}
                    </td>
                    <td className="h-10 pl-2 text-right font-mono text-sm text-[#52525b] tabular-nums">
                      {s.pct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="m-0 mt-3 text-sm leading-5 text-[#52525b]">
              W tym miesiącu nie ma jeszcze zrobionych treningów.
            </p>
          )}
          <dl className="m-0 mt-4 grid grid-cols-2 overflow-hidden rounded-lg border border-black/[.07]">
            {[
              ["Średnio na tydzień", avgMin === null ? "—" : hoursText(avgMin)],
              [
                "Najwięcej",
                max === null ? "—" : `${hoursText(max.minutes)} · ${max.label}`,
              ],
            ].map(([k, v]) => (
              <div
                key={k}
                className="border-l border-black/[.07] px-3 py-2.5 first:border-l-0"
              >
                <dt className="kk-12 tracking-[.01em]">{k}</dt>
                <dd className="m-0 mt-1 font-mono text-[13px] whitespace-nowrap tabular-nums">
                  {v}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="pb-[26px]">
          <div
            role="img"
            aria-label={`Czas treningów w ostatnich 8 tygodniach: ${weeks.map((w) => `${w.current ? "ten tydzień" : w.label} ${hoursText(w.minutes)}`).join(", ")}`}
            className="grid h-[210px] grid-cols-8 items-end gap-2.5 border-b border-black/[.07] pt-2"
          >
            {weeks.map((w, i) => (
              <div
                key={w.label}
                title={`${w.label}: ${w.segments.map((s) => `${s.name} ${hoursText(s.minutes)}`).join(", ") || "jeszcze nic zapisanego"}`}
                className="flex h-full min-w-0 flex-col items-center justify-end gap-1"
              >
                <span className="font-mono text-xs whitespace-nowrap text-[#52525b] tabular-nums">
                  {w.minutes > 0
                    ? hoursText(w.minutes)
                    : w.current
                      ? "trwa"
                      : "—"}
                </span>
                <span
                  className={cn(
                    "flex w-full max-w-[34px] flex-col-reverse gap-0.5",
                    w.current &&
                      "min-h-1 rounded-[3px] border border-dashed border-[#c4c4cc]",
                  )}
                >
                  {w.segments.map((s) => (
                    <i
                      key={s.name}
                      className="block w-full origin-bottom animate-[rh-grow_.8s_cubic-bezier(.16,1,.3,1)_backwards] rounded-[3px]"
                      style={{
                        height: Math.max(
                          3,
                          Math.round((s.minutes / maxMinutes) * 150),
                        ),
                        background: mutedColor(s.color),
                        animationDelay: `${150 + 60 * i}ms`,
                      }}
                    />
                  ))}
                </span>
                <span
                  className={cn(
                    "-mb-[22px] mt-1.5 font-mono text-xs whitespace-nowrap tabular-nums",
                    w.current ? "font-medium text-[#18181b]" : "text-muted-foreground",
                  )}
                >
                  {w.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </SectionCard>
  );
}
