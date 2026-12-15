"use client";

// Siatka tygodnia: 7 dni × 4 posiłki, przeciąganie kart, nad dniem trening i pasek kcal (CMNutritionPlan .np-wk)
import { Fragment, useState } from "react";
import { Flame, RotateCcw } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { addDays } from "@/features/calendar/view-range";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { fmt, MAKRO } from "./food-ui";
import { applyOps, canEdit, copyGaps, entryValue, mealEntries, MEALS, mealOf, type Entry, type EntryOp, type FoodData, type FoodIndex, type Meal, type Product } from "./model";
import { PlanAdd } from "./plan-add-menu";
import { PlanCard } from "./plan-card-menu";
import { dayDate, dayShort, dm, lastDay, TONES, times, toneOf, type PlanDay } from "./plan-model";
import { plPlural } from "@/features/sport/model";

const KOMORKA = "min-w-0 border-t border-l border-black/[.07]";
const DZIS = "bg-[#f5f9f6]";
const NAD = "bg-[#ecf5ee] shadow-[inset_0_0_0_2px_#3f7350]";
const TEKST = { ok: "text-[#2f5239]", lo: "text-[#c2410c]", hi: "text-[#b42318]" } as const;

export function PlanGrid({ data, index, library, days, onSave }: { data: FoodData; index: FoodIndex; library: Product[]; days: PlanDay[]; onSave: (ops: EntryOp[], tekst: string) => void }) {
  const [karta, setKarta] = useState<Entry | null>(null);
  const [nad, setNad] = useState<string | null>(null);

  // Ostatni dzień pusty, a tydzień wcześniej nie: kafel „Uzupełnij jak w zeszłym tygodniu”
  const ostatni = days[6];
  const luka = ostatni.empty && days.some((x) => !x.empty) ? copyGaps(data, [ostatni.date]) : null;
  const kopia = luka?.meals ? applyOps(data.entries, luka.ops, { today: data.today, weekStart: data.weekStart, index, now: "", newId: nowyNumer() }) : null;

  const upusc = (date: IsoDate, meal: Meal) => {
    const e = karta;
    setKarta(null);
    setNad(null);
    if (!e || date < data.today || (e.date === date && e.meal === meal)) return;
    onSave([{ op: "move", id: e.id, date, meal }], `„${entryValue(e, index).name}” → ${dayShort(date)} · ${mealOf(meal).label}`);
  };
  // `meal` null: kafel pustego dnia, posiłek zostaje ten sam
  const cel = (date: IsoDate, meal: Meal | null) => ({
    onDragOver: (ev: React.DragEvent) => {
      if (!karta || date < data.today) return;
      ev.preventDefault();
      setNad(`${date}${meal}`);
    },
    onDragLeave: (ev: React.DragEvent) => {
      if (!ev.currentTarget.contains(ev.relatedTarget as Node | null)) setNad(null);
    },
    onDrop: (ev: React.DragEvent) => {
      ev.preventDefault();
      if (karta) upusc(date, meal ?? karta.meal);
    },
  });

  return (
    <div className="overflow-x-auto">
      <div role="grid" aria-label="Plan posiłków na tydzień" className="grid min-w-[1040px] grid-cols-[96px_repeat(7,minmax(0,1fr))] grid-rows-[auto_repeat(4,minmax(112px,auto))_36px]">
        <div role="row" className="contents">
          <div role="columnheader" style={{ gridColumn: 1, gridRow: 1 }} className="flex items-end py-3 pr-2 pl-6">
            <span className="kk whitespace-nowrap">
              kcal plan /<br />
              zapotrz.
            </span>
          </div>
          {days.map((x, i) => (
            <Naglowek key={x.date} day={x} today={data.today} kolumna={i + 2} />
          ))}
        </div>

        {MEALS.map((m, ri) => (
          <div key={m.key} role="row" className="contents">
            <div role="rowheader" style={{ gridColumn: 1, gridRow: ri + 2 }} className={cn(KOMORKA, "flex flex-col gap-0.5 border-l-0 py-3 pr-2 pl-6")}>
              <b className="text-[13px] leading-5 font-medium whitespace-nowrap">{m.label}</b>
              <span className="font-mono text-[11px] leading-5 text-muted-foreground">{formatClockTime(Math.floor(m.startMin / 60), m.startMin % 60, data.clock)}</span>
            </div>
            {days.map((x, i) => {
              if (kopia?.ok && x === ostatni)
                return ri > 0 ? null : (
                  <div
                    key={x.date}
                    role="gridcell"
                    aria-rowspan={4}
                    aria-label={dayShort(x.date)}
                    style={{ gridColumn: 8, gridRow: "2 / span 4" }}
                    {...cel(x.date, null)}
                    className={cn(KOMORKA, "flex flex-col items-center justify-center gap-2.5 px-3 py-4 text-center transition-colors", nad === `${x.date}null` && NAD)}
                  >
                    <b className="text-[13px] font-medium">{`${lastDay(data.weekStart).name} pusta`}</b>
                    <p className="m-0 text-xs leading-[17px] text-muted-foreground">
                      {`Zeszła ${lastDay(data.weekStart).name.toLowerCase()} (${dm(addDays(x.date, -7))}):`}
                      <br />
                      {MEALS.map((y) => kopia.upsert.filter((e) => e.meal === y.key).map((e) => `${entryValue(e, index).name}${e.recipeId && e.qty !== 1 ? ` ${times(e.qty)}` : ""}`).join(", "))
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <span className="font-mono text-[11px] text-muted-foreground">{`${fmt(kopia.upsert.reduce((a, e) => a + entryValue(e, index).kcal, 0))} kcal / ${fmt(x.target.kcal)}`}</span>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-auto min-h-8 w-full shrink border-black/10 bg-white px-2.5 py-1.5 text-[12.5px] leading-4 whitespace-normal"
                      onClick={() => onSave(luka!.ops, `${lastDay(data.weekStart).name} uzupełniona jak ${dm(addDays(x.date, -7))}`)}
                    >
                      <RotateCcw aria-hidden="true" className="size-3.5" />
                      Uzupełnij jak w zeszłym tygodniu
                    </Button>
                  </div>
                );
              const pozycje = mealEntries(data.entries, x.date, m.key);
              return (
                <div
                  key={x.date}
                  role="gridcell"
                  aria-label={`${dayShort(x.date)} · ${m.label}`}
                  style={{ gridColumn: i + 2, gridRow: ri + 2 }}
                  {...cel(x.date, m.key)}
                  className={cn(KOMORKA, "flex flex-col gap-1.5 p-2 transition-colors", x.date === data.today && DZIS, nad === `${x.date}${m.key}` && NAD)}
                >
                  {pozycje.map((e) => (
                    <PlanCard
                      key={e.id}
                      entry={e}
                      data={data}
                      index={index}
                      dragged={karta?.id === e.id}
                      onSave={onSave}
                      onDrag={(co) => {
                        setKarta(co);
                        setNad(null);
                      }}
                    />
                  ))}
                  {canEdit(x.date, data.today, data.weekStart) && <PlanAdd date={x.date} meal={m.key} empty={!pozycje.length} data={data} index={index} library={library} onSave={onSave} />}
                </div>
              );
            })}
          </div>
        ))}

        <div role="row" className="contents">
          <div role="rowheader" style={{ gridColumn: 1, gridRow: 6 }} className={cn(KOMORKA, "flex items-center border-l-0 pl-6 font-mono text-[11px] tracking-[.05em] whitespace-nowrap text-muted-foreground")}>
            B · T · W
          </div>
          {days.map((x, i) => {
            const t = x.totals.total;
            return (
              <div
                key={x.date}
                role="gridcell"
                aria-label={`${dayShort(x.date)}: białko ${fmt(t.p)} g, tłuszcz ${fmt(t.f)} g, węglowodany ${fmt(t.c)} g`}
                style={{ gridColumn: i + 2, gridRow: 6 }}
                className={cn(KOMORKA, "flex items-center gap-1 overflow-hidden px-2.5 font-mono text-[11px] whitespace-nowrap text-[#52525b]", x.date === data.today && DZIS)}
              >
                {(["p", "f", "c"] as const).map((k) => (
                  <Fragment key={k}>
                    <i className="ml-0.5 size-1.5 flex-none rounded-[1px] first:ml-0" style={{ background: MAKRO[k] }} />
                    {x.totals.count ? fmt(t[k]) : "—"}
                  </Fragment>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// Kolejne id dla podglądu kopii, żeby pozycje się nie nadpisały
function nowyNumer() {
  let n = 0;
  return () => `kopia-${++n}`;
}

function Naglowek({ day: x, today, kolumna }: { day: PlanDay; today: IsoDate; kolumna: number }) {
  const { eaten, total, pending, pendingKcal } = x.totals;
  const need = x.target.kcal;
  const czeka = pending.length > 0;
  const ton = toneOf(total.kcal, need);
  const [pelny, kreska, tlo] = TONES[czeka ? "wait" : ton];
  const zjedzoneW = Math.min(100, (eaten.kcal / need) * 100);
  const planW = Math.min(100 - zjedzoneW, ((czeka ? pendingKcal : total.kcal - eaten.kcal) / need) * 100);
  const miniony = x.date < today;
  const opisTreningu = x.trainings
    .map((t) =>
      t.missing
        ? `${t.title} · ${t.missing === "time" ? `uzupełnij ${t.kind === "run" ? "dystans" : "czas"} w Sporcie` : "podaj wagę w Profilu"}`
        : `${t.title}${t.durationMin ? ` ${t.durationMin} min` : ""} · +${fmt(t.kcal)} kcal ${t.status === "done" ? "(zrobiony)" : "(z planu w Sporcie)"}`,
    )
    .join(", ");
  return (
    <div
      role="columnheader"
      aria-label={`${dayDate(x.date)}${x.date === today ? ", dziś" : ""}`}
      style={{ gridColumn: kolumna, gridRow: 1 }}
      className={cn("flex min-w-0 flex-col gap-1.5 border-l border-black/[.07] px-2.5 py-3", x.date === today && DZIS)}
    >
      {/* Miniony dzień przygasa, chyba że coś czeka na potwierdzenie */}
      <div className={cn("flex min-w-0 flex-col gap-1.5", miniony && !czeka && "opacity-95")}>
        <span className="flex h-[18px] items-center justify-between gap-1.5">
          <b className="font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-[#18181b] uppercase">
            {dayShort(x.date)}
            <span className="ml-1 font-normal text-muted-foreground">{dm(x.date)}</span>
          </b>
          {x.date === today && <span className="inline-flex h-[18px] items-center rounded-[4px] bg-[#18181b] px-1.5 font-mono text-[11px] tracking-[.06em] text-white uppercase">dziś</span>}
          {czeka && (
            <span
              title={`${plPlural(pending.length, "posiłek", "posiłki", "posiłków")} do potwierdzenia · ${fmt(pendingKcal)} kcal`}
              className="inline-flex h-[18px] items-center rounded-[4px] bg-[#fff1e8] px-1.5 font-mono text-[11px] tracking-[.02em] whitespace-nowrap text-[#9a3412]"
            >
              {`${pending.length} ${pending.length === 1 ? "czeka" : "czekają"}`}
            </span>
          )}
        </span>
        {x.trainings.length ? (
          <span title={opisTreningu} className="flex h-4 items-center gap-1.5 overflow-hidden text-xs whitespace-nowrap text-[#c2410c]">
            <Flame aria-hidden="true" className="size-3 flex-none" />
            <span className="truncate">{x.trainings[0].title}</span>
            {x.trainings.length > 1 && <span className="-ml-0.5 flex-none">{`+${x.trainings.length - 1}`}</span>}
            <b className="ml-auto flex-none font-mono text-[11px] font-medium">{x.target.training ? `+${fmt(x.target.training)}` : "—"}</b>
          </span>
        ) : (
          <span className="h-4 text-xs leading-4 text-muted-foreground">bez treningu</span>
        )}
        <span
          role="img"
          aria-label={`${dayShort(x.date)}: ${fmt(total.kcal)} z ${fmt(need)} kcal${eaten.kcal ? `, zjedzone ${fmt(eaten.kcal)}` : ""}`}
          className="relative block h-2 overflow-hidden rounded-full bg-black/[.06]"
        >
          <i
            className="absolute inset-y-0 rounded-full transition-[left,width] duration-500 motion-reduce:transition-none"
            style={{ left: `${zjedzoneW}%`, width: `${planW}%`, background: `repeating-linear-gradient(135deg,${kreska} 0 3px,${tlo} 3px 6px)` }}
          />
          <i className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${zjedzoneW}%`, background: pelny }} />
        </span>
        <span className="flex items-baseline justify-between gap-1 font-mono text-[11px] leading-5 whitespace-nowrap text-muted-foreground">
          <span>
            <b className={cn("font-medium text-[#18181b]", total.kcal > 0 && (czeka ? "text-[#52525b]" : TEKST[ton]))}>{total.kcal ? fmt(total.kcal) : "—"}</b>
            {` / ${fmt(need)}`}
          </span>
          <span className={cn(!czeka && TEKST[ton])}>{czeka ? `+${fmt(pendingKcal)}` : total.kcal ? `${Math.round((total.kcal / need) * 100)}%` : ""}</span>
        </span>
      </div>
    </div>
  );
}
