import { randomUUID } from "expo-crypto";
import { createContext, useContext, useState } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { Entry, EntryOp, FoodData, FoodIndex, Meal, Product } from "@/features/food/model";
import { shoppingRows, type ShoppingRow } from "@/features/food/shopping";

import { Place } from "~/components/place";
import { Sheet, type SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { useScreen } from "~/data/screens";
import { Failed } from "~/screens/habits/provider";
import { Consent } from "~/screens/modules/consent";
import { dayRange, weekdayLower } from "~/screens/today/words";
import { colors } from "~/theme";

import { amountDraft, type AmountDraft, newAmount } from "./form-model";
import { addParts, amountParts, itemParts } from "./sheets";
import { useFoodSave } from "./use-food-save";

type NewSheet = { name: "add"; date: IsoDate; meal: Meal } | { name: "amount"; draft: AmountDraft } | { name: "item"; row: ShoppingRow; days: IsoDate[] };
type Open = NewSheet & { id: number };

type Value = {
  data: FoodData;
  // With the whole library, also what was never used
  index: FoodIndex;
  products: Product[];
  // False when it makes no sense any more, which the toast already said. `text`: null for what the same tap takes back.
  change: (ops: EntryOp[], text: string | null) => boolean;
  shop: (productId: string, shop: { atHome?: boolean; boughtQty?: number }, text: string | null) => void;
  openAdd: (date: IsoDate, meal: Meal) => void;
  openEntry: (entry: Entry) => void;
  openItem: (row: ShoppingRow, days: IsoDate[]) => void;
  sayLocked: () => void;
};
const FoodContext = createContext<Value | null>(null);
export function useFood(): Value {
  const value = useContext(FoodContext);
  if (!value) throw new Error("Outside of FoodProvider");
  return value;
}

// One copy of the data for the day, the balance, the plan and the shopping
export function FoodProvider({ children }: { children: React.ReactNode }) {
  const { data, loadedAt, hasFailed, refresh } = useScreen("food");
  if (!data) return <Place title="Odżywianie">{hasFailed ? <Failed what="posiłków" onRetry={() => void refresh()} /> : <Txt color={colors.secondary}>Wczytuję posiłki.</Txt>}</Place>;
  if (!data.hasHealth) return <Consent isGreen label="Odżywianie" lead={`${weekdayLower(data.today)}, ${dayRange(data.today, data.today)}`} onAllowed={() => void refresh()} />;
  return (
    <Content loaded={data} loadedAt={loadedAt} refresh={refresh}>
      {children}
    </Content>
  );
}

let nextId = 1;
function Content({ loaded, loadedAt, refresh, children }: { loaded: FoodData; loadedAt: number; refresh: () => Promise<void>; children: React.ReactNode }) {
  const toast = useToast();
  const { data, library, change, shop } = useFoodSave(loaded, loadedAt, refresh);
  const { index, products } = library;
  const [sheet, setSheet] = useState<Open | null>(null);
  const [openId, setOpenId] = useState(0);
  const show = (next: NewSheet) => {
    const id = nextId++;
    setSheet({ ...next, id });
    setOpenId(id);
  };
  const close = () => setOpenId(0);

  const value: Value = {
    data,
    index,
    products,
    change,
    shop,
    openAdd: (date, meal) => show({ name: "add", date, meal }),
    openEntry: (entry) => show({ name: "amount", draft: amountDraft(entry, index, randomUUID()) }),
    openItem: (row, days) => show({ name: "item", row, days }),
    sayLocked: () => toast("Dzień poprawisz tylko przez 7 dni"),
  };

  const partsOf = (current: Open): SheetParts => {
    const food = { data, index };
    switch (current.name) {
      case "add": {
        const { date, meal } = current;
        return addParts({ food, date, meal, onPick: (picked) => show({ name: "amount", draft: newAmount(picked, index.products.get(picked.productId ?? ""), date, meal, randomUUID()) }) });
      }
      case "amount":
        return amountParts({ food, draft: current.draft, close, change: (next) => setSheet((now) => (now?.id === current.id && now.name === "amount" ? { ...now, draft: { ...now.draft, ...next } } : now)) });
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
