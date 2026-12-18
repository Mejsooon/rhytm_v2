"use client";

// Week grid: 7 days × 4 meals, dragging cards, the workout and kcal bar above each day (CMNutritionPlan .np-wk)
import { Fragment, useState } from "react";
import { Flame, RotateCcw } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { addDays } from "@/features/calendar/view-range";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { fmt, MACRO_COLORS } from "./food-ui";
import { applyOps, canEdit, copyGaps, entryValue, mealEntries, MEALS, mealOf, type Entry, type EntryOp, type FoodData, type FoodIndex, type Meal, type Product } from "./model";
import { PlanAdd } from "./plan-add-menu";
import { PlanCard } from "./plan-card-menu";
import { dayDate, dayShort, dm, lastDay, TONES, times, toneOf, type PlanDay } from "./plan-model";
import { plPlural } from "@/features/sport/model";

const CELL = "min-w-0 border-t border-l border-black/[.07]";
const TODAY = "bg-[#f5f9f6]";
const DROP_TARGET = "bg-[#ecf5ee] shadow-[inset_0_0_0_2px_#3f7350]";
const TONE_TEXT = { ok: "text-[#2f5239]", lo: "text-[#c2410c]", hi: "text-[#b42318]" } as const;

export function PlanGrid({ data, index, library, days, onSave }: { data: FoodData; index: FoodIndex; library: Product[]; days: PlanDay[]; onSave: (ops: EntryOp[], text: string) => void }) {
  const [card, setCard] = useState<Entry | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  // The last day is empty but the week before is not: the "Uzupełnij jak w zeszłym tygodniu" tile
  const last = days[6];
  const gap = last.empty && days.some((x) => !x.empty) ? copyGaps(data, [last.date]) : null;
  const copy = gap?.meals ? applyOps(data.entries, gap.ops, { today: data.today, weekStart: data.weekStart, index, now: "", newId: nextPreviewId() }) : null;

  const drop = (date: IsoDate, meal: Meal) => {
    const e = card;
    setCard(null);
    setDropTarget(null);
    if (!e || date < data.today || (e.date === date && e.meal === meal)) return;
    onSave([{ op: "move", id: e.id, date, meal }], `„${entryValue(e, index).name}” → ${dayShort(date)} · ${mealOf(meal).label}`);
  };
  // `meal` null: the empty-day tile, the meal stays the same
  const goal = (date: IsoDate, meal: Meal | null) => ({
    onDragOver: (ev: React.DragEvent) => {
      if (!card || date < data.today) return;
      ev.preventDefault();
      setDropTarget(`${date}${meal}`);
    },
    onDragLeave: (ev: React.DragEvent) => {
      if (!ev.currentTarget.contains(ev.relatedTarget as Node | null)) setDropTarget(null);
    },
    onDrop: (ev: React.DragEvent) => {
      ev.preventDefault();
      if (card) drop(date, meal ?? card.meal);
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
            <DayHeader key={x.date} day={x} today={data.today} column={i + 2} />
          ))}
        </div>

        {MEALS.map((m, rowIndex) => (
          <div key={m.key} role="row" className="contents">
            <div role="rowheader" style={{ gridColumn: 1, gridRow: rowIndex + 2 }} className={cn(CELL, "flex flex-col gap-0.5 border-l-0 py-3 pr-2 pl-6")}>
              <b className="text-[13px] leading-5 font-medium whitespace-nowrap">{m.label}</b>
              <span className="font-mono text-[11px] leading-5 text-muted-foreground">{formatClockTime(Math.floor(m.startMin / 60), m.startMin % 60, data.clock)}</span>
            </div>
            {days.map((x, i) => {
              if (copy?.ok && x === last)
                return rowIndex > 0 ? null : (
                  <div
                    key={x.date}
                    role="gridcell"
                    aria-rowspan={4}
                    aria-label={dayShort(x.date)}
                    style={{ gridColumn: 8, gridRow: "2 / span 4" }}
                    {...goal(x.date, null)}
                    className={cn(CELL, "flex flex-col items-center justify-center gap-2.5 px-3 py-4 text-center transition-colors", dropTarget === `${x.date}null` && DROP_TARGET)}
                  >
                    <b className="text-[13px] font-medium">{`${lastDay(data.weekStart).name} pusta`}</b>
                    <p className="m-0 text-xs leading-[17px] text-muted-foreground">
                      {`Zeszła ${lastDay(data.weekStart).name.toLowerCase()} (${dm(addDays(x.date, -7))}):`}
                      <br />
                      {MEALS.map((y) => copy.upsert.filter((e) => e.meal === y.key).map((e) => `${entryValue(e, index).name}${e.recipeId && e.qty !== 1 ? ` ${times(e.qty)}` : ""}`).join(", "))
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <span className="font-mono text-[11px] text-muted-foreground">{`${fmt(copy.upsert.reduce((a, e) => a + entryValue(e, index).kcal, 0))} kcal / ${fmt(x.target.kcal)}`}</span>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-auto min-h-8 w-full shrink border-black/10 bg-white px-2.5 py-1.5 text-[12.5px] leading-4 whitespace-normal"
                      onClick={() => onSave(gap!.ops, `${lastDay(data.weekStart).name} uzupełniona jak ${dm(addDays(x.date, -7))}`)}
                    >
                      <RotateCcw aria-hidden="true" className="size-3.5" />
                      Uzupełnij jak w zeszłym tygodniu
                    </Button>
                  </div>
                );
              const entryRows = mealEntries(data.entries, x.date, m.key);
              return (
                <div
                  key={x.date}
                  role="gridcell"
                  aria-label={`${dayShort(x.date)} · ${m.label}`}
                  style={{ gridColumn: i + 2, gridRow: rowIndex + 2 }}
                  {...goal(x.date, m.key)}
                  className={cn(CELL, "flex flex-col gap-1.5 p-2 transition-colors", x.date === data.today && TODAY, dropTarget === `${x.date}${m.key}` && DROP_TARGET)}
                >
                  {entryRows.map((e) => (
                    <PlanCard
                      key={e.id}
                      entry={e}
                      data={data}
                      index={index}
                      dragged={card?.id === e.id}
                      onSave={onSave}
                      onDrag={(entry) => {
                        setCard(entry);
                        setDropTarget(null);
                      }}
                    />
                  ))}
                  {canEdit(x.date, data.today, data.weekStart) && <PlanAdd date={x.date} meal={m.key} empty={!entryRows.length} data={data} index={index} library={library} onSave={onSave} />}
                </div>
              );
            })}
          </div>
        ))}

        <div role="row" className="contents">
          <div role="rowheader" style={{ gridColumn: 1, gridRow: 6 }} className={cn(CELL, "flex items-center border-l-0 pl-6 font-mono text-[11px] tracking-[.05em] whitespace-nowrap text-muted-foreground")}>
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
                className={cn(CELL, "flex items-center gap-1 overflow-hidden px-2.5 font-mono text-[11px] whitespace-nowrap text-[#52525b]", x.date === data.today && TODAY)}
              >
                {(["p", "f", "c"] as const).map((k) => (
                  <Fragment key={k}>
                    <i className="ml-0.5 size-1.5 flex-none rounded-[1px] first:ml-0" style={{ background: MACRO_COLORS[k] }} />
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

// Next ids for the copy preview, so entries do not overwrite each other
function nextPreviewId() {
  let n = 0;
  return () => `kopia-${++n}`;
}

function DayHeader({ day: x, today, column }: { day: PlanDay; today: IsoDate; column: number }) {
  const { eaten, total, pending, pendingKcal } = x.totals;
  const need = x.target.kcal;
  const waiting = pending.length > 0;
  const tone = toneOf(total.kcal, need);
  const [solid, stripe, background] = TONES[waiting ? "wait" : tone];
  const eatenWidth = Math.min(100, (eaten.kcal / need) * 100);
  const planW = Math.min(100 - eatenWidth, ((waiting ? pendingKcal : total.kcal - eaten.kcal) / need) * 100);
  const past = x.date < today;
  const describeWorkout = x.trainings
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
      style={{ gridColumn: column, gridRow: 1 }}
      className={cn("flex min-w-0 flex-col gap-1.5 border-l border-black/[.07] px-2.5 py-3", x.date === today && TODAY)}
    >
      {/* A past day fades, unless something waits for confirmation */}
      <div className={cn("flex min-w-0 flex-col gap-1.5", past && !waiting && "opacity-95")}>
        <span className="flex h-[18px] items-center justify-between gap-1.5">
          <b className="font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-[#18181b] uppercase">
            {dayShort(x.date)}
            <span className="ml-1 font-normal text-muted-foreground">{dm(x.date)}</span>
          </b>
          {x.date === today && <span className="inline-flex h-[18px] items-center rounded-[4px] bg-[#18181b] px-1.5 font-mono text-[11px] tracking-[.06em] text-white uppercase">dziś</span>}
          {waiting && (
            <span
              title={`${plPlural(pending.length, "posiłek", "posiłki", "posiłków")} do potwierdzenia · ${fmt(pendingKcal)} kcal`}
              className="inline-flex h-[18px] items-center rounded-[4px] bg-[#fff1e8] px-1.5 font-mono text-[11px] tracking-[.02em] whitespace-nowrap text-[#9a3412]"
            >
              {`${pending.length} ${pending.length === 1 ? "czeka" : "czekają"}`}
            </span>
          )}
        </span>
        {x.trainings.length ? (
          <span title={describeWorkout} className="flex h-4 items-center gap-1.5 overflow-hidden text-xs whitespace-nowrap text-[#c2410c]">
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
            style={{ left: `${eatenWidth}%`, width: `${planW}%`, background: `repeating-linear-gradient(135deg,${stripe} 0 3px,${background} 3px 6px)` }}
          />
          <i className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${eatenWidth}%`, background: solid }} />
        </span>
        <span className="flex items-baseline justify-between gap-1 font-mono text-[11px] leading-5 whitespace-nowrap text-muted-foreground">
          <span>
            <b className={cn("font-medium text-[#18181b]", total.kcal > 0 && (waiting ? "text-[#52525b]" : TONE_TEXT[tone]))}>{total.kcal ? fmt(total.kcal) : "—"}</b>
            {` / ${fmt(need)}`}
          </span>
          <span className={cn(!waiting && TONE_TEXT[tone])}>{waiting ? `+${fmt(pendingKcal)}` : total.kcal ? `${Math.round((total.kcal / need) * 100)}%` : ""}</span>
        </span>
      </div>
    </div>
  );
}
