import { StyleSheet, View } from "react-native";

import { Card } from "~/components/card";
import { Txt } from "~/components/text";
import { Page } from "~/screens/settings/provider";
import { colors, fonts } from "~/theme";

import { NewBadge } from "./parts";
import { NEWS, useNewsOnce } from "./seen-news";

export function NewsScreen() {
  const seen = useNewsOnce();
  return (
    <Page title="Co nowego" back="help">
      <Card style={styles.card}>
        {NEWS.map(({ date, title, description }, i) => {
          const isNew = seen !== null && date > seen;
          return (
            <View key={date} style={styles.item}>
              <View style={[styles.square, isNew && styles.newSquare]} />
              {i < NEWS.length - 1 && <View style={styles.line} />}
              <View style={styles.head}>
                <Txt variant="secondary" color={colors.secondary}>
                  {date.split("-").reverse().join(".")}
                </Txt>
                {isNew && <NewBadge isSmall />}
              </View>
              <Txt variant="bodyStrong" accessibilityRole="header" style={styles.title}>
                {title}
              </Txt>
              <Txt color={colors.secondary}>{description}</Txt>
            </View>
          );
        })}
      </Card>
    </Page>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 28, paddingTop: 20, paddingHorizontal: 18, marginTop: 4 },
  item: { paddingLeft: 26, paddingBottom: 22 },
  square: { position: "absolute", left: 3, top: 6, width: 11, height: 11, borderRadius: 3, backgroundColor: "#c9c9cc" },
  newSquare: { backgroundColor: colors.green },
  line: { position: "absolute", left: 8, top: 22, bottom: -4, width: 1, backgroundColor: "#d8d8da" },
  head: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 22 },
  title: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 23, paddingTop: 2 },
});
