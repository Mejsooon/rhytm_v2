import { StyleSheet, View } from "react-native";

import { colors, fonts } from "~/theme";

import { Press } from "./press";
import { Txt } from "./text";

export function SectionHead({ title, count, note, link, onLink, linkLabel, isSmall }: { title: string; count?: string; note?: string; link?: string; onLink?: () => void; linkLabel?: string; isSmall?: boolean }) {
  return (
    <View style={styles.head}>
      <Txt variant="heading" accessibilityRole="header" style={[styles.title, isSmall && styles.small]}>
        {title}
        {count && <Txt variant="heading" color={colors.titleMuted} style={styles.count}>{` ${count}`}</Txt>}
      </Txt>
      {note && (
        <Txt variant="secondary" color={colors.secondary}>
          {note}
        </Txt>
      )}
      {link && onLink && (
        <Press onPress={onLink} accessibilityLabel={linkLabel} style={styles.link}>
          <Txt color={colors.link} style={styles.linkText}>
            {link}
          </Txt>
        </Press>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 28, paddingHorizontal: 4, paddingBottom: 10 },
  title: { flexShrink: 1 },
  small: { fontSize: 17, lineHeight: 22, letterSpacing: -0.34 },
  count: { fontFamily: fonts.semibold },
  link: { height: 44, marginVertical: -11, paddingLeft: 16, justifyContent: "center" },
  linkText: { fontFamily: fonts.medium, fontSize: 15 },
});
