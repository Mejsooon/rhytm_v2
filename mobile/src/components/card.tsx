import { Children, isValidElement } from "react";
import { StyleSheet, View, type ViewProps } from "react-native";

import { colors, radius, shadow } from "~/theme";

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

type RowProps = { title: string; detail?: string; leading?: React.ReactNode; trailing?: React.ReactNode; onPress?: () => void };

export function Row({ title, detail, leading, trailing, onPress }: RowProps) {
  const content = (
    <>
      {leading}
      <View style={styles.text}>
        <Txt variant="bodyStrong">{title}</Txt>
        {detail && (
          <Txt variant="secondary" color={colors.secondary}>
            {detail}
          </Txt>
        )}
      </View>
      {trailing}
    </>
  );
  return onPress ? (
    <Press onPress={onPress} style={styles.row}>
      {content}
    </Press>
  ) : (
    <View style={styles.row}>{content}</View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.card, boxShadow: shadow.card },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 9 },
  text: { flex: 1, minWidth: 0 },
  line: { position: "absolute", top: 0, right: 16, height: StyleSheet.hairlineWidth, backgroundColor: colors.line, zIndex: 1 },
});
