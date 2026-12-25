import Delete from "lucide-react-native/icons/delete";
import { StyleSheet, View } from "react-native";

import { colors } from "~/theme";

import { Press } from "./press";
import { Txt } from "./text";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "<"] as const;
export type Key = (typeof KEYS)[number];
const NAMES: Record<string, string> = { "<": "Usuń cyfrę", ",": "Przecinek", "00": "Dwa zera" };

// `comma`: what stands on that key; nothing when it has no use
export function Keypad({ comma = ",", onKey }: { comma?: "," | "00" | ""; onKey: (key: Key) => void }) {
  return (
    <View style={styles.keys}>
      {KEYS.map((key) => {
        const face = key === "," ? comma : key;
        return (
          <Press key={key} disabled={face === ""} accessibilityElementsHidden={face === ""} accessibilityLabel={NAMES[face] ?? face} onPress={() => onKey(key)} containerStyle={styles.cell} style={[styles.key, face === "" && styles.noKey]}>
            {key === "<" ? <Delete size={24} color={colors.text} /> : <Txt style={styles.digit}>{face}</Txt>}
          </Press>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  keys: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingVertical: 8 },
  cell: { flexGrow: 1, flexBasis: "30%" },
  key: { height: 50, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.card, boxShadow: "0 1px 0 rgba(24,24,27,0.14)" },
  noKey: { opacity: 0 },
  digit: { fontSize: 23, lineHeight: 28 },
});
