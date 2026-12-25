import ChevronRight from "lucide-react-native/icons/chevron-right";
import Minus from "lucide-react-native/icons/minus";
import Plus from "lucide-react-native/icons/plus";
import type { LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, TextInput, type TextInputProps, View } from "react-native";

import { CardList } from "~/components/card";
import { Segments } from "~/components/choices";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

export const TINTS = {
  green: { background: "#e4eee7", color: "#2f5239" },
  blue: { background: "#e6ebf7", color: "#2643a8" },
  orange: { background: "#fde6d6", color: "#b23a0a" },
  purple: { background: "#eee7f6", color: "#6b3fa0" },
  sea: { background: "#e1ecf0", color: "#2f5f6a" },
  gold: { background: "#fdf1d6", color: "#8a6408" },
  gray: { background: "#ececec", color: "#3f3f46" },
  pink: { background: "#fbe4ee", color: "#a3195b" },
} as const;
export type Tint = keyof typeof TINTS;

export function IconTile({ Icon, tint }: { Icon: LucideIcon; tint: Tint }) {
  return (
    <View style={[styles.tile, { backgroundColor: TINTS[tint].background }]}>
      <Icon size={20} color={TINTS[tint].color} />
    </View>
  );
}

// A card of rows with a title above and a note below. `inset`: where the lines between the rows start.
export function Group({ title, note, inset, isTight, children }: { title?: string; note?: string; inset?: number; isTight?: boolean; children: React.ReactNode }) {
  return (
    <View style={isTight ? styles.tight : styles.group}>
      {title && (
        <Txt variant="heading" accessibilityRole="header" style={styles.title}>
          {title}
        </Txt>
      )}
      <CardList inset={inset}>{children}</CardList>
      {note && (
        <Txt variant="secondary" color={colors.secondary} style={styles.note}>
          {note}
        </Txt>
      )}
    </View>
  );
}

type RowProps = { title: string; titleColor?: string; isStrong?: boolean; detail?: string; error?: string; value?: string; isWrong?: boolean; isUrgent?: boolean; label?: string; leading?: React.ReactNode; trailing?: React.ReactNode; onPress?: () => void };

// Goes somewhere when it can be pressed, otherwise only says something
export function SettingRow({ title, titleColor, isStrong, detail, error, value, isWrong, isUrgent, label, leading, trailing, onPress }: RowProps) {
  const content = (
    <>
      {leading}
      <View style={styles.text}>
        <Txt variant={isStrong ? "bodyStrong" : "body"} color={titleColor}>{title}</Txt>
        {detail && (
          <Txt variant="secondary" color={colors.secondary}>
            {detail}
          </Txt>
        )}
        {error && (
          <Txt variant="secondary" color={colors.danger} accessibilityRole="alert">
            {error}
          </Txt>
        )}
      </View>
      {value && (
        <Txt color={isWrong || isUrgent ? colors.danger : colors.secondary} numberOfLines={1} style={[styles.value, isUrgent && styles.urgent]}>
          {value}
        </Txt>
      )}
      {trailing ?? (onPress && <ChevronRight size={18} color={colors.chevron} />)}
    </>
  );
  if (!onPress) return <View style={[styles.row, trailing !== undefined && styles.withControl]}>{content}</View>;
  return (
    <Press onPress={onPress} accessibilityLabel={label ?? [title, value, detail].filter(Boolean).join(", ")} style={styles.row}>
      {content}
    </Press>
  );
}

// A row that does something by itself
export const ButtonRow = ({ label, isDanger, disabled, onPress }: { label: string; isDanger?: boolean; disabled?: boolean; onPress: () => void }) => (
  <Press onPress={onPress} disabled={disabled} style={styles.row}>
    <Txt color={isDanger ? colors.danger : colors.link} style={styles.action}>
      {label}
    </Txt>
  </Press>
);

export const TextAction = ({ label, about, disabled, onPress }: { label: string; about: string; disabled?: boolean; onPress: () => void }) => (
  <Press onPress={onPress} disabled={disabled} accessibilityLabel={`${label}: ${about}`} style={styles.textAction}>
    <Txt variant="bodyStrong" color={colors.link}>
      {label}
    </Txt>
  </Press>
);

type StepProps = Omit<RowProps, "trailing" | "onPress" | "value"> & { value: string; about?: string; canLess?: boolean; canMore?: boolean; onLess: () => void; onMore: () => void };
export function StepRow({ value, about, canLess = true, canMore = true, onLess, onMore, ...row }: StepProps) {
  const what = about ?? row.title;
  return (
    <SettingRow
      {...row}
      trailing={
        <View style={styles.steps}>
          <Press accessibilityLabel={`Mniej: ${what}`} disabled={!canLess} onPress={onLess} style={styles.step}>
            <Minus size={18} color={colors.text} strokeWidth={2.5} />
          </Press>
          <Txt variant="bodyStrong" accessibilityLiveRegion="polite" numberOfLines={1} adjustsFontSizeToFit style={styles.stepValue}>
            {value}
          </Txt>
          <Press accessibilityLabel={`Więcej: ${what}`} disabled={!canMore} onPress={onMore} style={styles.step}>
            <Plus size={18} color={colors.text} strokeWidth={2.5} />
          </Press>
        </View>
      }
    />
  );
}

export function SegmentRow<Value extends string>({ title, ...segments }: { title?: string; label: string; options: { value: Value; label: string }[]; value: Value; onChange: (value: Value) => void }) {
  return (
    <View style={styles.segments}>
      {title && <Txt style={styles.segmentsTitle}>{title}</Txt>}
      <Segments {...segments} />
    </View>
  );
}

// Keeps what is typed; only a good value goes further
export function InputRow({ title, unit, isBare, value, check, onChange, ...input }: Omit<TextInputProps, "value" | "onChange" | "style"> & { title: string; unit?: string; isBare?: boolean; value: string; check: (text: string) => string | null; onChange: (text: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? value;
  const error = check(text);
  return (
    <SettingRow
      title={title}
      error={error ?? undefined}
      trailing={
        <>
          <TextInput
            accessibilityLabel={title}
            autoComplete="off"
            {...input}
            value={text}
            onChangeText={(next) => {
              setDraft(next);
              if (check(next) === null) onChange(next.trim());
            }}
            // A wrong value stays with its message; a good one follows what the server says from now on
            onBlur={() => error === null && setDraft(null)}
            style={[styles.input, unit ? styles.number : styles.words, isBare && styles.bare, error !== null && styles.wrong]}
          />
          {unit && (
            <Txt variant="secondary" color={colors.secondary} style={styles.unit}>
              {unit}
            </Txt>
          )}
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  tile: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  group: { marginBottom: 24 },
  tight: { marginBottom: 12 },
  title: { fontSize: 17, lineHeight: 22, paddingHorizontal: 4, paddingBottom: 10 },
  note: { paddingTop: 8, paddingHorizontal: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 16, paddingVertical: 9 },
  withControl: { minHeight: 60, paddingRight: 8 },
  text: { flex: 1, minWidth: 0 },
  value: { flexShrink: 1, fontVariant: ["tabular-nums"] },
  urgent: { fontFamily: fonts.semibold },
  action: { fontFamily: fonts.medium },
  textAction: { minHeight: 44, minWidth: 44, paddingHorizontal: 8, justifyContent: "center", alignItems: "flex-end" },
  steps: { flexDirection: "row", alignItems: "center", gap: 4 },
  step: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.quiet, alignItems: "center", justifyContent: "center" },
  stepValue: { width: 80, textAlign: "center", fontVariant: ["tabular-nums"] },
  segments: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14 },
  segmentsTitle: { paddingBottom: 8 },
  bare: { paddingHorizontal: 0, backgroundColor: "transparent" },
  input: { height: 44, borderRadius: 12, backgroundColor: colors.quiet, paddingVertical: 0, paddingHorizontal: 12, textAlign: "right", fontFamily: fonts.regular, fontSize: 17, color: colors.text, outlineWidth: 0 },
  number: { width: 72 },
  words: { width: 190 },
  wrong: { boxShadow: "inset 0 0 0 1.5px #b42318" },
  unit: { width: 26 },
});
