import { StyleSheet, View } from "react-native";

import type { Category } from "@/features/passwords/model";

import { Button } from "~/components/button";
import { CardList, Row } from "~/components/card";
import { RadioMark } from "~/components/choices";
import { Field } from "~/components/field";
import type { SheetParts } from "~/components/sheet";

import { categoryProblem, passwordsText } from "./model";
import { usePasswords } from "./provider";

export type CategoryDraft = { category: Category | null; name: string };

type CategoryProps = { draft: CategoryDraft; change: (next: Partial<CategoryDraft>) => void; close: () => void; onMove: () => void };
export const categoryParts = (props: CategoryProps): SheetParts => ({ title: props.draft.category ? "Kategoria" : "Nowa kategoria", subtitle: "Nazwa nie jest szyfrowana. Nie wpisuj tu niczego poufnego.", body: <CategoryForm {...props} /> });
function CategoryForm({ draft: { category, name }, change, close, onMove }: CategoryProps) {
  const { data, actions } = usePasswords();
  const problem = categoryProblem(name, data.categories, category?.id ?? null);
  const save = () => {
    const next = name.trim();
    if (!category) return void actions.addCategory(next, close);
    if (next === category.name) return close();
    void actions.renameCategory(category, next, close);
  };
  const remove = () => {
    if (!category) return;
    if (data.entries.some(({ categoryId }) => categoryId === category.id)) return onMove();
    void actions.removeCategory(category, null, 0, close);
  };
  return (
    <>
      <Field isTitle label="Nazwa kategorii" placeholder="np. Bankowość" maxLength={30} value={name} onChange={(next) => change({ name: next })} returnKeyType="done" />
      {category && data.categories.length > 1 && <Button kind="quiet" isDanger label="Usuń kategorię" onPress={remove} />}
      <Button label={problem || (category ? "Zapisz nazwę" : "Dodaj kategorię")} disabled={problem !== ""} onPress={save} />
    </>
  );
}

export type MoveDraft = { category: Category; to: string };
export const moveDraft = (category: Category, categories: Category[]): MoveDraft => {
  const others = categories.filter(({ id }) => id !== category.id);
  return { category, to: (others.find(({ name }) => name === "Prywatne") ?? others[0]).id };
};
type MoveProps = { draft: MoveDraft; count: number; change: (next: Partial<MoveDraft>) => void; close: () => void };
export const moveParts = (props: MoveProps): SheetParts => ({ title: `Usunąć „${props.draft.category.name}”?`, subtitle: `Ma ${passwordsText(props.count)}. Wybierz, dokąd je przenieść.`, body: <MoveForm {...props} /> });
function MoveForm({ draft: { category, to }, count, change, close }: MoveProps) {
  const { data, actions } = usePasswords();
  const others = data.categories.filter(({ id }) => id !== category.id);
  const target = others.find(({ id }) => id === to);
  return (
    <>
      <View accessibilityRole="radiogroup" accessibilityLabel="Dokąd przenieść">
        <CardList>
          {others.map(({ id, name }) => (
            <Row key={id} accessibilityRole="radio" accessibilityState={{ checked: id === to }} title={name} detail={passwordsText(data.entries.filter(({ categoryId }) => categoryId === id).length)} trailing={<RadioMark isOn={id === to} />} onPress={() => change({ to: id })} />
          ))}
        </CardList>
      </View>
      <View style={styles.foot}>
        <Button label="Przenieś i usuń kategorię" disabled={!target} onPress={() => target && void actions.removeCategory(category, target, count, close)} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({ foot: { paddingTop: 8 } });
