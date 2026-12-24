import type { LucideIcon } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import { colors } from "~/theme";

import { Glass } from "./glass";
import { Press } from "./press";
import { Txt } from "./text";

export type RoundAction = { Icon: LucideIcon; label: string; onPress: () => void };

// The glass buttons at the top of a screen, one or a few joined together
export function RoundButtons({ actions }: { actions: RoundAction[] }) {
  return (
    <Glass radius={22} style={[styles.group, actions.length > 1 && styles.joined]}>
      {actions.map(({ Icon, label, onPress }) => (
        <Press key={label} accessibilityLabel={label} onPress={onPress} style={styles.button}>
          <Icon size={21} color={colors.text} />
        </Press>
      ))}
    </Glass>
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
  group: { flexDirection: "row" },
  joined: { paddingHorizontal: 2 },
  button: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
