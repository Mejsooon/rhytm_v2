"use client";

// Charts of the Today screen (CMNutrition): eaten + plan bar, 03 day balance and 04 week
import Link from "next/link";
import { Activity } from "lucide-react";

import { SECTION_LOW_HEADING, SectionCard } from "@/components/section-card";
import { DAYS } from "@/features/projects/model";
import { weekdayOf } from "@/features/calendar/view-range";
import { weekLabel } from "@/features/learn/model";
import { plPlural } from "@/features/sport/model";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { ENTRANCE } from "./food-ui";
import { fmt } from "./format";
import { dayTarget, dayTotals, goalOn, weekDays, type DayTarget, type DayTotals, type FoodData, type FoodIndex, type Training } from "./model";
import { LINK, FOOTER } from "./plate";

const GREEN = "#3f7350";
const STRIPES = `repeating-linear-gradient(-45deg,${GREEN} 0 2px,#d7e5db 2px 5px)`;
const LEGEND = "flex flex-wrap gap-x-3.5 gap-y-1 font-mono text-xs leading-5 whitespace-nowrap text-[#52525b] [&_i]:size-2 [&_i]:rounded-[2px] [&_span]:inline-flex [&_span]:items-center [&_span]:gap-1.5";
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

// Where the workout kcal come from, or what is missing to count them
function describeWorkout(t: Training): { source: string; header: string; text: string; link: string; href: string } {
  const without = (what: string) => `Bez ${what} nie policzymy kcal, więc nic nie dokładamy.`;
  if (t.missing === "weight") return { source: "brak wagi", header: "Podaj wagę", text: without("wagi"), link: "Otwórz Ustawienia →", href: "/ustawienia" };
  // A run counts from kilometers, so it lacks distance, not time
  if (t.missing === "time" && t.kind === "run") return { source: "brak dystansu", header: "Uzupełnij dystans biegu", text: without("dystansu"), link: "Uzupełnij w Sporcie →", href: t.href };
  if (t.missing === "time") return { source: "brak czasu", header: "Uzupełnij czas treningu", text: without("czasu"), link: "Uzupełnij w Sporcie →", href: t.href };
  return t.status === "done"
    ? { source: "zrobiony", header: "Liczone z wyniku", text: "Sam wysiłek, bez kcal, które spalasz w spoczynku.", link: "Otwórz w Sporcie →", href: t.href }
    : { source: "z planu", header: "Liczone z planu", text: "Po zapisie w Sporcie weźmiemy wynik.", link: "Otwórz w Sporcie →", href: t.href };
}

const NOTE = "m-0 rounded-[6px] border border-black/[.07] bg-[#fafaf8] px-3 py-2.5 text-[13px] leading-[18px] text-[#52525b] [&_b]:font-medium [&_b]:text-[#18181b]";

// Today's workouts from Sport: each one raises the need by the kcal it burns
function TodayWorkouts({ data, target }: { data: FoodData; target: DayTarget }) {
  const workouts = data.trainings[data.today] ?? [];
  const single = workouts.length === 1;
  const time = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, data.clock);
  const extraCarbs = (target.c ?? 0) - (target.baseC ?? 0);
  const addsText = target.training ? ` Dokłada ${fmt(target.training)} kcal${extraCarbs ? ` i ${extraCarbs} g węglowodanów` : ""}.` : "";
  function state(t: Training): string {
    const doneWord = t.kind === "gym" ? "zrobiona" : "zrobiony";
    if (t.status === "toConfirm") return `${time(t.startMin)} · do potwierdzenia`;
    if (t.status !== "done") return `dziś ${time(t.startMin)} · ${t.status === "live" ? "trwa" : "w planie"}`;
    return t.missing === "time" ? `dziś · ${doneWord}` : `${time(t.startMin)}–${time(t.startMin + t.durationMin)} · ${doneWord}`;
  }

  if (!workouts.length) return <p className="m-0 border-t border-black/[.07] pt-4 text-[13px] leading-[18px] text-[#52525b]">Dziś bez treningu. Każdy trening ze Sportu podnosi zapotrzebowanie o spalone kcal.</p>;
  return (
    <div className="flex flex-col gap-3 border-t border-black/[.07] pt-4">
      {workouts.map((t) => {
        const o = describeWorkout(t);
        return (
          <div key={t.key} className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className={cn("grid size-9 flex-none place-items-center rounded-lg text-white", t.kind === "gym" ? "bg-[#475569]" : "bg-[#c2410c]")}>
                <Activity className="size-5" />
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <b title={t.title} className="truncate text-[15px] leading-5 font-semibold">
                  {t.title}
                </b>
                <small className="truncate font-mono text-xs leading-5 text-muted-foreground">{state(t)}</small>
              </div>
              <span className="font-mono text-[22px] leading-5 font-medium whitespace-nowrap text-[#c2410c] tabular-nums">{t.kcal ? `+${fmt(t.kcal)}` : "—"}</span>
            </div>
            {/* With several workouts only the one missing something gets a description; the total is under the list */}
            {(single || t.missing) && (
              <p className={NOTE}>
                <b>{`${o.header}.`}</b>
                {` ${o.text}${single ? addsText : ""}`}
                {!single && (
                  <>
                    {" "}
                    <Link href={o.href} className={LINK}>
                      {o.link}
                    </Link>
                  </>
                )}
              </p>
            )}
          </div>
        );
      })}
      {workouts.length > 1 && addsText && (
        <p className={NOTE}>
          <b>Razem.</b>
          {addsText}
        </p>
      )}
    </div>
  );
}

export function DayBalance({ data, target, totals }: { data: FoodData; target: DayTarget; totals: DayTotals }) {
  const { eaten, plan, total } = totals;
  const left = target.kcal - total.kcal;
  // On cut and bulk the goal without workouts differs from the base in Settings
  const baseLabel = goalOn(data.goals, data.today, data.weightKg).goal === "keep" ? "podstawa" : "cel bez treningu";
  const part = (v: number) => ({ flexGrow: Math.max(0, v) });
  const BAR = "flex h-2 gap-0.5 overflow-hidden rounded-full bg-black/[.06] *:h-full *:min-w-0 *:basis-0 *:transition-[flex-grow] *:duration-500";
  const workouts = data.trainings[data.today] ?? [];
  const workoutLink = workouts.length === 1 ? describeWorkout(workouts[0]) : { link: "Otwórz Sport →", href: "/sport" };

  return (
    <SectionCard num="03" name="Bilans dnia" side={<span className="kk-12">{`${Math.round((total.kcal / target.kcal) * 100)}% z planem`}</span>} className={cn(SECTION_LOW_HEADING, "flex flex-col [animation-delay:120ms]", ENTRANCE)}>
      <div className="flex flex-1 flex-col gap-3.5 px-6 pt-4 pb-[18px]">
        <div className="flex flex-col gap-[7px]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-medium">Zapotrzebowanie</span>
            <b className="font-mono text-[13px] font-medium tabular-nums">{`${fmt(target.kcal)} kcal`}</b>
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
            <span className="text-sm font-medium">Jedzenie</span>
            <b className="font-mono text-[13px] font-medium tabular-nums">{`${fmt(total.kcal)} kcal`}</b>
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

        <TodayWorkouts data={data} target={target} />
      </div>
      <p className={cn(FOOTER, "text-xs")}>
        <Link href="/ustawienia" className="rounded-sm text-inherit underline underline-offset-2 outline-none focus-visible:shadow-focus">
          {target.p === null ? "Podaj wagę" : "Zmień cele"}
        </Link>
        <Link href={workoutLink.href} className={cn(LINK, "ml-auto flex-none font-sans")}>
          {workoutLink.link}
        </Link>
      </p>
    </SectionCard>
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
  // At most ten lines, also with values far above a normal day
  const step = Math.ceil(max / 12000) * 1200;
  const px = (v: number) => `${((v / max) * H).toFixed(1)}px`;
  // A day to confirm does not lower the total
  const confirmedDays = days.filter((x) => x.confirmed);
  const sum = confirmedDays.reduce((a, x) => a + x.total, 0);
  const goal = confirmedDays.reduce((a, x) => a + x.goal, 0);

  return (
    <SectionCard
      num="04"
      name="Tydzień"
      meta="kcal"
      side={<span className="kk-12">{`${Math.round((sum / goal) * 100)}% potrzeby`}</span>}
      className={cn(SECTION_LOW_HEADING, "flex flex-col [animation-delay:150ms]", ENTRANCE)}
    >
      <div
        role="img"
        aria-label={`Tydzień ${weekLabel(days)}: ${days.map((x) => `${x.name} ${x.total} z ${x.goal}${x.confirmed ? "" : `, do potwierdzenia ${x.pending}`}`).join(", ")}`}
        className="relative grid grid-cols-7 gap-1 pt-4 pr-4 pl-10"
      >
        <div className="pointer-events-none absolute top-4 right-4 left-10 h-[168px]">
          {Array.from({ length: Math.ceil(max / step) }, (_, i) => Math.min(max, (i + 1) * step)).map((v) => (
            <span key={v} className="absolute inset-x-0 border-t border-dashed border-black/[.08]" style={{ bottom: px(v) }}>
              <em className="absolute -left-[34px] w-7 -translate-y-1/2 text-right font-mono text-xs leading-4 text-muted-foreground not-italic">{`${(v / 1000).toFixed(1).replace(".", ",")}k`}</em>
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
            <span className={cn("font-mono text-xs leading-5 tracking-[.06em] whitespace-nowrap text-muted-foreground uppercase", x.date === data.today && "font-medium text-[#18181b]")}>{x.name}</span>
            <span className="font-mono text-xs leading-5 whitespace-nowrap">{x.total || !x.confirmed ? `${fmt(x.total)}${x.confirmed ? "" : " ?"}` : "—"}</span>
            <span className={cn("inline-flex h-4 items-center gap-[3px] font-mono text-xs whitespace-nowrap", x.training ? "text-[#c2410c]" : "text-muted-foreground")}>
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
      <p className={cn(FOOTER, "text-xs")}>
        <span className="tabular-nums">
          <b className="font-medium text-[#18181b]">{fmt(sum)}</b>
          {` / ${fmt(goal)} kcal${confirmedDays.length < 7 ? ` z ${plPlural(confirmedDays.length, "dnia", "dni", "dni")}` : ""}`}
        </span>
        <Link href="/odzywianie/plan" className={cn(LINK, "ml-auto flex-none font-sans")}>
          Plan tygodnia →
        </Link>
      </p>
    </SectionCard>
  );
}
