"use client";

// Karta „Produkty” (CMNutritionRecipes, :: 03): własne i używane produkty, potem reszta biblioteki.
// Rysuje się tylko widoczna część listy, a wyniki szukania idą za pisaniem (useDeferredValue).
import { memo, useDeferredValue, useMemo, useState } from "react";
import { Pencil, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { dec, dominant, fmt, measureHint, PANEL, WEJSCIE } from "./food-ui";
import { plain } from "./library";
import type { Product, Recipe } from "./model";
import { DODAJ, LICZBA, NAZWA, NOWY, SearchField, STOPKA, TD, TH } from "./recipes-table";

const NA_START = 10;
const PORCJA = 50;

// „twaróg” → „Twaróg”
export const wielka = (t: string) => t.trim().replace(/^./, (z) => z.toUpperCase());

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
  // Właśnie dodany produkt stoi na górze, podświetlony
  addedId: string | null;
  onToday: (p: Product) => void;
  onEdit: (p: Product) => void;
  onNew: (nazwa: string) => void;
}) {
  const [stan, setStan] = useState({ dodany: addedId, szukane: "", strony: 0 });
  if (stan.dodany !== addedId) setStan({ dodany: addedId, szukane: "", strony: 0 });
  const fraza = useDeferredValue(stan.szukane.trim());

  const nazwy = useMemo(() => library.map((p) => ({ p, nazwa: plain(p.name) })), [library]);
  const trafione = useMemo(() => {
    const szukana = plain(fraza);
    const lista = nazwy.filter((x) => x.nazwa.includes(szukana)).map((x) => x.p);
    return addedId ? [...lista.filter((p) => p.id === addedId), ...lista.filter((p) => p.id !== addedId)] : lista;
  }, [nazwy, fraza, addedId]);
  const uzycie = useMemo(() => {
    const wynik = new Map<string, string[]>();
    for (const r of recipes) for (const i of r.items) wynik.set(i.productId, [...(wynik.get(i.productId) ?? []), r.name]);
    return wynik;
  }, [recipes]);

  const widoczne = trafione.slice(0, (fraza ? PORCJA : NA_START) + stan.strony * PORCJA);
  const jestWiecej = widoczne.length < trafione.length;

  return (
    <section aria-labelledby="pr-t" className={cn(PANEL, WEJSCIE, "[animation-delay:120ms]")}>
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
        <span id="pr-t" className="kk whitespace-nowrap">
          {":: 03 · "}
          <b>Produkty</b>
          {` · ${library.length} · na 100 g`}
        </span>
        <SearchField placeholder="Szukaj produktu" label="Szukaj produktu" value={stan.szukane} onChange={(szukane) => setStan({ ...stan, szukane, strony: 0 })} />
      </div>
      {trafione.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] table-fixed border-collapse text-sm">
            <thead>
              <tr>
                <th scope="col" className={TH}>
                  Produkt
                </th>
                <th scope="col" className={cn(TH, "w-[60px] text-right")}>
                  kcal
                </th>
                {["B", "T", "W"].map((t) => (
                  <th key={t} scope="col" className={cn(TH, "w-[54px] text-right")}>
                    {t}
                  </th>
                ))}
                <th scope="col" className={cn(TH, "w-[124px] pr-4 text-right")}>
                  W przepisach
                </th>
                <th scope="col" className={cn(TH, "w-[134px]")}>
                  <span className="sr-only">Akcje</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {widoczne.map((p) => (
                <Wiersz key={p.id} p={p} wPrzepisach={uzycie.get(p.id)} nowy={p.id === addedId} onToday={onToday} onEdit={onEdit} />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-1.5 px-6 py-7 text-center">
          <b>Nie ma takiego produktu</b>
          <span className="text-[13px] leading-[18px] text-[#52525b]">Dodaj go do bazy — kcal i makro z etykiety.</span>
          <Button size="sm" variant="outline" className="mt-1 max-w-full border-black/10 bg-white text-[13.5px]" onClick={() => onNew(wielka(fraza))}>
            <span className="truncate">{`+ Nowy produkt „${fraza}”`}</span>
          </Button>
        </div>
      )}
      <div className={STOPKA}>
        <span>{`${widoczne.length} z ${fraza ? trafione.length : library.length} · wartości na 100 g albo 100 ml · klik w wiersz dodaje do dziś`}</span>
        {(jestWiecej || stan.strony > 0) && (
          <Button
            variant="ghost"
            className="h-[26px] flex-none rounded-[6px] px-2 font-sans text-[12.5px] text-[#18181b]"
            onClick={() => setStan({ ...stan, strony: jestWiecej ? stan.strony + 1 : 0 })}
          >
            {jestWiecej ? "Pokaż więcej" : "Pokaż mniej"}
          </Button>
        )}
      </div>
    </section>
  );
}

const Wiersz = memo(function Wiersz({
  p,
  wPrzepisach,
  nowy,
  onToday,
  onEdit,
}: {
  p: Product;
  wPrzepisach?: string[];
  nowy: boolean;
  onToday: (p: Product) => void;
  onEdit: (p: Product) => void;
}) {
  const kropka = dominant(p.per100);
  const miara = measureHint(p);
  const td = cn(TD, "h-11", nowy && NOWY);
  return (
    // Nazwa i „do dziś” nie mają własnej obsługi: klik idzie do wiersza
    <tr onClick={() => onToday(p)} className={cn("group/w cursor-pointer transition-colors hover:bg-[#fcfcfb]", nowy && WEJSCIE)}>
      <td className={td}>
        <span className="flex min-w-0 items-center gap-2.5">
          <i title={kropka.title} className="size-2 flex-none rounded-[2px]" style={{ background: kropka.color }} />
          <button type="button" title={p.name} className={NAZWA}>
            {p.name}
          </button>
          <span className="min-w-0 shrink-[6] truncate font-mono text-[11px] text-muted-foreground">{`/ 100 ${p.unit}${miara && ` · ${miara}`}`}</span>
        </span>
      </td>
      <td className={cn(td, LICZBA, "font-medium text-[#18181b]")}>{fmt(p.per100.kcal)}</td>
      <td className={cn(td, LICZBA)}>{dec(p.per100.p)}</td>
      <td className={cn(td, LICZBA)}>{dec(p.per100.f)}</td>
      <td className={cn(td, LICZBA)}>{dec(p.per100.c)}</td>
      <td title={wPrzepisach?.join(", ")} className={cn(td, LICZBA, "pr-4", !wPrzepisach && "text-muted-foreground")}>
        {wPrzepisach ? plPlural(wPrzepisach.length, "przepis", "przepisy", "przepisów") : "—"}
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
          <Button variant="outline" size="sm" aria-label={`Do dziś: ${p.name}`} className={DODAJ}>
            <Plus aria-hidden="true" className="size-[13px]" />
            do dziś
          </Button>
        </span>
      </td>
    </tr>
  );
});
