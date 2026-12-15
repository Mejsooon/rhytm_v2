"use client";

// Karta „Przepisy” (CMNutritionRecipes, :: 02): zakładki, szukanie także w składnikach i tabela z sortowaniem.
import { useState } from "react";
import { ChevronDown, ChevronUp, Plus, Search, Star } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { fmt, MAKRO, MealTile, PANEL, WEJSCIE } from "./food-ui";
import { plain } from "./library";
import { mealOf, recipeMacro, type FoodIndex, type Macro, type Meal, type Recipe } from "./model";

export const skladniki = (n: number) => plPlural(n, "składnik", "składniki", "składników");
export const TH =
  "h-10 border-b border-black/[.07] bg-[#fafafa] px-1.5 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-4";
export const TD = "border-t border-black/[.07] px-1.5 py-0 whitespace-nowrap group-first/w:border-t-0 first:pl-6 last:pr-4";
export const LICZBA = "text-right font-mono text-[12.5px] text-[#3f3f46] tabular-nums";
export const NOWY = "bg-[#f3f7f4] first:shadow-[inset_3px_0_0_#3f7350]";
export const STOPKA = "m-0 flex min-h-12 items-center justify-between gap-3 border-t border-black/[.07] px-6 py-2.5 font-mono text-[11.5px] leading-5 text-muted-foreground";
export const DODAJ = "h-7 gap-1 rounded-[6px] border-black/10 bg-white text-[12.5px] shadow-xs hover:bg-[#f6f6f6] has-[>svg]:px-2";
// Nazwa jest przyciskiem, a klik w nią obsługuje cały wiersz
export const NAZWA =
  "min-w-0 cursor-pointer truncate rounded-sm border-0 bg-transparent p-0 text-left font-medium text-[#18181b] underline-offset-3 outline-none group-hover/w:underline focus-visible:shadow-focus";

// Udział białka, tłuszczu i węgli w kcal
export function MacroBar({ m, label }: { m: Pick<Macro, "p" | "f" | "c">; label?: string }) {
  return (
    <span {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })} className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-black/[.05]">
      {([["p", 4], ["f", 9], ["c", 4]] as const).map(([k, kcal]) => (
        <i
          key={k}
          className="block h-full basis-0 transition-[flex-grow] duration-500 ease-[cubic-bezier(.16,1,.3,1)]"
          style={{ flexGrow: m[k] * kcal, background: MAKRO[k] }}
        />
      ))}
    </span>
  );
}

export function FavButton({ on, label, onClick, className }: { on: boolean; label: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        "inline-grid size-7 cursor-pointer place-items-center rounded-[6px] border border-black/10 bg-white p-0 align-middle text-muted-foreground shadow-xs outline-none hover:bg-[#fafafa] hover:text-[#18181b] focus-visible:shadow-focus",
        on && "border-[#ecd77d] bg-[#fdf6dc] text-[#8f5f10] hover:bg-[#fdf6dc] hover:text-[#8f5f10] [&_svg]:fill-current",
        className,
      )}
    >
      <Star aria-hidden="true" className="size-3.5" />
    </button>
  );
}

export function SearchField({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  return (
    <label className="flex h-8 w-[220px] min-w-0 items-center gap-1.5 rounded-md border border-black/10 bg-white px-2.5 text-muted-foreground shadow-xs focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.15)]">
      <Search aria-hidden="true" className="size-3.5 flex-none" />
      <input
        placeholder={placeholder}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full min-w-0 border-0 bg-transparent px-0.5 text-[13px] text-[#18181b] outline-none placeholder:text-muted-foreground"
      />
    </label>
  );
}

// Kafel, nazwa, posiłek i liczba składników; tak samo w podglądzie w oknie przepisu
export function RecipeName({ name, meal, items, button = false }: { name: string; meal: Meal; items: number; button?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <MealTile meal={meal} tone="soft" size={32} />
      <span className="flex min-w-0 flex-1 flex-col items-start">
        {button ? (
          <button type="button" title={name} className={cn(NAZWA, "max-w-full leading-5")}>
            {name}
          </button>
        ) : (
          <b className="max-w-full truncate leading-5 font-medium">{name}</b>
        )}
        <small className="max-w-full truncate text-xs leading-4 text-muted-foreground">{`${mealOf(meal).label} · ${skladniki(items)}`}</small>
      </span>
    </span>
  );
}

const ZAKLADKI: [klucz: Meal | "all" | "fav", nazwa: string][] = [
  ["all", "Wszystkie"],
  ...(["br", "lu", "di", "sn"] as const).map((k): [Meal, string] => [k, mealOf(k).label]),
  ["fav", "Ulubione"],
];

type Klucz = "name" | "kcal" | "p" | "f" | "c" | "time" | "cooked";
type Kolumna = [klucz: Klucz, nazwa: string, opis: string, szerokosc: string];
const PRZED: Kolumna[] = [
  ["name", "Przepis", "nazwa", ""],
  ["kcal", "kcal", "kcal na porcję", "w-14"],
  ["p", "B", "białko", "w-11"],
  ["f", "T", "tłuszcz", "w-11"],
  ["c", "W", "węglowodany", "w-11"],
];
const PO: Kolumna[] = [
  ["time", "Czas", "czas", "w-[60px]"],
  ["cooked", "Gotow.", "najczęściej gotowane", "w-16"],
];

export function RecipesTable({
  recipes,
  index,
  addedId,
  onOpen,
  onFavorite,
  onToday,
  onNew,
}: {
  recipes: Recipe[];
  index: FoodIndex;
  // Właśnie dodany przepis: podświetlony, a filtry wracają na początek, żeby było go widać
  addedId: string | null;
  onOpen: (r: Recipe) => void;
  onFavorite: (r: Recipe) => void;
  onToday: (r: Recipe) => void;
  onNew: () => void;
}) {
  const [stan, setStan] = useState<{ dodany: string | null; zakladka: Meal | "all" | "fav"; szukane: string }>({ dodany: addedId, zakladka: "all", szukane: "" });
  if (stan.dodany !== addedId) setStan({ dodany: addedId, zakladka: "all", szukane: "" });
  const [sort, setSort] = useState<{ k: Klucz; d: 1 | -1 }>({ k: "cooked", d: -1 });

  const wZakladce = (r: Recipe, z: Meal | "all" | "fav") => z === "all" || (z === "fav" ? r.favorite : r.meal === z);
  const fraza = plain(stan.szukane.trim());
  const wiersze = recipes
    .filter((r) => wZakladce(r, stan.zakladka) && [r.name, ...r.items.map((i) => index.products.get(i.productId)?.name ?? "")].some((t) => plain(t).includes(fraza)))
    .map((r) => {
      const m = recipeMacro(r, index.products);
      return { r, m, v: { kcal: m.kcal, p: m.p, f: m.f, c: m.c, time: r.timeMin, cooked: r.cooked } };
    })
    .sort((a, b) => (sort.k === "name" ? a.r.name.localeCompare(b.r.name, "pl") : a.v[sort.k] - b.v[sort.k]) * sort.d || b.r.cooked - a.r.cooked);

  const naglowek = ([k, nazwa, opis, szerokosc]: Kolumna) => {
    const Strzalka = sort.k === k && sort.d > 0 ? ChevronUp : ChevronDown;
    return (
      <th key={k} scope="col" aria-sort={sort.k !== k ? "none" : sort.d > 0 ? "ascending" : "descending"} className={cn(TH, szerokosc, k !== "name" && "text-right")}>
        <button
          type="button"
          aria-label={`Sortuj: ${opis}`}
          onClick={() => setSort({ k, d: sort.k === k ? (sort.d > 0 ? -1 : 1) : k === "name" ? 1 : -1 })}
          className={cn(
            "inline-flex h-6 cursor-pointer items-center gap-[3px] rounded-sm border-0 bg-transparent p-0 tracking-[inherit] uppercase outline-none hover:text-[#18181b] focus-visible:shadow-focus",
            sort.k === k ? "text-[#18181b]" : "[&_svg]:opacity-35",
          )}
        >
          {nazwa}
          <Strzalka aria-hidden="true" strokeWidth={2.5} className="size-2.5 flex-none" />
        </button>
      </th>
    );
  };

  return (
    <section aria-labelledby="rc-t" className={cn(PANEL, WEJSCIE, "[animation-delay:80ms]")}>
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
        <span id="rc-t" className="kk whitespace-nowrap">
          {":: 02 · "}
          <b>Przepisy</b>
          {` · ${recipes.length}`}
        </span>
        {recipes.length > 0 && (
          <SearchField placeholder="Przepis lub składnik" label="Szukaj przepisu lub składnika" value={stan.szukane} onChange={(szukane) => setStan({ ...stan, szukane })} />
        )}
      </div>

      {recipes.length === 0 ? (
        <div className="flex flex-col items-center gap-1.5 px-6 py-9 text-center">
          <b>Nie masz jeszcze przepisów</b>
          <span className="text-[13px] leading-[18px] text-[#52525b]">Wybierz składniki z bazy, a kcal i makro policzymy sami.</span>
          <Button size="sm" className="mt-1.5 gap-1.5 text-[13.5px]" onClick={onNew}>
            <Plus aria-hidden="true" className="size-3.5" />
            Dodaj pierwszy przepis
          </Button>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-3">
            <Tabs value={stan.zakladka} onValueChange={(v) => setStan({ ...stan, zakladka: v as Meal | "all" | "fav" })}>
              <TabsList aria-label="Posiłek" className="h-auto! justify-start gap-0.5 rounded-[6px] bg-black/[.05]">
                {ZAKLADKI.map(([k, nazwa]) => (
                  <TabsTrigger
                    key={k}
                    value={k}
                    aria-controls="rc-lista"
                    className="h-7 flex-none cursor-pointer rounded-[4px] border-0 px-2.5 py-0 text-[#52525b] data-[state=active]:shadow-[0_1px_2px_rgba(0,0,0,.08)]!"
                  >
                    {`${nazwa} `}
                    <span className="font-mono text-[11px] text-muted-foreground">{recipes.filter((r) => wZakladce(r, k)).length}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <span className="kk min-w-0 truncate">
              {/* Na laptopie obok zakładek mieści się tylko sam porządek */}
              <span className="max-[1500px]:hidden">{"sortuj: "}</span>
              <b>{`${[...PRZED, ...PO].find((x) => x[0] === sort.k)![2]} ${sort.d < 0 ? "↓" : "↑"}`}</b>
            </span>
          </div>
          <div id="rc-lista" role="tabpanel" aria-label={ZAKLADKI.find((z) => z[0] === stan.zakladka)![1]} className="overflow-x-auto">
            {wiersze.length > 0 ? (
              <table className="w-full min-w-[740px] table-fixed border-collapse text-sm">
                <thead>
                  <tr>
                    {PRZED.map(naglowek)}
                    <th scope="col" className={cn(TH, "w-[66px]")}>
                      Makro
                    </th>
                    {PO.map(naglowek)}
                    <th scope="col" className={cn(TH, "w-12 text-center")}>
                      Ulub.
                    </th>
                    <th scope="col" className={cn(TH, "w-[104px]")}>
                      <span className="sr-only">Do dziś</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {wiersze.map(({ r, m }) => {
                    const td = cn(TD, "h-[52px]", r.id === addedId && NOWY);
                    return (
                      <tr key={r.id} onClick={() => onOpen(r)} className={cn("group/w cursor-pointer transition-colors hover:bg-[#fcfcfb]", r.id === addedId && WEJSCIE)}>
                        <td className={td}>
                          <RecipeName button name={r.name} meal={r.meal} items={r.items.length} />
                        </td>
                        <td className={cn(td, LICZBA, "font-medium text-[#18181b]")}>{fmt(m.kcal)}</td>
                        <td className={cn(td, LICZBA)}>{fmt(m.p)}</td>
                        <td className={cn(td, LICZBA)}>{fmt(m.f)}</td>
                        <td className={cn(td, LICZBA)}>{fmt(m.c)}</td>
                        <td className={td}>
                          <MacroBar m={m} label={`Makro na porcję: białko ${fmt(m.p)} g, tłuszcz ${fmt(m.f)} g, węglowodany ${fmt(m.c)} g`} />
                        </td>
                        <td className={cn(td, LICZBA)}>{`${r.timeMin} min`}</td>
                        <td className={cn(td, LICZBA)}>{`${r.cooked}×`}</td>
                        <td className={cn(td, "text-center")}>
                          <FavButton on={r.favorite} label={`${r.favorite ? "Usuń z ulubionych" : "Dodaj do ulubionych"}: ${r.name}`} onClick={() => onFavorite(r)} />
                        </td>
                        <td className={cn(td, "text-right")}>
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={`Do dziś: ${r.name}`}
                            className={DODAJ}
                            onClick={(e) => {
                              e.stopPropagation();
                              onToday(r);
                            }}
                          >
                            <Plus aria-hidden="true" className="size-[13px]" />
                            do dziś
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div className="flex flex-col items-center gap-1.5 px-6 py-7 text-center">
                <b>Brak przepisów</b>
                <span className="text-[13px] leading-[18px] text-[#52525b]">Zmień zakładkę albo wyszukiwanie — szukamy też w składnikach.</span>
              </div>
            )}
          </div>
          <p className={STOPKA}>{`${wiersze.length} z ${recipes.length} · makro na 1 porcję, liczone ze składników · klik w wiersz otwiera przepis`}</p>
        </>
      )}
    </section>
  );
}
