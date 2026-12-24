import { StyleSheet } from "react-native";

import { colors, radius } from "~/theme";

import { Press } from "./press";
import { Txt } from "./text";

export function Button({ label, onPress, kind = "primary", disabled }: { label: string; onPress: () => void; kind?: "primary" | "quiet"; disabled?: boolean }) {
  return (
    <Press onPress={onPress} disabled={disabled} accessibilityState={{ disabled }} style={[styles.button, { backgroundColor: kind === "primary" ? colors.text : colors.quiet }]}>
      <Txt variant="bodyStrong" color={kind === "primary" ? "#ffffff" : colors.text} style={styles.label}>
        {label}
      </Txt>
    </Press>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 50, borderRadius: radius.button, paddingHorizontal: 20, paddingVertical: 12, alignItems: "center", justifyContent: "center" },
  label: { textAlign: "center" },
});
