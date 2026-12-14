"use client";

// Ekran „Odżywianie / przepisy” (CMNutritionRecipes): odczyt, przepisy, produkty, prawa kolumna, panel i okna.
import { startTransition, useCallback, useLayoutEffect, useOptimistic, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { Readout } from "@/features/learn/model";
import { LearnReadouts } from "@/features/learn/readouts";
import { wMiesiacu } from "@/features/money/model";
import { plPlural } from "@/features/sport/model";
import { BLAD_ZAPISU, useUndoToast } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { FoodPage, WEJSCIE } from "./food-ui";
import { dayTarget, recipeMacro, type FoodData, type FoodIndex, type Product, type Recipe } from "./model";
import { ProductDialog } from "./product-dialog";
import { ProductsTable } from "./products-table";
import { deleteRecipe, toggleFavorite, undoDeleteRecipe } from "./recipe-actions";
import { RecipeDialog } from "./recipe-dialog";
import { RecipeSheet } from "./recipe-sheet";
import { RecipesSide } from "./recipes-side";
import { RecipesTable } from "./recipes-table";
import { ToTodayDialog, type TodayPick } from "./to-today-dialog";
import { useFoodSave } from "./use-food-save";

const ADRES = "/odzywianie/przepisy";

type Okno = { kind: "recipe"; recipe: Recipe | null } | { kind: "product"; product: Product | null; name?: string } | { kind: "today"; pick: TodayPick };

const slowo = (nazwa: string) => nazwa.split(" ")[0];

function recipesReadout(data: FoodData, library: Product[], index: FoodIndex): Readout[] {
  const { recipes } = data;
  const ulubione = recipes.filter((r) => r.favorite);
  const wPrzepisach = new Set(recipes.flatMap((r) => r.items.map((i) => i.productId)));
  const uzyte = library.filter((p) => wPrzepisach.has(p.id)).length;
  const [pierwszy, drugi] = recipes.filter((r) => r.cooked > 0).sort((a, b) => b.cooked - a.cooked);
  const poCzasie = [...recipes].sort((a, b) => a.timeMin - b.timeMin);
  const srednia = (n: number[]) => (n.length ? n.reduce((a, b) => a + b, 0) / n.length : null);
  const bialko = srednia(recipes.map((r) => recipeMacro(r, index.products).p));
  const czas = srednia(recipes.map((r) => r.timeMin));
  const celDnia = dayTarget(data, data.today).p;
  const celPosilku = celDnia ? celDnia / 4 : null;
  const miesiac = wMiesiacu(data.today.slice(0, 7));
  const wspolne = { bar: null, tone: null, rows: [] };
  return [
    {
      ...wspolne,
      k: "Przepisy",
      v: String(recipes.length),
      u: "w bazie",
      d: `${plPlural(ulubione.length, "ulubiony", "ulubione", "ulubionych")} · 4 posiłki`,
      sub: "makro ze składników",
      note: "Każdy przepis to produkty z gramami. Kcal i B/T/W na porcję liczą się same.",
    },
    {
      ...wspolne,
      k: "Produkty",
      v: String(library.length),
      u: "na 100 g",
      d: `${uzyte} w przepisach`,
      sub: `${plPlural(library.length - uzyte, "czeka", "czekają", "czeka")} na użycie`,
      rows: [{ k: "Kcal i makro", v: "na 100 g albo 100 ml" }],
      note: "Biblioteka i Twoje produkty z etykiet. Zmiana produktu przelicza przepisy.",
    },
    {
      ...wspolne,
      k: "Ulubione",
      v: String(ulubione.length),
      u: plPlural(ulubione.length, "przepis", "przepisy", "przepisów").split(" ")[1],
      d: ulubione.length ? `${ulubione.slice(0, 2).map((r) => slowo(r.name)).join(", ")}${ulubione.length > 2 ? ` +${ulubione.length - 2}` : ""}` : "—",
      sub: "gwiazdka w tabeli",
      note: "Ulubione mają własną zakładkę i są pierwsze w „Dodaj posiłek” na Dziś.",
    },
    {
      ...wspolne,
      k: "Najczęściej",
      v: pierwszy ? slowo(pierwszy.name) : "—",
      u: "",
      nazwa: true,
      d: pierwszy ? `${pierwszy.cooked}× ${miesiac}` : "jeszcze nic",
      sub: drugi ? `potem ${slowo(drugi.name)} ${drugi.cooked}×` : pierwszy ? "" : miesiac,
      rows: [{ k: "Liczone od", v: `1.${data.today.slice(5, 7)}` }],
      note: "Liczymy posiłki odhaczone jako zjedzone na Dziś.",
    },
    {
      ...wspolne,
      k: "Śr. białko / porcję",
      v: bialko === null ? "—" : String(Math.round(bialko)),
      u: bialko === null ? "" : "g",
      bar: celPosilku ? Math.min(100, ((bialko ?? 0) / celPosilku) * 100) : null,
      d: celPosilku ? `cel na posiłek: ${Math.round(celPosilku)} g` : "cel po dodaniu wagi",
      sub: celPosilku ? `${celDnia} g ÷ 4 posiłki` : "w Ustawieniach",
      rows: celPosilku ? [{ k: "Cel dzienny białka", v: `${celDnia} g` }] : [],
      note: "Średnia ze wszystkich przepisów, na 1 porcję.",
    },
    {
      ...wspolne,
      k: "Śr. czas",
      v: czas === null ? "—" : String(Math.round(czas)),
      u: czas === null ? "" : "min",
      d: czas === null ? "brak przepisów" : `od ${poCzasie[0].timeMin} do ${poCzasie.at(-1)!.timeMin} min`,
      sub: czas === null ? "" : `najszybszy: ${slowo(poCzasie[0].name)}`,
      note: "Czas przygotowania z przepisu, bez czekania na piekarnik.",
    },
  ];
}

export function RecipesView({ data: zSerwera, openRecipe = null, openNew = false }: { data: FoodData; openRecipe?: string | null; openNew?: boolean }) {
  const { data: zTalerzem, library, index, save } = useFoodSave(zSerwera);
  const { replace } = useRouter();
  const undoToast = useUndoToast();
  // Gwiazdka i usunięcie widać od razu
  const [recipes, pokaz] = useOptimistic(zTalerzem.recipes, (lista, z: { id: string; favorite: boolean | null }) =>
    z.favorite === null ? lista.filter((r) => r.id !== z.id) : lista.map((r) => (r.id === z.id ? { ...r, favorite: z.favorite! } : r)),
  );
  const data: FoodData = { ...zTalerzem, recipes };

  const [panelId, setPanelId] = useState<string | null>(null);
  const [okno, setOkno] = useState<Okno | null>(null);
  // Nowy przepis i produkt do podświetlenia
  const [dodanyPrzepis, setDodanyPrzepis] = useState<string | null>(null);
  const [dodanyProdukt, setDodanyProdukt] = useState<string | null>(null);

  // ?przepis=<id> i ?nowy=1, także gdy adres zmieni się na otwartym ekranie; „Wstecz” zamyka panel z adresu
  /* eslint-disable react-hooks/set-state-in-effect -- okno otwiera adres, a ukryty ekran (Activity) zamyka je w sprzątaniu */
  useLayoutEffect(() => {
    if (openRecipe) setPanelId(openRecipe);
    if (openNew) setOkno({ kind: "recipe", recipe: null });
    return () => setPanelId((id) => (id === openRecipe ? null : id));
  }, [openRecipe, openNew]);
  useLayoutEffect(
    () => () => {
      setPanelId(null);
      setOkno(null);
    },
    [],
  );
  /* eslint-enable react-hooks/set-state-in-effect */

  const czyscAdres = () => (openRecipe !== null || openNew) && replace(ADRES, { scroll: false });
  const zamknijPanel = () => {
    setPanelId(null);
    czyscAdres();
  };
  const zamknijOkno = () => {
    setOkno(null);
    if (openNew) czyscAdres();
  };
  const nowyPrzepis = () => setOkno({ kind: "recipe", recipe: null });
  const produktDoDzis = useCallback((product: Product) => setOkno({ kind: "today", pick: { product } }), [setOkno]);
  const edytujProdukt = useCallback((product: Product) => setOkno({ kind: "product", product }), [setOkno]);

  function ulubiony(r: Recipe) {
    const favorite = !r.favorite;
    startTransition(async () => {
      pokaz({ id: r.id, favorite });
      const w = await toggleFavorite(r.id, favorite).catch(() => null);
      if (!w?.ok) return void toast.error(w?.message ?? BLAD_ZAPISU);
      undoToast(favorite ? `Dodano do ulubionych: ${r.name}` : `Usunięto z ulubionych: ${r.name}`, () => toggleFavorite(r.id, !favorite));
    });
  }

  function usun(r: Recipe) {
    zamknijPanel();
    startTransition(async () => {
      pokaz({ id: r.id, favorite: null });
      const w = await deleteRecipe(r.id).catch(() => null);
      if (!w?.ok) return void toast.error(w?.message ?? BLAD_ZAPISU);
      const { undo, removed = 0 } = w;
      undoToast(`Usunięto przepis: ${r.name}${removed ? ` · z planu ${plPlural(removed, "zniknęła", "zniknęły", "zniknęło").split(" ")[1]} ${plPlural(removed, "pozycja", "pozycje", "pozycji")}` : ""}`, () => undoDeleteRecipe(undo));
    });
  }

  const panel = recipes.find((r) => r.id === panelId);

  return (
    <>
      <FoodPage
        view="przepisy"
        kicker="przepisy i produkty"
        lead={`${plPlural(recipes.length, "przepis", "przepisy", "przepisów")} · ${plPlural(library.length, "produkt", "produkty", "produktów")} · makro liczone ze składników`}
        action={
          <span className="flex items-center gap-2">
            <Button variant="outline" className="gap-1.5 border-black/10 bg-white has-[>svg]:px-4" onClick={() => setOkno({ kind: "product", product: null })}>
              <Plus aria-hidden="true" className="size-[15px]" />
              Nowy produkt
            </Button>
            <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={nowyPrzepis}>
              <Plus aria-hidden="true" className="size-[15px]" />
              Nowy przepis
            </Button>
          </span>
        }
      >
        <div className={cn("[animation-delay:40ms]", WEJSCIE)}>
          <LearnReadouts items={recipesReadout(data, library, index)} label="Podsumowanie bazy" />
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_320px] items-start gap-4 max-[1100px]:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-4">
            <RecipesTable
              recipes={recipes}
              index={index}
              addedId={dodanyPrzepis}
              onOpen={(r) => setPanelId(r.id)}
              onFavorite={ulubiony}
              onToday={(recipe) => setOkno({ kind: "today", pick: { recipe } })}
              onNew={nowyPrzepis}
            />
            <ProductsTable
              library={library}
              recipes={recipes}
              addedId={dodanyProdukt}
              onToday={produktDoDzis}
              onEdit={edytujProdukt}
              onNew={(name) => setOkno({ kind: "product", product: null, name })}
            />
          </div>
          <RecipesSide data={data} addedId={dodanyPrzepis ?? dodanyProdukt} />
        </div>
      </FoodPage>

      {panel && (
        <RecipeSheet
          key={panel.id}
          data={data}
          index={index}
          recipe={panel}
          onFavorite={() => ulubiony(panel)}
          onEdit={() => setOkno({ kind: "recipe", recipe: panel })}
          onDelete={() => usun(panel)}
          onAdd={(op, tekst) => void save([op], tekst)}
          onClose={zamknijPanel}
        />
      )}
      {okno?.kind === "recipe" && (
        <RecipeDialog data={data} library={library} index={index} recipe={okno.recipe} onClose={zamknijOkno} onSaved={(id) => !okno.recipe && setDodanyPrzepis(id)} />
      )}
      {okno?.kind === "product" && (
        <ProductDialog data={data} library={library} product={okno.product} name={okno.name} onClose={zamknijOkno} onSaved={(p) => !okno.product && setDodanyProdukt(p.id)} />
      )}
      {okno?.kind === "today" && <ToTodayDialog data={data} index={index} pick={okno.pick} onSave={(op, tekst) => void save([op], tekst)} onClose={zamknijOkno} />}
    </>
  );
}
