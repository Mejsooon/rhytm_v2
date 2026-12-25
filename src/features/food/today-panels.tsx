"use client";

// Blocks under the buttons beside the title on Today (CMNutrition): shopping for today and the most eaten recipes
import { useLayoutEffect, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";

import { MONTHS } from "@/components/controls/calendar-math";
import { HEADING_PANEL_LINK, HeadingPanel } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MENU, MENU_ITEM } from "@/features/projects/projects-table";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { MealTile } from "./food-ui";
import { fmt } from "./format";
import { mealEntries, mealOf, MEALS, recipeMacro, type FoodData, type FoodIndex, type Meal, type Recipe } from "./model";
import { buyText, shoppingRows } from "./shopping";

type Buy = (productId: string, patch: { atHome?: boolean; boughtQty?: number }, text: string | null) => Promise<boolean>;

export function ShoppingPanel({ data, shop }: { data: FoodData; shop: Buy }) {
  const rows = shoppingRows(data, [data.today]);
  const toBuy = rows.filter((row) => !row.done && !row.atHome);
  return (
    <HeadingPanel
      label="Zakupy"
      count={toBuy.length}
      emptyReason={
        rows.length ? undefined : data.entries.some((e) => e.date === data.today && e.status === "eaten") ? "Wszystko z planu na dziś jest zjedzone" : "Zaplanuj posiłek, a jego składniki pojawią się tutaj"
      }
      title={<b>Zakupy na dziś</b>}
      side={
        <Link href="/odzywianie/plan" className={HEADING_PANEL_LINK}>
          Lista na tydzień →
        </Link>
      }
      ask={{ detail: toBuy.length ? `Do kupienia na dziś: ${toBuy.map((r) => r.product.name).join(", ")}` : "Wszystko na dziś jest kupione albo w domu" }}
      className="w-[400px]"
    >
      <ul className="m-0 list-none px-0 py-1">
        {rows.map((row) => {
          const covered = row.done || row.atHome;
          return (
            <li key={row.product.id} className="h-10 border-t border-black/[.07] first:border-t-0">
              <label className="flex h-full cursor-pointer items-center gap-2.5 px-5">
                <Checkbox
                  checked={covered}
                  aria-label={row.product.name}
                  className="bg-white data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350]"
                  onCheckedChange={() =>
                    void shop(
                      row.product.id,
                      covered ? { ...(row.atHome && { atHome: false }), ...(row.done && { boughtQty: 0 }) } : { boughtQty: Math.max(row.have, row.need) },
                      covered ? `Wraca na listę: ${row.product.name}` : null,
                    )
                  }
                />
                <span title={row.product.name} className={cn("min-w-0 flex-1 truncate", covered && "text-muted-foreground line-through")}>
                  {row.product.name}
                </span>
                {row.sources.length > 1 && <span title={`z: ${row.sources.map((s) => s.name).join(", ")}`} className="font-mono text-xs text-muted-foreground">{`×${row.sources.length}`}</span>}
                <em className="font-mono text-xs whitespace-nowrap text-[#52525b] not-italic tabular-nums">
                  {!covered && row.have > 0.5 ? `jeszcze ${buyText(row.product, row.need - row.have)}` : buyText(row.product, row.need)}
                </em>
              </label>
            </li>
          );
        })}
      </ul>
    </HeadingPanel>
  );
}

export function FrequentPanel({ data, index, onAdd }: { data: FoodData; index: FoodIndex; onAdd: (r: Recipe, meal: Meal) => void }) {
  const [menu, setMenu] = useState<string | null>(null);
  // Next (cacheComponents) keeps the screen you left together with its state
  useLayoutEffect(() => () => setMenu(null), []);

  const eaten = data.recipes.filter((r) => r.cooked > 0).sort((a, b) => b.cooked - a.cooked || a.name.localeCompare(b.name, "pl"));
  // Before anything is ticked off, the newest recipes
  const list = (eaten.length ? eaten : [...data.recipes].sort((a, b) => b.createdAt.localeCompare(a.createdAt))).slice(0, 3);
  return (
    <HeadingPanel
      label="Najczęściej"
      emptyReason={list.length ? undefined : "Pojawi się po dodaniu pierwszego przepisu"}
      title={
        <>
          <b>Najczęściej</b> · {eaten.length ? MONTHS[Number(data.today.slice(5, 7)) - 1] : "najnowsze"}
        </>
      }
      ask={{ detail: list.map((r) => `${r.name}${r.cooked ? ` ${r.cooked}×` : ""}`).join(", ") }}
      className="w-[440px]"
    >
      <ul className="m-0 list-none p-0">
        {list.map((r) => (
          <li key={r.id} className="flex h-[60px] items-center gap-3 border-t border-black/[.07] px-5 first:border-t-0">
            <MealTile meal={r.meal} size={36} />
            <div className="flex min-w-0 flex-1 flex-col">
              <b title={r.name} className="truncate text-sm leading-5 font-medium">
                {r.name}
              </b>
              <small className="truncate font-mono text-xs leading-5 text-muted-foreground">
                {`${mealOf(r.meal).label} · ${fmt(recipeMacro(r, index.products).kcal)} kcal${r.cooked ? ` · ${r.cooked}×` : ""}`}
              </small>
            </div>
            <DropdownMenu open={menu === r.id} onOpenChange={(o) => setMenu(o ? r.id : null)}>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" aria-label={`Dodaj do dziś: ${r.name}`} className="h-7 gap-1 border-black/10 bg-white px-2 text-[12.5px] hover:bg-[#f6f6f6] has-[>svg]:px-2">
                  <Plus aria-hidden="true" className="size-[13px]" />
                  do dziś
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={6} className={cn(MENU, "w-[220px]")}>
                {MEALS.map((m) => {
                  const count = mealEntries(data.entries, data.today, m.key).length;
                  return (
                    <DropdownMenuItem key={m.key} className={cn(MENU_ITEM, "flex-col items-start gap-0")} onSelect={() => onAdd(r, m.key)}>
                      {m.label}
                      <small className="text-xs leading-4 font-normal text-muted-foreground">{`${formatClockTime(Math.floor(m.startMin / 60), m.startMin % 60, data.clock)} · ${count ? `${count} poz.` : "wolne"}`}</small>
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        ))}
      </ul>
    </HeadingPanel>
  );
}
