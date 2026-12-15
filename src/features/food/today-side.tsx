"use client";

// Prawa kolumna ekranu Dziś (CMNutrition): 05 trening dziś, 06 zakupy na dziś, 07 najczęściej
import { useLayoutEffect, useState } from "react";
import Link from "next/link";
import { Activity, Plus } from "lucide-react";

import { MIESIACE } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MENU, POZYCJA } from "@/features/projects/projects-table";
import { plPlural } from "@/features/sport/model";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { fmt, MealTile, PANEL, WEJSCIE } from "./food-ui";
import { mealEntries, mealOf, MEALS, recipeMacro, type DayTarget, type FoodData, type FoodIndex, type Meal, type Recipe, type Training } from "./model";
import { LINK, STOPKA } from "./plate";
import { buyText, shoppingRows } from "./shopping";

type Zakup = (productId: string, zmiana: { atHome?: boolean; boughtQty?: number }, tekst: string | null) => Promise<boolean>;

const NAGLOWEK = "flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5";
const PUSTO = "flex flex-col items-center gap-1.5 px-6 py-7 text-center text-[13px] leading-[18px] text-[#52525b] [&_b]:text-sm [&_b]:text-[#18181b]";
const UWAGA = "m-0 rounded-[6px] border border-black/[.07] bg-[#fafaf8] px-3 py-2.5 text-[12.5px] leading-[18px] text-[#52525b] [&_b]:font-medium [&_b]:text-[#18181b]";
const ODNOSNIK = cn(LINK, "self-start text-sm leading-5");

// Skąd są kcal treningu albo czego brakuje, żeby je policzyć
function opisTreningu(t: Training): { skad: string; naglowek: string; tekst: string; link: string; href: string } {
  const bez = (czego: string) => `Bez ${czego} nie policzymy kcal, więc nic nie dokładamy.`;
  if (t.missing === "weight") return { skad: "brak wagi", naglowek: "Podaj wagę", tekst: bez("wagi"), link: "Otwórz Ustawienia →", href: "/ustawienia" };
  // Bieg liczy się z kilometrów, więc brakuje mu dystansu, nie czasu
  if (t.missing === "time" && t.kind === "run") return { skad: "brak dystansu", naglowek: "Uzupełnij dystans biegu", tekst: bez("dystansu"), link: "Uzupełnij w Sporcie →", href: t.href };
  if (t.missing === "time") return { skad: "brak czasu", naglowek: "Uzupełnij czas treningu", tekst: bez("czasu"), link: "Uzupełnij w Sporcie →", href: t.href };
  return t.status === "done"
    ? { skad: "zrobiony", naglowek: "Liczone z wyniku", tekst: "Sam wysiłek, bez kcal, które spalasz w spoczynku.", link: "Otwórz w Sporcie →", href: t.href }
    : { skad: "z planu", naglowek: "Liczone z planu", tekst: "Po zapisie w Sporcie weźmiemy wynik.", link: "Otwórz w Sporcie →", href: t.href };
}

function TodayTraining({ data, target }: { data: FoodData; target: DayTarget }) {
  const treningi = data.trainings[data.today] ?? [];
  const jeden = treningi.length === 1;
  const godzina = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, data.clock);
  const wegle = (target.c ?? 0) - (target.baseC ?? 0);
  const doklada = target.training ? ` Dokłada ${fmt(target.training)} kcal${wegle ? ` i ${wegle} g węglowodanów` : ""}.` : "";
  function stan(t: Training): string {
    const zrobiony = t.kind === "gym" ? "zrobiona" : "zrobiony";
    if (t.status === "toConfirm") return `${godzina(t.startMin)} · do potwierdzenia`;
    if (t.status !== "done") return `dziś ${godzina(t.startMin)} · ${t.status === "live" ? "trwa" : "w planie"}`;
    return t.missing === "time" ? `dziś · ${zrobiony}` : `${godzina(t.startMin)}–${godzina(t.startMin + t.durationMin)} · ${zrobiony}`;
  }

  return (
    <section aria-labelledby="nd-trening" className={cn(PANEL, "[animation-delay:120ms]", WEJSCIE)}>
      <div className={NAGLOWEK}>
        <span id="nd-trening" className="kk">
          {":: 05 · "}
          <b>Trening dziś</b>
        </span>
        <span className="kk">{jeden ? opisTreningu(treningi[0]).skad : treningi.length ? plPlural(treningi.length, "trening", "treningi", "treningów") : "brak"}</span>
      </div>
      <div className="flex flex-col gap-3 px-6 pt-4 pb-[18px]">
        {treningi.length === 0 && <p className="m-0 text-[13px] leading-[18px] text-[#52525b]">Dziś bez treningu. Każdy trening ze Sportu podnosi zapotrzebowanie o spalone kcal.</p>}
        {treningi.map((t) => {
          const o = opisTreningu(t);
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
                  <small className="truncate font-mono text-[11.5px] leading-5 text-muted-foreground">{stan(t)}</small>
                </div>
                <span className="font-mono text-[22px] leading-5 font-medium whitespace-nowrap text-[#c2410c] tabular-nums">{t.kcal ? `+${fmt(t.kcal)}` : "—"}</span>
              </div>
              {/* Przy kilku treningach opis dostaje tylko ten, któremu czegoś brakuje; suma jest pod listą */}
              {(jeden || t.missing) && (
                <>
                  <p className={UWAGA}>
                    <b>{`${o.naglowek}.`}</b>
                    {` ${o.tekst}${jeden ? doklada : ""}`}
                  </p>
                  <Link href={o.href} className={ODNOSNIK}>
                    {o.link}
                  </Link>
                </>
              )}
            </div>
          );
        })}
        {treningi.length > 1 && doklada && (
          <p className={UWAGA}>
            <b>Razem.</b>
            {doklada}
          </p>
        )}
        {!jeden && (
          <Link href="/sport" className={ODNOSNIK}>
            Otwórz Sport →
          </Link>
        )}
      </div>
    </section>
  );
}

function TodayShopping({ data, shop }: { data: FoodData; shop: Zakup }) {
  const wiersze = shoppingRows(data, [data.today]);
  const doKupienia = wiersze.filter((w) => !w.done && !w.atHome).length;
  return (
    <section aria-labelledby="nd-zakupy" className={cn(PANEL, "[animation-delay:150ms]", WEJSCIE)}>
      <div className={NAGLOWEK}>
        <span id="nd-zakupy" className="kk">
          {":: 06 · "}
          <b>Zakupy na dziś</b>
        </span>
        <span className="kk">{doKupienia ? `${doKupienia} do kupienia` : "gotowe"}</span>
      </div>
      {wiersze.length > 0 ? (
        <ul className="m-0 list-none px-0 py-1">
          {wiersze.map((w) => {
            const jest = w.done || w.atHome;
            return (
              <li key={w.product.id} className="h-10 border-t border-black/[.07] first:border-t-0">
                <label className="flex h-full cursor-pointer items-center gap-2.5 px-6">
                  <Checkbox
                    checked={jest}
                    aria-label={w.product.name}
                    className="bg-white data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350]"
                    onCheckedChange={() => void shop(w.product.id, jest ? { ...(w.atHome && { atHome: false }), ...(w.done && { boughtQty: 0 }) } : { boughtQty: Math.max(w.have, w.need) }, jest ? `Wraca na listę: ${w.product.name}` : null)}
                  />
                  <span title={w.product.name} className={cn("min-w-0 flex-1 truncate", jest && "text-muted-foreground line-through")}>
                    {w.product.name}
                  </span>
                  {w.sources.length > 1 && <span title={`z: ${w.sources.map((s) => s.name).join(", ")}`} className="font-mono text-[11px] text-muted-foreground">{`×${w.sources.length}`}</span>}
                  <em className="font-mono text-xs whitespace-nowrap text-[#52525b] not-italic tabular-nums">
                    {!jest && w.have > 0.5 ? `jeszcze ${buyText(w.product, w.need - w.have)}` : buyText(w.product, w.need)}
                  </em>
                </label>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className={PUSTO}>
          <b>Nic do kupienia</b>
          {data.entries.some((e) => e.date === data.today && e.status === "eaten") ? "Wszystko z planu na dziś jest zjedzone." : "Zaplanuj posiłek, a jego składniki pojawią się tutaj."}
        </div>
      )}
      <p className={STOPKA}>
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
  // Next (cacheComponents) trzyma opuszczony ekran razem ze stanem
  useLayoutEffect(() => () => setMenu(null), []);

  const zjedzone = data.recipes.filter((r) => r.cooked > 0).sort((a, b) => b.cooked - a.cooked || a.name.localeCompare(b.name, "pl"));
  const lista = (zjedzone.length ? zjedzone : [...data.recipes].sort((a, b) => b.createdAt.localeCompare(a.createdAt))).slice(0, 3);
  return (
    <section aria-labelledby="nd-najczesciej" className={cn(PANEL, "[animation-delay:180ms]", WEJSCIE)}>
      <div className={NAGLOWEK}>
        <span id="nd-najczesciej" className="kk">
          {":: 07 · "}
          <b>Najczęściej</b>
        </span>
        <span className="kk">{zjedzone.length || !lista.length ? MIESIACE[Number(data.today.slice(5, 7)) - 1] : "najnowsze"}</span>
      </div>
      {lista.length === 0 && (
        <div className={PUSTO}>
          <b>Jeszcze nic tu nie ma</b>
          Stąd dodasz przepisy, które jesz najczęściej.
          <Link href="/odzywianie/przepisy?nowy=1" className={LINK}>
            Dodaj przepis →
          </Link>
        </div>
      )}
      <ul className="m-0 list-none p-0">
        {lista.map((r) => (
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
                  const ile = mealEntries(data.entries, data.today, m.key).length;
                  return (
                    <DropdownMenuItem key={m.key} className={cn(POZYCJA, "flex-col items-start gap-0")} onSelect={() => onAdd(r, m.key)}>
                      {m.label}
                      <small className="text-xs leading-4 font-normal text-muted-foreground">{`${formatClockTime(Math.floor(m.startMin / 60), m.startMin % 60, data.clock)} · ${ile ? `${ile} poz.` : "wolne"}`}</small>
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

export function TodaySide({ data, index, target, shop, onAddRecipe }: { data: FoodData; index: FoodIndex; target: DayTarget; shop: Zakup; onAddRecipe: (r: Recipe, meal: Meal) => void }) {
  return (
    <aside className="flex min-w-0 flex-col gap-4">
      <TodayTraining data={data} target={target} />
      <TodayShopping data={data} shop={shop} />
      <TopRecipes data={data} index={index} onAdd={onAddRecipe} />
    </aside>
  );
}
