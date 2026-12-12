"use client";

// Karta „Czas wg sportu” (CMSport .sx-ts): udział sportów w miesiącu (pasek i tabela) i słupki 8 tygodni.
// Kolory stonowane (MUTED); pełne kolory zostają na ikonach. Animacje wyłącza prefers-reduced-motion (globals.css).
import { useMemo } from "react";
import Link from "next/link";

import { MIESIACE } from "@/components/controls/calendar-math";
import { cn } from "@/lib/utils";
import type { SportClock, SportItem } from "./model";
import { MUTED, timeBySport } from "./stats-model";

const godziny = (min: number) =>
  `${(Math.round(min / 6) / 10).toFixed(1).replace(".", ",")} h`;
const czas = (min: number) =>
  `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
const kolor = (c: string) => MUTED[c] ?? c;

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
  const nazwa = MIESIACE[Number(clock.today.slice(5, 7)) - 1];
  const razem = month.reduce((a, s) => a + s.minutes, 0);
  // Najwyższy słupek ma 150 px; przy braku czasu wszystkie zostają puste
  const naj = Math.max(1, ...weeks.map((w) => w.minutes));

  return (
    <section
      aria-labelledby="sport-czas"
      className="rounded-[12px] border border-black/[.07] bg-white shadow-xs"
    >
      <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4">
        <span id="sport-czas" className="kk">
          :: 03 · <b>Czas wg sportu</b> · {nazwa}{" "}
          <b>{godziny(razem).replace(" h", "")}</b> h · 8 tygodni
        </span>
        <Link
          href="/sport/bieg"
          className="kk rounded-sm underline decoration-[#d4d4d8] underline-offset-[3px] outline-none focus-visible:shadow-focus"
        >
          Statystyki biegu →
        </Link>
      </div>

      <div className="grid grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-start gap-8 px-6 py-4 max-[1100px]:grid-cols-1">
        <div>
          <div
            role="img"
            aria-label={
              month.length > 0
                ? `Czas wg sportu w miesiącu ${nazwa}: ${month.map((s) => `${s.name} ${s.pct}%`).join(", ")}`
                : `Czas wg sportu w miesiącu ${nazwa}: brak zrobionych treningów`
            }
            className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-black/5"
          >
            {month.map((s) => (
              <i
                key={s.name}
                title={`${s.name} · ${czas(s.minutes)}`}
                className="block h-full origin-left animate-[rh-sgin_.8s_cubic-bezier(.16,1,.3,1)_both]"
                style={{ width: `${s.pct}%`, background: kolor(s.color) }}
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
                        style={{ background: kolor(s.color) }}
                      />
                      {s.name}
                    </td>
                    <td className="h-10 px-2 text-right font-mono text-[12.5px] tabular-nums">
                      {czas(s.minutes)}
                    </td>
                    <td className="h-10 pl-2 text-right font-mono text-[12.5px] text-[#52525b] tabular-nums">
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
              ["Średnio na tydzień", avgMin === null ? "—" : godziny(avgMin)],
              [
                "Najwięcej",
                max === null ? "—" : `${godziny(max.minutes)} · ${max.label}`,
              ],
            ].map(([k, v]) => (
              <div
                key={k}
                className="border-l border-black/[.07] px-3 py-2.5 first:border-l-0"
              >
                <dt className="kk text-[10px]">{k}</dt>
                <dd className="m-0 mt-1 font-mono text-[12.5px] whitespace-nowrap tabular-nums">
                  {v}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="pb-[26px]">
          <div
            role="img"
            aria-label={`Czas treningów w ostatnich 8 tygodniach: ${weeks.map((w) => `${w.current ? "ten tydzień" : w.label} ${godziny(w.minutes)}`).join(", ")}`}
            className="grid h-[210px] grid-cols-8 items-end gap-2.5 border-b border-black/[.07] pt-2"
          >
            {weeks.map((w, i) => (
              <div
                key={w.label}
                title={`${w.label}: ${w.segments.map((s) => `${s.name} ${godziny(s.minutes)}`).join(", ") || "jeszcze nic zapisanego"}`}
                className="flex h-full min-w-0 flex-col items-center justify-end gap-1"
              >
                <span className="font-mono text-[10.5px] whitespace-nowrap text-[#52525b] tabular-nums">
                  {w.minutes > 0
                    ? godziny(w.minutes)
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
                          Math.round((s.minutes / naj) * 150),
                        ),
                        background: kolor(s.color),
                        animationDelay: `${150 + 60 * i}ms`,
                      }}
                    />
                  ))}
                </span>
                <span
                  className={cn(
                    "-mb-[22px] mt-1.5 font-mono text-[10.5px] whitespace-nowrap tabular-nums",
                    w.current ? "font-medium text-[#18181b]" : "text-[#8a8a86]",
                  )}
                >
                  {w.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
