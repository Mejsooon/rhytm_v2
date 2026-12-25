import type { LucideIcon } from "lucide-react-native";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import { StyleSheet, View } from "react-native";

import { colors } from "~/theme";

import { Glass } from "./glass";
import { Press } from "./press";
import { Txt } from "./text";

export type RoundAction = { Icon: LucideIcon; label: string; disabled?: boolean; onPress: () => void };

// The glass buttons at the top of a screen, one or a few joined together
export function RoundButtons({ actions }: { actions: RoundAction[] }) {
  return (
    <Glass radius={22} style={[styles.group, actions.length > 1 && styles.joined]}>
      {actions.map(({ Icon, label, disabled, onPress }) => (
        <Press key={label} accessibilityLabel={label} disabled={disabled} onPress={onPress} style={[styles.button, disabled && styles.off]}>
          <Icon size={21} color={colors.text} />
        </Press>
      ))}
    </Glass>
  );
}

// Back to the screen under this one, by its name. `isNarrow`: next to three buttons.
export function BackPill({ label, accessibilityLabel, isNarrow, onPress }: { label: string; accessibilityLabel: string; isNarrow?: boolean; onPress: () => void }) {
  return (
    <Press accessibilityLabel={accessibilityLabel} onPress={onPress}>
      <Glass radius={22} style={[styles.back, isNarrow && styles.narrow]}>
        <ChevronLeft size={22} color={colors.text} strokeWidth={2.25} />
        <Txt variant="bodyStrong" numberOfLines={1} style={styles.backLabel}>
          {label}
        </Txt>
      </Glass>
    </Press>
  );
}

export function AccountButton({ name, onPress }: { name: string; onPress: () => void }) {
  return (
    <Press accessibilityLabel="Konto i ustawienia" onPress={onPress}>
      <Glass radius={22} style={styles.button}>
        <View>
          <Txt variant="bodyStrong" color={colors.greenDark}>
            {name.slice(0, 1).toUpperCase()}
          </Txt>
        </View>
      </Glass>
    </Press>
  );
}

const styles = StyleSheet.create({
  back: { height: 44, flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 10, paddingRight: 18, maxWidth: 210 },
  narrow: { maxWidth: 190 },
  off: { opacity: 0.3 },
  backLabel: { flexShrink: 1 },
  group: { flexDirection: "row" },
  joined: { paddingHorizontal: 2 },
  button: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
