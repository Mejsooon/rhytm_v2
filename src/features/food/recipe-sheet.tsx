"use client";

// Recipe sheet (CMNutritionRecipes .nr-sh): servings recompute amounts and macro, below "Dodaj do dziś" and "Do planu".
import { useState } from "react";
import { CalendarIcon, Ellipsis, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { NumberTicker } from "@/components/ui/number-ticker";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { inMonth } from "@/features/money/model";
import { DAYS } from "@/features/projects/model";
import { MENU, MENU_ITEM } from "@/features/projects/projects-table";
import { useReturnFocus } from "@/components/use-return-focus";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { cn } from "@/lib/utils";
import { MealTile } from "./food-ui";
import { amountText, fmt, MACRO_COLORS, portions } from "./format";
import { itemGrams, mealOf, recipeMacro, times, type EntryOp, type FoodData, type FoodIndex, type Meal, type Recipe } from "./model";
import { FavButton, ingredients } from "./recipes-table";
import { MacroName, MealSeg, PortionStepper } from "./to-today-dialog";

const ROW = "grid h-10 grid-cols-[16px_minmax(0,1fr)_auto_48px] items-center gap-2.5 border-t border-black/[.07] px-3";
const NUMBER = "text-right font-mono text-[12.5px] whitespace-nowrap tabular-nums";
const SEGMENT = "h-8 flex-1 shrink px-1 text-[12.5px]";

export function RecipeSheet({
  data,
  index,
  recipe: r,
  onFavorite,
  onEdit,
  onDelete,
  onAdd,
  onClose,
}: {
  data: FoodData;
  index: FoodIndex;
  recipe: Recipe;
  onFavorite: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onAdd: (op: EntryOp, text: string) => void;
  onClose: () => void;
}) {
  const focusFirst = useReturnFocus();
  const [servings, setServings] = useState(1);
  // Ingredients ticked as "mam", only while the sheet is open
  const [have, setHave] = useState<string[]>([]);
  const [meal, setMeal] = useState<Meal>(r.meal);
  // The next 5 days, also past the end of the week; as in the mockup the day after tomorrow is selected
  const days = [1, 2, 3, 4, 5].map((n) => addDays(data.today, n));
  const [day, setDay] = useState(days[1]);

  const perServing = recipeMacro(r, index.products);
  const m = times(perServing, servings);
  const grams = perServing.grams * servings;

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        {...focusFirst}
        onOpenAutoFocus={(e) => {
          focusFirst.onOpenAutoFocus(e);
          // Focus on the sheet, not on the star
          e.preventDefault();
          (e.target as HTMLElement).focus();
        }}
        className="w-[480px] border-black/[.07] bg-white text-sm leading-5 text-[#18181b]"
      >
        <div className="flex flex-none items-center gap-3.5 border-b border-black/[.07] px-6 pt-5 pb-4">
          <MealTile meal={r.meal} tone="soft" size={48} />
          <div className="min-w-0 flex-1">
            <span className="kk-12 block pr-28">{`:: przepis · ${mealOf(r.meal).label}`}</span>
            <SheetTitle className="m-0 mt-1 mb-0.5 font-[family-name:var(--font-dm-sans)] text-xl leading-[26px] tracking-[-.02em] break-words">{r.name}</SheetTitle>
            <SheetDescription className="m-0 font-mono text-xs leading-5 text-muted-foreground">
              {`${r.timeMin} min · gotowane ${r.cooked}× ${inMonth(data.today.slice(0, 7))} · ${ingredients(r.items.length)}`}
            </SheetDescription>
          </div>
          <span className="absolute top-2.5 right-12 flex items-center gap-1">
            <FavButton on={r.favorite} label={r.favorite ? "Usuń z ulubionych" : "Dodaj do ulubionych"} onClick={onFavorite} />
            {/* modal={false}: a modal menu would block the edit dialog that opens from it */}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="Więcej akcji przepisu" className="size-8 rounded-[6px]">
                  <Ellipsis aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={6} className={cn(MENU, "w-[160px]")}>
                <DropdownMenuItem className={MENU_ITEM} onSelect={onEdit}>
                  Edytuj
                </DropdownMenuItem>
                <DropdownMenuItem className={cn(MENU_ITEM, "text-[#b42318] focus:text-[#b42318]")} onSelect={onDelete}>
                  Usuń
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </span>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pt-4 pb-5">
          <div className="grid flex-none grid-cols-4 rounded-[8px] border border-black/[.07]">
            {(
              [
                ["kcal", m.kcal, "kcal", null],
                ["białko", m.p, "g", MACRO_COLORS.p],
                ["tłuszcz", m.f, "g", MACRO_COLORS.f],
                ["węgle", m.c, "g", MACRO_COLORS.c],
              ] as const
            ).map(([name, v, u, color]) => (
              <span key={name} className="flex min-w-0 flex-col gap-1 border-l border-black/[.07] px-3 py-2.5 first:border-l-0">
                <b className="font-mono text-xl leading-6 font-semibold tracking-[-.02em] whitespace-nowrap">
                  <NumberTicker value={Math.round(v)} format={fmt} />
                  <small className="ml-0.5 text-xs font-normal text-muted-foreground">{u}</small>
                </b>
                <MacroName color={color}>{name}</MacroName>
              </span>
            ))}
          </div>

          <div className="flex flex-none items-center justify-between gap-3">
            <span className="kk-12">Składniki · z bazy produktów</span>
            <PortionStepper label="Liczba porcji" less="Mniej porcji" more="Więcej porcji" min={1} max={8} value={servings} onChange={setServings} />
          </div>
          <ul className="m-0 flex-none list-none rounded-[8px] border border-black/[.07] p-0">
            <li aria-hidden="true" className={cn(ROW, "h-8 rounded-t-[8px] border-t-0 bg-[#fafafa] font-mono text-xs tracking-[.07em] text-muted-foreground uppercase")}>
              <span />
              <span>produkt</span>
              <span>ilość</span>
              <span className="text-right">kcal</span>
            </li>
            {r.items.map((i) => {
              const p = index.products.get(i.productId);
              const name = p?.name ?? "Usunięty produkt";
              const count = servings / r.servings;
              const g = itemGrams(i, index.products) * count;
              const had = have.includes(i.productId);
              return (
                <li key={i.productId} className={ROW}>
                  <Checkbox
                    checked={had}
                    aria-label={`Mam: ${name}`}
                    onCheckedChange={() => setHave(had ? have.filter((id) => id !== i.productId) : [...have, i.productId])}
                    className="cursor-pointer bg-white data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350] [&_svg]:size-[10px] [&_svg]:stroke-[3.5]"
                  />
                  <span title={name} className={cn("truncate text-[13.5px]", had && "text-muted-foreground line-through")}>
                    {name}
                  </span>
                  <span className={NUMBER}>{amountText(g, i.inMeasure ? i.qty * count : null, p)}</span>
                  <span className={cn(NUMBER, "text-muted-foreground")}>{fmt(((p?.per100.kcal ?? 0) * g) / 100)}</span>
                </li>
              );
            })}
            <li className={cn(ROW, "rounded-b-[8px] bg-[#fafafa]")}>
              <span />
              <b className="text-[13.5px] font-semibold">{`Razem · ${portions(servings)}`}</b>
              <span className={NUMBER}>{`${fmt(grams)} g`}</span>
              <b className={cn(NUMBER, "font-semibold")}>{fmt(m.kcal)}</b>
            </li>
          </ul>

          <span className="kk-12 flex-none">Przygotowanie</span>
          {r.steps.length > 0 ? (
            <ol className="m-0 flex flex-none list-none flex-col gap-2.5 p-0">
              {r.steps.map((step, i) => (
                <li key={i} className="grid grid-cols-[24px_minmax(0,1fr)] items-start gap-2.5 text-[13.5px] leading-5">
                  <b aria-hidden="true" className="grid h-5 w-6 place-items-center rounded-[4px] bg-[#f4f4f5] font-mono text-xs font-medium">
                    {i + 1}
                  </b>
                  <span className="break-words">{step}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="m-0 flex-none text-[13px] text-muted-foreground">Kroki dodasz później.</p>
          )}
        </div>

        <div className="flex flex-none flex-col gap-2.5 border-t border-black/[.07] px-6 pt-3.5 pb-4">
          <div className="grid grid-cols-[minmax(0,1fr)_132px] items-center gap-2.5">
            <MealSeg label="Posiłek" value={meal} onChange={setMeal} className="w-full" item={SEGMENT} />
            <Button
              className="gap-1.5 px-0"
              onClick={() => {
                onAdd(
                  { op: "add", date: data.today, meal, recipeId: r.id, qty: servings },
                  `Dodano do dziś · ${mealOf(meal).label}: ${r.name} × ${servings} (${fmt(m.kcal)} kcal)`,
                );
                onClose();
              }}
            >
              <Plus aria-hidden="true" className="size-3.5" />
              Dodaj do dziś
            </Button>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_132px] items-center gap-2.5">
            <ToggleGroup type="single" aria-label="Dzień planu" value={day} onValueChange={(v) => v && setDay(v)} className={cn(SEG, "w-full")}>
              {days.map((d) => (
                <ToggleGroupItem key={d} value={d} aria-label={`${DAYS[weekdayOf(d)]} ${d.slice(8)}.${d.slice(5, 7)}`} className={cn(SEG_ITEM, SEGMENT)}>
                  {DAYS[weekdayOf(d)].replace(".", "")}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <Button
              variant="outline"
              className="gap-1.5 border-black/10 bg-white px-0"
              onClick={() => {
                onAdd(
                  { op: "add", date: day, meal, recipeId: r.id, qty: servings },
                  `W planie: ${DAYS[weekdayOf(day)].replace(".", "")} ${day.slice(8)}.${day.slice(5, 7)} · ${mealOf(meal).label} — ${r.name} × ${servings}`,
                );
                onClose();
              }}
            >
              <CalendarIcon aria-hidden="true" className="size-3.5" />
              Do planu
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
