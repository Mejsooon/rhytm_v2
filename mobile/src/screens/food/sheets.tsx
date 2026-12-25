import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import { type Meal, mealOf, MEALS } from "@/features/food/model";
import type { ShoppingRow } from "@/features/food/shopping";

import { CardList } from "~/components/card";
import { Chip, ChipLine, Segments } from "~/components/choices";
import { Press } from "~/components/press";
import { SearchField } from "~/components/search-field";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { DeleteButton, Form, Quiet } from "~/screens/learn/look";
import { dayName } from "~/screens/money/model";
import { Label } from "~/screens/projects/look";
import { StepRow } from "~/screens/settings/rows";
import { BigField } from "~/screens/sport/look";
import { capital } from "~/screens/today/words";
import { colors } from "~/theme";

import { type AmountDraft, amountLabel, dayChoices, inUnit, isMoved, opsOf, previewOf, problemOf, quickAmounts, savedText, saveLabel, stepServings, subtitleOf } from "./form-model";
import { ValueCard } from "./look";
import { buy, type Choice, dayView, type Food, isGone, kcal, productChoices, recipeChoices, sourcesOf } from "./model";
import { useFood } from "./provider";

// ---------- what to add ----------

type Picked = { recipeId: string | null; productId: string | null };
export function addParts({ food, date, meal, onPick }: { food: Food; date: IsoDate; meal: Meal; onPick: (picked: Picked) => void }): SheetParts {
  const { today } = food.data;
  const day = dayName(date, today);
  return {
    title: `Dodaj na ${mealOf(meal).acc}`,
    subtitle: date < today ? day : `${day}, wolne ${kcal(Math.max(0, dayView(food, date).left))}`,
    body: <Picker food={food} onPick={onPick} />,
  };
}

function Picker({ food, onPick }: { food: Food; onPick: (picked: Picked) => void }) {
  const { products } = useFood();
  const hasRecipes = food.data.recipes.length > 0;
  const [tab, setTab] = useState<"recipes" | "products">(hasRecipes ? "recipes" : "products");
  const [query, setQuery] = useState("");
  const isRecipes = tab === "recipes";
  const found = useMemo(() => (isRecipes ? { rows: recipeChoices(food, query), note: "" } : productChoices(products, query)), [isRecipes, food, products, query]);
  const empty = !isRecipes ? "Nie ma takiego produktu." : hasRecipes ? "Żaden przepis nie pasuje." : "Nie masz jeszcze przepisów. Dodaj sam produkt albo pierwszy przepis.";
  return (
    <>
      <Segments
        label="Co dodać"
        value={tab}
        onChange={setTab}
        options={[
          { value: "recipes", label: "Przepisy" },
          { value: "products", label: "Produkty" },
        ]}
      />
      <SearchField label="Szukaj" placeholder="Szukaj" value={query} onChange={setQuery} />
      {found.rows.length > 0 ? (
        <CardList>
          {found.rows.map((choice) => (
            <ChoiceRow key={choice.id} choice={choice} onPress={() => onPick({ recipeId: isRecipes ? choice.id : null, productId: isRecipes ? null : choice.id })} />
          ))}
        </CardList>
      ) : (
        <Txt style={styles.empty}>{empty}</Txt>
      )}
      {found.note !== "" && <Quiet>{found.note}</Quiet>}
    </>
  );
}
const ChoiceRow = ({ choice: { name, detail, value }, onPress }: { choice: Choice; onPress: () => void }) => (
  <Press accessibilityLabel={`${name}, ${value}, ${detail}`} onPress={onPress} style={styles.choice}>
    <View style={styles.grow}>
      <Txt>{name}</Txt>
      <Txt variant="secondary" color={colors.secondary}>
        {detail}
      </Txt>
    </View>
    <Txt variant="bodyStrong" style={styles.number}>
      {value}
    </Txt>
  </Press>
);

// ---------- how much, when and whether it was eaten ----------

type AmountProps = { food: Food; draft: AmountDraft; change: (next: Partial<AmountDraft>) => void; close: () => void };
export function amountParts(props: AmountProps): SheetParts {
  const { food, draft } = props;
  return { title: nameOf(props), subtitle: subtitleOf(draft, food.index), isTall: "fit", body: isGone(draft) ? <Gone {...props} /> : <AmountForm {...props} /> };
}
const nameOf = ({ food: { index }, draft: { recipeId, productId, entry } }: AmountProps) => (recipeId ? index.recipes.get(recipeId) : index.products.get(productId ?? ""))?.name ?? entry?.snap?.name ?? "Usunięta pozycja";

function RemoveEntry(props: AmountProps) {
  const { change } = useFood();
  const { entry } = props.draft;
  return entry && <DeleteButton label="Usuń z planu" onPress={() => change([{ op: "remove", id: entry.id }], `Usunięto z planu: ${nameOf(props)}`) && props.close()} />;
}
const Gone = (props: AmountProps) => (
  <View style={styles.gone}>
    <Quiet>Tego przepisu ani produktu już nie ma. Zjedzona porcja zostaje w bilansie.</Quiet>
    <RemoveEntry {...props} />
  </View>
);

function AmountForm(props: AmountProps) {
  const { food, draft, change: set, close } = props;
  const { data, index } = food;
  const { today } = data;
  const { change } = useFood();
  const product = index.products.get(draft.productId ?? "");
  const problem = problemOf(draft, product);
  const { value, text, isOver } = previewOf(draft, data, index);
  const { entry, date, meal, status, inMeasure } = draft;
  const days = dayChoices(draft, data);
  const isPast = draft.from < today;
  const save = () => {
    const ops = opsOf(draft, index, today);
    if (!ops) return;
    if (ops.length === 0 || change(ops, savedText(draft, nameOf(props), today))) close();
  };
  return (
    <Form problem={problem} label={saveLabel(draft)} onSave={save}>
      {isPast && entry && (
        <Segments
          label="Co z tym posiłkiem"
          value={status}
          onChange={(next) => set({ status: next })}
          options={[
            { value: "eaten", label: "Zjedzone" },
            { value: "skipped", label: "Pominięte" },
          ]}
        />
      )}
      {product ? (
        <>
          <BigField label={amountLabel(product, inMeasure)} placeholder="0" keyboardType="decimal-pad" selectTextOnFocus value={draft.text} isWrong={problem !== ""} onChange={(next) => set({ text: next })} />
          {product.measure && (
            <Segments
              label="Jednostka"
              value={inMeasure ? "measure" : "unit"}
              onChange={(next) => set(inUnit(draft, product, next === "measure"))}
              options={[
                { value: "measure", label: product.measure },
                { value: "unit", label: product.unit },
              ]}
            />
          )}
          <ChipLine label="Szybki wybór">
            {quickAmounts(product, inMeasure).map(({ text: amount, label }) => (
              <Chip key={amount} role="radio" isWhite label={label} isOn={draft.text === amount} onPress={() => set({ text: amount })} />
            ))}
          </ChipLine>
        </>
      ) : (
        <CardList>
          <StepRow title="Porcje" value={draft.text} canLess={draft.text !== "0,5"} canMore={draft.text !== "10"} onLess={() => set({ text: stepServings(draft.text, -1) })} onMore={() => set({ text: stepServings(draft.text, 1) })} />
        </CardList>
      )}
      <ValueCard value={value} />
      <View style={styles.left} accessibilityLiveRegion="polite">
        <Txt variant="secondary" color={isOver ? colors.now : colors.secondary}>
          {text}
        </Txt>
      </View>
      <Segments label="Posiłek" value={meal} onChange={(next) => set({ meal: next })} options={MEALS.map(({ key, label }) => ({ value: key, label }))} />
      {days.length > 1 && (
        <ChipLine label="Dzień" first={days.indexOf(date)}>
          {days.map((day) => (
            <Chip key={day} role="radio" isWhite label={capital(dayName(day, today))} isOn={day === date} onPress={() => set({ date: day })} />
          ))}
        </ChipLine>
      )}
      {date === today && (
        <CardList>
          <Toggle inCard label="Zjedzone" detail="odejmie się od dzisiejszych kcal" isOn={status === "eaten"} onChange={(isOn) => set({ status: isOn ? "eaten" : "plan" })} />
        </CardList>
      )}
      {isMoved(draft) && !isPast && (
        <CardList>
          <Toggle inCard label="Zostaw też w starym miejscu" detail="posiłek będzie w obu miejscach" isOn={draft.isCopy} onChange={(isOn) => set({ isCopy: isOn })} />
        </CardList>
      )}
      <RemoveEntry {...props} />
    </Form>
  );
}

// ---------- an item of the shopping list ----------

export const itemParts = ({ row, close }: { row: ShoppingRow; close: () => void }): SheetParts => ({ title: row.product.name, subtitle: buy(row.product, row.need), body: <Item row={row} close={close} /> });
function Item({ row, close }: { row: ShoppingRow; close: () => void }) {
  const { shop } = useFood();
  const { product, atHome } = row;
  const toggle = (isOn: boolean) => {
    shop(product.id, { atHome: isOn }, `${product.name} ${isOn ? "jest w domu" : "wraca na listę"}`);
    close();
  };
  return (
    <>
      <CardList>
        <Toggle inCard label="Mam w domu" detail="nie pokazuj na liście zakupów" isOn={atHome} onChange={toggle} />
      </CardList>
      <Label>Potrzebne do</Label>
      <CardList>
        {sourcesOf(row).map(({ name, times }) => (
          <View key={name} style={styles.source}>
            <Txt style={styles.grow}>{name}</Txt>
            <Txt variant="secondary" color={colors.secondary}>
              {times}
            </Txt>
          </View>
        ))}
      </CardList>
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  number: { fontVariant: ["tabular-nums"] },
  empty: { paddingHorizontal: 4 },
  choice: { minHeight: 62, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  left: { paddingHorizontal: 4, marginTop: -4 },
  gone: { paddingHorizontal: 16, paddingBottom: 20, gap: 14 },
  source: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
});
