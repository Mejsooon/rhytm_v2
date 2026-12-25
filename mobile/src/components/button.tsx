import type { LucideIcon } from "lucide-react-native";
import { type StyleProp, StyleSheet, type ViewStyle } from "react-native";

import { colors, radius } from "~/theme";

import { Press } from "./press";
import { Txt } from "./text";

// `isGray`: on the background of a screen, not on a card
type Props = { label: string; accessibilityLabel?: string; onPress: () => void; kind?: "primary" | "quiet" | "green"; disabled?: boolean; isDanger?: boolean; Icon?: LucideIcon; isLarge?: boolean; isNarrow?: boolean; isExpanded?: boolean; isGray?: boolean; containerStyle?: StyleProp<ViewStyle> };

export function Button({ label, accessibilityLabel, onPress, kind = "primary", disabled, isDanger, Icon, isLarge, isNarrow, isExpanded, isGray, containerStyle }: Props) {
  const isFilled = kind !== "quiet";
  const color = isFilled ? "#ffffff" : isDanger ? colors.danger : colors.text;
  return (
    <Press onPress={onPress} disabled={disabled} containerStyle={containerStyle} accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled, expanded: isExpanded }} style={[styles.button, { backgroundColor: !isFilled ? (isGray ? "#e9e9e8" : colors.quiet) : isDanger ? colors.danger : kind === "green" ? colors.green : colors.text }, Icon && styles.withIcon, isNarrow && styles.narrow, isLarge && styles.large]}>
      {Icon && <Icon size={18} color={color} strokeWidth={2.25} />}
      <Txt variant="bodyStrong" color={color} style={[styles.label, isNarrow && styles.small]}>
        {label}
      </Txt>
    </Press>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 50, borderRadius: radius.button, paddingHorizontal: 20, paddingVertical: 12, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" },
  large: { minHeight: 56, borderRadius: 28 },
  // Longer labels side by side
  narrow: { paddingHorizontal: 12 },
  small: { fontSize: 15 },
  // Two buttons side by side have to fit an icon and a booking code
  withIcon: { paddingHorizontal: 10 },
  label: { textAlign: "center", flexShrink: 1 },
});
