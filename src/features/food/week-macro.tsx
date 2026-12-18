// "Makro tygodnia": averages over days with a plan next to the goal, and hints (CMNutritionPlan :: 04)
import { Progress } from "@/components/ui/progress";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { PANEL, ENTRANCE } from "./food-ui";
import type { FoodData } from "./model";
import { macroRows, weekAverage, weekComments, type PlanDay } from "./plan-model";

export function WeekMacro({ data, days }: { data: FoodData; days: PlanDay[] }) {
  const avg = weekAverage(days);
  return (
    <section aria-labelledby="mk-t" className={cn(PANEL, "[animation-delay:120ms]", ENTRANCE)}>
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
        <span id="mk-t" className="kk">
          {":: 04 · "}
          <b>Makro tygodnia</b>
        </span>
        <span className="kk">{`średnio z ${plPlural(avg.days, "dnia", "dni", "dni")}`}</span>
      </div>
      <div className="px-6 py-4">
        {macroRows(avg).map((m) => (
          <div key={m.label} className="flex flex-col gap-2 border-t border-black/[.07] py-3.5 first:border-t-0 first:pt-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm">
                <i className="size-2 rounded-[2px]" style={{ background: m.square }} />
                {m.label}
              </span>
              <b className="font-mono text-[12.5px] font-medium whitespace-nowrap">
                {m.value} <small className="text-xs font-normal text-muted-foreground">{m.goal === null ? m.unit : `/ ${m.goal} ${m.unit}`}</small>
              </b>
            </div>
            {m.goal !== null && (
              <Progress
                value={Math.min(100, m.pct)}
                aria-label={`${m.label}: ${m.value} z ${m.goal} ${m.unit}`}
                style={{ "--bar": m.color } as React.CSSProperties}
                className="h-2 rounded-full bg-black/[.06] *:data-[slot=progress-indicator]:rounded-full *:data-[slot=progress-indicator]:bg-(--bar) *:data-[slot=progress-indicator]:duration-700"
              />
            )}
            <span className="text-xs leading-5 text-muted-foreground">{m.note}</span>
          </div>
        ))}
        {weekComments(data, days).map((x) => (
          <p key={x.text} className="m-0 mt-1 flex gap-2.5 rounded-[8px] bg-[#f6f6f5] p-3 text-[13px] leading-[19px] text-[#3f3f46]">
            <i className={cn("mt-1.5 size-2 flex-none rounded-[2px]", x.warn ? "bg-[#c2410c]" : "bg-[#3f7350]")} />
            <span>{x.text}</span>
          </p>
        ))}
      </div>
    </section>
  );
}
