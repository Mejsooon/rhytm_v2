"use client";

// Panel przepisu (CMNutritionRecipes .nr-sh): porcje przeliczają ilości i makro, niżej „Dodaj do dziś” i „Do planu”.
import { useState } from "react";
import { CalendarIcon, Ellipsis, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { NumberTicker } from "@/components/ui/number-ticker";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { wMiesiacu } from "@/features/money/model";
import { DNI } from "@/features/projects/model";
import { MENU, POZYCJA } from "@/features/projects/projects-table";
import { useReturnFocus } from "@/features/sport/sport-dialog";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { cn } from "@/lib/utils";
import { amountText, fmt, MAKRO, MealTile, portions } from "./food-ui";
import { itemGrams, mealOf, recipeMacro, times, type EntryOp, type FoodData, type FoodIndex, type Meal, type Recipe } from "./model";
import { FavButton, skladniki } from "./recipes-table";
import { MacroName, MealSeg, PortionStepper } from "./to-today-dialog";

const WIERSZ = "grid h-10 grid-cols-[16px_minmax(0,1fr)_auto_48px] items-center gap-2.5 border-t border-black/[.07] px-3";
const LICZBA = "text-right font-mono text-[12.5px] whitespace-nowrap tabular-nums";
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
  onAdd: (op: EntryOp, tekst: string) => void;
  onClose: () => void;
}) {
  const fokus = useReturnFocus();
  const [porcje, setPorcje] = useState(1);
  // Składniki odhaczone jako „mam”, tylko na czas otwarcia panelu
  const [mam, setMam] = useState<string[]>([]);
  const [meal, setMeal] = useState<Meal>(r.meal);
  // 5 następnych dni, także gdy wychodzą poza tydzień; jak w makiecie zaznaczony jest pojutrze
  const dni = [1, 2, 3, 4, 5].map((n) => addDays(data.today, n));
  const [dzien, setDzien] = useState(dni[1]);

  const naPorcje = recipeMacro(r, index.products);
  const m = times(naPorcje, porcje);
  const gramy = naPorcje.grams * porcje;

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        {...fokus}
        onOpenAutoFocus={(e) => {
          fokus.onOpenAutoFocus(e);
          // Fokus na panelu, a nie na gwiazdce
          e.preventDefault();
          (e.target as HTMLElement).focus();
        }}
        className="w-[480px] border-black/[.07] bg-white text-sm leading-5 text-[#18181b]"
      >
        <div className="flex flex-none items-center gap-3.5 border-b border-black/[.07] px-6 pt-5 pb-4">
          <MealTile meal={r.meal} tone="soft" size={48} />
          <div className="min-w-0 flex-1">
            <span className="kk block pr-28">{`:: przepis · ${mealOf(r.meal).label}`}</span>
            <SheetTitle className="m-0 mt-1 mb-0.5 font-[family-name:var(--font-dm-sans)] text-xl leading-[26px] tracking-[-.02em] break-words">{r.name}</SheetTitle>
            <SheetDescription className="m-0 font-mono text-[11.5px] leading-5 text-muted-foreground">
              {`${r.timeMin} min · gotowane ${r.cooked}× ${wMiesiacu(data.today.slice(0, 7))} · ${skladniki(r.items.length)}`}
            </SheetDescription>
          </div>
          <span className="absolute top-2.5 right-12 flex items-center gap-1">
            <FavButton on={r.favorite} label={r.favorite ? "Usuń z ulubionych" : "Dodaj do ulubionych"} onClick={onFavorite} />
            {/* modal={false}: menu modalne blokowałoby okno edycji, które się z niego otwiera */}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="Więcej akcji przepisu" className="size-8 rounded-[6px]">
                  <Ellipsis aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={6} className={cn(MENU, "w-[160px]")}>
                <DropdownMenuItem className={POZYCJA} onSelect={onEdit}>
                  Edytuj
                </DropdownMenuItem>
                <DropdownMenuItem className={cn(POZYCJA, "text-[#b42318] focus:text-[#b42318]")} onSelect={onDelete}>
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
                ["białko", m.p, "g", MAKRO.p],
                ["tłuszcz", m.f, "g", MAKRO.f],
                ["węgle", m.c, "g", MAKRO.c],
              ] as const
            ).map(([nazwa, v, u, kolor]) => (
              <span key={nazwa} className="flex min-w-0 flex-col gap-1 border-l border-black/[.07] px-3 py-2.5 first:border-l-0">
                <b className="font-mono text-xl leading-6 font-semibold tracking-[-.02em] whitespace-nowrap">
                  <NumberTicker value={Math.round(v)} format={fmt} />
                  <small className="ml-0.5 text-[11px] font-normal text-muted-foreground">{u}</small>
                </b>
                <MacroName color={kolor}>{nazwa}</MacroName>
              </span>
            ))}
          </div>

          <div className="flex flex-none items-center justify-between gap-3">
            <span className="kk">Składniki · z bazy produktów</span>
            <PortionStepper label="Liczba porcji" less="Mniej porcji" more="Więcej porcji" min={1} max={8} value={porcje} onChange={setPorcje} />
          </div>
          <ul className="m-0 flex-none list-none rounded-[8px] border border-black/[.07] p-0">
            <li aria-hidden="true" className={cn(WIERSZ, "h-8 rounded-t-[8px] border-t-0 bg-[#fafafa] font-mono text-[11px] tracking-[.07em] text-muted-foreground uppercase")}>
              <span />
              <span>produkt</span>
              <span>ilość</span>
              <span className="text-right">kcal</span>
            </li>
            {r.items.map((i) => {
              const p = index.products.get(i.productId);
              const nazwa = p?.name ?? "Usunięty produkt";
              const ile = porcje / r.servings;
              const g = itemGrams(i, index.products) * ile;
              const jest = mam.includes(i.productId);
              return (
                <li key={i.productId} className={WIERSZ}>
                  <Checkbox
                    checked={jest}
                    aria-label={`Mam: ${nazwa}`}
                    onCheckedChange={() => setMam(jest ? mam.filter((id) => id !== i.productId) : [...mam, i.productId])}
                    className="cursor-pointer bg-white data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350] [&_svg]:size-[10px] [&_svg]:stroke-[3.5]"
                  />
                  <span title={nazwa} className={cn("truncate text-[13.5px]", jest && "text-muted-foreground line-through")}>
                    {nazwa}
                  </span>
                  <span className={LICZBA}>{amountText(g, i.inMeasure ? i.qty * ile : null, p)}</span>
                  <span className={cn(LICZBA, "text-muted-foreground")}>{fmt(((p?.per100.kcal ?? 0) * g) / 100)}</span>
                </li>
              );
            })}
            <li className={cn(WIERSZ, "rounded-b-[8px] bg-[#fafafa]")}>
              <span />
              <b className="text-[13.5px] font-semibold">{`Razem · ${portions(porcje)}`}</b>
              <span className={LICZBA}>{`${fmt(gramy)} g`}</span>
              <b className={cn(LICZBA, "font-semibold")}>{fmt(m.kcal)}</b>
            </li>
          </ul>

          <span className="kk flex-none">Przygotowanie</span>
          {r.steps.length > 0 ? (
            <ol className="m-0 flex flex-none list-none flex-col gap-2.5 p-0">
              {r.steps.map((krok, i) => (
                <li key={i} className="grid grid-cols-[24px_minmax(0,1fr)] items-start gap-2.5 text-[13.5px] leading-5">
                  <b aria-hidden="true" className="grid h-5 w-6 place-items-center rounded-[4px] bg-[#f4f4f5] font-mono text-[11px] font-medium">
                    {i + 1}
                  </b>
                  <span className="break-words">{krok}</span>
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
                  { op: "add", date: data.today, meal, recipeId: r.id, qty: porcje },
                  `Dodano do dziś · ${mealOf(meal).label}: ${r.name} × ${porcje} (${fmt(m.kcal)} kcal)`,
                );
                onClose();
              }}
            >
              <Plus aria-hidden="true" className="size-3.5" />
              Dodaj do dziś
            </Button>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_132px] items-center gap-2.5">
            <ToggleGroup type="single" aria-label="Dzień planu" value={dzien} onValueChange={(v) => v && setDzien(v)} className={cn(SEG, "w-full")}>
              {dni.map((d) => (
                <ToggleGroupItem key={d} value={d} aria-label={`${DNI[weekdayOf(d)]} ${d.slice(8)}.${d.slice(5, 7)}`} className={cn(SEG_ITEM, SEGMENT)}>
                  {DNI[weekdayOf(d)].replace(".", "")}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <Button
              variant="outline"
              className="gap-1.5 border-black/10 bg-white px-0"
              onClick={() => {
                onAdd(
                  { op: "add", date: dzien, meal, recipeId: r.id, qty: porcje },
                  `W planie: ${DNI[weekdayOf(dzien)].replace(".", "")} ${dzien.slice(8)}.${dzien.slice(5, 7)} · ${mealOf(meal).label} — ${r.name} × ${porcje}`,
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
