// Karta „Twój sport: <nazwa>” (CMSport .polec): zamiast „Czas wg sportu” i statystyk biegu, gdy w ustawieniach
// nie ma biegu ani siłowni. Ostatnia sesja z notatką, średnia długość i trudność sesji miesiąca.
import Link from "next/link";

import { formatMinutes, plPlural } from "./model";
import { sportColor } from "./sport-icon";
import type { ownSummary } from "./stats-model";
import { shortDay, formatNumber } from "./week-model";

export function SportOwn({ name, color, summary }: { name: string; color?: string; summary: ReturnType<typeof ownSummary> }) {
  const { bg, ink } = sportColor("other", color);
  const { last, count, avgMin, avgDifficulty, lastDifficulty } = summary;
  const kafelki = [
    { k: "Ostatnia sesja", v: last ? (last.note ?? "bez notatki") : "—", sub: last ? shortDay(last.date) : "jeszcze bez sesji", dluga: true },
    { k: "Śr. sesja", v: avgMin === null ? "—" : formatMinutes(avgMin), sub: `${plPlural(count, "sesja", "sesje", "sesji")} w ${summary.monthIn}` },
    { k: "Śr. trudność", v: avgDifficulty === null ? "—" : `${formatNumber(avgDifficulty)}/10`, sub: lastDifficulty === null ? "brak ocen" : `ostatnio ${lastDifficulty}/10` },
  ];
  return (
    <section aria-labelledby="sport-wlasny" className="rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex items-center justify-between gap-3 px-6 pt-4 pb-3">
        <h2 id="sport-wlasny" className="kk m-0">
          Twój sport: {name}
        </h2>
        <Link
          href="/ustawienia/ogolne"
          className="rounded-sm text-xs text-[#18181b] underline decoration-[#d4d4d8] underline-offset-[3px] outline-none focus-visible:shadow-focus"
        >
          Zmień w Ustawieniach → Twój sport
        </Link>
      </div>
      <div className="grid grid-cols-3 gap-3 px-[18px] pb-3.5">
        {kafelki.map(({ k, v, sub, longName: dluga }) => (
          <div key={k} className="flex min-w-0 flex-col gap-0.5 rounded-[12px] p-3" style={{ background: bg }}>
            <span className="text-xs text-muted-foreground">{k}</span>
            <b className={dluga ? "line-clamp-2 text-base leading-5 font-semibold" : "text-base leading-5 font-semibold tabular-nums"} style={{ color: ink }}>
              {v}
            </b>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">{sub}</span>
          </div>
        ))}
      </div>
      <p className="m-0 px-[18px] pb-4 text-sm leading-5 text-[#52525b]">
        Bieg i siłownia są ukryte, bo nie zaznaczono ich w „Twój sport”. Wszystkie rodzaje treningów nadal są w filtrze tabeli.
      </p>
    </section>
  );
}
