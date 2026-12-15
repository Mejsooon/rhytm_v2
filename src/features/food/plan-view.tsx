"use client";

// Ekran „Odżywianie / plan” (CMNutritionPlan): odczyt, siatka tygodnia, lista zakupów i makro tygodnia
import { useLayoutEffect, useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, ShoppingCart } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { LearnReadouts } from "@/features/learn/readouts";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { FoodPage, PANEL, WEJSCIE } from "./food-ui";
import { copyGaps, MAKS_TYGODNI_W_PRZOD, type FoodData } from "./model";
import { PlanGrid } from "./plan-grid";
import { dayDate, items, planDays, planReadout, toneOf, TONES, weekAverage, weekRange } from "./plan-model";
import { defaultPeriod, periodDays, shoppingRows, type Period } from "./shopping";
import { ShoppingList } from "./shopping-list";
import { useFoodSave } from "./use-food-save";
import { WeekMacro } from "./week-macro";

const STRZALKA = "grid h-[30px] w-8 cursor-pointer place-items-center border-0 bg-transparent p-0 text-[#52525b] outline-none hover:bg-black/[.04] hover:text-[#18181b] focus-visible:shadow-[inset_0_0_0_2px_#18181b] aria-disabled:cursor-not-allowed aria-disabled:opacity-35";
const PRZYCISK = "border-black/10 bg-white text-[13.5px] hover:bg-[#f6f6f6]";
const LEGENDA = [
  ["w normie ±10%", TONES.ok[0]],
  ["poniżej", TONES.lo[0]],
  ["powyżej", TONES.hi[0]],
  ["plan", "repeating-linear-gradient(135deg,#71717a 0 2px,#e4e4e7 2px 4px)"],
] as const;

export function PlanView({ data: zSerwera }: { data: FoodData }) {
  const { data, library, index, save, shop } = useFoodSave(zSerwera);
  const router = useRouter();
  const [wczytuje, startTydzien] = useTransition();
  // Tydzień pokazany w strzałkach od razu, zanim przyjdą jego dane; następne kliknięcie liczy się od niego
  const [tydzien, pokazTydzien] = useOptimistic(data.week);
  // Wybrany okres zakupów obowiązuje w tym tygodniu; w innym wraca domyślny
  const [wybrany, setWybrany] = useState<{ week: number; period: Period } | null>(null);
  useLayoutEffect(() => () => setWybrany(null), []);
  const okres = wybrany?.week === data.week ? wybrany.period : defaultPeriod(data);

  const dni = planDays(data, index);
  const zakupy = shoppingRows(data, periodDays(okres, data));
  const [pierwszy, ostatni] = [periodDays(okres, data)[0], periodDays(okres, data).at(-1)!];
  const okresTekst = pierwszy === ostatni ? dayDate(pierwszy) : `${dayDate(pierwszy)} – ${dayDate(ostatni)}`;
  const luki = copyGaps(data, dni.map((x) => x.date));
  const pusty = dni.every((x) => x.empty);
  const zakres = weekRange(data, data.week);
  const poprzedni = weekRange(data, data.week - 1);
  const sr = weekAverage(dni);

  const idz = (week: number) =>
    startTydzien(() => {
      pokazTydzien(week);
      router.push(week ? `/odzywianie/plan?tydzien=${week}` : "/odzywianie/plan", { scroll: false });
    });
  const skopiuj = () => void save(luki.ops, `Skopiowano z ${poprzedni}: ${plPlural(luki.meals, "posiłek", "posiłki", "posiłków")}`);
  const doListy = () => {
    const lista = document.getElementById("lista");
    lista?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    lista?.focus({ preventScroll: true });
    toast(`Lista zakupów ${okresTekst}: ${items(zakupy.length)} (${zakupy.filter((r) => r.atHome).length} w domu)`);
  };

  return (
    <FoodPage
      view="plan"
      kicker={`plan · ${zakres}`}
      lead={`${dni.filter((x) => x.totals.full).length} z 7 dni zaplanowanych · lista zakupów ${items(zakupy.length)}`}
      action={
        <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={doListy}>
          <ShoppingCart aria-hidden="true" className="size-[15px]" />
          Wygeneruj listę zakupów
        </Button>
      }
    >
      {/* Pasek średnich kcal ma kolor normy, jak w siatce */}
      <div
        style={{ "--kcal": TONES[toneOf(sr.kcal, sr.need)][0] } as React.CSSProperties}
        className={cn("[animation-delay:30ms] [&_section>*:nth-child(2)_[data-slot=progress-indicator]]:bg-(--kcal)", WEJSCIE)}
      >
        <LearnReadouts items={planReadout(data, index, dni, zakupy, okresTekst)} label="Podsumowanie tygodnia" />
      </div>

      <section aria-labelledby="wk-t" aria-busy={wczytuje} className={cn(PANEL, "[animation-delay:60ms]", WEJSCIE)}>
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
          <span className="flex min-w-0 items-center gap-3">
            <span id="wk-t" className="kk whitespace-nowrap">
              {":: 02 · "}
              <b>Tydzień</b>
            </span>
            <span className="inline-flex h-8 items-center overflow-hidden rounded-[6px] border border-black/10 bg-white">
              <button type="button" aria-label="Poprzedni tydzień" className={STRZALKA} onClick={() => idz(tydzien - 1)}>
                <ChevronLeft aria-hidden="true" className="size-[15px]" />
              </button>
              <b aria-live="polite" className="min-w-[92px] px-1.5 text-center font-mono text-[12.5px] font-medium whitespace-nowrap">
                {weekRange(data, tydzien)}
              </b>
              <button type="button" aria-label="Następny tydzień" aria-disabled={tydzien >= MAKS_TYGODNI_W_PRZOD} className={STRZALKA} onClick={() => tydzien < MAKS_TYGODNI_W_PRZOD && idz(tydzien + 1)}>
                <ChevronRight aria-hidden="true" className="size-[15px]" />
              </button>
            </span>
            {tydzien !== 0 && (
              <Button variant="outline" size="sm" className={PRZYCISK} onClick={() => idz(0)}>
                Ten tydzień
              </Button>
            )}
            {luki.meals > 0 && !pusty && (
              <Button variant="ghost" size="sm" title={`Wypełni tylko puste posiłki: ${luki.meals}`} className="text-[13.5px]" onClick={skopiuj}>
                Uzupełnij z poprzedniego
              </Button>
            )}
          </span>
          <span className="inline-flex gap-3.5 font-mono text-[11px] tracking-[.04em] whitespace-nowrap text-muted-foreground uppercase">
            {LEGENDA.map(([t, background]) => (
              <span key={t} className="inline-flex items-center gap-1.5">
                <i className="size-2 rounded-[2px]" style={{ background }} />
                {t}
              </span>
            ))}
          </span>
        </div>

        <div className={cn("transition-opacity", wczytuje && "opacity-60")}>
          {pusty && (
            <div className="flex items-center justify-between gap-4 border-b border-black/[.07] bg-[#f6faf7] px-6 py-4">
              <div className="flex flex-col gap-0.5">
                <b className="text-[15px] font-medium">{data.week < 0 ? "W tym tygodniu nie było planu" : `Tydzień ${zakres} jest pusty`}</b>
                <span className="text-[13px] leading-[18px] text-[#52525b]">
                  {data.week < 0
                    ? "Posiłki można poprawiać do 7 dni wstecz."
                    : luki.meals
                      ? `Skopiuj posiłki z ${poprzedni} albo dodaj je w siatce.`
                      : "Poprzedni tydzień też jest pusty. Dodaj posiłki w siatce."}
                </span>
              </div>
              {luki.meals > 0 && <Button onClick={skopiuj}>Skopiuj poprzedni tydzień</Button>}
            </div>
          )}
          <PlanGrid data={data} index={index} library={library} days={dni} onSave={(ops, tekst) => void save(ops, tekst)} />
        </div>
        <p className="m-0 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 text-muted-foreground">
          {"przeciągnij kartę na inny dzień albo użyj „…” · miniony dzień poprawisz przez 7 dni · trening dokłada kcal ponad spoczynek · "}
          <Link href="/sport" className="text-inherit underline">
            z Sportu
          </Link>
        </p>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)_380px] items-start gap-4 max-[1100px]:grid-cols-1">
        <ShoppingList data={data} rows={zakupy} period={okres} periodText={okresTekst} onPeriod={(period) => setWybrany({ week: data.week, period })} onShop={(id, zmiana, tekst) => void shop(id, zmiana, tekst)} />
        <WeekMacro data={data} days={dni} />
      </div>
    </FoodPage>
  );
}
