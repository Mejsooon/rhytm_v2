import { type ReactNode, useState } from "react";
import { Keyboard, StyleSheet, View } from "react-native";

import { colors } from "~/theme";

import { Dot } from "./card";
import { RadioMark } from "./choices";
import { Press } from "./press";
import { Txt } from "./text";

// Only one row is open, and the keyboard gives way to it
export function useFold(first: string | null = null) {
  const [open, setOpen] = useState(first);
  const toggle = (row: string) => () => {
    Keyboard.dismiss();
    setOpen(open === row ? null : row);
  };
  return { open, setOpen, toggle };
}

// Rows of a form: a value in a gray box, which opens what changes it
export function ValueRow({ label, value, isOpen, isInner, onPress }: { label: string; value: string; isOpen: boolean; isInner?: boolean; onPress: () => void }) {
  return (
    <Press accessibilityLabel={`${label}: ${value}`} accessibilityState={{ expanded: isOpen }} onPress={onPress} style={[styles.row, isInner && styles.inner]}>
      <Txt>{label}</Txt>
      <View style={[styles.value, isOpen && styles.open]}>
        <Txt color={isOpen ? "#ffffff" : colors.text} numberOfLines={1} style={styles.valueText}>
          {value}
        </Txt>
      </View>
    </Press>
  );
}

export function Expandable({ children, onToggle, ...row }: { label: string; value: string; isOpen: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <>
      <ValueRow {...row} onPress={onToggle} />
      {row.isOpen && children}
    </>
  );
}

export function Option({ label, detail, dot, isOn, isFirst, onPress }: { label: string; detail?: string; dot?: string; isOn: boolean; isFirst: boolean; onPress: () => void }) {
  return (
    <View>
      {!isFirst && <View style={styles.line} />}
      <Press accessibilityRole="radio" accessibilityState={{ checked: isOn }} onPress={onPress} style={[styles.option, detail !== undefined && styles.detailed]}>
        {dot && <Dot color={dot} />}
        <View style={styles.grow}>
          <Txt>{label}</Txt>
          {detail && (
            <Txt variant="secondary" color={colors.secondary}>
              {detail}
            </Txt>
          )}
        </View>
        <RadioMark isOn={isOn} />
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  row: { minHeight: 54, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  inner: { minHeight: 48, paddingLeft: 28, paddingVertical: 6, marginTop: 6 },
  value: { minHeight: 36, borderRadius: 12, paddingHorizontal: 12, justifyContent: "center", backgroundColor: colors.quiet, flexShrink: 1 },
  valueText: { fontSize: 16, lineHeight: 22, fontVariant: ["tabular-nums"] },
  line: { position: "absolute", top: 0, left: 16, right: 16, height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  option: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 28, paddingRight: 16 },
  detailed: { paddingVertical: 6 },
  open: { backgroundColor: colors.text },
});
