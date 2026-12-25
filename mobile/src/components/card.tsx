import { Children, isValidElement } from "react";
import { type PressableProps, type StyleProp, StyleSheet, View, type ViewProps, type ViewStyle } from "react-native";

import { colors, fonts, radius, shadow } from "~/theme";

import { Press } from "./press";
import { Txt } from "./text";

export function Card({ style, ...props }: ViewProps) {
  return <View {...props} style={[styles.card, style]} />;
}

// Rows with a thin line between them, which starts under the text
export function CardList({ children, inset = 16 }: { children: React.ReactNode; inset?: number }) {
  return (
    <Card>
      {Children.toArray(children).map((child, i) => (
        <View key={isValidElement(child) ? child.key : i}>
          {i > 0 && <View style={[styles.line, { left: inset }]} />}
          {child}
        </View>
      ))}
    </Card>
  );
}

type RowProps = Pick<PressableProps, "accessibilityLabel" | "accessibilityRole" | "accessibilityState" | "disabled"> & {
  title: string;
  detail?: string;
  detailColor?: string;
  isDetailStrong?: boolean;
  // The color of a category before the detail
  dot?: string;
  // A line in the color of a warning
  note?: string;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  isDimmed?: boolean;
  // A label and its value: a lighter and lower row
  isPlain?: boolean;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
};

export function Row({ title, detail, detailColor = colors.secondary, isDetailStrong, dot, note, leading, trailing, isDimmed, isPlain, style, onPress, ...props }: RowProps) {
  const content = (
    <>
      {leading}
      <View style={styles.text}>
        <Txt variant={isPlain ? "body" : "bodyStrong"}>{title}</Txt>
        {detail && (
          <View style={styles.detail}>
            {dot && <Dot color={dot} />}
            <Txt variant="secondary" color={detailColor} style={[styles.detailText, isDetailStrong && styles.strong]}>
              {detail}
            </Txt>
          </View>
        )}
        {note && (
          <Txt variant="secondary" color={colors.orangeText}>
            {note}
          </Txt>
        )}
      </View>
      {trailing}
    </>
  );
  return onPress ? (
    <Press {...props} onPress={onPress} style={[styles.row, isPlain && styles.plain, style]}>
      {content}
    </Press>
  ) : (
    <View style={[styles.row, isPlain && styles.plain, isDimmed && styles.dimmed, style]}>{content}</View>
  );
}

export const Dot = ({ color }: { color: string }) => <View style={[styles.dot, { backgroundColor: color }]} />;

const styles = StyleSheet.create({
  detail: { flexDirection: "row", alignItems: "center", gap: 6 },
  detailText: { flexShrink: 1 },
  strong: { fontFamily: fonts.semibold },
  dimmed: { opacity: 0.55 },
  dot: { width: 9, height: 9, borderRadius: 3 },
  card: { backgroundColor: colors.card, borderRadius: radius.card, boxShadow: shadow.card },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 9 },
  plain: { minHeight: 50 },
  text: { flex: 1, minWidth: 0 },
  line: { position: "absolute", top: 0, right: 16, height: StyleSheet.hairlineWidth, backgroundColor: colors.line, zIndex: 1 },
});
