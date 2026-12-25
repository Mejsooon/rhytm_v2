import { useState } from "react";
import { Keyboard, StyleSheet, View } from "react-native";

import { plPlural } from "@/features/sport/model";

import { Button } from "~/components/button";
import { Card, CardList, Dot } from "~/components/card";
import { Chip, ChipLine, RadioMark } from "~/components/choices";
import { Field } from "~/components/field";
import { Expandable } from "~/components/form-rows";
import { Press } from "~/components/press";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { MonthPicker } from "~/screens/calendar/month-picker";
import { BigField } from "~/screens/sport/look";
import { capital } from "~/screens/today/words";
import { colors } from "~/theme";

import { countText, dayName } from "./model";
import { useMoney } from "./provider";
import { ACCOUNT_KINDS, type AccountDraft, type CategoryDraft, moveTargets, otherId, readAccount, readCategory } from "./setup-model";

type Props<Draft> = { draft: Draft; change: (next: Partial<Draft>) => void; close: () => void };

// `onSaved`: gets the id; without it the sheet closes
type CategoryProps = Props<CategoryDraft> & { count: number; onSaved?: (id: string) => void; onRemoved: () => void };
export const categoryParts = (props: CategoryProps): SheetParts => {
  const { draft, count } = props;
  if (draft.edit && draft.to !== null) return { title: `Usunąć „${draft.edit.name}”?`, subtitle: `Ma ${countText(count)}. Dokąd je przenieść?`, body: <Move {...props} /> };
  return { title: draft.edit ? "Zmień kategorię" : "Nowa kategoria", body: <CategoryForm {...props} /> };
};

function CategoryForm({ draft, change, close, onSaved, onRemoved }: CategoryProps) {
  const { data, month, actions } = useMoney();
  const { edit, name, color, limit } = draft;
  const read = readCategory(draft, data, month);
  const remove = () => {
    if (!edit) return;
    if (read.count > 0) return change({ to: otherId(data) });
    void actions.removeCategory(edit, otherId(data), onRemoved);
  };
  return (
    <>
      {/* The server keeps the names of the built-in ones */}
      <Field isTitle label="Nazwa kategorii" placeholder="Nazwa, np. Zwierzęta" value={name} editable={!edit?.system} onChange={(next) => change({ name: next })} maxLength={40} returnKeyType="done" />
      <Card accessibilityRole="radiogroup" accessibilityLabel="Kolor" style={styles.colors}>
        {read.colors.map(({ value, label, isUsed }) => {
          const isOn = value === color;
          return (
            <Press key={value} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: isOn }} onPress={() => change({ color: value })} containerStyle={styles.cell} style={styles.swatch}>
              <View style={[styles.ring, isOn && styles.ringOn]}>
                <View style={[styles.color, { backgroundColor: value }, isUsed && !isOn && styles.used]} />
              </View>
            </Press>
          );
        })}
      </Card>
      {read.hasLimit && <BigField label={`Limit miesięczny, ${data.currency}`} placeholder={read.placeholder} value={limit} isWrong={read.isWrong} onChange={(next) => change({ limit: next })} inputMode="decimal" maxLength={12} />}
      {read.error && (
        <Txt variant="secondary" color={colors.danger} accessibilityRole="alert" style={styles.text}>
          {read.error}
        </Txt>
      )}
      <Txt variant="secondary" color={colors.secondary} style={styles.text}>
        {read.hint}
      </Txt>
      <View style={styles.buttons}>
        <Button label={edit ? "Zapisz zmiany" : "Dodaj kategorię"} disabled={!read.canSave} onPress={() => void actions.saveCategory(read, (id) => (onSaved ? onSaved(id) : close()))} />
        {edit && !edit.system && <Button kind="quiet" isDanger label="Usuń kategorię" onPress={remove} />}
      </View>
    </>
  );
}

function Move({ draft: { edit, to }, count, change, onRemoved }: CategoryProps) {
  const { data, actions } = useMoney();
  if (!edit || to === null) return null;
  return (
    <>
      <View accessibilityRole="radiogroup" accessibilityLabel="Dokąd przenieść">
        <CardList>
          {moveTargets(data, edit.id).map(({ id, name, color }) => (
            <Press key={id} accessibilityRole="radio" accessibilityState={{ checked: id === to }} onPress={() => change({ to: id })} style={styles.target}>
              <Dot color={color} />
              <Txt style={styles.grow}>{name}</Txt>
              <RadioMark isOn={id === to} />
            </Press>
          ))}
        </CardList>
      </View>
      <View style={styles.buttons}>
        <Button isDanger label="Przenieś i usuń" onPress={() => void actions.removeCategory(edit, to, onRemoved, plPlural(count, "transakcja", "transakcje", "transakcji"))} />
        <Button kind="quiet" label="Zostaw kategorię" onPress={() => change({ to: null })} />
      </View>
    </>
  );
}

export const accountParts = (props: Props<AccountDraft>): SheetParts =>
  props.draft.edit ? { title: "Konto", body: <AccountForm {...props} /> } : { title: "Nowe konto", subtitle: "Prowadzisz je ręcznie, bez łączenia z bankiem.", body: <AccountForm {...props} /> };

function AccountForm({ draft, change, close }: Props<AccountDraft>) {
  const { data, actions } = useMoney();
  const { edit, isDefault } = draft;
  const read = readAccount(draft, data);
  const [isPicking, setPicking] = useState(false);
  const togglePicking = () => {
    Keyboard.dismiss();
    setPicking(!isPicking);
  };
  return (
    <>
      <Field isTitle label="Nazwa konta" placeholder="Nazwa, np. Gotówka" value={draft.name} onChange={(name) => change({ name })} maxLength={60} returnKeyType="done" />
      <ChipLine label="Typ konta">
        {ACCOUNT_KINDS.map(({ value, label }) => (
          <Chip key={value} role="radio" isWhite label={label} isOn={value === draft.kind} onPress={() => change({ kind: value })} />
        ))}
      </ChipLine>
      {/* The decimal keyboard of the iPhone has no minus, and a card can be below zero */}
      <BigField label={read.label} placeholder="0" value={draft.balance} isWrong={read.isWrong} onChange={(balance) => change({ balance })} keyboardType="numbers-and-punctuation" maxLength={14} />
      {read.hasDay && (
        <CardList>
          <Expandable label="Stan na dzień" value={capital(dayName(draft.day, data.today))} isOpen={isPicking} onToggle={togglePicking}>
            <MonthPicker value={draft.day} today={data.today} weekStart={data.weekStart} to={data.today} onChange={(day) => change({ day })} />
          </Expandable>
        </CardList>
      )}
      <Txt variant="secondary" color={read.isBad ? colors.danger : colors.secondary} accessibilityLiveRegion="polite" style={[styles.text, styles.hint]}>
        {read.hint}
      </Txt>
      <Field label="Bank albo podpis" placeholder="Bank albo podpis, jeśli chcesz" value={draft.bank} onChange={(bank) => change({ bank })} maxLength={60} returnKeyType="done" />
      <Card>
        <Toggle inCard label="Konto domyślne" detail={read.isOwnDefault ? "żeby zmienić, wybierz inne konto" : "wybrane od razu przy nowym wpisie"} isOn={isDefault} onChange={(isOn) => !read.isOwnDefault && change({ isDefault: isOn })} />
      </Card>
      <View style={styles.buttons}>
        <Button label={edit ? "Zapisz zmiany" : "Dodaj konto"} disabled={!read.canSave} onPress={() => void actions.saveAccount(read, close)} />
        {edit && read.canRemove && <Button kind="quiet" isDanger label={edit.hasTx ? "Archiwizuj konto" : "Usuń konto"} onPress={() => void actions.removeAccount(edit, close)} />}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  text: { paddingHorizontal: 4 },
  hint: { marginTop: -6 },
  buttons: { gap: 10 },
  colors: { flexDirection: "row", flexWrap: "wrap", rowGap: 4, paddingVertical: 10, paddingHorizontal: 8 },
  cell: { width: `${100 / 6}%`, alignItems: "center" },
  swatch: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  ring: { width: 44, height: 44, borderRadius: 22, borderWidth: 2.5, borderColor: "transparent", alignItems: "center", justifyContent: "center" },
  ringOn: { borderColor: colors.text },
  color: { width: 34, height: 34, borderRadius: 17 },
  used: { opacity: 0.32 },
  target: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
});
