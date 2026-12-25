import { randomUUID } from "expo-crypto";
import { usePathname, useRouter } from "expo-router";
import { createContext, useContext, useState } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { Entry, EntryOp, FoodData, FoodIndex, Meal, Product, Recipe } from "@/features/food/model";
import { shoppingRows, type ShoppingRow } from "@/features/food/shopping";

import { Place } from "~/components/place";
import { Sheet, type SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { run } from "~/auth/session";
import { useToast } from "~/components/toast";
import { useScreen } from "~/data/screens";
import { Failed } from "~/screens/habits/provider";
import { Consent } from "~/screens/modules/consent";
import { dayRange, weekdayLower } from "~/screens/today/words";
import { colors } from "~/theme";
import { useLatest } from "~/utils/use-latest";

import { amountDraft, type AmountDraft, newAmount } from "./form-model";
import { deletedText, newProduct, newRecipe, type ProductDraft, productDraft, productInput, type RecipeDraft, recipeDraft, recipeInput, savedProductText, withItem } from "./recipe-model";
import { ingredientParts, productParts, recipeParts } from "./recipe-sheets";
import { addParts, amountParts, itemParts } from "./sheets";
import { useFoodSave } from "./use-food-save";

// Where a new product goes right after it is saved
type Target = { recipe: RecipeDraft } | { date: IsoDate; meal: Meal } | null;
type NewSheet =
  | { name: "add"; date: IsoDate; meal: Meal }
  | { name: "amount"; draft: AmountDraft }
  | { name: "item"; row: ShoppingRow; days: IsoDate[] }
  | { name: "recipe"; draft: RecipeDraft }
  | { name: "ingredient"; recipe: RecipeDraft }
  | { name: "product"; draft: ProductDraft; target: Target };
type Open = NewSheet & { id: number };

type Value = {
  data: FoodData;
  // The newest copy did not come
  hasFailed: boolean;
  // With the whole library, also what was never used
  index: FoodIndex;
  products: Product[];
  // False when nothing was changed, which the toast already said. `text`: null for what the same tap takes back.
  change: (ops: EntryOp[], text: string | null) => boolean;
  shop: (productId: string, shop: { atHome?: boolean; boughtQty?: number }, text: string | null) => boolean;
  openAdd: (date: IsoDate, meal: Meal) => void;
  openEntry: (entry: Entry) => void;
  setFavorite: (recipeId: string, isOn: boolean) => void;
  openServings: (recipe: Recipe, servings: number) => void;
  openRecipe: (recipe: Recipe | null) => void;
  // `name`: of a new one
  openProduct: (id: string | null, name?: string) => void;
  openItem: (row: ShoppingRow, days: IsoDate[]) => void;
  sayLocked: () => void;
};
const FoodContext = createContext<Value | null>(null);
export function useFood(): Value {
  const value = useContext(FoodContext);
  if (!value) throw new Error("Outside of FoodProvider");
  return value;
}

// One copy of the data for all screens of the module
export function FoodProvider({ children }: { children: React.ReactNode }) {
  const { data, loadedAt, hasFailed, refresh } = useScreen("food");
  if (!data) return <Place title="Odżywianie">{hasFailed ? <Failed what="posiłków" onRetry={() => void refresh()} /> : <Txt color={colors.secondary}>Wczytuję posiłki.</Txt>}</Place>;
  if (!data.hasHealth) return <Consent isGreen label="Odżywianie" lead={`${weekdayLower(data.today)}, ${dayRange(data.today, data.today)}`} onAllowed={() => void refresh()} />;
  return (
    <Content loaded={data} loadedAt={loadedAt} hasFailed={hasFailed} refresh={refresh}>
      {children}
    </Content>
  );
}

const MODULE = "/moduly/odzywianie";
let nextId = 1;
function Content({ loaded, loadedAt, hasFailed, refresh, children }: { loaded: FoodData; loadedAt: number; hasFailed: boolean; refresh: () => Promise<void>; children: React.ReactNode }) {
  const toast = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const { data, library, change, shop, setFavorite, store, whenFresh } = useFoodSave(loaded, loadedAt, refresh);
  const { index, products } = library;
  const [sheet, setSheet] = useState<Open | null>(null);
  const [openId, setOpenId] = useState(0);
  const show = (next: NewSheet) => {
    const id = nextId++;
    setSheet({ ...next, id });
    setOpenId(id);
  };
  const latestId = useLatest(openId);
  const latestPath = useLatest(pathname);
  const latest = useLatest({ data, index });
  // With the values from the newest copy, unless something else was opened in the meantime
  const fresh = (open: () => void) => {
    const from = latestId();
    whenFresh(() => latestId() === from && open());
  };
  // A sheet over another one goes back to it
  const close = () => {
    const back = sheet?.name === "ingredient" ? sheet.recipe : sheet?.name === "product" && sheet.target && "recipe" in sheet.target ? sheet.target.recipe : null;
    if (back) show({ name: "recipe", draft: back });
    else setOpenId(0);
  };
  const openAmount = (picked: { recipeId: string | null; productId: string | null }, date: IsoDate, meal: Meal, servings?: number) => {
    const draft = newAmount(picked, index.products.get(picked.productId ?? ""), date, meal, randomUUID());
    show({ name: "amount", draft: servings ? { ...draft, text: String(servings) } : draft });
  };
  // After a save, unless something else was opened in the meantime
  const ifStill = (id: number, act: () => void) => () => latestId() === id && act();

  const saveRecipe = (draft: RecipeDraft, id: number) => {
    const input = recipeInput(draft);
    store(
      id,
      () => run("saveRecipe", draft.id, input),
      (undo) => run("undoSaveRecipe", undo),
      () => `${draft.id ? "Zapisano" : "Nowy przepis"}: ${input.name}`,
      {
        onFresh: (result) =>
          ifStill(id, () => {
            setOpenId(0);
            if (!draft.id && result.id) router.push({ pathname: `${MODULE}/przepis/[id]`, params: { id: result.id } });
          })(),
      },
    );
  };
  const deleteRecipe = ({ id: recipeId, name }: RecipeDraft, id: number) => {
    if (!recipeId) return;
    store(
      id,
      () => run("deleteRecipe", recipeId),
      (undo) => run("undoDeleteRecipe", undo),
      ({ undo }) => deletedText(name, undo?.entries.length ?? 0),
      {
        onSaved: ifStill(id, () => {
          setOpenId(0);
          if (latestPath() !== `${MODULE}/przepis/${recipeId}`) return;
          if (router.canGoBack()) router.back();
          else router.dismissTo(`${MODULE}/przepisy`);
        }),
      },
    );
  };
  const saveProduct = (draft: ProductDraft, target: Target, id: number) => {
    const input = productInput(draft);
    store(
      id,
      () => run("saveProduct", draft.id, input),
      // It would take the product out of the recipe or the meal that is open
      target ? null : (undo) => run("undoSaveProduct", undo),
      ({ recipes = 0 }) => savedProductText(!draft.id, input.name, recipes),
      {
        onFresh: (result) =>
          ifStill(id, () => {
            if (!target || !result.id) return close();
            const product = { id: result.id, measure: draft.measure };
            if ("recipe" in target) return show({ name: "recipe", draft: withItem(target.recipe, product) });
            show({ name: "amount", draft: newAmount({ recipeId: null, productId: product.id }, product, target.date, target.meal, randomUUID()) });
          })(),
      },
    );
  };
  const deleteProduct = ({ id: productId, name }: ProductDraft, id: number) => {
    if (!productId) return;
    store<{ ok: true; undo?: string } | { ok: false; message: string }>(
      id,
      async () => {
        const answer = await run("deleteProduct", productId);
        return answer.ok && "result" in answer && answer.result.ok ? { ...answer, result: { ok: true, undo: productId } } : answer;
      },
      () => run("restoreProduct", productId),
      () => (index.products.get(productId)?.libraryKey ? `Usunięto Twoją wersję: ${name}. Wraca wersja z biblioteki` : `Usunięto: ${name}`),
      { onSaved: ifStill(id, () => setOpenId(0)) },
    );
  };

  const value: Value = {
    data,
    hasFailed,
    index,
    products,
    change,
    shop,
    openAdd: (date, meal) => show({ name: "add", date, meal }),
    openEntry: (entry) => show({ name: "amount", draft: amountDraft(entry, index, randomUUID()) }),
    setFavorite,
    openServings: ({ id, meal }, servings) => openAmount({ recipeId: id, productId: null }, data.today, meal, servings),
    openRecipe(recipe) {
      if (!recipe) return show({ name: "recipe", draft: newRecipe() });
      fresh(() => {
        const now = latest().data.recipes.find(({ id }) => id === recipe.id);
        if (now) show({ name: "recipe", draft: recipeDraft(now) });
      });
    },
    openProduct(id, name) {
      if (!id) return show({ name: "product", target: null, draft: newProduct(name) });
      fresh(() => {
        const product = latest().index.products.get(id);
        if (product) show({ name: "product", target: null, draft: productDraft(product) });
      });
    },
    openItem: (row, days) => show({ name: "item", row, days }),
    sayLocked: () => toast("Dzień poprawisz tylko przez 7 dni"),
  };

  const partsOf = (current: Open): SheetParts => {
    const food = { data, index };
    switch (current.name) {
      case "add": {
        const { date, meal } = current;
        return addParts({
          food,
          date,
          meal,
          onPick: (picked) => openAmount(picked, date, meal),
          onNewRecipe: (name) => show({ name: "recipe", draft: newRecipe(name, meal) }),
          onNewProduct: (name) => show({ name: "product", draft: newProduct(name), target: { date, meal } }),
        });
      }
      case "amount":
        return amountParts({ food, draft: current.draft, close, change: (next) => setSheet((now) => (now?.id === current.id && now.name === "amount" ? { ...now, draft: { ...now.draft, ...next } } : now)) });
      case "recipe": {
        const { draft, id } = current;
        return recipeParts({
          draft,
          change: (next) => setSheet((now) => (now?.id === id && now.name === "recipe" ? { ...now, draft: { ...now.draft, ...next } } : now)),
          onIngredient: () => show({ name: "ingredient", recipe: draft }),
          onSave: () => saveRecipe(draft, id),
          onDelete: () => deleteRecipe(draft, id),
        });
      }
      case "ingredient": {
        const { recipe } = current;
        return ingredientParts({ recipe, onPick: (product) => show({ name: "recipe", draft: withItem(recipe, product) }), onNew: (name) => show({ name: "product", draft: newProduct(name), target: { recipe } }) });
      }
      case "product": {
        const { draft, target, id } = current;
        return productParts({
          draft,
          isForRecipe: target !== null && "recipe" in target,
          change: (next) => setSheet((now) => (now?.id === id && now.name === "product" ? { ...now, draft: { ...now.draft, ...next } } : now)),
          onSave: () => saveProduct(draft, target, id),
          onAdd: () => openAmount({ recipeId: null, productId: draft.id }, data.today, "sn"),
          onDelete: () => deleteProduct(draft, id),
        });
      }
      case "item":
        // The plan could change in the meantime
        return itemParts({ row: shoppingRows(data, current.days).find(({ product }) => product.id === current.row.product.id) ?? current.row, close });
    }
  };
  const parts = sheet && partsOf(sheet);
  return (
    <FoodContext value={value}>
      {children}
      {parts && (
        <Sheet open={openId === sheet.id} onClose={close} title={parts.title} subtitle={parts.subtitle} isTall={parts.isTall}>
          {parts.body}
        </Sheet>
      )}
    </FoodContext>
  );
}
