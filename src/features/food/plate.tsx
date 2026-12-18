"use client";

// "Dziś na talerzu" (CMNutrition 02): the day's four meals with entries, ticking off and hints for an empty meal
import Link from "next/link";
import { Plus, Sparkle, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { amountText, fmt, mac, MACRO_COLORS, MealTile, PANEL, portions, ENTRANCE } from "./food-ui";
import { entryGrams, entryValue, mealEntries, MEALS, suggestions, type DayTarget, type DayTotals, type Entry, type EntryOp, type FoodData, type FoodIndex, type Meal, type Recipe } from "./model";

const TH = "h-10 border-b border-black/[.07] bg-[#fafafa] px-3 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-6";
const TD = "h-11 border-t border-black/[.07] px-3 first:pl-6 last:pr-6";
const NUMBER = "text-right font-mono text-[12.5px] whitespace-nowrap tabular-nums";
const ADD_BUTTON = "h-7 gap-1 border-black/10 bg-white px-2.5 text-[12.5px] hover:bg-[#f6f6f6] has-[>svg]:px-2.5";
export const LINK = "rounded-sm border-0 bg-transparent p-0 text-[13px] font-medium text-[#3f7350] no-underline underline-offset-2 outline-none hover:text-[#1f3a28] hover:underline focus-visible:shadow-focus";
export const FOOTER = "m-0 flex items-center gap-1.5 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 text-muted-foreground";

export function Plate({
  data,
  index,
  target,
  totals,
  save,
  onAddRecipe,
  onOpen,
}: {
  data: FoodData;
  index: FoodIndex;
  target: DayTarget;
  totals: DayTotals;
  save: (ops: EntryOp[], text: string) => Promise<boolean>;
  // One serving straight onto the plate
  onAddRecipe: (r: Recipe, meal: Meal) => void;
  // The "Dodaj posiłek" dialog; without a meal it picks the first free one
  onOpen: (kind: "recipe" | "product", meal?: Meal) => void;
}) {
  const left = target.kcal - totals.total.kcal;
  const missingProtein = target.p === null ? 0 : Math.max(0, target.p - totals.total.p);
  const firstEmpty = MEALS.find((m) => !mealEntries(data.entries, data.today, m.key).length)?.key;

  function row(e: Entry, genitive: string) {
    const v = entryValue(e, index);
    const eaten = e.status === "eaten";
    const product = e.productId ? index.products.get(e.productId) : undefined;
    const label = `${eaten ? "Cofnij „zjedzone”" : "Zjedz"}: ${v.name}`;
    return (
      <tr key={e.id} className="hover:bg-[#fcfcfb]">
        <td className={TD}>
          <Checkbox
            checked={eaten}
            aria-label={label}
            title={label}
            className="block size-[18px] cursor-pointer bg-white hover:border-[#3f7350] data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350] *:data-[slot=checkbox-indicator]:animate-[rh-pop_.3s_ease-out]"
            onCheckedChange={() =>
              void save([{ op: "status", id: e.id, status: eaten ? "plan" : "eaten" }], eaten ? `Cofnięto „zjedzone”: ${v.name}` : `„${v.name}” zjedzone · +${fmt(v.kcal)} kcal`)
            }
          />
        </td>
        <td className={cn(TD, "pl-0")}>
          <div className="flex min-w-0 items-center gap-2.5">
            <MealTile meal={e.recipeId ? (index.recipes.get(e.recipeId)?.meal ?? e.meal) : null} />
            <b title={v.name} className={cn("truncate font-medium", eaten && "text-[#52525b]", e.status === "skipped" && "text-muted-foreground")}>
              {v.name}
            </b>
            {e.status === "skipped" && <span className="kk">pominięte</span>}
          </div>
        </td>
        <td className={cn(TD, "font-mono text-[12.5px] leading-4 text-[#3f3f46]")}>{e.recipeId ? portions(e.qty) : amountText(entryGrams(e, index), e.measureQty, product)}</td>
        <td className={cn(TD, NUMBER)}>{fmt(v.kcal)}</td>
        <td className={cn(TD, NUMBER)} style={{ color: MACRO_COLORS.p }}>
          {mac(v.p)}
        </td>
        <td className={cn(TD, NUMBER)} style={{ color: "#8f5f10" }}>
          {mac(v.f)}
        </td>
        <td className={cn(TD, NUMBER)} style={{ color: MACRO_COLORS.c }}>
          {mac(v.c)}
        </td>
        <td className={TD}>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Usuń z dziś: ${v.name}`}
            title="Usuń"
            className="ml-auto flex size-7 rounded-[6px] text-muted-foreground hover:bg-black/[.04] hover:text-[#b42318]"
            onClick={() => void save([{ op: "remove", id: e.id }], `Usunięto ${genitive}: ${v.name}`)}
          >
            <X aria-hidden="true" className="size-[15px]" />
          </Button>
        </td>
      </tr>
    );
  }

  return (
    <section aria-labelledby="nd-plate" className={cn(PANEL, "[animation-delay:90ms]", ENTRANCE)}>
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
        <span id="nd-plate" className="kk whitespace-nowrap">
          {":: 02 · "}
          <b>Dziś na talerzu</b>
          {` · ${totals.count}`}
        </span>
        <span className="kk inline-flex gap-3 whitespace-nowrap">
          <span className="inline-flex items-center gap-1.5">
            <i aria-hidden="true" className="h-2 w-3 rounded-[2px] bg-[#3f7350]" />
            {`zjedzone ${totals.eatenCount}`}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i aria-hidden="true" className="size-2 rounded-[2px] border border-[#a1a1aa] bg-white" />
            {`w planie ${totals.count - totals.eatenCount}`}
          </span>
        </span>
      </div>

      <table className="w-full table-fixed border-collapse text-sm">
        <thead>
          <tr>
            <th className={cn(TH, "w-[76px]")}>Zjedz</th>
            <th className={cn(TH, "pl-0")}>Pozycja</th>
            <th className={cn(TH, "w-[132px]")}>Ilość</th>
            <th className={cn(TH, "w-14 pl-0 text-right")}>kcal</th>
            <th className={cn(TH, "w-[60px] text-right")}>B</th>
            <th className={cn(TH, "w-[60px] text-right")}>T</th>
            <th className={cn(TH, "w-[60px] text-right")}>W</th>
            <th className={cn(TH, "w-14")}>
              <span className="sr-only">Usuń</span>
            </th>
          </tr>
        </thead>
        {MEALS.map((m) => {
          const entryRows = mealEntries(data.entries, data.today, m.key);
          const counted = entryRows.filter((e) => e.status !== "skipped");
          const eaten = counted.filter((e) => e.status === "eaten").length;
          const kcal = counted.reduce((a, e) => a + entryValue(e, index).kcal, 0);
          const isEmpty = entryRows.length === 0;
          const suggested = isEmpty ? suggestions(data, data.today, m.key, left) : [];
          const [state, color] = isEmpty
            ? ["wolne", "text-[#c2410c]"]
            : !counted.length
              ? ["pominięte", "text-muted-foreground"]
              : eaten === counted.length
                ? ["zjedzone", "text-[#2f5239]"]
                : [eaten ? `zjedzone ${eaten}/${counted.length}` : "w planie", "text-muted-foreground"];
          return (
            <tbody key={m.key}>
              <tr>
                <td colSpan={8} className={cn(TD, "h-[49px] bg-[#fafafa] py-1.5", m.key === "br" && "border-t-0")}>
                  <div className="flex min-w-0 items-center gap-3">
                    <MealTile meal={m.key} kind="slot" />
                    <b className="font-semibold">{m.label}</b>
                    <span className="font-mono text-xs text-muted-foreground tabular-nums">{formatClockTime(Math.floor(m.startMin / 60), m.startMin % 60, data.clock)}</span>
                    <span className={cn("ml-3 font-mono text-[11px] tracking-[.06em] whitespace-nowrap uppercase", color)}>{state}</span>
                    <span className="ml-auto font-mono text-[12.5px] whitespace-nowrap tabular-nums">{counted.length ? `${fmt(kcal)} kcal` : "— kcal"}</span>
                    <Button variant="outline" aria-label={`Dodaj produkt: ${m.label}`} className={ADD_BUTTON} onClick={() => onOpen("product", m.key)}>
                      <Plus aria-hidden="true" className="size-[13px]" />
                      produkt
                    </Button>
                    <Button variant="outline" aria-label={`Dodaj przepis: ${m.label}`} className={ADD_BUTTON} onClick={() => onOpen("recipe", m.key)}>
                      <Plus aria-hidden="true" className="size-[13px]" />
                      przepis
                    </Button>
                  </div>
                </td>
              </tr>
              {entryRows.map((e) => row(e, `${m.key === "br" ? "ze" : "z"} ${m.gen}`))}
              {/* An account without recipes: invite once, at the first empty meal */}
              {isEmpty && (data.recipes.length > 0 || m.key === firstEmpty) && (
                <tr>
                  <td colSpan={8} className="border-t border-black/[.07] px-6 pt-3 pb-3.5 text-[13px] leading-5 text-[#52525b]">
                    {data.recipes.length === 0 ? (
                      <>
                        {"Nie masz jeszcze przepisów. Dodaj pierwszy, a podpowiemy, co pasuje do zostałych kcal. "}
                        <Link href="/odzywianie/przepisy?nowy=1" className={LINK}>
                          Dodaj przepis →
                        </Link>
                      </>
                    ) : suggested.length === 0 ? (
                      "Żaden przepis nie mieści się w zostałych kcal. Dodaj produkt."
                    ) : (
                      <>
                        <div className="mb-2.5 flex items-center gap-2">
                          <Sparkle aria-hidden="true" className="size-3.5 flex-none text-[#3f7350]" />
                          {`Pasuje do zostałych ${fmt(left)} kcal${missingProtein >= 1 ? ` i dobije białko (brakuje ${fmt(missingProtein)} g)` : ""}`}
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {suggested.map(({ recipe: r, macro }) => (
                            <button
                              key={r.id}
                              type="button"
                              aria-label={`Wstaw na ${m.acc}: ${r.name}`}
                              onClick={() => onAddRecipe(r, m.key)}
                              className="flex h-14 min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border border-dashed border-black/[.16] bg-white px-2.5 text-left outline-none hover:border-solid hover:border-[#3f7350] hover:bg-[#f6faf7] focus-visible:shadow-focus"
                            >
                              <MealTile meal={r.meal} />
                              <span className="flex min-w-0 flex-1 flex-col">
                                <b title={r.name} className="truncate font-medium text-[#18181b]">
                                  {r.name}
                                </b>
                                <small className="truncate font-mono text-[11px] text-muted-foreground">{`${fmt(macro.kcal)} kcal · B ${mac(macro.p)} g`}</small>
                              </span>
                              <em className="flex-none text-xs font-medium text-[#2f5239] not-italic">Wstaw</em>
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          );
        })}
      </table>

      <p className={FOOTER}>
        <span>
          {"z planem "}
          <b className="font-medium text-[#18181b]">{fmt(totals.total.kcal)}</b>
          {` z ${fmt(target.kcal)} kcal · zjedz, żeby przenieść z planu do zjedzonych`}
        </span>
        <button type="button" className={cn(LINK, "ml-auto flex-none cursor-pointer font-sans")} onClick={() => onOpen("recipe")}>
          Dodaj posiłek →
        </button>
      </p>
    </section>
  );
}
