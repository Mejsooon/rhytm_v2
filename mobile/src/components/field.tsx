import X from "lucide-react-native/icons/x";
import { useState } from "react";
import { StyleSheet, TextInput, type TextInputProps } from "react-native";

import { colors, fonts } from "~/theme";

import { Card } from "./card";
import { Press } from "./press";
import { Txt } from "./text";

type Props = Omit<TextInputProps, "style" | "value" | "onChange" | "onChangeText"> & {
  label: string;
  value: string;
  onChange: (value: string) => void;
  // With a unit the label is visible and the value stands at the right, before it
  unit?: string;
  canClear?: boolean;
  // The name of the thing being made
  isTitle?: boolean;
};

// A card with one text field
export function Field({ label, value, onChange, unit, canClear, isTitle, ...input }: Props) {
  const [isFocused, setFocused] = useState(false);
  return (
    <Card style={[styles.card, isFocused && styles.focused]}>
      {unit && (
        <Txt importantForAccessibility="no" accessibilityElementsHidden>
          {label}
        </Txt>
      )}
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#75757c"
        autoComplete="off"
        {...input}
        value={value}
        onChangeText={onChange}
        onFocus={(e) => {
          setFocused(true);
          input.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          input.onBlur?.(e);
        }}
        style={[styles.input, unit !== undefined && styles.number, isTitle && styles.name]}
      />
      {unit && (
        <Txt variant="secondary" color={colors.secondary}>
          {unit}
        </Txt>
      )}
      {canClear && value !== "" && (
        <Press accessibilityLabel="Wyczyść" onPress={() => onChange("")} style={styles.clear}>
          <X size={18} color="#6b6b73" />
        </Press>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { minHeight: 56, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", gap: 12 },
  focused: { boxShadow: "0 0 0 1.5px #3f7350" },
  input: { flex: 1, minWidth: 0, minHeight: 56, padding: 0, fontFamily: fonts.regular, fontSize: 17, color: colors.text, outlineWidth: 0 },
  name: { fontFamily: fonts.semibold, fontSize: 18 },
  number: { textAlign: "right" },
  clear: { width: 44, height: 44, marginRight: -12, alignItems: "center", justifyContent: "center" },
});
