"use client";

// The "Produkty" card (CMNutritionRecipes, :: 03): own and used products, then the rest of the library. Only the
// visible part of the list renders, and search results follow typing (useDeferredValue).
import { memo, useDeferredValue, useMemo, useState } from "react";
import { Pencil, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { dominant, PANEL, ENTRANCE } from "./food-ui";
import { dec, fmt, measureHint } from "./format";
import { plain } from "./library";
import type { Product, Recipe } from "./model";
import { ADD_BUTTON, NUMBER, NAME_BUTTON, HIGHLIGHT, SearchField, FOOTER, TD, TH } from "./recipes-table";

const NA_START = 10;
const PAGE = 50;

// "twaróg" → "Twaróg"
export const capitalize = (t: string) => t.trim().replace(/^./, (ch) => ch.toUpperCase());

export function ProductsTable({
  library,
  recipes,
  addedId,
  onToday,
  onEdit,
  onNew,
}: {
  library: Product[];
  recipes: Recipe[];
  // A just added product stands at the top, highlighted
  addedId: string | null;
  onToday: (p: Product) => void;
  onEdit: (p: Product) => void;
  onNew: (name: string) => void;
}) {
  const [state, setState] = useState({ added: addedId, search: "", pages: 0 });
  if (state.added !== addedId) setState({ added: addedId, search: "", pages: 0 });
  const query = useDeferredValue(state.search.trim());

  const byName = useMemo(() => library.map((p) => ({ p, name: plain(p.name) })), [library]);
  const matches = useMemo(() => {
    const needle = plain(query);
    const list = byName.filter((x) => x.name.includes(needle)).map((x) => x.p);
    return addedId ? [...list.filter((p) => p.id === addedId), ...list.filter((p) => p.id !== addedId)] : list;
  }, [byName, query, addedId]);
  const usage = useMemo(() => {
    const result = new Map<string, string[]>();
    for (const r of recipes) for (const i of r.items) result.set(i.productId, [...(result.get(i.productId) ?? []), r.name]);
    return result;
  }, [recipes]);

  const visible = matches.slice(0, (query ? PAGE : NA_START) + state.pages * PAGE);
  const hasMore = visible.length < matches.length;

  return (
    <section aria-labelledby="pr-t" className={cn(PANEL, ENTRANCE, "[animation-delay:120ms]")}>
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
        <h2 id="pr-t" className="kk-13 m-0 font-normal whitespace-nowrap">
          {":: 03 · "}
          <b>Produkty</b>
          {` · ${library.length} · na 100 g`}
        </h2>
        <SearchField placeholder="Szukaj produktu" label="Szukaj produktu" value={state.search} onChange={(search) => setState({ ...state, search, pages: 0 })} />
      </div>
      {matches.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] table-fixed border-collapse text-sm">
            <thead>
              <tr>
                <th scope="col" className={TH}>
                  Produkt
                </th>
                <th scope="col" className={cn(TH, "w-[100px] text-right")}>
                  kcal
                </th>
                {["B", "T", "W"].map((t) => (
                  <th key={t} scope="col" className={cn(TH, "w-[90px] text-right")}>
                    {t}
                  </th>
                ))}
                <th scope="col" className={cn(TH, "w-[160px] text-right")}>
                  W przepisach
                </th>
                <th scope="col" className={cn(TH, "w-[170px]")}>
                  <span className="sr-only">Akcje</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((p) => (
                <Row key={p.id} p={p} inRecipes={usage.get(p.id)} isNew={p.id === addedId} onToday={onToday} onEdit={onEdit} />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-1.5 px-6 py-7 text-center">
          <b>Nie ma takiego produktu</b>
          <span className="text-[13px] leading-[18px] text-[#52525b]">Dodaj go do bazy — kcal i makro z etykiety.</span>
          <Button size="sm" variant="outline" className="mt-1 max-w-full border-black/10 bg-white text-[13.5px]" onClick={() => onNew(capitalize(query))}>
            <span className="truncate">{`+ Nowy produkt „${query}”`}</span>
          </Button>
        </div>
      )}
      <div className={FOOTER}>
        <span>{`${visible.length} z ${query ? matches.length : library.length} · wartości na 100 g albo 100 ml · klik w wiersz dodaje do dziś`}</span>
        {(hasMore || state.pages > 0) && (
          <Button
            variant="ghost"
            className="h-[26px] flex-none rounded-[6px] px-2 font-sans text-[12.5px] text-[#18181b]"
            onClick={() => setState({ ...state, pages: hasMore ? state.pages + 1 : 0 })}
          >
            {hasMore ? "Pokaż więcej" : "Pokaż mniej"}
          </Button>
        )}
      </div>
    </section>
  );
}

const Row = memo(function Row({
  p,
  inRecipes,
  isNew,
  onToday,
  onEdit,
}: {
  p: Product;
  inRecipes?: string[];
  isNew: boolean;
  onToday: (p: Product) => void;
  onEdit: (p: Product) => void;
}) {
  const dot = dominant(p.per100);
  const measure = measureHint(p);
  const td = cn(TD, "h-12", isNew && HIGHLIGHT);
  return (
    // The name and "do dziś" have no handler of their own: the click goes to the row
    <tr onClick={() => onToday(p)} className={cn("group/row cursor-pointer transition-colors hover:bg-[#fcfcfb]", isNew && ENTRANCE)}>
      <td className={td}>
        <span className="flex min-w-0 items-center gap-2.5">
          <i title={dot.title} className="size-2 flex-none rounded-[2px]" style={{ background: dot.color }} />
          <button type="button" title={p.name} className={NAME_BUTTON}>
            {p.name}
          </button>
          <span className="min-w-0 shrink-[6] truncate font-mono text-xs text-muted-foreground">{`/ 100 ${p.unit}${measure && ` · ${measure}`}`}</span>
        </span>
      </td>
      <td className={cn(td, NUMBER, "font-medium text-[#18181b]")}>{fmt(p.per100.kcal)}</td>
      <td className={cn(td, NUMBER)}>{dec(p.per100.p)}</td>
      <td className={cn(td, NUMBER)}>{dec(p.per100.f)}</td>
      <td className={cn(td, NUMBER)}>{dec(p.per100.c)}</td>
      <td title={inRecipes?.join(", ")} className={cn(td, NUMBER, "pr-4", !inRecipes && "text-muted-foreground")}>
        {inRecipes ? plPlural(inRecipes.length, "przepis", "przepisy", "przepisów") : "—"}
      </td>
      <td className={cn(td, "text-right")}>
        <span className="inline-flex items-center gap-1 align-middle">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Edytuj: ${p.name}`}
            title="Edytuj produkt"
            className="size-8 rounded-[6px] text-[#18181b]"
            onClick={(e) => {
              e.stopPropagation();
              onEdit(p);
            }}
          >
            <Pencil aria-hidden="true" className="size-3.5" />
          </Button>
          <Button variant="outline" size="sm" aria-label={`Do dziś: ${p.name}`} className={ADD_BUTTON}>
            <Plus aria-hidden="true" className="size-[13px]" />
            do dziś
          </Button>
        </span>
      </td>
    </tr>
  );
});
