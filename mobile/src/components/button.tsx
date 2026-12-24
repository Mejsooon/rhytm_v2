import type { LucideIcon } from "lucide-react-native";
import { type StyleProp, StyleSheet, type ViewStyle } from "react-native";

import { colors, radius } from "~/theme";

import { Press } from "./press";
import { Txt } from "./text";

type Props = { label: string; onPress: () => void; kind?: "primary" | "quiet"; disabled?: boolean; isDanger?: boolean; Icon?: LucideIcon; isLarge?: boolean; containerStyle?: StyleProp<ViewStyle> };

export function Button({ label, onPress, kind = "primary", disabled, isDanger, Icon, isLarge, containerStyle }: Props) {
  const isFilled = kind === "primary";
  const color = isFilled ? "#ffffff" : isDanger ? colors.danger : colors.text;
  return (
    <Press onPress={onPress} disabled={disabled} containerStyle={containerStyle} accessibilityState={{ disabled }} style={[styles.button, { backgroundColor: !isFilled ? colors.quiet : isDanger ? colors.danger : colors.text }, Icon && styles.withIcon, isLarge && styles.large]}>
      {Icon && <Icon size={18} color={color} strokeWidth={2.25} />}
      <Txt variant="bodyStrong" color={color} style={styles.label}>
        {label}
      </Txt>
    </Press>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 50, borderRadius: radius.button, paddingHorizontal: 20, paddingVertical: 12, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" },
  large: { minHeight: 56, borderRadius: 28 },
  // Two buttons side by side have to fit an icon and a booking code
  withIcon: { paddingHorizontal: 10 },
  label: { textAlign: "center", flexShrink: 1 },
});
