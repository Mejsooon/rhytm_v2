import FileUp from "lucide-react-native/icons/file-up";
import type { LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { colors, fonts } from "~/theme";
import { type PickedFile, pickFile } from "~/utils/pick-file";

import { Card } from "./card";
import { Press } from "./press";
import { Choices, SelectField } from "./select";
import { Txt } from "./text";

type PickerProps = { height: number; title: string; limits: string; error: string; Icon?: LucideIcon; disabled?: boolean; onPick: (file: PickedFile) => Promise<void> };

// A card that opens the files of the phone, and what is wrong with the chosen one
export function FilePicker({ height, title, limits, error, Icon = FileUp, disabled, onPick }: PickerProps) {
  const [hasFailed, setFailed] = useState(false);
  const pick = async () => {
    setFailed(false);
    try {
      const file = await pickFile();
      if (file) await onPick(file);
    } catch {
      setFailed(true);
    }
  };
  const problem = hasFailed ? "Nie udało się odczytać pliku." : error;
  return (
    <>
      <Card>
        <Press accessibilityLabel={`${title}, ${limits}`} disabled={disabled} onPress={() => void pick()} style={[styles.pick, { minHeight: height }]}>
          <Icon size={26} color={colors.text} strokeWidth={1.75} />
          <Txt variant="bodyStrong">{title}</Txt>
          <Txt variant="secondary" color={colors.secondary} style={styles.center}>
            {limits}
          </Txt>
        </Press>
      </Card>
      {problem !== "" && (
        <Txt variant="secondary" color={colors.danger} accessibilityRole="alert" style={styles.problem}>
          {problem}
        </Txt>
      )}
    </>
  );
}

export const FileRow = ({ name, detail, disabled, onChange }: { name: string; detail: string; disabled?: boolean; onChange: () => void }) => (
  <Card style={styles.file}>
    <View style={styles.grow}>
      <Txt numberOfLines={1}>{name}</Txt>
      <Txt variant="secondary" color={colors.secondary}>
        {detail}
      </Txt>
    </View>
    <Press disabled={disabled} onPress={onChange} style={styles.change}>
      <Txt color={colors.link} style={styles.link}>
        Zmień plik
      </Txt>
    </Press>
  </Card>
);

type SelectRowProps<Value> = {
  title: string;
  detail?: string;
  warning?: string;
  label: string;
  width: number;
  options: { value: Value; label: string }[];
  value: Value;
  none?: string;
  isOpen: boolean;
  onToggle: () => void;
  onPick: (value: Value) => void;
};
export function SelectRow<Value extends string | number>({ title, detail, warning, label, width, options, value, none = "", isOpen, onToggle, onPick }: SelectRowProps<Value>) {
  return (
    <View>
      <View style={[styles.select, detail !== undefined && styles.selectTall]}>
        <View style={styles.grow}>
          <Txt>{title}</Txt>
          {detail !== undefined && (
            <Txt variant="secondary" color={colors.secondary} numberOfLines={2}>
              {detail}
            </Txt>
          )}
          {warning !== undefined && (
            <Txt variant="secondary" color={colors.danger} accessibilityRole="alert">
              {warning}
            </Txt>
          )}
        </View>
        <SelectField label={label} value={options.find((option) => option.value === value)?.label ?? none} isOpen={isOpen} onPress={onToggle} containerStyle={{ width }} />
      </View>
      {isOpen && <Choices label={label} options={options} value={value} onPick={onPick} />}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  center: { textAlign: "center" },
  link: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
  pick: { padding: 16, gap: 6, alignItems: "center", justifyContent: "center" },
  problem: { paddingHorizontal: 4 },
  file: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 20, paddingLeft: 16, paddingRight: 8, paddingVertical: 9 },
  change: { height: 44, paddingHorizontal: 10, justifyContent: "center" },
  select: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6, paddingRight: 8, paddingLeft: 16 },
  selectTall: { minHeight: 60 },
});
