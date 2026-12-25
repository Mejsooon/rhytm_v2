import Pause from "lucide-react-native/icons/pause";
import Pencil from "lucide-react-native/icons/pencil";
import Play from "lucide-react-native/icons/play";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { addDays } from "@/features/calendar/view-range";
import type { Subscription } from "@/features/money/subscriptions";
import { dm } from "@/features/travel/model";

import { CardList } from "~/components/card";
import { Chip, ChipLine, Segments } from "~/components/choices";
import { Field } from "~/components/field";
import { Expandable } from "~/components/form-rows";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { SavedToggle, Toggle } from "~/components/toggle";
import { MonthPicker } from "~/screens/calendar/month-picker";
import { capital, joined } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { AccountChips, ActionRow, AmountField, AmountFoot, formStyles, type Pad } from "./amount-form";
import { typeAmount } from "./form-model";
import { dayName } from "./model";
import { useMoney } from "./provider";
import { kindLook, kindsOf, readSub, remindText, type SubDraft, subFacts } from "./subs-model";

const CYCLES: { value: SubDraft["cycle"]; label: string }[] = [
  { value: "month", label: "Co miesiąc" },
  { value: "year", label: "Co rok" },
];

export function SubForm({ draft, change, close, pad, kinds }: { draft: SubDraft; change: (next: Partial<SubDraft>) => void; close: () => void; pad: Pad; kinds: React.ReactNode }) {
  const { data, actions } = useMoney();
  const { edit, amount, next, remind } = draft;
  const read = readSub(draft, data);
  return (
    <>
      <ScrollView style={formStyles.scroll} contentContainerStyle={formStyles.body} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {kinds}
        <AmountField amount={amount} sign="−" currency={data.currency} pad={pad} />
        <Field label="Nazwa" placeholder="Nazwa, np. Netflix" value={draft.name} onChange={(name) => change({ name })} onFocus={pad.openKeyboard} maxLength={200} returnKeyType="done" />
        <Segments label="Jak często" options={CYCLES} value={draft.cycle} onChange={(cycle) => change({ cycle })} />
        <ChipLine label="Rodzaj subskrypcji">
          {kindsOf(data).map(({ id, label }) => (
            <Chip key={id} role="radio" isWhite dot={kindLook(label).dot} label={label} isOn={id === draft.kindId} onPress={() => change({ kindId: id })} />
          ))}
        </ChipLine>
        <CardList>
          <Expandable label="Konto" value={read.account} isOpen={pad.open === "account"} onToggle={pad.toggle("account")}>
            <AccountChips label="Konto" accounts={data.accounts.filter(({ id, archived }) => !archived || id === edit?.accountId)} value={draft.accountId ?? data.defaultAccountId} onPick={(accountId) => change({ accountId })} />
          </Expandable>
          <Expandable label="Następne odnowienie" value={next ? capital(dayName(next, data.today)) : "wybierz"} isOpen={pad.open === "day"} onToggle={pad.toggle("day")}>
            <MonthPicker value={next} today={data.today} weekStart={data.weekStart} from={addDays(data.today, 1)} onChange={(day) => change({ next: day })} />
          </Expandable>
          <Toggle inCard label="Pokaż w Kalendarzu" detail={remind ? `${next ? `${dm(next)}, ` : ""}w dniu płatności` : "tylko na tej liście"} isOn={remind} onChange={(isOn) => change({ remind: isOn })} />
        </CardList>
        <Txt variant="secondary" color={colors.secondary} accessibilityLiveRegion="polite" style={formStyles.effect}>
          {read.effect}
        </Txt>
      </ScrollView>
      <AmountFoot pad={pad} label={read.missing ?? (edit ? "Zapisz zmiany" : "Dodaj subskrypcję")} disabled={read.missing !== null} onKey={(key) => change({ amount: typeAmount(amount, key) })} onSave={() => void actions.saveSub(edit, read.input, close)} />
    </>
  );
}

export const subParts = (sub: Subscription, close: () => void): SheetParts => ({ title: sub.name, subtitle: joined(sub.kind.label, !sub.active && "wstrzymana"), body: <Details sub={sub} close={close} /> });

function Details({ sub, close }: { sub: Subscription; close: () => void }) {
  const { data, actions, editSub } = useMoney();
  // The form would start with the old state of the switch
  const [isSaving, setSaving] = useState(false);
  const remind = (isOn: boolean) => {
    setSaving(true);
    return actions.remindSub(sub, isOn).finally(() => setSaving(false));
  };
  return (
    <>
      <CardList>
        {subFacts(sub, data).map(([label, value]) => (
          <View key={label} accessible style={styles.fact}>
            <Txt style={styles.grow}>{label}</Txt>
            <Txt color="#4b4b52" style={styles.value}>
              {value}
            </Txt>
          </View>
        ))}
        <SavedToggle inCard label="Pokaż w Kalendarzu" detail={(isOn) => remindText(sub, isOn, data)} isOn={sub.active && sub.remind} disabled={!sub.active} onSave={remind} />
      </CardList>
      <CardList inset={48}>
        <ActionRow label="Zmień" Icon={Pencil} disabled={isSaving} onPress={() => editSub(sub)} />
        <ActionRow label={sub.active ? "Wstrzymaj" : "Wznów"} Icon={sub.active ? Pause : Play} onPress={() => void actions.pauseSub(sub, close)} />
        <ActionRow label="Usuń" Icon={Trash2} color={colors.danger} onPress={() => void actions.removeSub(sub, close)} />
      </CardList>
      <Txt variant="secondary" color={colors.secondary} style={styles.note}>
        Wstrzymana zostaje na liście, ale nie liczy się do sum i budżetu. rhytm nie anuluje jej u dostawcy.
      </Txt>
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  fact: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  value: { fontFamily: fonts.medium, flexShrink: 1, textAlign: "right", fontVariant: ["tabular-nums"] },
  note: { paddingHorizontal: 4 },
});
