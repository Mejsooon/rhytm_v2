import ChevronDown from "lucide-react-native/icons/chevron-down";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";

import { colors } from "~/theme";

import { Option } from "./form-rows";
import { Press } from "./press";
import { Txt } from "./text";

export type Choice<Value> = { value: Value; label: string };

// A gray field with the chosen value. `Choices` shows under it when it is open, in the place its parent has for them.
export function SelectField({ label, value, isOpen, onPress, containerStyle }: { label: string; value: string; isOpen: boolean; onPress: () => void; containerStyle?: StyleProp<ViewStyle> }) {
  return (
    <Press accessibilityLabel={`${label}: ${value}`} accessibilityState={{ expanded: isOpen }} onPress={onPress} containerStyle={containerStyle} style={styles.field}>
      <Txt numberOfLines={1} style={styles.value}>
        {value}
      </Txt>
      <View style={isOpen && styles.up}>
        <ChevronDown size={16} color={colors.secondary} strokeWidth={2.25} />
      </View>
    </Press>
  );
}

export function Choices<Value extends string | number>({ label, options, value, onPick }: { label: string; options: Choice<Value>[]; value: Value; onPick: (value: Value) => void }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((option, i) => (
        <Option key={option.value} label={option.label} isOn={option.value === value} isFirst={i === 0} onPress={() => onPick(option.value)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { minHeight: 44, borderRadius: 12, paddingLeft: 12, paddingRight: 10, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.quiet },
  value: { flex: 1, minWidth: 0 },
  up: { transform: [{ rotate: "180deg" }] },
});
