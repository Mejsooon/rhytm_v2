import Copy from "lucide-react-native/icons/copy";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useState } from "react";
import { Keyboard, ScrollView, StyleSheet, View } from "react-native";
import Animated, { steps, useReducedMotion } from "react-native-reanimated";

import { formatMoney, type MoneyData, type Tx } from "@/features/money/model";

import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { Chip, ChipLine, Chips, Segments } from "~/components/choices";
import { Field } from "~/components/field";
import { Expandable } from "~/components/form-rows";
import { Keypad } from "~/components/keypad";
import { Press } from "~/components/press";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { MonthPicker } from "~/screens/calendar/month-picker";
import { capital } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { accountsFor, draftOf, type EntryKind, isLocked, readDraft, tripsFor, type TxDraft, typeAmount } from "./form-model";
import { dayName, isTravel, signed } from "./model";
import { useMoney } from "./provider";

type FormProps = { draft: TxDraft; change: (next: Partial<TxDraft>) => void; close: () => void };

const NEW: Record<EntryKind, string> = { expense: "Nowy wydatek", income: "Nowy przychód", transfer: "Nowy przelew" };
const SAVE: Record<EntryKind, string> = { expense: "Zapisz wydatek", income: "Zapisz przychód", transfer: "Zapisz przelew" };

export const txParts = (id: number, props: FormProps): SheetParts => {
  const { edit, kind } = props.draft;
  return { title: !edit ? NEW[kind] : kind === "transfer" ? "Zmień przelew" : "Zmień transakcję", isTall: "fit", body: <TxForm key={id} {...props} /> };
};

type Open = "account" | "target" | "day" | null;

function TxForm({ draft, change, close }: FormProps) {
  const { data, actions, notYet } = useMoney();
  const { edit, kind, amount, categoryId, accountId, tripId, day } = draft;
  const [hasPad, setPad] = useState(edit === null);
  const [open, setOpen] = useState<Open>(null);
  const read = readDraft(draft, data);
  const { cents, toId, sides, effect, hints } = read;
  const accounts = accountsFor(draft, data);
  const nameOf = (id: string | null) => data.accounts.find((account) => account.id === id)?.name ?? "wybierz";
  const locked = isLocked(draft);
  // It copies the saved entry, so not the changes made here
  const isChanged = edit !== null && JSON.stringify(draft) !== JSON.stringify(draftOf(edit, data));
  const isTransfer = kind === "transfer";
  const sign = isTransfer ? "" : kind === "income" || (edit?.kind === "expense" && edit.amount < 0) ? "+" : "−";

  const toggle = (row: Open) => () => {
    Keyboard.dismiss();
    setPad(false);
    setOpen(open === row ? null : row);
  };
  const openPad = () => {
    Keyboard.dismiss();
    setOpen(null);
    setPad(true);
  };
  const openKeyboard = () => {
    setOpen(null);
    setPad(false);
  };
  const kinds: { value: EntryKind | "fixed"; label: string }[] = [
    { value: "expense", label: "Wydatek" },
    { value: "income", label: "Przychód" },
    ...(accounts.length > 1 ? [{ value: "transfer" as const, label: "Przelew" }] : []),
    { value: "fixed", label: "Stała" },
  ];
  // The chosen target as the source: the two change places
  const pickSource = (id: string) => change({ accountId: id, toAccountId: id === toId ? accountId : toId });

  return (
    <>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {!edit && <Segments<EntryKind | "fixed"> label="Rodzaj" options={kinds} value={kind} onChange={(value) => (value === "fixed" ? notYet("Stała płatność") : change({ kind: value }))} />}
        <Press accessibilityLabel={`Kwota: ${amount || "0"} ${data.currency}. Zmień`} onPress={openPad} style={styles.amount}>
          <Txt numberOfLines={1} adjustsFontSizeToFit color={amount ? colors.text : "#a0a0a6"} style={styles.number}>
            {`${sign}${amount || "0"}`}
          </Txt>
          {hasPad && <Caret />}
          <Txt color={colors.secondary} style={styles.currency}>
            {data.currency}
          </Txt>
        </Press>
        {!isTransfer && <Field label="Opis" placeholder={kind === "expense" ? "Opis, np. Biedronka" : "Opis, np. Stypendium"} value={draft.description} onChange={(description) => change({ description })} onFocus={openKeyboard} maxLength={200} returnKeyType="done" />}
        {kind === "expense" && (
          <ChipLine label="Kategoria">
            {data.categories
              .filter(({ id }) => !locked || id === categoryId)
              .map(({ id, name, color }) => (
                <Chip key={id} role="radio" isWhite dot={color} label={name} isOn={id === categoryId} onPress={() => change({ categoryId: id })} />
              ))}
            {!locked && <Chip isWhite label="Nowa" accessibilityLabel="Nowa kategoria" onPress={() => notYet("Nowa kategoria")} />}
          </ChipLine>
        )}
        {kind === "expense" && isTravel(data, categoryId) && (
          <ChipLine label="Wyjazd">
            {[...tripsFor(draft, data), { id: null, title: "Bez wyjazdu" }]
              .filter(({ id }) => !locked || id === tripId)
              .map(({ id, title }) => (
                <Chip key={id} role="radio" isWhite label={title} isOn={id === tripId} onPress={() => change({ tripId: id })} />
              ))}
          </ChipLine>
        )}
        <CardList>
          <Expandable label={isTransfer ? "Z konta" : "Konto"} value={nameOf(accountId)} isOpen={open === "account"} onToggle={toggle("account")}>
            <Accounts label={isTransfer ? "Z konta" : "Konto"} accounts={accounts} value={accountId} onPick={pickSource} />
          </Expandable>
          {isTransfer && (
            <Expandable label="Na konto" value={nameOf(toId)} isOpen={open === "target"} onToggle={toggle("target")}>
              <Accounts label="Na konto" accounts={accounts.filter(({ id }) => id !== accountId)} value={toId} onPick={(id) => change({ toAccountId: id })} />
            </Expandable>
          )}
          <Expandable label="Kiedy" value={capital(dayName(day, data.today))} isOpen={open === "day"} onToggle={toggle("day")}>
            <MonthPicker value={day} today={data.today} weekStart={data.weekStart} to={data.today} onChange={(next) => change({ day: next })} />
          </Expandable>
        </CardList>
        {isTransfer && (
          <CardList>
            {sides.map(({ name, before, after }, i) => (
              <View key={i} accessible style={styles.side}>
                <Txt numberOfLines={1} style={styles.grow}>
                  {name}
                </Txt>
                <Txt variant="secondary" color={colors.secondary} style={styles.numeric}>
                  {before === null ? "brak salda" : formatMoney(before, data.currency)}
                </Txt>
                {after !== null && <Txt style={styles.after}>{formatMoney(after, data.currency)}</Txt>}
              </View>
            ))}
          </CardList>
        )}
        {edit && (
          <CardList inset={48}>
            {edit.amount > 0 && <ActionRow label="Powtórz dziś" Icon={Copy} disabled={isChanged} onPress={() => void actions.repeat(edit, close)} />}
            <ActionRow label="Usuń" Icon={Trash2} color={colors.danger} onPress={() => void actions.remove(edit, close)} />
          </CardList>
        )}
        {effect && (
          <Txt variant="secondary" color={effect.isBad ? colors.danger : colors.secondary} accessibilityLiveRegion="polite" style={[styles.effect, effect.isBad && styles.strong]}>
            {effect.text}
          </Txt>
        )}
        {hints.map((hint) => (
          <Txt key={hint} variant="secondary" color={colors.secondary} style={styles.effect}>
            {hint}
          </Txt>
        ))}
      </ScrollView>
      <View style={[styles.foot, hasPad && styles.pad]}>
        {hasPad && <Keypad onKey={(key) => change({ amount: typeAmount(amount, key) })} />}
        <View style={hasPad && styles.save}>
          <Button label={cents === 0 ? "Wpisz kwotę" : edit ? "Zapisz zmiany" : SAVE[kind]} disabled={cents === 0} onPress={() => void actions.save(draft, read, close)} />
        </View>
      </View>
    </>
  );
}

const Accounts = ({ label, accounts, value, onPick }: { label: string; accounts: MoneyData["accounts"]; value: string | null; onPick: (id: string) => void }) => (
  <View style={styles.accounts}>
    <Chips label={label}>
      {accounts.map(({ id, name }) => (
        <Chip key={id} role="radio" label={name} isOn={id === value} onPress={() => onPick(id)} />
      ))}
    </Chips>
  </View>
);

const ActionRow = ({ label, Icon, color = colors.text, disabled, onPress }: { label: string; Icon: typeof Copy; color?: string; disabled?: boolean; onPress: () => void }) => (
  <Press onPress={onPress} disabled={disabled} style={styles.action}>
    <Icon size={20} color={color} />
    <Txt color={color}>{label}</Txt>
  </Press>
);

const Caret = () => <Animated.View style={[styles.caret, !useReducedMotion() && blink]} />;
// Outside StyleSheet.create, whose types do not know Reanimated's curves
const blink = { animationName: { "0%": { opacity: 1 }, "50%": { opacity: 0 }, "100%": { opacity: 1 } }, animationDuration: "1100ms", animationIterationCount: "infinite", animationTimingFunction: steps(1) } as const;

export const correctionParts = (tx: Tx, data: MoneyData, onRemove: () => void): SheetParts => ({
  title: "Korekta salda",
  subtitle: `${data.accounts.find(({ id }) => id === tx.accountId)?.name ?? "usunięte konto"}, ${dayName(tx.date, data.today)}`,
  body: (
    <>
      <Card style={styles.correction}>
        <Txt style={styles.big}>{signed(tx.amount, data.currency)}</Txt>
        <Txt variant="secondary" color={colors.secondary}>
          Wyrównuje saldo z bankiem. Nie liczy się do wydatków ani budżetów.
        </Txt>
      </Card>
      <Button kind="quiet" isDanger label="Usuń korektę" onPress={onRemove} />
    </>
  ),
});

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { paddingHorizontal: 16, paddingBottom: 12, gap: 12 },
  amount: { height: 68, flexDirection: "row", alignItems: "baseline", justifyContent: "center", gap: 4 },
  number: { fontFamily: fonts.bold, fontSize: 52, lineHeight: 68, letterSpacing: -1.82, flexShrink: 1, fontVariant: ["tabular-nums"] },
  currency: { fontFamily: fonts.semibold, fontSize: 24, lineHeight: 30, letterSpacing: -0.48 },
  caret: { width: 3, height: 42, borderRadius: 2, backgroundColor: colors.green, alignSelf: "center" },
  accounts: { paddingHorizontal: 16, paddingBottom: 14 },
  side: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  numeric: { fontVariant: ["tabular-nums"] },
  after: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, fontVariant: ["tabular-nums"] },
  action: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  effect: { textAlign: "center" },
  strong: { fontFamily: fonts.semibold },
  foot: { paddingHorizontal: 16, paddingBottom: 18, paddingTop: 2 },
  pad: { paddingHorizontal: 10, paddingTop: 0, backgroundColor: "#e6e6e7" },
  save: { paddingHorizontal: 6 },
  correction: { padding: 16, gap: 4 },
  big: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 36, letterSpacing: -0.84, fontVariant: ["tabular-nums"] },
});
