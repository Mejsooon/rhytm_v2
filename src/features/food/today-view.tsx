"use client";

// The "Odżywianie / dziś" screen (CMNutrition): day readout, plate, balance, week and right column
import { useLayoutEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { weekdayOf } from "@/features/calendar/view-range";
import type { ReadoutCardItem } from "@/features/habits/habits-readouts";
import { MoneyReadouts } from "@/features/money/readouts";
import { DAYS, dm } from "@/features/projects/model";
import { plPlural } from "@/features/sport/model";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { AddMealDialog } from "./add-meal-dialog";
import { DayBalance, EatBar, WeekChart } from "./day-charts";
import { dec, FoodPage, fmt, MACRO_COLORS, ENTRANCE } from "./food-ui";
import { dayTarget, dayTotals, goalOn, GOALS, mealEntries, mealOf, MEALS, recipeMacro, type DayTarget, type DayTotals, type FoodData, type Meal, type Recipe } from "./model";
import { PendingBar } from "./pending-bar";
import { Plate } from "./plate";
import { TodaySide } from "./today-side";
import { useFoodSave } from "./use-food-save";

const FREE_LABEL: Record<Meal, string> = { br: "śniadanie wolne", lu: "obiad wolny", sn: "przekąska wolna", di: "kolacja wolna" };
const BAR = "mt-[7px] mb-[3px]";

// Six numbers above the plate (CMNutrition, board ro)
function readout(d: FoodData, target: DayTarget, t: DayTotals, freeMeals: Meal[]): ReadoutCardItem[] {
  const goal = goalOn(d.goals, d.today, d.weightKg);
  const { protein, fat, label } = GOALS[goal.goal];
  const left = target.kcal - t.total.kcal;
  const workouts = d.trainings[d.today] ?? [];
  const counted = workouts.filter((x) => x.kcal > 0);
  const missingData = workouts.find((x) => x.missing);

  const macro = (m: "p" | "f" | "c", k: string, rest: { sub?: string; rows: { k: string; v: string }[]; note: string }): ReadoutCardItem => {
    const g = target[m];
    const [eaten, total] = [Math.round(t.eaten[m]), Math.round(t.total[m])];
    return {
      k,
      v: String(eaten),
      u: `/ ${g ?? "—"} g`,
      customBar: <EatBar className={BAR} eaten={t.eaten[m]} plan={t.plan[m]} of={g ?? 0} color={MACRO_COLORS[m]} label={`${k}: zjedzone ${eaten} g, z planem ${total} g`} />,
      note: `z planem ${total} g`,
      sub: g === null ? "brak wagi" : (rest.sub ?? (g > 0 ? `${Math.round((t.eaten[m] / g) * 100)}% celu zjedzone` : "cel 0 g")),
      tip: g === null ? { rows: [], note: "Podaj wagę w Ustawieniach, a policzymy cele białka, tłuszczu i węgli." } : { rows: rest.rows, note: rest.note },
    };
  };
  const perKg = (g: number | null, multiplier: number) => `${g} g${goal.own ? "" : ` · ${dec(multiplier)} g na kg`}`;
  const missingProtein = Math.max(0, (target.p ?? 0) - t.total.p);
  const workoutCarbs = (target.c ?? 0) - (target.baseC ?? 0);

  return [
    {
      k: "Zjedzone",
      v: fmt(t.eaten.kcal),
      u: `/ ${fmt(target.kcal)} kcal`,
      customBar: <EatBar className={BAR} eaten={t.eaten.kcal} plan={t.plan.kcal} of={target.kcal} label={`Zjedzone ${t.eaten.kcal} kcal, z planem ${t.total.kcal} kcal`} />,
      note: `z planem ${fmt(t.total.kcal)} kcal`,
      sub: t.count ? `${t.eatenCount} z ${t.count} pozycji zjedzone` : "talerz jest pusty",
      tip: { rows: [{ k: "Zaplanowane, niezjedzone", v: `${fmt(t.plan.kcal)} kcal` }], note: "Pełny pasek: zjedzone. Kreskowany: zaplanowane na dziś, jeszcze niezjedzone." },
    },
    {
      k: "Zapotrzebowanie",
      v: fmt(target.kcal),
      u: "kcal",
      note: target.training
        ? `${fmt(target.base)} + ${fmt(target.training)} ${counted.length > 1 ? "sport" : { run: "z biegu", gym: "z siłowni", other: "sport" }[counted[0].kind]}`
        : missingData
          ? `trening: brak ${missingData.missing === "weight" ? "wagi" : missingData.kind === "run" ? "km" : "czasu"}`
          : "dziś bez treningu",
      noteTone: target.training || missingData ? "warn" : undefined,
      sub: `cel: ${label.toLowerCase()}`,
      tip: {
        rows: [
          { k: "Podstawa", v: `${fmt(goal.baseKcal)} kcal` },
          ...(goal.goal === "keep" ? [] : [{ k: label, v: `${target.base < goal.baseKcal ? "−" : "+"}${fmt(Math.abs(target.base - goal.baseKcal))} kcal` }]),
          { k: "Trening (Sport)", v: `+${fmt(target.training)} kcal` },
        ],
        note: "Podstawa jest bez treningów. Z treningu dochodzą tylko kcal ponad spoczynek, szacunek z wagi i wysiłku.",
      },
    },
    {
      k: left >= 0 ? "Zostało" : "Ponad",
      v: fmt(Math.abs(left)),
      u: "kcal",
      note: left >= 0 ? `bez planu: ${fmt(target.kcal - t.eaten.kcal)} kcal` : "ponad cel dnia",
      noteTone: left >= 0 ? "up" : "down",
      sub: freeMeals.length === 0 ? "wszystkie posiłki zaplanowane" : freeMeals.length === 1 ? FREE_LABEL[freeMeals[0]] : plPlural(freeMeals.length, "wolny posiłek", "wolne posiłki", "wolnych posiłków"),
      tip: {
        rows: [
          { k: "Zapotrzebowanie", v: `${fmt(target.kcal)} kcal` },
          { k: "Zjedzone", v: `−${fmt(t.eaten.kcal)} kcal` },
          { k: "Zaplanowane", v: `−${fmt(t.plan.kcal)} kcal` },
        ],
        note: left >= 0 ? "Tyle zmieści się jeszcze w wolnych posiłkach." : "Zjedzone i plan są ponad zapotrzebowanie.",
      },
    },
    macro("p", "Białko", {
      rows: [
        { k: "Cel", v: perKg(target.p, protein) },
        { k: "Brakuje po planie", v: `${fmt(missingProtein)} g` },
      ],
      note: missingProtein >= 1 && freeMeals.length === 1 ? `${mealOf(freeMeals[0]).label} może to dobić.` : "Pełny pasek: zjedzone, kreskowany: plan.",
    }),
    macro("f", "Tłuszcz", { rows: [{ k: "Cel", v: perKg(target.f, fat) }], note: "Pełny pasek: zjedzone, kreskowany: plan." }),
    macro("c", "Węgle", {
      sub: workoutCarbs ? `+${workoutCarbs} g za trening` : undefined,
      rows: [
        { k: "Cel bazowy", v: `${target.baseC} g` },
        { k: "Za trening", v: `+${workoutCarbs} g` },
      ],
      note: "Dodatkowe kcal z treningu idą w węglowodany (1 g na 4 kcal).",
    }),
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

  const [workout, ...others] = (data.trainings[data.today] ?? []).filter((t) => t.kcal > 0);
  const fromWorkout = !workout
    ? ""
    : others.length
      ? ` · treningi dokładają ${fmt(target.training)} kcal`
      : ` · ${{ run: "bieg", gym: "siłownia", other: workout.title.toLowerCase() }[workout.kind]} o ${formatClockTime(Math.floor(workout.startMin / 60), workout.startMin % 60, data.clock)} dokłada ${fmt(target.training)} kcal`;

  return (
    <FoodPage
      view="today"
      kicker={`${DAYS[weekdayOf(data.today)]} ${dm(data.today)} · ${GOALS[goalOn(data.goals, data.today, data.weightKg).goal].label}`}
      lead={`${fmt(totals.eaten.kcal)} z ${fmt(target.kcal)} kcal · ${left >= 0 ? `zostało ${fmt(left)}` : `ponad o ${fmt(-left)}`}${fromWorkout}`}
      action={
        <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => setDialog({ tab: "recipe" })}>
          <Plus aria-hidden="true" className="size-[15px]" />
          Dodaj posiłek
        </Button>
      }
    >
      <PendingBar data={data} index={index} save={save} />
      <div className={cn("[animation-delay:60ms]", ENTRANCE)}>
        <MoneyReadouts label="Bilans kalorii dziś" items={readout(data, target, totals, freeMeals)} />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-4">
          <Plate data={data} index={index} target={target} totals={totals} save={save} onAddRecipe={addRecipe} onOpen={(tab, meal) => setDialog({ tab, meal })} />
          <div className="grid grid-cols-2 gap-4 max-[1280px]:grid-cols-1">
            <DayBalance data={data} target={target} totals={totals} />
            <WeekChart data={data} index={index} />
          </div>
        </div>
        <TodaySide data={data} index={index} target={target} shop={shop} onAddRecipe={addRecipe} />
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
