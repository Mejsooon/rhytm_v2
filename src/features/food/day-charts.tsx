"use client";

// Charts of the Today screen (CMNutrition): eaten + plan bar, 03 day balance and 04 week
import Link from "next/link";
import { Activity } from "lucide-react";

import { DAYS } from "@/features/projects/model";
import { weekdayOf } from "@/features/calendar/view-range";
import { weekLabel } from "@/features/learn/model";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { fmt, MACRO_COLORS, PANEL, ENTRANCE } from "./food-ui";
import { dayTarget, dayTotals, goalOn, weekDays, type DayTarget, type DayTotals, type FoodData, type FoodIndex } from "./model";
import { LINK, FOOTER } from "./plate";

const GREEN = "#3f7350";
const STRIPES = `repeating-linear-gradient(-45deg,${GREEN} 0 2px,#d7e5db 2px 5px)`;
const HEADER = "flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5";
const LEGEND = "flex flex-wrap gap-x-3.5 gap-y-1 font-mono text-[11px] leading-5 whitespace-nowrap text-[#52525b] [&_i]:size-2 [&_i]:rounded-[2px] [&_span]:inline-flex [&_span]:items-center [&_span]:gap-1.5";
const pct = (v: number, total: number) => `${total > 0 ? Math.max(0, Math.min(100, (v / total) * 100)) : 0}%`;
const LAYER = "absolute inset-y-0 left-0 rounded-full transition-[width] duration-500 ease-[cubic-bezier(.16,1,.3,1)] animate-[rh-fill_.8s_cubic-bezier(.16,1,.3,1)_backwards]";

// Solid bar: eaten. Striped: eaten together with the plan.
export function EatBar({ eaten, plan, of, color, label, className }: { eaten: number; plan: number; of: number; color?: string; label: string; className?: string }) {
  return (
    <span role="img" aria-label={label} className={cn("relative block h-2 overflow-hidden rounded-full bg-black/[.06]", className)}>
      <i
        className={cn(LAYER, color && "opacity-55")}
        style={{ width: pct(eaten + plan, of), background: color ? `repeating-linear-gradient(-45deg,${color} 0 2px,rgba(255,255,255,.75) 2px 5px)` : STRIPES }}
      />
      <i className={LAYER} style={{ width: pct(eaten, of), background: color ?? GREEN }} />
    </span>
  );
}

const MACROS = [
  ["p", "Białko"],
  ["f", "Tłuszcz"],
  ["c", "Węgle"],
] as const;

export function DayBalance({ data, target, totals }: { data: FoodData; target: DayTarget; totals: DayTotals }) {
  const { eaten, plan, total } = totals;
  const left = target.kcal - total.kcal;
  // On cut and bulk the goal without workouts differs from the base in Settings
  const baseLabel = goalOn(data.goals, data.today, data.weightKg).goal === "keep" ? "podstawa" : "cel bez treningu";
  const part = (v: number) => ({ flexGrow: Math.max(0, v) });
  const BAR = "flex h-2 gap-0.5 overflow-hidden rounded-full bg-black/[.06] *:h-full *:min-w-0 *:basis-0 *:transition-[flex-grow] *:duration-500";

  return (
    <section aria-labelledby="nd-balance" className={cn(PANEL, "flex flex-col [animation-delay:120ms]", ENTRANCE)}>
      <div className={HEADER}>
        <span id="nd-balance" className="kk">
          {":: 03 · "}
          <b>Bilans dnia</b>
        </span>
        <span className="kk">{`${Math.round((total.kcal / target.kcal) * 100)}% z planem`}</span>
      </div>
      <div className="flex flex-1 flex-col gap-3.5 px-6 pt-4 pb-[18px]">
        <div className="flex flex-col gap-[7px]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[13px] font-medium">Zapotrzebowanie</span>
            <b className="font-mono text-[12.5px] font-medium tabular-nums">{`${fmt(target.kcal)} kcal`}</b>
          </div>
          <span role="img" aria-label={`Zapotrzebowanie ${target.kcal} kcal: ${baseLabel} ${target.base} i trening ${target.training}`} className={BAR}>
            <i className="bg-[#a1a1aa]" style={part(target.base)} />
            {target.training > 0 && <i className="bg-[#c2410c]" style={part(target.training)} />}
            {left < 0 && <i style={part(-left)} />}
          </span>
          <span className={LEGEND}>
            <span>
              <i className="bg-[#a1a1aa]" />
              {`${baseLabel} ${fmt(target.base)}`}
            </span>
            <span>
              <i className="bg-[#c2410c]" />
              {`trening +${fmt(target.training)}`}
            </span>
          </span>
        </div>

        <div className="flex flex-col gap-[7px]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[13px] font-medium">Jedzenie</span>
            <b className="font-mono text-[12.5px] font-medium tabular-nums">{`${fmt(total.kcal)} kcal`}</b>
          </div>
          {/* The surplus is part of eaten and plan, so it gets its own red end, not extra length */}
          <span
            role="img"
            aria-label={`Zjedzone ${eaten.kcal} kcal, plan ${plan.kcal} kcal, ${left >= 0 ? `wolne ${left}` : `ponad ${-left}`} kcal`}
            className={BAR}
          >
            {eaten.kcal > 0 && <i style={{ ...part(Math.min(eaten.kcal, target.kcal)), background: GREEN }} />}
            {plan.kcal > 0 && <i style={{ ...part(Math.min(total.kcal, target.kcal) - Math.min(eaten.kcal, target.kcal)), background: STRIPES }} />}
            <i className={left >= 0 ? "shadow-[inset_0_0_0_1px_rgba(0,0,0,.08)]" : "bg-[#b42318]"} style={part(Math.abs(left))} />
          </span>
          <span className={LEGEND}>
            <span>
              <i className="w-3!" style={{ background: GREEN }} />
              {`zjedzone ${fmt(eaten.kcal)}`}
            </span>
            <span>
              <i style={{ background: STRIPES }} />
              {`plan ${fmt(plan.kcal)}`}
            </span>
            <span>
              <i className={left >= 0 ? "shadow-[inset_0_0_0_1px_rgba(0,0,0,.2)]" : "bg-[#b42318]"} />
              {left >= 0 ? `wolne ${fmt(left)}` : `ponad ${fmt(-left)}`}
            </span>
          </span>
        </div>

        <div className="flex flex-col gap-3.5 border-t border-black/[.07] pt-3">
          {MACROS.map(([m, name]) => {
            const goal = target[m];
            return (
              <div key={m} className="grid grid-cols-[64px_minmax(0,1fr)_150px] items-center gap-3">
                <span className="inline-flex items-center gap-1.5 text-[13px]">
                  <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: MACRO_COLORS[m] }} />
                  {name}
                </span>
                <EatBar
                  eaten={eaten[m]}
                  plan={plan[m]}
                  of={goal ?? 0}
                  color={MACRO_COLORS[m]}
                  label={`${name}: zjedzone ${Math.round(eaten[m])} g, w planie ${Math.round(plan[m])} g, ${goal === null ? "bez celu" : `cel ${goal} g`}`}
                />
                <b className="text-right font-mono text-[12.5px] font-medium whitespace-nowrap tabular-nums">
                  {Math.round(eaten[m])}
                  <small className="text-xs font-normal text-muted-foreground">{` / ${goal ?? "—"} g · plan +${Math.round(plan[m])}`}</small>
                </b>
              </div>
            );
          })}
        </div>
      </div>
      <p className={FOOTER}>
        <span>
          {target.p === null ? "brak wagi, więc nie ma celów makro · " : "trening: +1 g węgli na każde 4 kcal · "}
          <Link href="/ustawienia" className="rounded-sm text-inherit underline underline-offset-2 outline-none focus-visible:shadow-focus">
            {target.p === null ? "podaj wagę" : "zmień cele"}
          </Link>
        </span>
      </p>
    </section>
  );
}

const H = 168;

export function WeekChart({ data, index }: { data: FoodData; index: FoodIndex }) {
  const days = weekDays(data.today, data.weekStart, 0).map((date) => {
    const t = dayTotals(data.entries, date, data.today, index);
    const { kcal: goal, training } = dayTarget(data, date);
    const workout = (data.trainings[date] ?? []).filter((x) => x.kcal > 0).map((x) => x.title);
    return { date, name: `${DAYS[weekdayOf(date)].replace(".", "")} ${Number(date.slice(8))}`, eaten: t.eaten.kcal, plan: t.plan.kcal, total: t.total.kcal, pending: t.pendingKcal, confirmed: t.pending.length === 0, goal, training, workout };
  });
  const max = Math.ceil(Math.max(...days.map((x) => Math.max(x.goal, x.total + x.pending))) / 1200) * 1200;
  const px = (v: number) => `${((v / max) * H).toFixed(1)}px`;
  // A day to confirm does not lower the total
  const confirmedDays = days.filter((x) => x.confirmed);
  const sum = confirmedDays.reduce((a, x) => a + x.total, 0);
  const goal = confirmedDays.reduce((a, x) => a + x.goal, 0);

  return (
    <section aria-labelledby="nd-week" className={cn(PANEL, "flex flex-col [animation-delay:150ms]", ENTRANCE)}>
      <div className={HEADER}>
        <span id="nd-week" className="kk">
          {":: 04 · "}
          <b>Tydzień</b>
          {" · kcal"}
        </span>
        <span className="kk">{`${Math.round((sum / goal) * 100)}% potrzeby`}</span>
      </div>
      <div
        role="img"
        aria-label={`Tydzień ${weekLabel(days)}: ${days.map((x) => `${x.name} ${x.total} z ${x.goal}${x.confirmed ? "" : `, do potwierdzenia ${x.pending}`}`).join(", ")}`}
        className="relative grid grid-cols-7 gap-1 pt-4 pr-4 pl-10"
      >
        <div className="pointer-events-none absolute top-4 right-4 left-10 h-[168px]">
          {Array.from({ length: max / 1200 }, (_, i) => (i + 1) * 1200).map((v) => (
            <span key={v} className="absolute inset-x-0 border-t border-dashed border-black/[.08]" style={{ bottom: px(v) }}>
              <em className="absolute -left-[34px] w-7 -translate-y-1/2 text-right font-mono text-[11px] leading-4 text-muted-foreground not-italic">{`${(v / 1000).toFixed(1).replace(".", ",")}k`}</em>
            </span>
          ))}
        </div>
        {days.map((x) => (
          <div
            key={x.date}
            title={`${x.name}.${x.date.slice(5, 7)} · zjedzone ${fmt(x.eaten)}, plan ${fmt(x.plan)} z ${fmt(x.goal)} kcal${x.confirmed ? "" : `, do potwierdzenia ${fmt(x.pending)}`}${x.workout.length ? ` · ${x.workout.join(", ")} +${fmt(x.training)}` : ""}`}
            className={cn("flex min-w-0 flex-col items-center gap-1 rounded-lg pb-2.5", x.date === data.today && "bg-[#3f7350]/[.06]")}
          >
            <div className="relative h-[168px] w-full">
              <span className="absolute left-1/2 z-[1] w-9 -translate-x-1/2 border-t-2 border-[#18181b] transition-[bottom] duration-500" style={{ bottom: px(x.goal) }} />
              <span className="absolute bottom-0 left-1/2 flex w-[22px] -translate-x-1/2 flex-col-reverse overflow-hidden rounded-[4px]">
                <span className="flex origin-bottom animate-[rh-grow_.7s_cubic-bezier(.16,1,.3,1)_backwards] flex-col-reverse *:transition-[height] *:duration-500">
                  <i style={{ height: px(x.eaten), background: GREEN }} />
                  <i style={{ height: px(x.plan + x.pending), background: STRIPES }} />
                </span>
              </span>
            </div>
            <span className={cn("font-mono text-[11px] leading-5 tracking-[.06em] whitespace-nowrap text-muted-foreground uppercase", x.date === data.today && "font-medium text-[#18181b]")}>{x.name}</span>
            <span className="font-mono text-[11px] leading-5 whitespace-nowrap">{x.total || !x.confirmed ? `${fmt(x.total)}${x.confirmed ? "" : " ?"}` : "—"}</span>
            <span className={cn("inline-flex h-4 items-center gap-[3px] font-mono text-[11px] whitespace-nowrap", x.training ? "text-[#c2410c]" : "text-muted-foreground")}>
              {x.training > 0 && <Activity aria-hidden="true" className="size-[11px]" strokeWidth={2.4} />}
              {x.training ? `+${x.training}` : "bez"}
            </span>
          </div>
        ))}
      </div>
      <div className={cn(LEGEND, "flex-1 items-start justify-center pt-2.5 pr-4 pb-3.5 pl-10")}>
        <span>
          <i className="w-3!" style={{ background: GREEN }} />
          zjedzone
        </span>
        <span>
          <i style={{ background: STRIPES }} />
          plan
        </span>
        <span>
          <i className="h-0.5! rounded-none! bg-[#18181b]" />
          zapotrzebowanie
        </span>
      </div>
      <p className={FOOTER}>
        <span className="tabular-nums">
          <b className="font-medium text-[#18181b]">{fmt(sum)}</b>
          {` / ${fmt(goal)} kcal${confirmedDays.length < 7 ? ` z ${plPlural(confirmedDays.length, "dnia", "dni", "dni")}` : ""}`}
        </span>
        <Link href="/odzywianie/plan" className={cn(LINK, "ml-auto flex-none font-sans")}>
          Plan tygodnia →
        </Link>
      </p>
    </section>
  );
}
