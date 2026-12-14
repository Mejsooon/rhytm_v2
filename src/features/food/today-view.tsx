"use client";

// Ekran „Odżywianie / dziś” (CMNutrition): odczyt dnia, talerz, bilans, tydzień i prawa kolumna
import { useLayoutEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { weekdayOf } from "@/features/calendar/view-range";
import type { ReadoutCardItem } from "@/features/habits/habits-readouts";
import { MoneyReadouts } from "@/features/money/readouts";
import { DNI, dm } from "@/features/projects/model";
import { plPlural } from "@/features/sport/model";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { AddMealDialog } from "./add-meal-dialog";
import { DayBalance, EatBar, WeekChart } from "./day-charts";
import { dec, FoodPage, fmt, MAKRO, WEJSCIE } from "./food-ui";
import { dayTarget, dayTotals, goalOn, GOALS, mealEntries, mealOf, MEALS, recipeMacro, type DayTarget, type DayTotals, type FoodData, type Meal, type Recipe } from "./model";
import { PendingBar } from "./pending-bar";
import { Plate } from "./plate";
import { TodaySide } from "./today-side";
import { useFoodSave } from "./use-food-save";

const WOLNY: Record<Meal, string> = { br: "śniadanie wolne", lu: "obiad wolny", sn: "przekąska wolna", di: "kolacja wolna" };
const PASEK = "mt-[7px] mb-[3px]";

// Sześć liczb nad talerzem (CMNutrition, tablica ro)
function odczyt(d: FoodData, target: DayTarget, t: DayTotals, wolne: Meal[]): ReadoutCardItem[] {
  const cel = goalOn(d.goals, d.today, d.weightKg);
  const { protein, fat, label } = GOALS[cel.goal];
  const left = target.kcal - t.total.kcal;
  const treningi = d.trainings[d.today] ?? [];
  const liczone = treningi.filter((x) => x.kcal > 0);
  const brak = treningi.find((x) => x.missing);

  const makro = (m: "p" | "f" | "c", k: string, reszta: { sub?: string; rows: { k: string; v: string }[]; note: string }): ReadoutCardItem => {
    const g = target[m];
    const [zjedzone, razem] = [Math.round(t.eaten[m]), Math.round(t.total[m])];
    return {
      k,
      v: String(zjedzone),
      u: `/ ${g ?? "—"} g`,
      pasek: <EatBar className={PASEK} eaten={t.eaten[m]} plan={t.plan[m]} of={g ?? 0} color={MAKRO[m]} label={`${k}: zjedzone ${zjedzone} g, z planem ${razem} g`} />,
      note: `z planem ${razem} g`,
      sub: g === null ? "brak wagi" : (reszta.sub ?? (g > 0 ? `${Math.round((t.eaten[m] / g) * 100)}% celu zjedzone` : "cel 0 g")),
      tip: g === null ? { rows: [], note: "Podaj wagę w Ustawieniach, a policzymy cele białka, tłuszczu i węgli." } : { rows: reszta.rows, note: reszta.note },
    };
  };
  const naKg = (g: number | null, mnoznik: number) => `${g} g${cel.own ? "" : ` · ${dec(mnoznik)} g na kg`}`;
  const brakBialka = Math.max(0, (target.p ?? 0) - t.total.p);
  const zaTrening = (target.c ?? 0) - (target.baseC ?? 0);

  return [
    {
      k: "Zjedzone",
      v: fmt(t.eaten.kcal),
      u: `/ ${fmt(target.kcal)} kcal`,
      pasek: <EatBar className={PASEK} eaten={t.eaten.kcal} plan={t.plan.kcal} of={target.kcal} label={`Zjedzone ${t.eaten.kcal} kcal, z planem ${t.total.kcal} kcal`} />,
      note: `z planem ${fmt(t.total.kcal)} kcal`,
      sub: t.count ? `${t.eatenCount} z ${t.count} pozycji zjedzone` : "talerz jest pusty",
      tip: { rows: [{ k: "Zaplanowane, niezjedzone", v: `${fmt(t.plan.kcal)} kcal` }], note: "Pełny pasek: zjedzone. Kreskowany: zaplanowane na dziś, jeszcze niezjedzone." },
    },
    {
      k: "Zapotrzebowanie",
      v: fmt(target.kcal),
      u: "kcal",
      note: target.training
        ? `${fmt(target.base)} + ${fmt(target.training)} ${liczone.length > 1 ? "sport" : { run: "z biegu", gym: "z siłowni", other: "sport" }[liczone[0].kind]}`
        : brak
          ? `trening: brak ${brak.missing === "weight" ? "wagi" : brak.kind === "run" ? "km" : "czasu"}`
          : "dziś bez treningu",
      noteTone: target.training || brak ? "warn" : undefined,
      sub: `cel: ${label.toLowerCase()}`,
      tip: {
        rows: [
          { k: "Podstawa", v: `${fmt(cel.baseKcal)} kcal` },
          ...(cel.goal === "keep" ? [] : [{ k: label, v: `${target.base < cel.baseKcal ? "−" : "+"}${fmt(Math.abs(target.base - cel.baseKcal))} kcal` }]),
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
      sub: wolne.length === 0 ? "wszystkie posiłki zaplanowane" : wolne.length === 1 ? WOLNY[wolne[0]] : plPlural(wolne.length, "wolny posiłek", "wolne posiłki", "wolnych posiłków"),
      tip: {
        rows: [
          { k: "Zapotrzebowanie", v: `${fmt(target.kcal)} kcal` },
          { k: "Zjedzone", v: `−${fmt(t.eaten.kcal)} kcal` },
          { k: "Zaplanowane", v: `−${fmt(t.plan.kcal)} kcal` },
        ],
        note: left >= 0 ? "Tyle zmieści się jeszcze w wolnych posiłkach." : "Zjedzone i plan są ponad zapotrzebowanie.",
      },
    },
    makro("p", "Białko", {
      rows: [
        { k: "Cel", v: naKg(target.p, protein) },
        { k: "Brakuje po planie", v: `${fmt(brakBialka)} g` },
      ],
      note: brakBialka >= 1 && wolne.length === 1 ? `${mealOf(wolne[0]).label} może to dobić.` : "Pełny pasek: zjedzone, kreskowany: plan.",
    }),
    makro("f", "Tłuszcz", { rows: [{ k: "Cel", v: naKg(target.f, fat) }], note: "Pełny pasek: zjedzone, kreskowany: plan." }),
    makro("c", "Węgle", {
      sub: zaTrening ? `+${zaTrening} g za trening` : undefined,
      rows: [
        { k: "Cel bazowy", v: `${target.baseC} g` },
        { k: "Za trening", v: `+${zaTrening} g` },
      ],
      note: "Dodatkowe kcal z treningu idą w węglowodany (1 g na 4 kcal).",
    }),
  ];
}

export function TodayView({ data: zSerwera, openAdd }: { data: FoodData; openAdd: boolean }) {
  const { replace } = useRouter();
  const { data, library, index, save, shop } = useFoodSave(zSerwera);
  // Bez posiłku okno zaczyna od pierwszego wolnego
  const [okno, setOkno] = useState<{ tab: "recipe" | "product"; meal?: Meal } | null>(null);
  // ?dodaj=1 otwiera okno, także na otwartym już ekranie (Ctrl K).
  // Next (cacheComponents) trzyma opuszczony ekran razem ze stanem, więc przy wyjściu okno się zamyka.
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- adres otwiera okno raz na wejście, a powrót na ekran to też wejście
    if (openAdd) setOkno({ tab: "recipe" });
    return () => setOkno(null);
  }, [openAdd]);
  function zamknij() {
    setOkno(null);
    if (openAdd) replace("/odzywianie", { scroll: false });
  }

  const target = dayTarget(data, data.today);
  const totals = dayTotals(data.entries, data.today, data.today, index);
  const left = target.kcal - totals.total.kcal;
  const wolne = MEALS.filter((m) => !mealEntries(data.entries, data.today, m.key).length).map((m) => m.key);

  const dodajPrzepis = (r: Recipe, meal: Meal) => {
    const zostanie = left - Math.round(recipeMacro(r, index.products).kcal);
    void save(
      [{ op: "add", date: data.today, meal, recipeId: r.id, qty: 1 }],
      `„${r.name}” na ${mealOf(meal).acc} · ${zostanie >= 0 ? `zostanie ${fmt(zostanie)}` : `ponad o ${fmt(-zostanie)}`} kcal`,
    );
  };

  const [trening, ...inne] = (data.trainings[data.today] ?? []).filter((t) => t.kcal > 0);
  const zTreningu = !trening
    ? ""
    : inne.length
      ? ` · treningi dokładają ${fmt(target.training)} kcal`
      : ` · ${{ run: "bieg", gym: "siłownia", other: trening.title.toLowerCase() }[trening.kind]} o ${formatClockTime(Math.floor(trening.startMin / 60), trening.startMin % 60, data.clock)} dokłada ${fmt(target.training)} kcal`;

  return (
    <FoodPage
      view="dzis"
      kicker={`${DNI[weekdayOf(data.today)]} ${dm(data.today)} · ${GOALS[goalOn(data.goals, data.today, data.weightKg).goal].label}`}
      lead={`${fmt(totals.eaten.kcal)} z ${fmt(target.kcal)} kcal · ${left >= 0 ? `zostało ${fmt(left)}` : `ponad o ${fmt(-left)}`}${zTreningu}`}
      action={
        <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => setOkno({ tab: "recipe" })}>
          <Plus aria-hidden="true" className="size-[15px]" />
          Dodaj posiłek
        </Button>
      }
    >
      <PendingBar data={data} index={index} save={save} />
      <div className={cn("[animation-delay:60ms]", WEJSCIE)}>
        <MoneyReadouts label="Bilans kalorii dziś" items={odczyt(data, target, totals, wolne)} />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-4">
          <Plate data={data} index={index} target={target} totals={totals} save={save} onAddRecipe={dodajPrzepis} onOpen={(tab, meal) => setOkno({ tab, meal })} />
          <div className="grid grid-cols-2 gap-4 max-[1280px]:grid-cols-1">
            <DayBalance data={data} target={target} totals={totals} />
            <WeekChart data={data} index={index} />
          </div>
        </div>
        <TodaySide data={data} index={index} target={target} shop={shop} onAddRecipe={dodajPrzepis} />
      </div>
      {okno && (
        <AddMealDialog
          data={data}
          library={library}
          index={index}
          need={target.kcal}
          left={left}
          start={{ tab: okno.tab, meal: okno.meal ?? wolne[0] ?? "sn" }}
          onClose={zamknij}
          onAdd={(op, tekst) => {
            zamknij();
            void save([op], tekst);
          }}
        />
      )}
    </FoodPage>
  );
}
