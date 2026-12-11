"use client";

// Sześć kart odczytu Dziś (CMTodayFlow: .ro, .ro-c, .ro-v, .pg, .ro-s, .ro-tip; spec makiety §2):
// bloki dziś, czas w blokach, nawyki, sen, sport w tygodniu i plan tygodnia. Karta ma tabIndex, więc
// tooltip (shadcn Tooltip) otwiera się też z klawiatury i podpina pod aria-describedby.
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { addDays } from "@/features/calendar/view-range";
import { sleepMinutes } from "@/features/habits/sleep";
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
  s: string;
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
  const c = dayCounts(blocks, today);
  const dzis = blocks.filter((b) => b.day === today).sort((a, b) => a.startMin - b.startMin);
  const tytuly = (s: TodayBlock["status"][]) => dzis.filter((b) => s.includes(b.status)).map((b) => b.title);

  // 1. Bloki dziś
  const podBloki =
    c.total === 0
      ? "wolny dzień"
      : c.running || c.planned
        ? `${c.running ? `${c.running} trwa · ` : ""}${c.planned} przed Tobą`
        : c.pending
          ? `${c.pending} do potwierdzenia`
          : "wszystko za Tobą";
  const zdanieBloki = [
    ["Zrobione", tytuly(["done", "partial"])],
    ["Trwa", tytuly(["running"])],
    ["Przed Tobą", tytuly(["planned"])],
    ["Do potwierdzenia", tytuly(["pending"])],
  ]
    .filter(([, t]) => t.length > 0)
    .map(([n, t]) => `${n}: ${lista(t as string[])}.`)
    .join(" ");

  // 2. Czas w blokach (tylko zrobione i częściowe)
  const czekaMin = dzis.filter((b) => b.status === "pending").reduce((s, b) => s + b.durationMin, 0);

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
    sportKarta = {
      k: "Bieg · tydz.",
      v: km(suma),
      u: celKm ? `/${celKm} km` : "km",
      p: celKm ? Math.min(100, Math.round((100 * suma) / celKm)) : 0,
      d: empty ? "zapisz pierwszy bieg" : dzisKm > 0 ? `+${km(dzisKm)} km dziś` : "bez biegu dziś",
      dc: empty ? "" : "ac",
      s: celKm
        ? `Cel ${celKm} km. ${suma >= celKm ? "Cel osiągnięty." : `Do celu brakuje ${km(celKm - suma)} km.`}`
        : `W tym tygodniu ${km(suma)} km.`,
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
      s: celT ? `Cel ${celT} treningi w tygodniu.` : `W tym tygodniu ${treningi.length} tren.`,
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
      s: zdanieBloki || "Na dziś nie ma bloków.",
      aria: `${c.done} z ${c.total} bloków`,
    },
    {
      k: "Czas w blokach",
      v: h1(c.doneMin),
      u: "h",
      p: c.planMin ? Math.round((100 * c.doneMin) / c.planMin) : 0,
      d: empty ? "tylko zrobione bloki" : c.planMin ? `z ${h1(c.planMin)} h w planie` : "wolny dzień",
      dc: "",
      s: `Liczą się tylko zrobione bloki.${czekaMin ? ` +${h1(czekaMin)} h czeka na potwierdzenie.` : ""}`,
      aria: `${h1(c.doneMin)} z ${h1(c.planMin)} godziny`,
    },
    {
      k: "Nawyki",
      v: nawyki.length ? `${zrobioneN.length}/${nawyki.length}` : "—",
      u: "",
      p: nawyki.length ? Math.round((100 * zrobioneN.length) / nawyki.length) : 0,
      d: !nawyki.length ? "dodaj pierwszy nawyk" : zostalo ? `${zostalo} zostały na dziś` : "komplet",
      dc: "",
      s: [
        zostalo
          ? `Do zrobienia: ${lista(nawyki.filter((h) => !h.done).map((h) => (godzinaNawyku(h.id) ? `${h.name} (${godzinaNawyku(h.id)})` : h.name)))}.`
          : "",
        zrobioneN.length ? `Zrobione: ${lista(zrobioneN.map((h) => h.name))}.` : "",
      ]
        .filter(Boolean)
        .join(" "),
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
      s: noc
        ? `Zaśnięcie ${noc.sleptAt.slice(0, 5)}, pobudka ${noc.wokeAt.slice(0, 5)}. Cel ${hm(cel)}.${
            srednia !== null
              ? ` Średnia z ${noce.length} nocy: ${hm(srednia)}, cel osiągnięty w ${noce.filter((m) => m >= cel).length} nocach.`
              : ""
          }`
        : `Cel ${hm(cel)}.`,
      aria: senMin === null ? "brak wpisu snu" : `${Math.floor(senMin / 60)} godzin ${senMin % 60} minut snu`,
    },
    ...(sportKarta ? [sportKarta] : []),
    {
      k: "Plan tygodnia",
      v: plan.percent === null ? "—" : String(plan.percent),
      u: plan.percent === null ? "" : "%",
      p: plan.percent ?? 0,
      d:
        plan.percent === null
          ? "po pierwszym zrobionym bloku"
          : delta === null
            ? `${plan.done} z ${plan.ended} zrobione`
            : delta === 0
              ? "bez zmian vs średnia"
              : `${delta > 0 ? "+" : "−"}${Math.abs(delta)} pkt vs średnia`,
      dc: delta === null || delta === 0 ? "" : delta > 0 ? "up" : "dn",
      s:
        plan.percent === null
          ? "Liczą się bloki, których termin już minął."
          : `${plan.done} z ${plan.ended} bloków, których termin minął, jest zrobionych.${
              plan.avgPercent !== null ? ` Średnia z 4 tygodni: ${plan.avgPercent}%.` : ""
            }`,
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
              <span className="text-[34px] leading-9 font-semibold tracking-[-.04em] whitespace-nowrap tabular-nums">
                {r.v}
                {r.u && <small className="ml-[3px] font-mono text-xs font-normal tracking-normal text-[#8a8a86]">{r.u}</small>}
              </span>
              <Progress
                value={r.p}
                aria-label={r.aria}
                className="bg-[rgba(63,115,80,.2)] *:data-[slot=progress-indicator]:bg-[#3f7350]"
              />
              <span className={cn("text-[13px] leading-[18px] font-medium", KOLOR[r.dc])}>{r.d}</span>
            </div>
          );
          // Nowe konto: karty bez tooltipów (spec makiety §2)
          if (empty) return <div key={r.k} className="contents">{tresc}</div>;
          return (
            <Tooltip key={r.k}>
              <TooltipTrigger asChild>{tresc}</TooltipTrigger>
              <TooltipContent side="bottom" align="start" className="flex max-w-60 flex-col gap-0.5 text-xs leading-4">
                <b className="font-mono text-[10.5px] font-medium tracking-[.06em] text-[#a1a1aa] uppercase">{r.k}</b>
                {r.s}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </section>
    </TooltipProvider>
  );
}
