import Plus from "lucide-react-native/icons/plus";
import X from "lucide-react-native/icons/x";
import { useMemo, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import { portions } from "@/features/food/format";
import { type Measure, measureText } from "@/features/food/measures";
import { MEALS, type Product } from "@/features/food/model";
import { AISLES } from "@/features/food/shopping";

import { Button } from "~/components/button";
import { CardList } from "~/components/card";
import { Chip, ChipLine, Segments } from "~/components/choices";
import { Field } from "~/components/field";
import { Press } from "~/components/press";
import { SearchField } from "~/components/search-field";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { DeleteButton, Form, Quiet, TextArea } from "~/screens/learn/look";
import { Label } from "~/screens/projects/look";
import { StepRow } from "~/screens/settings/rows";
import { BigField } from "~/screens/sport/look";
import { colors, fonts } from "~/theme";

import { ChoiceRow, ValueCard } from "./look";
import { useFood } from "./provider";
import { deleteNote, draftMacro, type DraftItem, FIELDS, ingredientRows, isUnchanged, isWrongNumber, type ItemView, itemViews, labelWarning, MAX_SERVINGS, minutesOf, otherUnit, type ProductDraft, productProblem, type RecipeDraft, recipeProblem, usageOf, waitingFor, withName } from "./recipe-model";

// ---------- a recipe ----------

type RecipeProps = { draft: RecipeDraft; change: (next: Partial<RecipeDraft>) => void; onIngredient: () => void; onSave: () => void; onDelete: () => void };
export const recipeParts = (props: RecipeProps): SheetParts => ({ title: props.draft.id ? "Zmień przepis" : "Nowy przepis", subtitle: "Kcal i makro policzą się ze składników.", isTall: "fit", body: <RecipeForm {...props} /> });

function RecipeForm({ draft, change, onIngredient, onSave, onDelete }: RecipeProps) {
  const { data, index } = useFood();
  const food = { data, index };
  const { id, name, meal, items, servings, time, steps } = draft;
  const views = itemViews(draft, food);
  const changeItem = (productId: string, next: Partial<DraftItem>) => change({ items: items.map((item) => (item.productId === productId ? { ...item, ...next } : item)) });
  const note = id ? deleteNote(waitingFor(data, id)) : "";
  return (
    <Form problem={recipeProblem(draft, food)} label={id ? "Zapisz zmiany" : "Zapisz przepis"} onSave={onSave}>
      <Field isTitle label="Nazwa przepisu" placeholder="Jak się nazywa?" value={name} onChange={(next) => change({ name: next })} maxLength={120} returnKeyType="done" />
      <Segments label="Posiłek" value={meal} onChange={(next) => change({ meal: next })} options={MEALS.map(({ key, label }) => ({ value: key, label }))} />
      <Label>Składniki</Label>
      <CardList>
        {[
          ...views.map((view) => <ItemRow key={view.productId} view={view} onChange={(next) => changeItem(view.productId, next)} onRemove={() => change({ items: items.filter(({ productId }) => productId !== view.productId) })} />),
          <Press key="new" onPress={onIngredient} style={styles.add}>
            <Plus size={18} color={colors.link} />
            <Txt color={colors.link} style={styles.link}>
              Dodaj składnik
            </Txt>
          </Press>,
        ]}
      </CardList>
      {views.length > 0 && (
        <>
          <ValueCard value={draftMacro(draft, food)} />
          <Quiet style={styles.under}>w jednej porcji</Quiet>
        </>
      )}
      <CardList>
        <StepRow title="Wystarczy na" value={portions(servings)} canLess={servings > 1} canMore={servings < MAX_SERVINGS} onLess={() => change({ servings: servings - 1 })} onMore={() => change({ servings: servings + 1 })} />
      </CardList>
      <BigField label="Czas w minutach" placeholder="0" keyboardType="number-pad" value={time} isWrong={time.trim() !== "" && minutesOf(time) === null} onChange={(next) => change({ time: next })} />
      <TextArea label="Przygotowanie" placeholder="Przygotowanie, każdy krok w nowej linii" rows={4} value={steps} onChange={(next) => change({ steps: next })} />
      {id && <DeleteButton label="Usuń przepis" onPress={onDelete} />}
      {note !== "" && <Quiet style={styles.under}>{note}</Quiet>}
    </Form>
  );
}

function ItemRow({ view, onChange, onRemove }: { view: ItemView; onChange: (next: Partial<DraftItem>) => void; onRemove: () => void }) {
  const { product, detail, text, unit, isWrong } = view;
  const { name } = product;
  return (
    <View style={styles.item}>
      <View style={styles.grow}>
        <Txt>{name}</Txt>
        <Txt variant="secondary" color={colors.secondary}>
          {detail}
        </Txt>
      </View>
      <TextInput accessibilityLabel={`Ilość: ${name}`} keyboardType="decimal-pad" selectTextOnFocus autoComplete="off" value={text} onChangeText={(next) => onChange({ text: next })} style={[styles.amount, isWrong && styles.wrong]} />
      {product.measure ? (
        <Press accessibilityLabel={`Zmień jednostkę: ${name}`} accessibilityValue={{ text: unit }} onPress={() => onChange(otherUnit(view, product))} style={styles.unit}>
          <Txt color={colors.link} numberOfLines={1} style={styles.unitText}>
            {unit}
          </Txt>
        </Press>
      ) : (
        <Txt color={colors.secondary} style={styles.onlyUnit}>
          {unit}
        </Txt>
      )}
      <Press accessibilityLabel={`Usuń: ${name}`} onPress={onRemove} style={styles.remove}>
        <X size={18} color={colors.secondary} />
      </Press>
    </View>
  );
}

// ---------- what goes into it ----------

type IngredientProps = { recipe: RecipeDraft; onPick: (product: Product) => void; onNew: (name: string) => void };
export const ingredientParts = (props: IngredientProps): SheetParts => ({ title: "Dodaj składnik", subtitle: "Z Twojej bazy produktów.", body: <Ingredients {...props} /> });

function Ingredients({ recipe, onPick, onNew }: IngredientProps) {
  const { products, index } = useFood();
  const [query, setQuery] = useState("");
  const { rows, note } = useMemo(() => ingredientRows(products, recipe, query), [products, recipe, query]);
  const name = query.trim();
  return (
    <>
      <SearchField label="Szukaj produktu" placeholder="Szukaj produktu" value={query} onChange={setQuery} />
      {rows.length > 0 && (
        <CardList>
          {rows.map((row) => (
            <ChoiceRow key={row.id} choice={row} onPress={() => onPick(index.products.get(row.id)!)} />
          ))}
        </CardList>
      )}
      {note !== "" && <Quiet>{note}</Quiet>}
      {name !== "" && <Button kind="quiet" label={rows.length > 0 ? `Nowy produkt „${name}”` : `Dodaj „${name}” do bazy`} onPress={() => onNew(name)} />}
    </>
  );
}

// ---------- a product ----------

// The most common ones first: here they stand in one line
const MEASURES: (Measure | null)[] = [null, "szt.", "opakowanie", "puszka", "kromka", "plaster", "łyżka", "łyżeczka", "szklanka", "ząbek", "szczypta"];

type ProductProps = { draft: ProductDraft; isForRecipe: boolean; change: (next: Partial<ProductDraft>) => void; onSave: () => void; onAdd: () => void; onDelete: () => void };
export const productParts = (props: ProductProps): SheetParts => ({ title: props.draft.id ? "Produkt" : "Nowy produkt", subtitle: `Wartości z etykiety, na 100 ${props.draft.unit}.`, isTall: "fit", body: <ProductForm {...props} /> });

function ProductForm({ draft, isForRecipe, change, onSave, onAdd, onDelete }: ProductProps) {
  const { data, index, products } = useFood();
  const { id, name, unit, measure, weight, aisle } = draft;
  const warning = labelWarning(draft);
  const product = index.products.get(id ?? "");
  const { note, blocked, canDelete } = usageOf(product, data);
  const field = ({ key, label }: (typeof FIELDS)[number]) => <BigField key={key} label={label} placeholder="0" keyboardType="decimal-pad" value={draft[key]} isWrong={isWrongNumber(draft[key])} onChange={(next) => change({ [key]: next })} />;
  return (
    <Form problem={productProblem(draft, products, data)} label={id ? "Zapisz zmiany" : isForRecipe ? "Dodaj do składników" : "Dodaj produkt"} onSave={onSave}>
      <Field isTitle label="Nazwa produktu" placeholder="Nazwa z etykiety" value={name} onChange={(next) => change(withName(draft, next))} maxLength={80} returnKeyType="done" />
      <Segments
        label="Wartości"
        value={unit}
        onChange={(next) => change({ unit: next })}
        options={[
          { value: "g", label: "Na 100 g" },
          { value: "ml", label: "Na 100 ml" },
        ]}
      />
      <View style={styles.pair}>{FIELDS.slice(0, 2).map(field)}</View>
      <View style={styles.pair}>{FIELDS.slice(2).map(field)}</View>
      {warning !== "" && (
        <View accessibilityLiveRegion="polite" style={styles.warning}>
          <Txt variant="secondary" color="#8a3f16">
            {warning}
          </Txt>
        </View>
      )}
      {note !== "" && <Quiet style={styles.under}>{note}</Quiet>}
      <Label>Miara</Label>
      <ChipLine label="Miara" first={measure ? MEASURES.indexOf(measure) : 0}>
        {MEASURES.map((one) => (
          <Chip key={one ?? "none"} role="radio" isWhite label={one ?? "Bez miary"} isOn={one === measure} onPress={() => change({ measure: one })} />
        ))}
      </ChipLine>
      {measure && <BigField label={`${measureText(1, measure)} to ile ${unit === "g" ? "gramów" : "mililitrów"}?`} placeholder="0" keyboardType="decimal-pad" value={weight} isWrong={isWrongNumber(weight)} onChange={(next) => change({ weight: next })} />}
      <Label>Dział na liście zakupów</Label>
      <ChipLine label="Dział" first={AISLES.findIndex(({ key }) => key === aisle)}>
        {AISLES.map(({ key, label }) => (
          <Chip key={key} role="radio" isWhite label={label} isOn={key === aisle} onPress={() => change({ aisle: key, hasAisle: true })} />
        ))}
      </ChipLine>
      {isUnchanged(draft, product) && <Button kind="quiet" label="Dodaj do posiłków" onPress={onAdd} />}
      {canDelete && <DeleteButton label="Usuń produkt" onPress={onDelete} />}
      {blocked !== "" && <Quiet>{blocked}</Quiet>}
    </Form>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  link: { fontFamily: fonts.medium },
  add: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16 },
  under: { marginTop: -4 },
  item: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 16, paddingRight: 8, paddingVertical: 8 },
  amount: { width: 74, height: 44, borderRadius: 12, backgroundColor: "#efefee", paddingHorizontal: 10, paddingVertical: 0, textAlign: "right", fontFamily: fonts.semibold, fontSize: 17, color: colors.text, fontVariant: ["tabular-nums"], outlineWidth: 0 },
  wrong: { boxShadow: "inset 0 0 0 1.5px #b42318" },
  unit: { height: 44, minWidth: 44, maxWidth: 86, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
  unitText: { fontFamily: fonts.medium, fontSize: 15 },
  onlyUnit: { width: 44, fontSize: 15, textAlign: "center" },
  remove: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  pair: { flexDirection: "row", gap: 10 },
  warning: { paddingHorizontal: 4, marginTop: -4 },
});
