"use client";

// The "Odżywianie / dziś" screen (CMNutrition): four numbers, plate, balance and week; shopping and the most eaten under buttons
import { useLayoutEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { KpiRow, type Kpi } from "@/components/kpi-row";
import { weekdayOf } from "@/features/calendar/view-range";
import { DAYS, dm } from "@/features/projects/model";
import { cn } from "@/lib/utils";
import { AddMealDialog } from "./add-meal-dialog";
import { DayBalance, WeekChart } from "./day-charts";
import { FoodPage, ENTRANCE } from "./food-ui";
import { dec, fmt } from "./format";
import { dayTarget, dayTotals, goalOn, GOALS, mealEntries, mealOf, MEALS, recipeMacro, type DayTarget, type DayTotals, type FoodData, type Meal, type Recipe } from "./model";
import { PendingBar } from "./pending-bar";
import { Plate } from "./plate";
import { FrequentPanel, ShoppingPanel } from "./today-panels";
import { useFoodSave } from "./use-food-save";

// Four numbers above the plate (CMNutrition, board ro)
function kpis(d: FoodData, target: DayTarget, t: DayTotals, freeMeals: Meal[]): Kpi[] {
  const goal = goalOn(d.goals, d.today, d.weightKg);
  const { protein, fat, label } = GOALS[goal.goal];
  const left = target.kcal - t.total.kcal;
  const perKg = (g: number | null, multiplier: number) => `${g} g${goal.own ? "" : ` · ${dec(multiplier)} g na kg`}`;
  const missingProtein = Math.max(0, (target.p ?? 0) - t.total.p);
  const workoutCarbs = (target.c ?? 0) - (target.baseC ?? 0);
  const macro = (m: "p" | "f" | "c", name: string, rows: [string, string][], note?: string): Kpi => {
    const g = target[m];
    const eaten = Math.round(t.eaten[m]);
    return g === null
      ? { name, value: `${eaten} g`, text: "bez celu, brak wagi", tip: { rows: [], note: "Podaj wagę w Ustawieniach, a policzymy cele białka, tłuszczu i węglowodanów." } }
      : { name, value: `${eaten} z ${g} g`, text: `razem z planem ${Math.round(t.total[m])} g`, tip: { rows, note } };
  };

  return [
    {
      name: left >= 0 ? "Zostało kalorii na dziś" : "Ponad zapotrzebowanie",
      value: `${fmt(Math.abs(left))} kcal`,
      bad: left < 0,
      text: `z ${fmt(target.kcal)} kcal, licząc z planem`,
      tip: {
        rows: [
          ["Podstawa", `${fmt(goal.baseKcal)} kcal`],
          ...(goal.goal === "keep" ? [] : [[label, `${target.base < goal.baseKcal ? "−" : "+"}${fmt(Math.abs(target.base - goal.baseKcal))} kcal`] as [string, string]]),
          ["Trening (Sport)", `+${fmt(target.training)} kcal`],
          ["Zjedzone", `−${fmt(t.eaten.kcal)} kcal`],
          ["Zaplanowane", `−${fmt(t.plan.kcal)} kcal`],
        ],
        note: left >= 0 ? "Tyle zmieści się jeszcze w wolnych posiłkach." : "Zjedzone i plan są ponad zapotrzebowanie.",
      },
    },
    macro(
      "p",
      "Białko",
      [
        ["Cel", perKg(target.p, protein)],
        ["Brakuje po planie", `${fmt(missingProtein)} g`],
      ],
      missingProtein >= 1 && freeMeals.length === 1 ? `${mealOf(freeMeals[0]).label} może to dobić.` : undefined,
    ),
    macro("f", "Tłuszcz", [["Cel", perKg(target.f, fat)]]),
    macro(
      "c",
      "Węglowodany",
      [
        ["Cel bazowy", `${target.baseC} g`],
        ["Za trening", `+${workoutCarbs} g`],
      ],
      "Dodatkowe kcal z treningu idą w węglowodany (1 g na 4 kcal).",
    ),
  ];
}

export function TodayView({ data: serverData, openAdd }: { data: FoodData; openAdd: boolean }) {
  const { replace } = useRouter();
  const { data, library, index, save, shop } = useFoodSave(serverData);
  // Without a meal the dialog starts from the first free one
  const [dialog, setDialog] = useState<{ tab: "recipe" | "product"; meal?: Meal } | null>(null);
  // `?dodaj=1` opens the dialog, also on an already open screen (Ctrl K). Next (cacheComponents) keeps the screen you
  // left together with its state, so the dialog closes on leaving.
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address opens the dialog once per visit, and returning to the screen is a visit too
    if (openAdd) setDialog({ tab: "recipe" });
    return () => setDialog(null);
  }, [openAdd]);
  function close() {
    setDialog(null);
    if (openAdd) replace("/odzywianie", { scroll: false });
  }

  const target = dayTarget(data, data.today);
  const totals = dayTotals(data.entries, data.today, data.today, index);
  const left = target.kcal - totals.total.kcal;
  const freeMeals = MEALS.filter((m) => !mealEntries(data.entries, data.today, m.key).length).map((m) => m.key);

  const addRecipe = (r: Recipe, meal: Meal) => {
    const remaining = left - Math.round(recipeMacro(r, index.products).kcal);
    void save(
      [{ op: "add", date: data.today, meal, recipeId: r.id, qty: 1 }],
      `„${r.name}” na ${mealOf(meal).acc} · ${remaining >= 0 ? `zostanie ${fmt(remaining)}` : `ponad o ${fmt(-remaining)}`} kcal`,
    );
  };

  return (
    <FoodPage
      view="today"
      kicker={`${DAYS[weekdayOf(data.today)]} ${dm(data.today)} · ${GOALS[goalOn(data.goals, data.today, data.weightKg).goal].label}`}
      action={
        <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => setDialog({ tab: "recipe" })}>
          <Plus aria-hidden="true" className="size-[15px]" />
          Dodaj posiłek
        </Button>
      }
      panels={
        <>
          <ShoppingPanel data={data} shop={shop} />
          <FrequentPanel data={data} index={index} onAdd={addRecipe} />
        </>
      }
    >
      <PendingBar data={data} index={index} save={save} />
      <div className={cn("[animation-delay:60ms]", ENTRANCE)}>
        <KpiRow label="Bilans kalorii dziś" items={kpis(data, target, totals, freeMeals)} />
      </div>
      <Plate data={data} index={index} target={target} totals={totals} save={save} onAddRecipe={addRecipe} onOpen={(tab, meal) => setDialog({ tab, meal })} />
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] gap-4">
        <DayBalance data={data} target={target} totals={totals} />
        <WeekChart data={data} index={index} />
      </div>
      {dialog && (
        <AddMealDialog
          data={data}
          library={library}
          index={index}
          need={target.kcal}
          left={left}
          start={{ tab: dialog.tab, meal: dialog.meal ?? freeMeals[0] ?? "sn" }}
          onClose={close}
          onAdd={(op, text) => {
            close();
            void save([op], text);
          }}
        />
      )}
    </FoodPage>
  );
}
