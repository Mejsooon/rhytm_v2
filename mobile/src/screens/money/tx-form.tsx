import Copy from "lucide-react-native/icons/copy";
import Trash2 from "lucide-react-native/icons/trash-2";
import { ScrollView, StyleSheet, View } from "react-native";

import { formatMoney, type MoneyData, type Tx } from "@/features/money/model";

import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { Chip, ChipLine, Segments } from "~/components/choices";
import { Field } from "~/components/field";
import { Expandable } from "~/components/form-rows";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { MonthPicker } from "~/screens/calendar/month-picker";
import { capital } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { AccountChips, ActionRow, AmountField, AmountFoot, formStyles, type Pad, usePad } from "./amount-form";
import { accountsFor, draftOf, type EntryKind, isLocked, readDraft, tripsFor, type TxDraft, typeAmount } from "./form-model";
import { dayName, isTravel, signed } from "./model";
import { useMoney } from "./provider";
import { SubForm } from "./sub-form";
import { newSub, type SubDraft } from "./subs-model";

// `sub`: what is typed is a fixed payment, not an entry
// `lastSub`: the fixed payment it was before another kind was chosen
export type Entry = { draft: TxDraft; sub: SubDraft | null; lastSub?: SubDraft | null };
type EntryProps = { entry: Entry; update: (change: (entry: Entry) => Entry) => void; close: () => void };

const NEW: Record<EntryKind, string> = { expense: "Nowy wydatek", income: "Nowy przychód", transfer: "Nowy przelew" };
const INCOMES = [{ isOther: false, label: "Przychód" }, { isOther: true, label: "Inne" }];
const SAVE: Record<EntryKind, string> = { expense: "Zapisz wydatek", income: "Zapisz przychód", transfer: "Zapisz przelew" };

export const entryParts = (id: number, props: EntryProps): SheetParts => {
  const { draft, sub } = props.entry;
  const title = sub ? (sub.edit ? "Zmień subskrypcję" : "Nowa stała płatność") : !draft.edit ? NEW[draft.kind] : draft.kind === "transfer" ? "Zmień przelew" : "Zmień transakcję";
  return { title, isTall: "fit", body: <EntryForm key={id} {...props} /> };
};

function EntryForm({ entry: { draft, sub }, update, close }: EntryProps) {
  const { data } = useMoney();
  const isNew = !draft.edit && !sub?.edit;
  const pad = usePad(isNew);
  const kinds: { value: EntryKind | "fixed"; label: string }[] = [
    { value: "expense", label: "Wydatek" },
    { value: "income", label: "Przychód" },
    ...(isNew && accountsFor(draft, data).length > 1 ? [{ value: "transfer" as const, label: "Przelew" }] : []),
    ...(isNew ? [{ value: "fixed" as const, label: "Stała" }] : []),
  ];
  // What was typed goes along
  const pickKind = (kind: EntryKind | "fixed") =>
    update((entry) => {
      if (kind !== "fixed") return { draft: { ...entry.draft, kind, ...(entry.sub && { amount: entry.sub.amount, description: entry.sub.name, accountId: entry.sub.accountId ?? data.defaultAccountId }) }, sub: null, lastSub: entry.sub ?? entry.lastSub };
      const { amount, description, accountId } = entry.draft;
      return entry.sub ? entry : { ...entry, sub: { ...(entry.lastSub ?? newSub(data)), amount, name: description, accountId } };
    });
  // A saved entry can become only an income or an expense
  const canSwitch = isNew || (!sub && draft.kind !== "transfer" && !isLocked(draft));
  const segments = canSwitch && <Segments<EntryKind | "fixed"> label="Rodzaj" options={kinds} value={sub ? "fixed" : draft.kind} onChange={pickKind} />;
  return sub ? (
    <SubForm draft={sub} change={(next) => update((entry) => (entry.sub ? { ...entry, sub: { ...entry.sub, ...next } } : entry))} close={close} pad={pad} kinds={segments} />
  ) : (
    <TxForm draft={draft} change={(next) => update((entry) => ({ ...entry, draft: { ...entry.draft, ...next } }))} close={close} pad={pad} kinds={segments} />
  );
}

type FormProps = { draft: TxDraft; change: (next: Partial<TxDraft>) => void; close: () => void; pad: Pad; kinds: React.ReactNode };
function TxForm({ draft, change, close, pad, kinds }: FormProps) {
  const { data, actions, openCategory } = useMoney();
  const { edit, kind, amount, categoryId, accountId, tripId, day } = draft;
  const read = readDraft(draft, data);
  const { cents, toId, sides, effect, hints } = read;
  const accounts = accountsFor(draft, data);
  const nameOf = (id: string | null) => data.accounts.find((account) => account.id === id)?.name ?? "wybierz";
  const locked = isLocked(draft);
  // It copies the saved entry, so not the changes made here
  const isChanged = edit !== null && JSON.stringify(draft) !== JSON.stringify(draftOf(edit, data));
  const isTransfer = kind === "transfer";
  const sign = isTransfer ? "" : kind === "income" || (edit?.kind === "expense" && edit.amount < 0) ? "+" : "−";
  // The chosen target as the source: the two change places
  const pickSource = (id: string) => change({ accountId: id, toAccountId: id === toId ? accountId : toId });

  return (
    <>
      <ScrollView style={formStyles.scroll} contentContainerStyle={formStyles.body} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {kinds}
        <AmountField amount={amount} sign={sign} currency={data.currency} pad={pad} />
        {!isTransfer && <Field label="Opis" placeholder={kind === "expense" ? "Opis, np. Biedronka" : "Opis, np. Stypendium"} value={draft.description} onChange={(description) => change({ description })} onFocus={pad.openKeyboard} maxLength={200} returnKeyType="done" />}
        {kind === "expense" && (
          <ChipLine label="Kategoria">
            {data.categories
              .filter(({ id }) => !locked || id === categoryId)
              .map(({ id, name, color }) => (
                <Chip key={id} role="radio" isWhite dot={color} label={name} isOn={id === categoryId} onPress={() => change({ categoryId: id })} />
              ))}
            {!locked && <Chip isWhite label="Nowa" accessibilityLabel="Nowa kategoria" onPress={() => openCategory(null, draft)} />}
          </ChipLine>
        )}
        {kind === "income" && (
          <ChipLine label="Rodzaj przychodu">
            {INCOMES.map(({ isOther, label }) => (
              <Chip key={label} role="radio" isWhite label={label} isOn={isOther === draft.incomeOther} onPress={() => change({ incomeOther: isOther })} />
            ))}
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
          <Expandable label={isTransfer ? "Z konta" : "Konto"} value={nameOf(accountId)} isOpen={pad.open === "account"} onToggle={pad.toggle("account")}>
            <AccountChips label={isTransfer ? "Z konta" : "Konto"} accounts={accounts} value={accountId} onPick={pickSource} />
          </Expandable>
          {isTransfer && (
            <Expandable label="Na konto" value={nameOf(toId)} isOpen={pad.open === "target"} onToggle={pad.toggle("target")}>
              <AccountChips label="Na konto" accounts={accounts.filter(({ id }) => id !== accountId)} value={toId} onPick={(id) => change({ toAccountId: id })} />
            </Expandable>
          )}
          <Expandable label="Kiedy" value={capital(dayName(day, data.today))} isOpen={pad.open === "day"} onToggle={pad.toggle("day")}>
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
          <Txt variant="secondary" color={effect.isBad ? colors.danger : colors.secondary} accessibilityLiveRegion="polite" style={[formStyles.effect, effect.isBad && styles.strong]}>
            {effect.text}
          </Txt>
        )}
        {hints.map((hint) => (
          <Txt key={hint} variant="secondary" color={colors.secondary} style={formStyles.effect}>
            {hint}
          </Txt>
        ))}
      </ScrollView>
      <AmountFoot pad={pad} label={cents === 0 ? "Wpisz kwotę" : edit ? "Zapisz zmiany" : SAVE[kind]} disabled={cents === 0} onKey={(key) => change({ amount: typeAmount(amount, key) })} onSave={() => void actions.save(draft, read, close)} />
    </>
  );
}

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
  side: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  numeric: { fontVariant: ["tabular-nums"] },
  after: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, fontVariant: ["tabular-nums"] },
  strong: { fontFamily: fonts.semibold },
  correction: { padding: 16, gap: 4 },
  big: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 36, letterSpacing: -0.84, fontVariant: ["tabular-nums"] },
});
