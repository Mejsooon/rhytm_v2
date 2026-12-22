"use client";

// The "Odżywianie / plan" screen (CMNutritionPlan): four numbers, week grid and shopping list; week macro under a button
import { useLayoutEffect, useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, ShoppingCart } from "lucide-react";
import { toast } from "sonner";

import { KpiRow } from "@/components/kpi-row";
import { HeadingPanel } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { FoodPage, PANEL, ENTRANCE } from "./food-ui";
import { copyGaps, MAX_WEEKS_AHEAD, type FoodData } from "./model";
import { PlanGrid } from "./plan-grid";
import { dayDate, items, macroRows, planDays, planReadout, TONES, weekAverage, weekRange } from "./plan-model";
import { defaultPeriod, periodDays, shoppingRows, type Period } from "./shopping";
import { ShoppingList } from "./shopping-list";
import { useFoodSave } from "./use-food-save";
import { WeekMacro } from "./week-macro";

const ARROW = "grid h-[30px] w-8 cursor-pointer place-items-center border-0 bg-transparent p-0 text-[#52525b] outline-none hover:bg-black/[.04] hover:text-[#18181b] focus-visible:shadow-[inset_0_0_0_2px_#18181b] aria-disabled:cursor-not-allowed aria-disabled:opacity-35";
const BUTTON = "border-black/10 bg-white text-[13.5px] hover:bg-[#f6f6f6]";
const LEGEND = [
  ["w normie ±10%", TONES.ok[0]],
  ["poniżej", TONES.lo[0]],
  ["powyżej", TONES.hi[0]],
  ["plan", "repeating-linear-gradient(135deg,#71717a 0 2px,#e4e4e7 2px 4px)"],
] as const;

export function PlanView({ data: serverData }: { data: FoodData }) {
  const { data, library, index, save, shop } = useFoodSave(serverData);
  const router = useRouter();
  const [loading, startWeek] = useTransition();
  // The week shown by the arrows at once, before its data arrives; the next click counts from it
  const [shownWeek, setShownWeek] = useOptimistic(data.week);
  // The chosen shopping period applies in this week; in another one the default returns
  const [selected, setSelected] = useState<{ week: number; period: Period } | null>(null);
  useLayoutEffect(() => () => setSelected(null), []);
  const activePeriod = selected?.week === data.week ? selected.period : defaultPeriod(data);

  const days = planDays(data, index);
  const shopRows = shoppingRows(data, periodDays(activePeriod, data));
  const [first, last] = [periodDays(activePeriod, data)[0], periodDays(activePeriod, data).at(-1)!];
  const periodLabel = first === last ? dayDate(first) : `${dayDate(first)} – ${dayDate(last)}`;
  const gaps = copyGaps(data, days.map((x) => x.date));
  const isEmpty = days.every((x) => x.empty);
  const range = weekRange(data, data.week);
  const previousRange = weekRange(data, data.week - 1);
  const avg = weekAverage(days);

  const goToWeek = (week: number) =>
    startWeek(() => {
      setShownWeek(week);
      router.push(week ? `/odzywianie/plan?tydzien=${week}` : "/odzywianie/plan", { scroll: false });
    });
  const copyPrevious = () => void save(gaps.ops, `Skopiowano z ${previousRange}: ${plPlural(gaps.meals, "posiłek", "posiłki", "posiłków")}`);
  const scrollToList = () => {
    const list = document.getElementById("shopping-list");
    list?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    list?.focus({ preventScroll: true });
    toast(`Lista zakupów ${periodLabel}: ${items(shopRows.length)} (${shopRows.filter((r) => r.atHome).length} w domu)`);
  };

  return (
    <FoodPage
      view="plan"
      kicker={`plan · ${range}`}
      panels={
        <HeadingPanel
          label="Makro tygodnia"
          emptyReason={avg.days ? undefined : data.week < 0 ? "W tym tygodniu nie było planu" : "Zaplanuj posiłki, a policzymy makro tygodnia"}
          title={<b>Makro tygodnia</b>}
          side={<span className="kk-12">{`średnio z ${plPlural(avg.days, "dnia", "dni", "dni")}`}</span>}
          ask={{ detail: macroRows(avg).map((m) => `${m.label} ${m.value}${m.goal === null ? ` ${m.unit}` : ` z ${m.goal} ${m.unit}`}`).join(", ") }}
          className="w-[420px]"
        >
          <WeekMacro data={data} days={days} />
        </HeadingPanel>
      }
      action={
        <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={scrollToList}>
          <ShoppingCart aria-hidden="true" className="size-[15px]" />
          Wygeneruj listę zakupów
        </Button>
      }
    >
      <div className={cn("[animation-delay:30ms]", ENTRANCE)}>
        <KpiRow label="Podsumowanie tygodnia" items={planReadout(data, days, shopRows, periodLabel)} />
      </div>

      <section aria-labelledby="wk-t" aria-busy={loading} className={cn(PANEL, "[animation-delay:60ms]", ENTRANCE)}>
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
          <div className="flex min-w-0 items-center gap-3">
            <h2 id="wk-t" className="kk-13 m-0 font-normal whitespace-nowrap">
              {":: 02 · "}
              <b>Tydzień</b>
            </h2>
            <span className="inline-flex h-8 items-center overflow-hidden rounded-[6px] border border-black/10 bg-white">
              <button type="button" aria-label="Poprzedni tydzień" className={ARROW} onClick={() => goToWeek(shownWeek - 1)}>
                <ChevronLeft aria-hidden="true" className="size-[15px]" />
              </button>
              <b aria-live="polite" className="min-w-[92px] px-1.5 text-center font-mono text-[12.5px] font-medium whitespace-nowrap">
                {weekRange(data, shownWeek)}
              </b>
              <button type="button" aria-label="Następny tydzień" aria-disabled={shownWeek >= MAX_WEEKS_AHEAD} className={ARROW} onClick={() => shownWeek < MAX_WEEKS_AHEAD && goToWeek(shownWeek + 1)}>
                <ChevronRight aria-hidden="true" className="size-[15px]" />
              </button>
            </span>
            {shownWeek !== 0 && (
              <Button variant="outline" size="sm" className={BUTTON} onClick={() => goToWeek(0)}>
                Ten tydzień
              </Button>
            )}
            {gaps.meals > 0 && !isEmpty && (
              <Button variant="ghost" size="sm" title={`Wypełni tylko puste posiłki: ${gaps.meals}`} className="text-[13.5px]" onClick={copyPrevious}>
                Uzupełnij z poprzedniego
              </Button>
            )}
          </div>
          <span className="inline-flex gap-3.5 font-mono text-xs tracking-[.04em] whitespace-nowrap text-muted-foreground uppercase">
            {LEGEND.map(([t, background]) => (
              <span key={t} className="inline-flex items-center gap-1.5">
                <i className="size-2 rounded-[2px]" style={{ background }} />
                {t}
              </span>
            ))}
          </span>
        </div>

        <div className={cn("transition-opacity", loading && "opacity-60")}>
          {isEmpty && (
            <div className="flex items-center justify-between gap-4 border-b border-black/[.07] bg-[#f6faf7] px-6 py-4">
              <div className="flex flex-col gap-0.5">
                <b className="text-[15px] font-medium">{data.week < 0 ? "W tym tygodniu nie było planu" : `Tydzień ${range} jest pusty`}</b>
                <span className="text-[13px] leading-[18px] text-[#52525b]">
                  {data.week < 0
                    ? "Posiłki można poprawiać do 7 dni wstecz."
                    : gaps.meals
                      ? `Skopiuj posiłki z ${previousRange} albo dodaj je w siatce.`
                      : "Poprzedni tydzień też jest pusty. Dodaj posiłki w siatce."}
                </span>
              </div>
              {gaps.meals > 0 && <Button onClick={copyPrevious}>Skopiuj poprzedni tydzień</Button>}
            </div>
          )}
          <PlanGrid data={data} index={index} library={library} days={days} onSave={(ops, text) => void save(ops, text)} />
        </div>
        <p className="m-0 border-t border-black/[.07] px-6 py-3 font-mono text-xs leading-5 text-muted-foreground">
          {"przeciągnij kartę na inny dzień albo użyj „…” · miniony dzień poprawisz przez 7 dni · trening dokłada kcal ponad spoczynek · "}
          <Link href="/sport" className="text-inherit underline">
            z Sportu
          </Link>
        </p>
      </section>

      <ShoppingList data={data} rows={shopRows} period={activePeriod} periodText={periodLabel} onPeriod={(period) => setSelected({ week: data.week, period })} onShop={(id, patch, text) => void shop(id, patch, text)} />
    </FoodPage>
  );
}
