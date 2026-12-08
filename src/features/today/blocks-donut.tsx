// Karta „Bloki w tym tygodniu” (CMToday: .don, .don-c, .don-l, .don-f, .mini): pierścień statusów tygodnia,
// „Najczęściej przesuwane” i „Najlepsza pora”. Pusty tydzień jak w CMEmptyToday.
import { useId } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { mostMoved, timeWindows } from "./insight-model";
import { blocksCountLabel } from "./model";
import type { TodayBlock } from "./status-model";
import { weekCounts } from "./today-stats";

const OBWOD = 2 * Math.PI * 62;

export function BlocksDonut({
  blocks,
  weekStartDate,
  today,
}: {
  blocks: TodayBlock[];
  weekStartDate: IsoDate;
  today: IsoDate;
}) {
  const id = useId();
  const koniec = addDays(weekStartDate, 6);
  const w = weekCounts(blocks, weekStartDate, koniec);
  const okno = timeWindows(blocks, today);
  const przesuwane = mostMoved(blocks, weekStartDate, koniec);
  const pusty = w.total === 0;

  // Segmenty po kolei od góry: zrobione, do potwierdzenia, niezrobione; reszta pierścienia to zaplanowane
  const dl = (n: number) => (pusty ? 0 : (n / w.total) * OBWOD);
  const segmenty = [
    { kolor: "#3f7350", dl: dl(w.done), od: 0 },
    { kolor: "#e2b93b", dl: dl(w.pending), od: dl(w.done) },
    { kolor: "#c2410c", dl: dl(w.missed), od: dl(w.done) + dl(w.pending) },
  ];
  const legenda = [
    { nazwa: "Zrobione", kolor: "#3f7350", v: w.done },
    { nazwa: "Do potwierdzenia", kolor: "#e2b93b", v: w.pending },
    { nazwa: "Niezrobione", kolor: "#c2410c", v: w.missed },
    { nazwa: "Zaplanowane", kolor: "#e4e4e7", v: w.planned },
  ];
  const kafelki = [
    { nazwa: "Najczęściej przesuwane", v: przesuwane ?? "—" },
    { nazwa: "Najlepsza pora", v: okno ? `${okno.best.from}–${okno.best.to}` : "—" },
  ];

  return (
    <section
      aria-labelledby={id}
      className="flex min-w-0 flex-col rounded-[14px] border border-[#ececef] bg-white shadow-[0_1px_2px_rgba(16,24,40,.04)] motion-safe:animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]"
      style={{ animationDelay: "280ms" }}
    >
      <div className="flex items-center justify-between gap-2 px-[18px] pt-4">
        <h2 id={id} className="m-0 text-[15px] leading-5 font-semibold">
          Bloki w tym tygodniu
        </h2>
        <span className="text-xs leading-4 text-[#52525b]">pn–nd</span>
      </div>
      <div className="flex flex-col items-center gap-4 px-[18px] py-4">
        <div className="relative size-[132px] flex-none">
          <svg viewBox="0 0 160 160" aria-hidden="true" className="size-[132px] -rotate-90">
            {pusty ? (
              <circle cx="80" cy="80" r="62" fill="none" stroke="#f0f0f2" strokeWidth="18" strokeDasharray="6 6" />
            ) : (
              <>
                <circle cx="80" cy="80" r="62" fill="none" stroke="#e4e4e7" strokeWidth="18" />
                {segmenty.map((s) => (
                  <circle
                    key={s.kolor}
                    cx="80"
                    cy="80"
                    r="62"
                    fill="none"
                    stroke={s.kolor}
                    strokeWidth="18"
                    strokeDasharray={`${s.dl} ${OBWOD}`}
                    strokeDashoffset={-s.od}
                    className="motion-safe:transition-[stroke-dasharray,stroke-dashoffset] motion-safe:duration-[800ms] motion-safe:ease-[cubic-bezier(.16,1,.3,1)]"
                  />
                ))}
              </>
            )}
          </svg>
          <div data-testid="donut-srodek" className="absolute inset-0 grid place-content-center text-center">
            <b className="text-[28px] leading-[30px] font-semibold tracking-[-.02em] tabular-nums">{w.total}</b>
            <span className="text-xs leading-4 text-[#52525b]">{blocksCountLabel(w.total).split(" ")[1]}</span>
          </div>
        </div>
        {pusty ? (
          <p className="m-0 text-center text-[13px] leading-[18px] text-[#52525b]">
            Zrobione, przeniesione i pominięte bloki zobaczysz tutaj.
          </p>
        ) : (
          <ul className="m-0 flex w-full min-w-0 list-none flex-col gap-[9px] p-0">
            {legenda.map((l) => (
              <li key={l.nazwa} className="flex items-center gap-2 text-[13px] whitespace-nowrap text-[#3f3f46]">
                <i className="size-2 flex-none rounded-[2px]" style={{ background: l.kolor }} />
                <span>{l.nazwa}</span>
                <span className="ml-auto pl-2 font-semibold text-[#18181b] tabular-nums">{l.v}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {!pusty && (
        <div className="mt-auto grid grid-cols-2 gap-2 px-3.5 pb-3.5">
          {kafelki.map((k) => (
            <div key={k.nazwa} className="min-w-0 rounded-[10px] border border-[#f0f0f2] bg-[#fafafa] px-3 py-2.5">
              <span className="text-xs leading-4 text-[#52525b]">{k.nazwa}</span>
              <b className="block truncate text-lg leading-6 font-semibold tabular-nums">{k.v}</b>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
