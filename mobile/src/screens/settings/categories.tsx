import ArrowDown from "lucide-react-native/icons/arrow-down";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import Plus from "lucide-react-native/icons/plus";
import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import { CATEGORY_COLORS } from "@/features/categories/colors";
import type { PhoneSettings } from "@/features/phone/contract";
import { plPlural } from "@/features/sport/model";
import { PASTEL } from "@/features/today/today-stats";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { Press } from "~/components/press";
import { RoundButtons } from "~/components/round-buttons";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { useToast } from "~/components/toast";
import { colors, fonts } from "~/theme";

import { Page, useSettings } from "./provider";
import { Group, SettingRow } from "./rows";
import { Confirm, useSheet } from "./sheets";

type Category = PhoneSettings["categories"][number];
type CategoryDraft = { name: string; color: string; hidden: boolean };
const swatch = (color: string) => PASTEL[color] ?? "#c4c4cc";
const inOrder = (categories: Category[]) => [...categories].sort((a, b) => a.position - b.position);

export function CategoriesScreen() {
  const toast = useToast();
  const { data, send } = useSettings();
  const { show, close, sheet } = useSheet();
  const categories = inOrder(data.categories);

  const save = (category: Category | null, draft: CategoryDraft) => {
    close();
    if (!category) return void send(() => run("createCategory", { name: draft.name, color: draft.color }), () => toast(`Nowa kategoria: ${draft.name}`), { once: true, waits: true });
    const { id } = category;
    const onSaved = () => toast(`Zapisano: ${draft.name}`);
    const isChanged = draft.name !== category.name || draft.color !== category.color;
    const isHiding = draft.hidden !== category.hidden;
    if (isChanged) void send(() => run("updateCategory", { id, name: draft.name, color: draft.color }), isHiding ? undefined : onSaved, { waits: true });
    if (isHiding) void send(() => run("setCategoryHidden", { id, hidden: draft.hidden }), onSaved, { waits: true });
  };
  const move = (id: string, dir: -1 | 1) => send(() => run("moveCategory", { id, dir }), undefined, { waits: true });
  const askRemove = ({ id, name }: Category) =>
    show({
      title: `Usunąć kategorię „${name}”?`,
      subtitle: "Bloki zostaną bez kategorii.",
      body: (
        <Confirm
          label="Usuń"
          onConfirm={() => {
            close();
            void send(() => run("deleteCategory", { id }), () => toast("Kategoria usunięta"), { waits: true });
          }}
        />
      ),
    });
  const open = (category: Category | null) =>
    show({
      title: category?.is_system ? category.name : category ? "Kategoria" : "Nowa kategoria",
      subtitle: category?.is_system ? "Kategoria systemowa. Nazwa i kolor są stałe." : undefined,
      body: <CategoryForm category={category} onSave={(draft) => save(category, draft)} onMove={(dir) => category && void move(category.id, dir)} onRemove={() => category && askRemove(category)} />,
    });

  const countText = ({ count, is_system, hidden }: Category) =>
    hidden ? "ukryta" : `${count ? plPlural(count, "blok", "bloki", "bloków") : "jeszcze bez bloków"}${is_system ? ", systemowa" : ""}`;
  return (
    <>
      <Page title="Kategorie" back="calendar" lead="Ukryta kategoria zostaje przy starych blokach." right={<RoundButtons actions={[{ Icon: Plus, label: "Nowa kategoria", onPress: () => open(null) }]} />}>
        <Group inset={44}>
          {categories.map((category) => (
            <View key={category.id} style={category.hidden && styles.hidden}>
              <SettingRow title={category.name} detail={countText(category)} leading={<View style={[styles.dot, { backgroundColor: swatch(category.color) }]} />} onPress={() => open(category)} />
            </View>
          ))}
        </Group>
      </Page>
      {sheet}
    </>
  );
}

type FormProps = { category: Category | null; onSave: (draft: CategoryDraft) => void; onMove: (dir: -1 | 1) => void; onRemove: () => void };

function CategoryForm({ category, onSave, onMove, onRemove }: FormProps) {
  const { data } = useSettings();
  const others = data.categories.filter(({ id }) => id !== category?.id);
  const [draft, setDraft] = useState<CategoryDraft>(() => ({
    name: category?.name ?? "",
    color: category?.color ?? (CATEGORY_COLORS.find(({ hex }) => !others.some(({ color }) => color === hex)) ?? CATEGORY_COLORS[0]).hex,
    hidden: category?.hidden ?? false,
  }));
  const name = draft.name.trim();
  const isTaken = name !== category?.name && others.some((other) => other.name.toLowerCase() === name.toLowerCase());
  // The list itself moves under the sheet, so the place comes from the saved one
  const place = category ? inOrder(data.categories).findIndex(({ id }) => id === category.id) + 1 : 0;
  return (
    <>
      {!category?.is_system && (
        <>
          <Card style={styles.name}>
            <TextInput accessibilityLabel="Nazwa kategorii" placeholder="np. Rodzina" placeholderTextColor="#75757c" value={draft.name} onChangeText={(next) => setDraft({ ...draft, name: next })} maxLength={30} autoComplete="off" returnKeyType="done" style={styles.input} />
          </Card>
          <Card style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel="Kolor">
            {CATEGORY_COLORS.map(({ name: label, hex }) => (
              <Press key={hex} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: draft.color === hex }} onPress={() => setDraft({ ...draft, color: hex })} containerStyle={styles.grow} style={styles.swatchPlace}>
                <View style={[styles.swatch, { backgroundColor: swatch(hex) }, draft.color === hex && styles.swatchOn]} />
              </Press>
            ))}
          </Card>
        </>
      )}
      {category && (
        <CardList>
          <Toggle inCard label="Ukryj" detail="nie pokaże się przy nowym bloku" isOn={draft.hidden} onChange={(hidden) => setDraft({ ...draft, hidden })} />
          <SettingRow
            title="Miejsce na liście"
            detail={`${place} z ${data.categories.length}`}
            trailing={
              <View style={styles.arrows}>
                <Press accessibilityLabel="Przesuń w górę" disabled={place <= 1} onPress={() => onMove(-1)} style={styles.arrow}>
                  <ArrowUp size={19} color={colors.text} strokeWidth={2.25} />
                </Press>
                <Press accessibilityLabel="Przesuń w dół" disabled={place >= data.categories.length} onPress={() => onMove(1)} style={styles.arrow}>
                  <ArrowDown size={19} color={colors.text} strokeWidth={2.25} />
                </Press>
              </View>
            }
          />
        </CardList>
      )}
      {category && !category.is_system && (
        <Press onPress={onRemove} style={styles.remove}>
          <Txt variant="bodyStrong" color={colors.danger}>
            Usuń kategorię
          </Txt>
        </Press>
      )}
      <Button label={!name ? "Wpisz nazwę" : isTaken ? "Taka kategoria już jest" : category ? "Zapisz zmiany" : "Dodaj kategorię"} disabled={!name || isTaken} onPress={() => onSave({ ...draft, name })} />
    </>
  );
}

const styles = StyleSheet.create({
  hidden: { opacity: 0.4 },
  dot: { width: 16, height: 16, borderRadius: 8 },
  name: { paddingHorizontal: 18 },
  input: { minHeight: 56, padding: 0, fontFamily: fonts.semibold, fontSize: 18, color: colors.text, outlineWidth: 0 },
  swatches: { flexDirection: "row", paddingHorizontal: 12, paddingVertical: 10 },
  grow: { flex: 1, minWidth: 0 },
  swatchPlace: { height: 44, alignItems: "center", justifyContent: "center" },
  swatch: { width: 32, height: 32, borderRadius: 16 },
  swatchOn: { boxShadow: "0 0 0 2.5px #ffffff, 0 0 0 5px #18181b" },
  remove: { height: 50, borderRadius: 25, backgroundColor: colors.quiet, alignItems: "center", justifyContent: "center" },
  arrows: { flexDirection: "row", gap: 6 },
  arrow: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.quiet, alignItems: "center", justifyContent: "center" },
});
