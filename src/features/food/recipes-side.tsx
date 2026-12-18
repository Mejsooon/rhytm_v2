"use client";

// Right column of recipes (CMNutritionRecipes, aside): 04 most often cooked, 05 recently added, 06 how we count macro
import { MONTHS } from "@/components/controls/calendar-math";
import { Progress } from "@/components/ui/progress";
import { dm } from "@/features/projects/model";
import { cn } from "@/lib/utils";
import { fmt, MealTile, PANEL, ENTRANCE } from "./food-ui";
import { mealOf, type FoodData } from "./model";
import { FOOTER } from "./recipes-table";

const HEADER = "flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5";
const LIST = "m-0 flex list-none flex-col px-3 pt-2 pb-3";
const ITEM = "grid min-h-12 grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-2.5 border-t border-black/[.07] px-3 py-1.5 first:border-t-0";
const EMPTY = "m-0 px-6 py-4 text-[13px] leading-5 text-muted-foreground";

export function RecipesSide({ data, addedId }: { data: FoodData; addedId: string | null }) {
  const day = Number(data.today.slice(8));
  const top = data.recipes
    .filter((r) => r.cooked > 0)
    .sort((a, b) => b.cooked - a.cooked)
    .slice(0, 5);
  const recent = [
    ...data.recipes.map((r) => ({ id: r.id, name: r.name, description: `przepis · ${mealOf(r.meal).label}`, meal: r.meal, at: r.createdAt })),
    ...data.products.map((p) => ({ id: p.id, name: p.name, description: `produkt · ${fmt(p.per100.kcal)} kcal / 100 ${p.unit}`, meal: null, at: p.createdAt ?? "" })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 5);

  return (
    <aside className="flex min-w-0 flex-col gap-4">
      <section aria-labelledby="top-t" className={cn(PANEL, ENTRANCE, "[animation-delay:100ms]")}>
        <div className={cn(HEADER, "gap-2 pr-4")}>
          <span id="top-t" className="kk whitespace-nowrap">
            {":: 04 · "}
            <b>Najczęściej gotowane</b>
          </span>
          <span className="kk truncate">{MONTHS[Number(data.today.slice(5, 7)) - 1]}</span>
        </div>
        {top.length > 0 ? (
          <ul className={LIST}>
            {top.map((r) => (
              <li key={r.id} className={ITEM}>
                <MealTile meal={r.meal} tone="soft" />
                <span className="flex min-w-0 flex-col">
                  <b title={r.name} className="truncate text-[13.5px] leading-5 font-medium">
                    {r.name}
                  </b>
                  <Progress
                    aria-hidden="true"
                    value={(r.cooked / top[0].cooked) * 100}
                    className="mt-[5px] h-1.5 bg-black/[.06] *:data-[slot=progress-indicator]:animate-[rh-fill_.8s_cubic-bezier(.16,1,.3,1)_backwards] *:data-[slot=progress-indicator]:rounded-full *:data-[slot=progress-indicator]:bg-[#3f7350]"
                  />
                </span>
                <span className="font-mono text-[12.5px] whitespace-nowrap">{`${r.cooked}×`}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={EMPTY}>Zjedz posiłek z przepisu, a pojawi się tutaj.</p>
        )}
        <p className={FOOTER}>{`z odhaczonych posiłków · ${day > 1 ? "1–" : ""}${day}.${data.today.slice(5, 7)}`}</p>
      </section>

      <section aria-labelledby="new-t" className={cn(PANEL, ENTRANCE, "[animation-delay:140ms]")}>
        <div className={HEADER}>
          <span id="new-t" className="kk whitespace-nowrap">
            {":: 05 · "}
            <b>Ostatnio dodane</b>
          </span>
        </div>
        {recent.length > 0 ? (
          <ul className={LIST}>
            {recent.map((x) => {
              // shortcut: the day added is in UTC, so just after midnight it shows yesterday; make it exact when
              // FoodData gets a timezone
              const dayEntries = x.at.slice(0, 10);
              return (
                <li key={x.id} className={cn(ITEM, x.id === addedId && "rounded-[6px] bg-[#f3f7f4]")}>
                  {x.meal ? (
                    <MealTile meal={x.meal} tone="soft" />
                  ) : (
                    <span aria-hidden="true" className="grid size-7 place-items-center rounded-[6px] border border-black/[.07] bg-[#f4f4f5] font-mono text-[11px] font-medium text-[#3f3f46]">
                      {x.name.slice(0, 2)}
                    </span>
                  )}
                  <span className="flex min-w-0 flex-col">
                    <b title={x.name} className="truncate text-[13.5px] leading-5 font-medium">
                      {x.name}
                    </b>
                    <small className="truncate text-xs leading-4 text-muted-foreground">{x.description}</small>
                  </span>
                  <span className="font-mono text-xs whitespace-nowrap text-muted-foreground">{x.id === addedId || dayEntries === data.today ? "dziś" : dm(dayEntries)}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={EMPTY}>Tu zobaczysz nowe przepisy i produkty.</p>
        )}
      </section>

      <section aria-labelledby="how-t" className={cn(PANEL, ENTRANCE, "[animation-delay:180ms]")}>
        <div className={HEADER}>
          <span id="how-t" className="kk whitespace-nowrap">
            {":: 06 · "}
            <b>Jak liczymy makro</b>
          </span>
        </div>
        <div className="flex flex-col gap-2 px-6 pt-3.5 pb-4 text-[13px] leading-5 text-[#52525b]">
          <span>
            Przepis to lista produktów z gramami. Makro porcji = suma{" "}
            <code className="rounded-[4px] bg-[#f4f4f5] px-[5px] py-px font-mono text-xs text-[#18181b]">g × wartość / 100</code>, podzielona przez liczbę porcji.
          </span>
          <span>Popraw produkt w bazie, a przeliczą się wszystkie przepisy, w których jest.</span>
          <span className="text-xs text-muted-foreground">Wartości produktów: USDA FoodData Central</span>
        </div>
      </section>
    </aside>
  );
}
