"use client";

// "Ostatnio dodane" under the button beside the title on Recipes (CMNutritionRecipes): new recipes and products
import { HeadingPanel } from "@/components/page-heading";
import { dm } from "@/features/projects/model";
import { cn } from "@/lib/utils";
import { MealTile } from "./food-ui";
import { fmt } from "./format";
import { mealOf, type FoodData } from "./model";

const ITEM = "grid min-h-14 grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-2.5 border-t border-black/[.07] px-5 py-1.5 first:border-t-0";

export function RecentPanel({ data, addedId }: { data: FoodData; addedId: string | null }) {
  const recent = [
    ...data.recipes.map((r) => ({ id: r.id, name: r.name, description: `przepis · ${mealOf(r.meal).label}`, meal: r.meal, at: r.createdAt })),
    ...data.products.map((p) => ({ id: p.id, name: p.name, description: `produkt · ${fmt(p.per100.kcal)} kcal / 100 ${p.unit}`, meal: null, at: p.createdAt ?? "" })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 5);

  return (
    <HeadingPanel
      label="Ostatnio dodane"
      emptyReason={recent.length ? undefined : "Tu pojawią się nowe przepisy i produkty"}
      title={<b>Ostatnio dodane</b>}
      ask={{ detail: recent.map((x) => x.name).join(", ") }}
      className="w-[400px]"
    >
      <ul className="m-0 flex list-none flex-col p-0">
        {recent.map((x) => {
          // shortcut: the day added is in UTC, so just after midnight it shows yesterday; make it exact when FoodData
          // gets a timezone
          const day = x.at.slice(0, 10);
          return (
            <li key={x.id} className={cn(ITEM, x.id === addedId && "bg-[#f3f7f4]")}>
              {x.meal ? (
                <MealTile meal={x.meal} tone="soft" />
              ) : (
                <span aria-hidden="true" className="grid size-7 place-items-center rounded-[6px] border border-black/[.07] bg-[#f4f4f5] font-mono text-xs font-medium text-[#3f3f46]">
                  {x.name.slice(0, 2)}
                </span>
              )}
              <span className="flex min-w-0 flex-col">
                <b title={x.name} className="truncate text-sm leading-5 font-medium">
                  {x.name}
                </b>
                <small className="truncate text-xs leading-4 text-muted-foreground">{x.description}</small>
              </span>
              <span className="font-mono text-xs whitespace-nowrap text-muted-foreground">{x.id === addedId || day === data.today ? "dziś" : dm(day)}</span>
            </li>
          );
        })}
      </ul>
    </HeadingPanel>
  );
}
