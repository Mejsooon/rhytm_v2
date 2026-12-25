"use client";

// The "Przepisy" card (CMNutritionRecipes, :: 02): tabs, search also in ingredients and a sortable table.
import { useState } from "react";
import { ChevronDown, ChevronUp, Plus, Search, Star } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { MealTile, PANEL, ENTRANCE } from "./food-ui";
import { fmt, MACRO_COLORS } from "./format";
import { plain } from "./library";
import { mealOf, recipeMacro, type FoodIndex, type Macro, type Meal, type Recipe } from "./model";

export const ingredients = (n: number) => plPlural(n, "składnik", "składniki", "składników");
export const TH =
  "h-10 border-b border-black/[.07] bg-[#fafafa] px-3 text-left font-mono text-xs font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-6";
export const TD = "border-t border-black/[.07] px-3 py-0 whitespace-nowrap group-first/row:border-t-0 first:pl-6 last:pr-6";
export const NUMBER = "text-right font-mono text-[12.5px] text-[#3f3f46] tabular-nums";
export const HIGHLIGHT = "bg-[#f3f7f4] first:shadow-[inset_3px_0_0_#3f7350]";
export const FOOTER = "m-0 flex min-h-12 items-center justify-between gap-3 border-t border-black/[.07] px-6 py-2.5 font-mono text-xs leading-5 text-muted-foreground";
export const ADD_BUTTON = "h-7 gap-1 rounded-[6px] border-black/10 bg-white text-[12.5px] shadow-xs hover:bg-[#f6f6f6] has-[>svg]:px-2";
// The name is a button, and the whole row handles a click on it
export const NAME_BUTTON =
  "min-w-0 cursor-pointer truncate rounded-sm border-0 bg-transparent p-0 text-left font-medium text-[#18181b] underline-offset-3 outline-none group-hover/row:underline focus-visible:shadow-focus";

// Share of protein, fat and carbs in kcal
export function MacroBar({ m, label }: { m: Pick<Macro, "p" | "f" | "c">; label?: string }) {
  return (
    <span {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })} className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-black/[.05]">
      {([["p", 4], ["f", 9], ["c", 4]] as const).map(([k, kcal]) => (
        <i
          key={k}
          className="block h-full basis-0 transition-[flex-grow] duration-500 ease-[cubic-bezier(.16,1,.3,1)]"
          style={{ flexGrow: m[k] * kcal, background: MACRO_COLORS[k] }}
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

// Tile, name, meal and number of ingredients; the same in the preview in the recipe dialog
export function RecipeName({ name, meal, items, button = false }: { name: string; meal: Meal; items: number; button?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <MealTile meal={meal} tone="soft" size={32} />
      <span className="flex min-w-0 flex-1 flex-col items-start">
        {button ? (
          <button type="button" title={name} className={cn(NAME_BUTTON, "max-w-full leading-5")}>
            {name}
          </button>
        ) : (
          <b className="max-w-full truncate leading-5 font-medium">{name}</b>
        )}
        <small className="max-w-full truncate text-xs leading-4 text-muted-foreground">{`${mealOf(meal).label} · ${ingredients(items)}`}</small>
      </span>
    </span>
  );
}

const TABS: [key: Meal | "all" | "fav", label: string][] = [
  ["all", "Wszystkie"],
  ...(["br", "lu", "di", "sn"] as const).map((k): [Meal, string] => [k, mealOf(k).label]),
  ["fav", "Ulubione"],
];

type SortKey = "name" | "kcal" | "p" | "f" | "c" | "time" | "cooked";
type Column = [key: SortKey, label: string, description: string, width: string];
const LEADING: Column[] = [
  ["name", "Przepis", "nazwa", ""],
  ["kcal", "kcal", "kcal na porcję", "w-[88px]"],
  ["p", "B", "białko", "w-[68px]"],
  ["f", "T", "tłuszcz", "w-[68px]"],
  ["c", "W", "węglowodany", "w-[68px]"],
];
const TRAILING: Column[] = [
  ["time", "Czas", "czas", "w-[92px]"],
  ["cooked", "Gotow.", "najczęściej gotowane", "w-[92px]"],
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
  // A just added recipe: highlighted, and the filters go back to the start so it is visible
  addedId: string | null;
  onOpen: (r: Recipe) => void;
  onFavorite: (r: Recipe) => void;
  onToday: (r: Recipe) => void;
  onNew: () => void;
}) {
  const [state, setState] = useState<{ added: string | null; tab: Meal | "all" | "fav"; search: string }>({ added: addedId, tab: "all", search: "" });
  if (state.added !== addedId) setState({ added: addedId, tab: "all", search: "" });
  const [sort, setSort] = useState<{ k: SortKey; d: 1 | -1 }>({ k: "cooked", d: -1 });

  const inTab = (r: Recipe, tab: Meal | "all" | "fav") => tab === "all" || (tab === "fav" ? r.favorite : r.meal === tab);
  const query = plain(state.search.trim());
  const rows = recipes
    .filter((r) => inTab(r, state.tab) && [r.name, ...r.items.map((i) => index.products.get(i.productId)?.name ?? "")].some((t) => plain(t).includes(query)))
    .map((r) => {
      const m = recipeMacro(r, index.products);
      return { r, m, v: { kcal: m.kcal, p: m.p, f: m.f, c: m.c, time: r.timeMin, cooked: r.cooked } };
    })
    .sort((a, b) => (sort.k === "name" ? a.r.name.localeCompare(b.r.name, "pl") : a.v[sort.k] - b.v[sort.k]) * sort.d || b.r.cooked - a.r.cooked);

  const header = ([k, name, description, width]: Column) => {
    const SortIcon = sort.k === k && sort.d > 0 ? ChevronUp : ChevronDown;
    return (
      <th key={k} scope="col" aria-sort={sort.k !== k ? "none" : sort.d > 0 ? "ascending" : "descending"} className={cn(TH, width, k !== "name" && "text-right")}>
        <button
          type="button"
          aria-label={`Sortuj: ${description}`}
          onClick={() => setSort({ k, d: sort.k === k ? (sort.d > 0 ? -1 : 1) : k === "name" ? 1 : -1 })}
          className={cn(
            "inline-flex h-6 cursor-pointer items-center gap-[3px] rounded-sm border-0 bg-transparent p-0 tracking-[inherit] uppercase outline-none hover:text-[#18181b] focus-visible:shadow-focus",
            sort.k === k ? "text-[#18181b]" : "[&_svg]:opacity-35",
          )}
        >
          {name}
          <SortIcon aria-hidden="true" strokeWidth={2.5} className="size-2.5 flex-none" />
        </button>
      </th>
    );
  };

  return (
    <section aria-labelledby="rc-t" className={cn(PANEL, ENTRANCE, "[animation-delay:80ms]")}>
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
        <h2 id="rc-t" className="kk-13 m-0 font-normal whitespace-nowrap">
          {":: 02 · "}
          <b>Przepisy</b>
          {` · ${recipes.length}`}
        </h2>
        {recipes.length > 0 && (
          <SearchField placeholder="Przepis lub składnik" label="Szukaj przepisu lub składnika" value={state.search} onChange={(search) => setState({ ...state, search })} />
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
            <Tabs value={state.tab} onValueChange={(v) => setState({ ...state, tab: v as Meal | "all" | "fav" })}>
              <TabsList aria-label="Posiłek" className="h-auto! justify-start gap-0.5 rounded-[6px] bg-black/[.05]">
                {TABS.map(([k, name]) => (
                  <TabsTrigger
                    key={k}
                    value={k}
                    aria-controls="rc-list"
                    className="h-7 flex-none cursor-pointer rounded-[4px] border-0 px-2.5 py-0 text-[#52525b] data-[state=active]:shadow-[0_1px_2px_rgba(0,0,0,.08)]!"
                  >
                    {`${name} `}
                    <span className="font-mono text-xs text-muted-foreground">{recipes.filter((r) => inTab(r, k)).length}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <span className="kk-12 min-w-0 truncate">
              {/* On a laptop only the sort order fits next to the tabs */}
              <span className="max-[1500px]:hidden">{"sortuj: "}</span>
              <b>{`${[...LEADING, ...TRAILING].find((x) => x[0] === sort.k)![2]} ${sort.d < 0 ? "↓" : "↑"}`}</b>
            </span>
          </div>
          <div id="rc-list" role="tabpanel" aria-label={TABS.find((tab) => tab[0] === state.tab)![1]} className="overflow-x-auto">
            {rows.length > 0 ? (
              <table className="w-full min-w-[960px] table-fixed border-collapse text-sm">
                <thead>
                  <tr>
                    {LEADING.map(header)}
                    <th scope="col" className={cn(TH, "w-[120px]")}>
                      Makro
                    </th>
                    {TRAILING.map(header)}
                    <th scope="col" className={cn(TH, "w-[76px] text-center")}>
                      Ulub.
                    </th>
                    <th scope="col" className={cn(TH, "w-[126px]")}>
                      <span className="sr-only">Do dziś</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ r, m }) => {
                    const td = cn(TD, "h-[60px]", r.id === addedId && HIGHLIGHT);
                    return (
                      <tr key={r.id} onClick={() => onOpen(r)} className={cn("group/row cursor-pointer transition-colors hover:bg-[#fcfcfb]", r.id === addedId && ENTRANCE)}>
                        <td className={td}>
                          <RecipeName button name={r.name} meal={r.meal} items={r.items.length} />
                        </td>
                        <td className={cn(td, NUMBER, "font-medium text-[#18181b]")}>{fmt(m.kcal)}</td>
                        <td className={cn(td, NUMBER)}>{fmt(m.p)}</td>
                        <td className={cn(td, NUMBER)}>{fmt(m.f)}</td>
                        <td className={cn(td, NUMBER)}>{fmt(m.c)}</td>
                        <td className={td}>
                          <MacroBar m={m} label={`Makro na porcję: białko ${fmt(m.p)} g, tłuszcz ${fmt(m.f)} g, węglowodany ${fmt(m.c)} g`} />
                        </td>
                        <td className={cn(td, NUMBER)}>{`${r.timeMin} min`}</td>
                        <td className={cn(td, NUMBER)}>{`${r.cooked}×`}</td>
                        <td className={cn(td, "text-center")}>
                          <FavButton on={r.favorite} label={`${r.favorite ? "Usuń z ulubionych" : "Dodaj do ulubionych"}: ${r.name}`} onClick={() => onFavorite(r)} />
                        </td>
                        <td className={cn(td, "text-right")}>
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={`Do dziś: ${r.name}`}
                            className={ADD_BUTTON}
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
          <p className={FOOTER}>{`${rows.length} z ${recipes.length} · makro na 1 porcję, liczone ze składników · klik w wiersz otwiera przepis`}</p>
        </>
      )}
    </section>
  );
}
