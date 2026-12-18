"use client";

// The "Odżywianie / przepisy" screen (CMNutritionRecipes): readout, recipes, products, right column, sheet and dialogs.
import { startTransition, useCallback, useLayoutEffect, useOptimistic, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { Readout } from "@/features/learn/model";
import { LearnReadouts } from "@/features/learn/readouts";
import { inMonth } from "@/features/money/model";
import { plPlural } from "@/features/sport/model";
import { SAVE_ERROR, useUndoToast } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { FoodPage, ENTRANCE } from "./food-ui";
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

const PATH = "/odzywianie/przepisy";

type OpenDialog = { kind: "recipe"; recipe: Recipe | null } | { kind: "product"; product: Product | null; name?: string } | { kind: "today"; pick: TodayPick };

const word = (name: string) => name.split(" ")[0];

function recipesReadout(data: FoodData, library: Product[], index: FoodIndex): Readout[] {
  const { recipes } = data;
  const favorites = recipes.filter((r) => r.favorite);
  const inRecipes = new Set(recipes.flatMap((r) => r.items.map((i) => i.productId)));
  const usedCount = library.filter((p) => inRecipes.has(p.id)).length;
  const [first, second] = recipes.filter((r) => r.cooked > 0).sort((a, b) => b.cooked - a.cooked);
  const byTime = [...recipes].sort((a, b) => a.timeMin - b.timeMin);
  const average = (n: number[]) => (n.length ? n.reduce((a, b) => a + b, 0) / n.length : null);
  const proteinPct = average(recipes.map((r) => recipeMacro(r, index.products).p));
  const time = average(recipes.map((r) => r.timeMin));
  const dayProtein = dayTarget(data, data.today).p;
  const mealProtein = dayProtein ? dayProtein / 4 : null;
  const month = inMonth(data.today.slice(0, 7));
  const shared = { bar: null, tone: null, rows: [] };
  return [
    {
      ...shared,
      k: "Przepisy",
      v: String(recipes.length),
      u: "w bazie",
      d: `${plPlural(favorites.length, "ulubiony", "ulubione", "ulubionych")} · 4 posiłki`,
      sub: "makro ze składników",
      note: "Każdy przepis to produkty z gramami. Kcal i B/T/W na porcję liczą się same.",
    },
    {
      ...shared,
      k: "Produkty",
      v: String(library.length),
      u: "na 100 g",
      d: `${usedCount} w przepisach`,
      sub: `${plPlural(library.length - usedCount, "czeka", "czekają", "czeka")} na użycie`,
      rows: [{ k: "Kcal i makro", v: "na 100 g albo 100 ml" }],
      note: "Biblioteka i Twoje produkty z etykiet. Zmiana produktu przelicza przepisy.",
    },
    {
      ...shared,
      k: "Ulubione",
      v: String(favorites.length),
      u: plPlural(favorites.length, "przepis", "przepisy", "przepisów").split(" ")[1],
      d: favorites.length ? `${favorites.slice(0, 2).map((r) => word(r.name)).join(", ")}${favorites.length > 2 ? ` +${favorites.length - 2}` : ""}` : "—",
      sub: "gwiazdka w tabeli",
      note: "Ulubione mają własną zakładkę i są pierwsze w „Dodaj posiłek” na Dziś.",
    },
    {
      ...shared,
      k: "Najczęściej",
      v: first ? word(first.name) : "—",
      u: "",
      name: true,
      d: first ? `${first.cooked}× ${month}` : "jeszcze nic",
      sub: second ? `potem ${word(second.name)} ${second.cooked}×` : first ? "" : month,
      rows: [{ k: "Liczone od", v: `1.${data.today.slice(5, 7)}` }],
      note: "Liczymy posiłki odhaczone jako zjedzone na Dziś.",
    },
    {
      ...shared,
      k: "Śr. białko / porcję",
      v: proteinPct === null ? "—" : String(Math.round(proteinPct)),
      u: proteinPct === null ? "" : "g",
      bar: mealProtein ? Math.min(100, ((proteinPct ?? 0) / mealProtein) * 100) : null,
      d: mealProtein ? `cel na posiłek: ${Math.round(mealProtein)} g` : "cel po dodaniu wagi",
      sub: mealProtein ? `${dayProtein} g ÷ 4 posiłki` : "w Ustawieniach",
      rows: mealProtein ? [{ k: "Cel dzienny białka", v: `${dayProtein} g` }] : [],
      note: "Średnia ze wszystkich przepisów, na 1 porcję.",
    },
    {
      ...shared,
      k: "Śr. czas",
      v: time === null ? "—" : String(Math.round(time)),
      u: time === null ? "" : "min",
      d: time === null ? "brak przepisów" : `od ${byTime[0].timeMin} do ${byTime.at(-1)!.timeMin} min`,
      sub: time === null ? "" : `najszybszy: ${word(byTime[0].name)}`,
      note: "Czas przygotowania z przepisu, bez czekania na piekarnik.",
    },
  ];
}

export function RecipesView({ data: serverData, openRecipe = null, openNew = false }: { data: FoodData; openRecipe?: string | null; openNew?: boolean }) {
  const { data: liveData, library, index, save } = useFoodSave(serverData);
  const { replace } = useRouter();
  const undoToast = useUndoToast();
  // The star and the delete show at once
  const [recipes, show] = useOptimistic(liveData.recipes, (list, change: { id: string; favorite: boolean | null }) =>
    change.favorite === null ? list.filter((r) => r.id !== change.id) : list.map((r) => (r.id === change.id ? { ...r, favorite: change.favorite! } : r)),
  );
  const data: FoodData = { ...liveData, recipes };

  const [panelId, setPanelId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  // New recipe and product to highlight
  const [addedRecipe, setAddedRecipe] = useState<string | null>(null);
  const [addedProduct, setAddedProduct] = useState<string | null>(null);

  // `?przepis=<id>` and `?nowy=1`, also when the address changes on an open screen; "Wstecz" closes the sheet from the
  // address
  /* eslint-disable react-hooks/set-state-in-effect -- the address opens the dialog, and the hidden screen (Activity) closes it in its cleanup */
  useLayoutEffect(() => {
    if (openRecipe) setPanelId(openRecipe);
    if (openNew) setDialog({ kind: "recipe", recipe: null });
    return () => setPanelId((id) => (id === openRecipe ? null : id));
  }, [openRecipe, openNew]);
  useLayoutEffect(
    () => () => {
      setPanelId(null);
      setDialog(null);
    },
    [],
  );
  /* eslint-enable react-hooks/set-state-in-effect */

  const clearUrl = () => (openRecipe !== null || openNew) && replace(PATH, { scroll: false });
  const closeSheet = () => {
    setPanelId(null);
    clearUrl();
  };
  const closeDialog = () => {
    setDialog(null);
    if (openNew) clearUrl();
  };
  const newRecipe = () => setDialog({ kind: "recipe", recipe: null });
  const productToToday = useCallback((product: Product) => setDialog({ kind: "today", pick: { product } }), [setDialog]);
  const editProduct = useCallback((product: Product) => setDialog({ kind: "product", product }), [setDialog]);

  function flipFavorite(r: Recipe) {
    const favorite = !r.favorite;
    startTransition(async () => {
      show({ id: r.id, favorite });
      const result = await toggleFavorite(r.id, favorite).catch(() => null);
      if (!result?.ok) return void toast.error(result?.message ?? SAVE_ERROR);
      undoToast(favorite ? `Dodano do ulubionych: ${r.name}` : `Usunięto z ulubionych: ${r.name}`, () => toggleFavorite(r.id, !favorite));
    });
  }

  function remove(r: Recipe) {
    closeSheet();
    startTransition(async () => {
      show({ id: r.id, favorite: null });
      const result = await deleteRecipe(r.id).catch(() => null);
      if (!result?.ok) return void toast.error(result?.message ?? SAVE_ERROR);
      const { undo, removed = 0 } = result;
      undoToast(`Usunięto przepis: ${r.name}${removed ? ` · z planu ${plPlural(removed, "zniknęła", "zniknęły", "zniknęło").split(" ")[1]} ${plPlural(removed, "pozycja", "pozycje", "pozycji")}` : ""}`, () => undoDeleteRecipe(undo));
    });
  }

  const panel = recipes.find((r) => r.id === panelId);

  return (
    <>
      <FoodPage
        view="recipes"
        kicker="przepisy i produkty"
        lead={`${plPlural(recipes.length, "przepis", "przepisy", "przepisów")} · ${plPlural(library.length, "produkt", "produkty", "produktów")} · makro liczone ze składników`}
        action={
          <span className="flex items-center gap-2">
            <Button variant="outline" className="gap-1.5 border-black/10 bg-white has-[>svg]:px-4" onClick={() => setDialog({ kind: "product", product: null })}>
              <Plus aria-hidden="true" className="size-[15px]" />
              Nowy produkt
            </Button>
            <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={newRecipe}>
              <Plus aria-hidden="true" className="size-[15px]" />
              Nowy przepis
            </Button>
          </span>
        }
      >
        <div className={cn("[animation-delay:40ms]", ENTRANCE)}>
          <LearnReadouts items={recipesReadout(data, library, index)} label="Podsumowanie bazy" />
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_320px] items-start gap-4 max-[1100px]:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-4">
            <RecipesTable
              recipes={recipes}
              index={index}
              addedId={addedRecipe}
              onOpen={(r) => setPanelId(r.id)}
              onFavorite={flipFavorite}
              onToday={(recipe) => setDialog({ kind: "today", pick: { recipe } })}
              onNew={newRecipe}
            />
            <ProductsTable
              library={library}
              recipes={recipes}
              addedId={addedProduct}
              onToday={productToToday}
              onEdit={editProduct}
              onNew={(name) => setDialog({ kind: "product", product: null, name })}
            />
          </div>
          <RecipesSide data={data} addedId={addedRecipe ?? addedProduct} />
        </div>
      </FoodPage>

      {panel && (
        <RecipeSheet
          key={panel.id}
          data={data}
          index={index}
          recipe={panel}
          onFavorite={() => flipFavorite(panel)}
          onEdit={() => setDialog({ kind: "recipe", recipe: panel })}
          onDelete={() => remove(panel)}
          onAdd={(op, text) => void save([op], text)}
          onClose={closeSheet}
        />
      )}
      {dialog?.kind === "recipe" && (
        <RecipeDialog data={data} library={library} index={index} recipe={dialog.recipe} onClose={closeDialog} onSaved={(id) => !dialog.recipe && setAddedRecipe(id)} />
      )}
      {dialog?.kind === "product" && (
        <ProductDialog data={data} library={library} product={dialog.product} name={dialog.name} onClose={closeDialog} onSaved={(p) => !dialog.product && setAddedProduct(p.id)} />
      )}
      {dialog?.kind === "today" && <ToTodayDialog data={data} index={index} pick={dialog.pick} onSave={(op, text) => void save([op], text)} onClose={closeDialog} />}
    </>
  );
}
