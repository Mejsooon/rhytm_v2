import type { LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { Keyboard, StyleSheet, View } from "react-native";
import Animated, { steps, useReducedMotion } from "react-native-reanimated";

import type { MoneyData } from "@/features/money/model";

import { Button } from "~/components/button";
import { Chip, Chips } from "~/components/choices";
import { type Key, Keypad } from "~/components/keypad";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

// Only one of these is open: the keypad, the keyboard, a row with its choices
export type Pad = ReturnType<typeof usePad>;
export function usePad(startsOpen: boolean) {
  const [hasPad, setPad] = useState(startsOpen);
  const [open, setOpen] = useState<string | null>(null);
  return {
    hasPad,
    open,
    toggle: (row: string) => () => {
      Keyboard.dismiss();
      setPad(false);
      setOpen(open === row ? null : row);
    },
    openPad: () => {
      Keyboard.dismiss();
      setOpen(null);
      setPad(true);
    },
    openKeyboard: () => {
      setOpen(null);
      setPad(false);
    },
  };
}

export const AmountField = ({ amount, sign, currency, pad }: { amount: string; sign: string; currency: string; pad: Pad }) => (
  <Press accessibilityLabel={`Kwota: ${amount || "0"} ${currency}. Zmień`} onPress={pad.openPad} style={styles.amount}>
    <Txt numberOfLines={1} adjustsFontSizeToFit color={amount ? colors.text : "#a0a0a6"} style={styles.number}>
      {`${sign}${amount || "0"}`}
    </Txt>
    {pad.hasPad && <Caret />}
    <Txt color={colors.secondary} style={styles.currency}>
      {currency}
    </Txt>
  </Press>
);

export const AmountFoot = ({ pad: { hasPad }, label, disabled, onKey, onSave }: { pad: Pad; label: string; disabled: boolean; onKey: (key: Key) => void; onSave: () => void }) => (
  <View style={[styles.foot, hasPad && styles.pad]}>
    {hasPad && <Keypad onKey={onKey} />}
    <View style={hasPad && styles.save}>
      <Button label={label} disabled={disabled} onPress={onSave} />
    </View>
  </View>
);

export const AccountChips = ({ label, accounts, value, onPick }: { label: string; accounts: MoneyData["accounts"]; value: string | null; onPick: (id: string) => void }) => (
  <View style={styles.accounts}>
    <Chips label={label}>
      {accounts.map(({ id, name }) => (
        <Chip key={id} role="radio" label={name} isOn={id === value} onPress={() => onPick(id)} />
      ))}
    </Chips>
  </View>
);

export const ActionRow = ({ label, Icon, color = colors.text, disabled, onPress }: { label: string; Icon: LucideIcon; color?: string; disabled?: boolean; onPress: () => void }) => (
  <Press onPress={onPress} disabled={disabled} style={styles.action}>
    <Icon size={20} color={color} />
    <Txt color={color}>{label}</Txt>
  </Press>
);

export const Caret = () => <Animated.View style={[styles.caret, !useReducedMotion() && blink]} />;
// Outside StyleSheet.create, whose types do not know Reanimated's curves
const blink = { animationName: { "0%": { opacity: 1 }, "50%": { opacity: 0 }, "100%": { opacity: 1 } }, animationDuration: "1100ms", animationIterationCount: "infinite", animationTimingFunction: steps(1) } as const;

export const formStyles = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { paddingHorizontal: 16, paddingBottom: 12, gap: 12 },
  effect: { textAlign: "center" },
});
const styles = StyleSheet.create({
  amount: { height: 68, flexDirection: "row", alignItems: "baseline", justifyContent: "center", gap: 4 },
  number: { fontFamily: fonts.bold, fontSize: 52, lineHeight: 68, letterSpacing: -1.82, flexShrink: 1, fontVariant: ["tabular-nums"] },
  currency: { fontFamily: fonts.semibold, fontSize: 24, lineHeight: 30, letterSpacing: -0.48 },
  caret: { width: 3, height: 42, borderRadius: 2, backgroundColor: colors.green, alignSelf: "center" },
  accounts: { paddingHorizontal: 16, paddingBottom: 14 },
  action: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  foot: { paddingHorizontal: 16, paddingBottom: 18, paddingTop: 2 },
  pad: { paddingHorizontal: 10, paddingTop: 0, backgroundColor: "#e6e6e7" },
  save: { paddingHorizontal: 6 },
});
