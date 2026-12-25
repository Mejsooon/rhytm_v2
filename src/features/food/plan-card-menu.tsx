"use client";

// Meal card in the grid and its "…" menu: state of a past meal, amount, move, copy and delete (CMNutritionPlan .np-cd,
// .np-mn)
import { useLayoutEffect, useState, type CSSProperties, type DragEvent } from "react";
import { Check, Ellipsis, Minus, Plus, Trash2 } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { recipeColor } from "./food-ui";
import { dec, fmt, portions } from "./format";
import { measureText } from "./measures";
import { canEdit, entryValue, MAX_WEEKS_AHEAD, mealOf, weekDays, type Entry, type EntryOp, type FoodData, type FoodIndex, type Meal } from "./model";
import { dayDate, dayShort, stepAmount, times } from "./plan-model";

export const POPOVER = "flex flex-col gap-0.5 rounded-[8px] border-black/[.07] p-1.5";
export const HEADER = "px-1.5 pt-1 pb-0.5 font-mono text-xs leading-4 tracking-[.07em] text-muted-foreground uppercase";
export const ITEM =
  "flex h-[30px] w-full flex-none cursor-pointer items-center gap-2 rounded-[4px] border-0 bg-transparent px-1.5 text-left text-[13px] whitespace-nowrap text-[#18181b] no-underline outline-none hover:bg-black/[.04] focus-visible:shadow-[inset_0_0_0_2px_#18181b]";
export const SWATCH = "mr-0.5 size-2 flex-none rounded-[2px]";
const STEP_BUTTON =
  "grid h-7 w-[30px] cursor-pointer place-items-center rounded-[6px] border border-black/10 bg-white p-0 outline-none hover:bg-black/[.04] focus-visible:shadow-[0_0_0_2px_#18181b] aria-disabled:cursor-not-allowed aria-disabled:opacity-35";

// The add button in the cell; it gets focus when the card leaves the plan
export const addKey = (date: IsoDate, meal: Meal) => `${date}-${meal}`;

export function PlanCard({
  entry: e,
  data,
  index,
  dragged,
  onSave,
  onDrag,
}: {
  entry: Entry;
  data: FoodData;
  index: FoodIndex;
  dragged: boolean;
  onSave: (ops: EntryOp[], text: string) => void;
  onDrag: (e: Entry | null) => void;
}) {
  const [open, setOpen] = useState(false);
  // cacheComponents keeps the screen you left: it comes back without the menu open
  useLayoutEffect(() => () => setOpen(false), []);

  const value = entryValue(e, index);
  const product = e.productId ? index.products.get(e.productId) : undefined;
  const past = e.date < data.today;
  const eaten = e.status === "eaten";
  const pending = past && e.status === "plan";
  const skipped = e.status === "skipped";
  // A past day can be corrected for 7 days, eaten today is changed on "Dziś"
  const fixable = past && canEdit(e.date, data.today, data.weekStart);
  const upcoming = !past && !eaten;
  const mealLabel = mealOf(e.meal).label;
  const where = `${dayShort(e.date)} · ${mealLabel}`;
  const measure = e.measureQty !== null && product?.measure ? measureText(e.measureQty, product.measure) : null;
  const grams = `${fmt(e.qty)} ${product?.unit ?? "g"}`;

  const save = (op: EntryOp, text: string) => {
    setOpen(false);
    onSave([op], text);
  };
  const step = (direction: 1 | -1) => {
    const next = stepAmount(e, product, direction);
    return (
      <button
        type="button"
        aria-label={direction > 0 ? "Więcej" : "Mniej"}
        aria-disabled={next === null}
        className={STEP_BUTTON}
        onClick={() => next && onSave([{ op: "qty", id: e.id, ...next }], `Zmieniono ilość: ${value.name}`)}
      >
        {direction > 0 ? <Plus aria-hidden="true" className="size-[13px]" /> : <Minus aria-hidden="true" className="size-[13px]" />}
      </button>
    );
  };
  const days = (op: "move" | "duplicate", list: IsoDate[], isNextWeek: boolean) => (
    <div className={cn("grid grid-cols-7 gap-0.5 px-1 pt-0.5 pb-1", isNextWeek && "mt-1")}>
      {list.map((date) => (
        <button
          key={date}
          type="button"
          aria-label={`${op === "move" ? "Przenieś na" : "Duplikuj na"} ${isNextWeek ? dayDate(date) : dayShort(date)} · ${mealLabel}`}
          disabled={date < data.today || (op === "move" && date === e.date)}
          onClick={() => save({ op, id: e.id, date, meal: e.meal }, `„${value.name}” ${op === "move" ? "→ " : "zduplikowane na "}${isNextWeek ? dayDate(date) : dayShort(date)} · ${mealLabel}`)}
          className="h-6 cursor-pointer rounded-[4px] border border-black/10 bg-white p-0 font-mono text-xs text-[#18181b] outline-none hover:border-[#3f7350] hover:bg-[#ecf5ee] focus-visible:shadow-[0_0_0_2px_#18181b] disabled:cursor-not-allowed disabled:border-black/10 disabled:bg-[#fafafa] disabled:opacity-35"
        >
          {isNextWeek ? Number(date.slice(8)) : dayShort(date)}
        </button>
      ))}
    </div>
  );
  const shownWeek = weekDays(data.today, data.weekStart, data.week);
  const nextWeek = data.week < MAX_WEEKS_AHEAD ? weekDays(data.today, data.weekStart, data.week + 1) : null;

  return (
    <div
      role="group"
      aria-label={value.name}
      draggable={upcoming}
      title={`${value.name}${e.recipeId ? "" : " (produkt)"} · ${fmt(value.kcal)} kcal · B ${dec(value.p)} g · T ${dec(value.f)} g · W ${dec(value.c)} g${eaten ? " · zjedzone" : pending ? " · do potwierdzenia" : skipped ? " · pominięte" : ""}`}
      onDragStart={(ev: DragEvent) => {
        ev.dataTransfer.setData("text/plain", value.name);
        ev.dataTransfer.effectAllowed = "move";
        onDrag(e);
      }}
      onDragEnd={() => onDrag(null)}
      className={cn(
        "group/card relative flex h-[46px] flex-none flex-col justify-center rounded-[8px] border border-black/[.07] bg-white px-2 py-[5px] shadow-[0_1px_2px_rgba(0,0,0,.05)] hover:border-black/[.16]",
        upcoming && "cursor-grab",
        eaten && "bg-[#f6f6f5] shadow-none",
        pending && "border-dashed border-[#e0a070] bg-[#fffaf5] shadow-none hover:border-[#e0a070]",
        skipped && "opacity-90",
        dragged && "opacity-40",
      )}
    >
      {/* Clicking the name is a mouse shortcut; the keyboard has "…" */}
      <span
        onClick={fixable ? () => setOpen(true) : undefined}
        className={cn("min-w-0 truncate text-[13px] leading-[18px] font-medium", (eaten || skipped) && "text-muted-foreground", skipped && "line-through", fixable && "cursor-pointer")}
      >
        {value.name}
      </span>
      <span className="flex min-w-0 items-center gap-1 overflow-hidden font-mono text-xs leading-4 whitespace-nowrap text-muted-foreground">
        <i className={SWATCH} style={{ background: e.recipeId ? recipeColor(e.recipeId, data.recipes) : "#a1a1aa" } as CSSProperties} />
        {eaten && <Check role="img" aria-label="zjedzone" strokeWidth={3} className="size-[11px] flex-none text-[#3f7350]" />}
        {`${e.recipeId ? times(e.qty) : (measure ?? grams)} · ${fmt(value.kcal)}`}
      </span>

      {(upcoming || fixable) && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              id={e.id}
              aria-label={`Akcje: ${value.name}, ${where}`}
              className="absolute top-1 right-1 grid size-[22px] after:absolute after:-inset-[3px] cursor-pointer place-items-center rounded-[5px] border-0 bg-white p-0 text-[#52525b] opacity-0 shadow-[0_0_0_1px_rgba(0,0,0,.07),0_1px_2px_rgba(0,0,0,.06)] outline-none group-focus-within/card:opacity-100 group-hover/card:opacity-100 hover:bg-[#f4f4f5] hover:text-[#18181b] focus-visible:shadow-[0_0_0_2px_#3f7350] aria-expanded:bg-[#f4f4f5] aria-expanded:opacity-100"
            >
              <Ellipsis aria-hidden="true" className="size-3.5" />
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            aria-label={`Akcje: ${value.name}, ${where}`}
            className={cn(POPOVER, "w-[228px]")}
            onCloseAutoFocus={(ev) => {
              // The card may have moved to another cell or disappeared together with its button
              ev.preventDefault();
              // A click outside the menu moved focus elsewhere
              if (document.activeElement !== document.body) return;
              (document.getElementById(e.id) ?? document.getElementById(addKey(e.date, e.meal)))?.focus();
            }}
          >
            {fixable && (
              <>
                <span className={HEADER}>Co z tym posiłkiem</span>
                <ToggleGroup
                  type="single"
                  aria-label="Stan posiłku"
                  value={e.status === "plan" ? "" : e.status}
                  onValueChange={(v) => v && save({ op: "status", id: e.id, status: v as Entry["status"] }, `„${value.name}” ${v === "eaten" ? "zjedzone" : "pominięte"} · ${where}`)}
                  className="grid w-full grid-cols-2 gap-1 px-1 pt-0.5 pb-1.5"
                >
                  {(["eaten", "skipped"] as const).map((s) => (
                    <ToggleGroupItem
                      key={s}
                      value={s}
                      className="h-[30px] rounded-[6px]! border border-black/10 bg-white text-[13px] font-normal text-[#18181b] hover:bg-black/[.04] hover:text-[#18181b] data-[state=on]:border-[#18181b] data-[state=on]:bg-[#18181b] data-[state=on]:text-white"
                    >
                      {s === "eaten" ? "Zjedzone" : "Pominięte"}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </>
            )}
            <span className={HEADER}>Ilość</span>
            <div className="flex items-center gap-1 px-1 pt-0.5 pb-1.5">
              {step(-1)}
              <b aria-live="polite" className="flex-1 text-center font-mono text-[12.5px] font-medium">
                {e.recipeId ? portions(e.qty) : (measure ?? grams)}
              </b>
              {step(1)}
            </div>
            {upcoming && (
              <>
                <span className={HEADER}>Przenieś na</span>
                {days("move", shownWeek, false)}
                {nextWeek && days("move", nextWeek, true)}
                <span className={HEADER}>Duplikuj na</span>
                {days("duplicate", shownWeek, false)}
                {nextWeek && days("duplicate", nextWeek, true)}
              </>
            )}
            <div className="my-1 h-px bg-black/[.07]" />
            <button type="button" className={cn(ITEM, "text-[#b42318]")} onClick={() => save({ op: "remove", id: e.id }, `Usunięto „${value.name}” z ${where}`)}>
              <Trash2 aria-hidden="true" className="size-3.5" />
              Usuń z planu
            </button>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
