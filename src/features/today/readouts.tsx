"use client";

// Sześć kart odczytu Dziś (CMTodayFlow: .ro, .ro-c, .ro-v, .pg, .ro-s, .ro-tip; spec makiety §2):
// bloki dziś, czas w blokach, nawyki, sen, sport w tygodniu i plan tygodnia. Karta ma tabIndex, więc
// tooltip (shadcn Tooltip) otwiera się też z klawiatury i podpina pod aria-describedby. Dymek to tabelka
// „etykieta → wartość” z przypisem pod kreską; zmiana planu tygodnia to znaczek z trójkątem przy wyniku.
import { useState } from "react";

import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { DNI_PELNE } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { sleepMinutes } from "@/features/habits/sleep";
import { sportStatus } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { dayCounts } from "./flow-model";
import type { TodayData } from "./load-today";
import { todayHabits } from "./model";
import type { TodayBlock } from "./status-model";
import { weekPlanKpi } from "./today-stats";

type Karta = {
  k: string;
  v: string;
  u: string;
  p: number;
  d: string;
  dc: "" | "dn" | "ac" | "up";
  rows: [string, string][];
  note?: string;
  // Zmiana względem średniej: znaczek przy wyniku z własnym dymkiem (CMTodayFlow .cmp-tri)
  tri?: { dir: "up" | "dn" | "eq"; h: string; d: string };
  aria: string;
};

const KOLOR = { "": "text-[#52525b]", dn: "text-[#b42318]", ac: "text-[#d0682a]", up: "text-[#2f5239]" };

// 3 → „3,0”, 7.5 → „7,5”
const h1 = (min: number) => (min / 60).toFixed(1).replace(".", ",");
const hm = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
const km = (v: number) => String(Math.round(v * 10) / 10).replace(".", ",");
const lista = (xs: string[]) => xs.join(", ");

export function Readouts({
  data,
  blocks,
  empty,
}: {
  data: TodayData;
  blocks: TodayBlock[];
  empty: boolean;
}) {
  const { today, profile, weekStartDate } = data;
  // Dymek karty z dymkiem znaczka zmiany: nad znaczkiem karta milknie (makieta: .ro-c:has(.cmp-tri:hover) .ro-tip)
  const [kartaOtwarta, setKartaOtwarta] = useState(false);
  const [nadZnaczkiem, setNadZnaczkiem] = useState(false);
  const c = dayCounts(blocks, today);
  const dzis = blocks.filter((b) => b.day === today).sort((a, b) => a.startMin - b.startMin);
  const tytuly = (s: TodayBlock["status"][]) => dzis.filter((b) => s.includes(b.status)).map((b) => b.title);
  const godz = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  const zGodzina = (s: TodayBlock["status"][]) =>
    dzis.filter((b) => s.includes(b.status)).map((b) => `${b.title} ${godz(b.startMin)}`);

  // 1. Bloki dziś
  const podBloki =
    c.total === 0
      ? "wolny dzień"
      : c.running || c.planned
        ? `${c.running ? `${c.running} trwa · ` : ""}${c.planned} przed Tobą`
        : c.pending
          ? `${c.pending} do potwierdzenia`
          : "wszystko za Tobą";
  const wierszeBloki = (
    [
      ["Zrobione", tytuly(["done", "partial"])],
      ["Trwa", tytuly(["running"])],
      ["Do potwierdzenia", zGodzina(["pending"])],
      ["Przed Tobą", tytuly(["planned"])],
    ] as [string, string[]][]
  )
    .filter(([, t]) => t.length > 0)
    .map(([n, t]): [string, string] => [n, lista(t)]);

  // 2. Czas w blokach (tylko zrobione i częściowe)
  const czekaMin = dzis.filter((b) => b.status === "pending").reduce((s, b) => s + b.durationMin, 0);
  const czeka = zGodzina(["pending"]);

  // 3. Nawyki na dziś
  const nawyki = todayHabits({ today, weekStart: profile.weekStart, habits: data.habits, checks: data.checks });
  const zrobioneN = nawyki.filter((h) => h.done);
  const godzinaNawyku = (id: string) => data.habits.find((h) => h.id === id)?.remindAt?.slice(0, 5);
  const zostalo = nawyki.length - zrobioneN.length;

  // 4. Sen z dzisiejszą pobudką i średnia z 14 nocy
  const noc = data.sleepLogs.find((l) => l.date === today);
  const senMin = noc ? sleepMinutes(noc.sleptAt, noc.wokeAt) : null;
  const cel = profile.sleepGoalMin;
  const noce = data.sleepLogs
    .filter((l) => l.date > addDays(today, -14) && l.date <= today)
    .map((l) => sleepMinutes(l.sleptAt, l.wokeAt))
    .filter((m): m is number => m !== null);
  const srednia = noce.length ? Math.round(noce.reduce((s, m) => s + m, 0) / noce.length) : null;

  // 5. Sport w tygodniu: bieg → siłownia → pierwsza inna śledzona aktywność (jak dotychczasowa karta KPI)
  const { tracked } = data;
  const inna = Object.entries(tracked).find(([klucz, w]) => w.on && klucz !== "run" && klucz !== "gym");
  const sport = tracked.run?.on ? "run" : tracked.gym?.on ? "gym" : (inna?.[0] ?? null);
  const wTygodniu = data.sportItems.filter(
    (i) => !i.planned && i.date >= weekStartDate && i.date <= addDays(weekStartDate, 6),
  );
  let sportKarta: Karta | null = null;
  if (sport === "run") {
    const biegi = wTygodniu.filter((i) => i.kind === "run");
    const suma = biegi.reduce((s, i) => s + (i.distanceKm ?? 0), 0);
    const dzisKm = biegi.filter((i) => i.date === today).reduce((s, i) => s + (i.distanceKm ?? 0), 0);
    const celKm = profile.kmGoalOn ? profile.weeklyKmGoal : null;
    // Zaplanowane biegi od dziś do końca tygodnia: „Sobota → Długi bieg 14 km”
    const plan = data.sportItems.filter(
      (i) =>
        i.planned &&
        i.kind === "run" &&
        i.date >= today &&
        i.date <= addDays(weekStartDate, 6) &&
        sportStatus(i, { today, nowMin: data.nowMin }) !== "missed",
    );
    const planKm = plan.reduce((s, i) => s + (i.distanceKm ?? 0), 0);
    sportKarta = {
      k: "Bieg · tydz.",
      v: km(suma),
      u: celKm ? `/${celKm} km` : "km",
      p: celKm ? Math.min(100, Math.round((100 * suma) / celKm)) : 0,
      d: empty ? "zapisz pierwszy bieg" : dzisKm > 0 ? `+${km(dzisKm)} km dziś` : "bez biegu dziś",
      dc: empty ? "" : "ac",
      rows: [
        ...(celKm ? [["Cel tygodnia", `${celKm} km`] as [string, string]] : []),
        ["Przebiegnięte", `${km(suma)} km`],
        ...plan.map((i): [string, string] => [
          i.date === today ? "Dziś" : DNI_PELNE[weekdayOf(i.date)],
          i.distanceKm ? `${i.title} ${km(i.distanceKm)} km` : i.title,
        ]),
      ],
      note: !celKm
        ? undefined
        : suma >= celKm
          ? "Cel osiągnięty."
          : suma + planKm >= celKm
            ? "Zaplanowane biegi pokrywają cel."
            : `Po zaplanowanych biegach do celu brakuje ${km(celKm - suma - planKm)} km.`,
      aria: `${km(suma)}${celKm ? ` z ${celKm}` : ""} km`,
    };
  } else if (sport !== null) {
    const treningi = wTygodniu.filter((i) =>
      sport === "gym" ? i.kind === "gym" : i.kind === "other" && i.title.toLowerCase() === sport,
    );
    const celT = sport === "gym" ? (profile.workoutsGoalOn ? profile.weeklyWorkoutsGoal : null) : tracked[sport].goal;
    const nazwa = sport === "gym" ? "Siłownia" : sport.charAt(0).toUpperCase() + sport.slice(1);
    sportKarta = {
      k: `${nazwa} · tydz.`,
      v: String(treningi.length),
      u: celT ? `/${celT} tren.` : "tren.",
      p: celT ? Math.min(100, Math.round((100 * treningi.length) / celT)) : 0,
      d: treningi.some((i) => i.date === today) ? "dziś trening" : "bez treningu dziś",
      dc: "ac",
      rows: [
        ...(celT ? [["Cel tygodnia", `${celT} tren.`] as [string, string]] : []),
        ["Zrobione", String(treningi.length)],
        ["Dziś", treningi.some((i) => i.date === today) ? "trening" : "bez treningu"],
      ],
      aria: `${treningi.length}${celT ? ` z ${celT}` : ""} treningów`,
    };
  }

  // 6. Plan tygodnia
  const plan = weekPlanKpi(blocks, weekStartDate, today);
  const delta = plan.deltaPoints;

  const karty: Karta[] = [
    {
      k: "Bloki dziś",
      v: c.total ? `${c.done}/${c.total}` : "0",
      u: "",
      p: c.total ? Math.round((100 * c.done) / c.total) : 0,
      d: empty ? "brak planu" : podBloki,
      dc: "",
      rows: wierszeBloki,
      note: wierszeBloki.length ? undefined : "Na dziś nie ma bloków.",
      aria: `${c.done} z ${c.total} bloków`,
    },
    {
      k: "Czas w blokach",
      v: h1(c.doneMin),
      u: "h",
      p: c.planMin ? Math.round((100 * c.doneMin) / c.planMin) : 0,
      d: empty ? "tylko zrobione bloki" : c.planMin ? `z ${h1(c.planMin)} h w planie` : "wolny dzień",
      dc: "",
      rows: [
        ["Zrobione", `${h1(c.doneMin)} h`],
        ["W planie", `${h1(c.planMin)} h`],
        ...(czekaMin ? [["Do potwierdzenia", `+${h1(czekaMin)} h · ${lista(czeka)}`] as [string, string]] : []),
      ],
      note: "Liczą się tylko zrobione bloki.",
      aria: `${h1(c.doneMin)} z ${h1(c.planMin)} godziny`,
    },
    {
      k: "Nawyki",
      v: nawyki.length ? `${zrobioneN.length}/${nawyki.length}` : "—",
      u: "",
      p: nawyki.length ? Math.round((100 * zrobioneN.length) / nawyki.length) : 0,
      d: !nawyki.length ? "dodaj pierwszy nawyk" : zostalo ? `${zostalo} zostały na dziś` : "komplet",
      dc: "",
      rows: [
        ...(zrobioneN.length ? [["Zrobione", lista(zrobioneN.map((h) => h.name))] as [string, string]] : []),
        ...nawyki.filter((h) => !h.done).map((h): [string, string] => [h.name, godzinaNawyku(h.id) ?? "bez godziny"]),
      ],
      aria: `${zrobioneN.length} z ${nawyki.length} nawyków`,
    },
    {
      k: "Sen",
      v: senMin === null ? "—" : hm(senMin),
      u: senMin === null ? "" : "h",
      p: senMin === null ? 0 : Math.min(100, Math.round((100 * senMin) / cel)),
      d:
        senMin === null
          ? "zapisz pierwszą noc"
          : senMin < cel
            ? `${cel - senMin} min poniżej celu`
            : senMin === cel
              ? "cel osiągnięty"
              : `${senMin - cel} min powyżej celu`,
      dc: senMin !== null && senMin < cel ? "dn" : "",
      rows: [
        ...(noc
          ? [
              ["Zaśnięcie", noc.sleptAt.slice(0, 5)] as [string, string],
              ["Pobudka", noc.wokeAt.slice(0, 5)] as [string, string],
            ]
          : []),
        ["Cel", `${hm(cel)} h`],
        ...(srednia !== null
          ? [
              [`Średnia z ${noce.length} nocy`, `${hm(srednia)} h`] as [string, string],
              ["Cel osiągnięty", `${noce.filter((m) => m >= cel).length} z ${noce.length} nocy`] as [string, string],
            ]
          : []),
      ],
      aria: senMin === null ? "brak wpisu snu" : `${Math.floor(senMin / 60)} godzin ${senMin % 60} minut snu`,
    },
    ...(sportKarta ? [sportKarta] : []),
    {
      k: "Plan tygodnia",
      v: plan.percent === null ? "—" : String(plan.percent),
      u: plan.percent === null ? "" : "%",
      p: plan.percent ?? 0,
      // Ze średnią: zmiana przechodzi do znaczka przy wyniku, linijka pod paskiem znika
      d:
        plan.percent === null
          ? "po pierwszym zrobionym bloku"
          : delta === null
            ? `${plan.done} z ${plan.ended} zrobione`
            : "",
      dc: "",
      tri:
        plan.percent === null || delta === null || plan.avgPercent === null
          ? undefined
          : {
              dir: delta > 0 ? "up" : delta < 0 ? "dn" : "eq",
              h: delta === 0 ? "Tyle samo co średnia" : `${delta > 0 ? "+" : "−"}${Math.abs(delta)} pkt ${delta > 0 ? "więcej" : "mniej"} niż średnia`,
              d: `Ten tydzień ${plan.percent}%, średnia z 4 tygodni ${plan.avgPercent}%.`,
            },
      rows:
        plan.percent === null
          ? []
          : [
              ["Zrobione", `${plan.done} z ${plan.ended} bloków`],
              ["Ten tydzień", `${plan.percent}%`],
              ...(plan.avgPercent !== null ? [["Średnia z 4 tygodni", `${plan.avgPercent}%`] as [string, string]] : []),
            ],
      note: "Liczone z bloków, których termin już minął.",
      aria: `${plan.percent ?? 0} procent planu`,
    },
  ];

  return (
    <TooltipProvider>
      {/* .pn.ro: karta z kolumnami oddzielonymi kreską; poniżej 1180 px trzy kolumny */}
      <section
        aria-label="Odczyt dnia"
        className="grid rounded-[12px] border border-black/[.07] bg-white shadow-xs max-[1180px]:grid-cols-3!"
        style={{ gridTemplateColumns: `repeat(${karty.length}, minmax(0, 1fr))` }}
      >
        {karty.map((r) => {
          const tresc = (
            <div
              tabIndex={empty ? undefined : 0}
              className="flex min-w-0 flex-col gap-1.5 border-l border-black/[.07] px-6 py-5 outline-none first:border-l-0 hover:bg-[#fafaf8] focus-visible:bg-[#fafaf8] focus-visible:shadow-[inset_0_0_0_2px_#1f3a2b]"
            >
              <span className="kk">{r.k}</span>
              <span className="flex items-baseline text-[34px] leading-9 font-semibold tracking-[-.04em] whitespace-nowrap tabular-nums">
                {r.v}
                {r.u && <small className="ml-[3px] font-mono text-xs font-normal tracking-normal text-[#8a8a86]">{r.u}</small>}
                {r.tri && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span
                        tabIndex={0}
                        role="img"
                        onPointerEnter={() => setNadZnaczkiem(true)}
                        onPointerLeave={() => setNadZnaczkiem(false)}
                        onFocus={() => setNadZnaczkiem(true)}
                        onBlur={() => setNadZnaczkiem(false)}
                        aria-label={`${r.tri.h}: ${r.tri.d}`}
                        className={cn(
                          "ml-2 inline-grid size-[18px] flex-none cursor-help place-items-center self-center rounded-[4px] text-[11px] font-semibold tracking-normal outline-none focus-visible:shadow-[0_0_0_2px_#fff,0_0_0_4px_#3f7350]",
                          r.tri.dir === "up" && "bg-[rgba(63,115,80,.12)] text-[#2f5239]",
                          r.tri.dir === "dn" && "bg-[rgba(208,138,42,.15)] text-[#b45309]",
                          r.tri.dir === "eq" && "bg-black/5 text-[#71717a]",
                        )}
                      >
                        {r.tri.dir === "eq" ? (
                          "="
                        ) : (
                          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className={cn(r.tri.dir === "dn" && "rotate-180")}>
                            <path d="M5 1.5 9.2 8.5H.8z" fill="currentColor" />
                          </svg>
                        )}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" align="end" className="flex max-w-60 flex-col gap-0.5 text-xs leading-4">
                      <b className="font-semibold text-white">{r.tri.h}</b>
                      <span className="text-[#d4d4d8]">{r.tri.d}</span>
                    </TooltipContent>
                  </Tooltip>
                )}
              </span>
              <Progress
                value={r.p}
                aria-label={r.aria}
                className="bg-[rgba(63,115,80,.2)] *:data-[slot=progress-indicator]:bg-[#3f7350]"
              />
              {r.d && <span className={cn("text-[13px] leading-[18px] font-medium", KOLOR[r.dc])}>{r.d}</span>}
            </div>
          );
          // Nowe konto: karty bez tooltipów (spec makiety §2)
          if (empty) return <div key={r.k} className="contents">{tresc}</div>;
          return (
            <Tooltip
              key={r.k}
              {...(r.tri ? { open: kartaOtwarta && !nadZnaczkiem, onOpenChange: setKartaOtwarta } : {})}
            >
              <TooltipTrigger asChild>{tresc}</TooltipTrigger>
              <TooltipContent side="bottom" align="start" className="flex max-w-[300px] min-w-[220px] flex-col gap-0.5 text-xs leading-[17px]">
                <b className="mb-1 font-mono text-[10.5px] font-medium tracking-[.06em] text-[#a1a1aa] uppercase">{r.k}</b>
                {r.rows.map(([k, v], i) => (
                  <span key={`${i}-${k}`} className="flex items-baseline justify-between gap-5 py-0.5">
                    <span className="whitespace-nowrap text-[#a1a1aa]">{k}</span>
                    <em className="text-right font-medium text-[#fafafa] not-italic tabular-nums">{v}</em>
                  </span>
                ))}
                {r.note && <span className="mt-1.5 border-t border-white/[.14] pt-1.5 text-[#a1a1aa]">{r.note}</span>}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </section>
    </TooltipProvider>
  );
}
