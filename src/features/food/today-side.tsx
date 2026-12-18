"use client";

// Right column of the Today screen (CMNutrition): 05 workout today, 06 shopping for today, 07 most often
import { useLayoutEffect, useState } from "react";
import Link from "next/link";
import { Activity, Plus } from "lucide-react";

import { MONTHS } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MENU, MENU_ITEM } from "@/features/projects/projects-table";
import { plPlural } from "@/features/sport/model";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { fmt, MealTile, PANEL, ENTRANCE } from "./food-ui";
import { mealEntries, mealOf, MEALS, recipeMacro, type DayTarget, type FoodData, type FoodIndex, type Meal, type Recipe, type Training } from "./model";
import { LINK, FOOTER } from "./plate";
import { buyText, shoppingRows } from "./shopping";

type Buy = (productId: string, patch: { atHome?: boolean; boughtQty?: number }, text: string | null) => Promise<boolean>;

const HEADER = "flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5";
const EMPTY = "flex flex-col items-center gap-1.5 px-6 py-7 text-center text-[13px] leading-[18px] text-[#52525b] [&_b]:text-sm [&_b]:text-[#18181b]";
const NOTE = "m-0 rounded-[6px] border border-black/[.07] bg-[#fafaf8] px-3 py-2.5 text-[12.5px] leading-[18px] text-[#52525b] [&_b]:font-medium [&_b]:text-[#18181b]";
const LINK_BUTTON = cn(LINK, "self-start text-sm leading-5");

// Where the workout kcal come from, or what is missing to count them
function describeWorkout(t: Training): { source: string; header: string; text: string; link: string; href: string } {
  const without = (what: string) => `Bez ${what} nie policzymy kcal, więc nic nie dokładamy.`;
  if (t.missing === "weight") return { source: "brak wagi", header: "Podaj wagę", text: without("wagi"), link: "Otwórz Ustawienia →", href: "/ustawienia" };
  // A run counts from kilometers, so it lacks distance, not time
  if (t.missing === "time" && t.kind === "run") return { source: "brak dystansu", header: "Uzupełnij dystans biegu", text: without("dystansu"), link: "Uzupełnij w Sporcie →", href: t.href };
  if (t.missing === "time") return { source: "brak czasu", header: "Uzupełnij czas treningu", text: without("czasu"), link: "Uzupełnij w Sporcie →", href: t.href };
  return t.status === "done"
    ? { source: "zrobiony", header: "Liczone z wyniku", text: "Sam wysiłek, bez kcal, które spalasz w spoczynku.", link: "Otwórz w Sporcie →", href: t.href }
    : { source: "z planu", header: "Liczone z planu", text: "Po zapisie w Sporcie weźmiemy wynik.", link: "Otwórz w Sporcie →", href: t.href };
}

function TodayTraining({ data, target }: { data: FoodData; target: DayTarget }) {
  const workouts = data.trainings[data.today] ?? [];
  const single = workouts.length === 1;
  const time = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, data.clock);
  const extraCarbs = (target.c ?? 0) - (target.baseC ?? 0);
  const addsText = target.training ? ` Dokłada ${fmt(target.training)} kcal${extraCarbs ? ` i ${extraCarbs} g węglowodanów` : ""}.` : "";
  function state(t: Training): string {
    const doneWord = t.kind === "gym" ? "zrobiona" : "zrobiony";
    if (t.status === "toConfirm") return `${time(t.startMin)} · do potwierdzenia`;
    if (t.status !== "done") return `dziś ${time(t.startMin)} · ${t.status === "live" ? "trwa" : "w planie"}`;
    return t.missing === "time" ? `dziś · ${doneWord}` : `${time(t.startMin)}–${time(t.startMin + t.durationMin)} · ${doneWord}`;
  }

  return (
    <section aria-labelledby="nd-workout" className={cn(PANEL, "[animation-delay:120ms]", ENTRANCE)}>
      <div className={HEADER}>
        <span id="nd-workout" className="kk">
          {":: 05 · "}
          <b>Trening dziś</b>
        </span>
        <span className="kk">{single ? describeWorkout(workouts[0]).source : workouts.length ? plPlural(workouts.length, "trening", "treningi", "treningów") : "brak"}</span>
      </div>
      <div className="flex flex-col gap-3 px-6 pt-4 pb-[18px]">
        {workouts.length === 0 && <p className="m-0 text-[13px] leading-[18px] text-[#52525b]">Dziś bez treningu. Każdy trening ze Sportu podnosi zapotrzebowanie o spalone kcal.</p>}
        {workouts.map((t) => {
          const o = describeWorkout(t);
          return (
            <div key={t.key} className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className={cn("grid size-9 flex-none place-items-center rounded-lg text-white", t.kind === "gym" ? "bg-[#475569]" : "bg-[#c2410c]")}>
                  <Activity className="size-5" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <b title={t.title} className="truncate text-[15px] leading-5 font-semibold">
                    {t.title}
                  </b>
                  <small className="truncate font-mono text-[11.5px] leading-5 text-muted-foreground">{state(t)}</small>
                </div>
                <span className="font-mono text-[22px] leading-5 font-medium whitespace-nowrap text-[#c2410c] tabular-nums">{t.kcal ? `+${fmt(t.kcal)}` : "—"}</span>
              </div>
              {/* With several workouts only the one missing something gets a description; the total is under the list */}
              {(single || t.missing) && (
                <>
                  <p className={NOTE}>
                    <b>{`${o.header}.`}</b>
                    {` ${o.text}${single ? addsText : ""}`}
                  </p>
                  <Link href={o.href} className={LINK_BUTTON}>
                    {o.link}
                  </Link>
                </>
              )}
            </div>
          );
        })}
        {workouts.length > 1 && addsText && (
          <p className={NOTE}>
            <b>Razem.</b>
            {addsText}
          </p>
        )}
        {!single && (
          <Link href="/sport" className={LINK_BUTTON}>
            Otwórz Sport →
          </Link>
        )}
      </div>
    </section>
  );
}

function TodayShopping({ data, shop }: { data: FoodData; shop: Buy }) {
  const rows = shoppingRows(data, [data.today]);
  const toBuy = rows.filter((row) => !row.done && !row.atHome).length;
  return (
    <section aria-labelledby="nd-shopping" className={cn(PANEL, "[animation-delay:150ms]", ENTRANCE)}>
      <div className={HEADER}>
        <span id="nd-shopping" className="kk">
          {":: 06 · "}
          <b>Zakupy na dziś</b>
        </span>
        <span className="kk">{toBuy ? `${toBuy} do kupienia` : "gotowe"}</span>
      </div>
      {rows.length > 0 ? (
        <ul className="m-0 list-none px-0 py-1">
          {rows.map((row) => {
            const covered = row.done || row.atHome;
            return (
              <li key={row.product.id} className="h-10 border-t border-black/[.07] first:border-t-0">
                <label className="flex h-full cursor-pointer items-center gap-2.5 px-6">
                  <Checkbox
                    checked={covered}
                    aria-label={row.product.name}
                    className="bg-white data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350]"
                    onCheckedChange={() => void shop(row.product.id, covered ? { ...(row.atHome && { atHome: false }), ...(row.done && { boughtQty: 0 }) } : { boughtQty: Math.max(row.have, row.need) }, covered ? `Wraca na listę: ${row.product.name}` : null)}
                  />
                  <span title={row.product.name} className={cn("min-w-0 flex-1 truncate", covered && "text-muted-foreground line-through")}>
                    {row.product.name}
                  </span>
                  {row.sources.length > 1 && <span title={`z: ${row.sources.map((s) => s.name).join(", ")}`} className="font-mono text-[11px] text-muted-foreground">{`×${row.sources.length}`}</span>}
                  <em className="font-mono text-xs whitespace-nowrap text-[#52525b] not-italic tabular-nums">
                    {!covered && row.have > 0.5 ? `jeszcze ${buyText(row.product, row.need - row.have)}` : buyText(row.product, row.need)}
                  </em>
                </label>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className={EMPTY}>
          <b>Nic do kupienia</b>
          {data.entries.some((e) => e.date === data.today && e.status === "eaten") ? "Wszystko z planu na dziś jest zjedzone." : "Zaplanuj posiłek, a jego składniki pojawią się tutaj."}
        </div>
      )}
      <p className={FOOTER}>
        z planu na dziś
        <Link href="/odzywianie/plan" className={cn(LINK, "ml-auto flex-none font-sans")}>
          Lista na tydzień →
        </Link>
      </p>
    </section>
  );
}

function TopRecipes({ data, index, onAdd }: { data: FoodData; index: FoodIndex; onAdd: (r: Recipe, meal: Meal) => void }) {
  const [menu, setMenu] = useState<string | null>(null);
  // Next (cacheComponents) keeps the screen you left together with its state
  useLayoutEffect(() => () => setMenu(null), []);

  const eaten = data.recipes.filter((r) => r.cooked > 0).sort((a, b) => b.cooked - a.cooked || a.name.localeCompare(b.name, "pl"));
  const list = (eaten.length ? eaten : [...data.recipes].sort((a, b) => b.createdAt.localeCompare(a.createdAt))).slice(0, 3);
  return (
    <section aria-labelledby="nd-frequent" className={cn(PANEL, "[animation-delay:180ms]", ENTRANCE)}>
      <div className={HEADER}>
        <span id="nd-frequent" className="kk">
          {":: 07 · "}
          <b>Najczęściej</b>
        </span>
        <span className="kk">{eaten.length || !list.length ? MONTHS[Number(data.today.slice(5, 7)) - 1] : "najnowsze"}</span>
      </div>
      {list.length === 0 && (
        <div className={EMPTY}>
          <b>Jeszcze nic tu nie ma</b>
          Stąd dodasz przepisy, które jesz najczęściej.
          <Link href="/odzywianie/przepisy?nowy=1" className={LINK}>
            Dodaj przepis →
          </Link>
        </div>
      )}
      <ul className="m-0 list-none p-0">
        {list.map((r) => (
          <li key={r.id} className="flex h-14 items-center gap-3 border-t border-black/[.07] pr-4 pl-6 first:border-t-0">
            <MealTile meal={r.meal} size={36} />
            <div className="flex min-w-0 flex-1 flex-col">
              <b title={r.name} className="truncate text-[13.5px] leading-5 font-medium">
                {r.name}
              </b>
              <small className="truncate font-mono text-[11px] leading-5 text-muted-foreground">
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
    </section>
  );
}

export function TodaySide({ data, index, target, shop, onAddRecipe }: { data: FoodData; index: FoodIndex; target: DayTarget; shop: Buy; onAddRecipe: (r: Recipe, meal: Meal) => void }) {
  return (
    <aside className="flex min-w-0 flex-col gap-4">
      <TodayTraining data={data} target={target} />
      <TodayShopping data={data} shop={shop} />
      <TopRecipes data={data} index={index} onAdd={onAddRecipe} />
    </aside>
  );
}
