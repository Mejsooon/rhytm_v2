import Search from "lucide-react-native/icons/search";
import { type StyleProp, StyleSheet, TextInput, type ViewStyle } from "react-native";

import { colors, fonts } from "~/theme";

import { Card } from "./card";

type Props = { label: string; placeholder: string; value: string; onChange: (text: string) => void; noIcon?: boolean; style?: StyleProp<ViewStyle> };
export function SearchField({ label, placeholder, value, onChange, noIcon, style }: Props) {
  return (
    <Card style={[styles.card, style]}>
      {!noIcon && <Search size={18} color={colors.secondary} />}
      <TextInput accessibilityLabel={label} placeholder={placeholder} placeholderTextColor="#75757c" autoCorrect={false} autoComplete="off" returnKeyType="search" value={value} onChangeText={onChange} style={styles.input} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { height: 48, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16 },
  input: { flex: 1, minWidth: 0, height: 46, padding: 0, fontFamily: fonts.regular, fontSize: 17, color: colors.text, outlineWidth: 0 },
});
