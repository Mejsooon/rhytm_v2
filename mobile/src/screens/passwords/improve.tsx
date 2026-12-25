import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";

import { healthOf } from "@/features/passwords/model";

import { ModulePage } from "~/components/module-page";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { EntryList } from "./entry-row";
import { BigCard, Note } from "./look";
import { issueGroups } from "./model";
import { usePasswords } from "./provider";

const colorOf = (health: number) => (health >= 80 ? colors.green : health >= 60 ? "#d97706" : colors.danger);

export function ImproveScreen() {
  const router = useRouter();
  const { data, checks } = usePasswords();
  const health = healthOf(data.entries, checks, data.today);
  const groups = issueGroups(data, checks);
  return (
    <ModulePage title="Do poprawy" back={{ label: "Hasła", path: "/moduly/hasla" }}>
      {health !== null && (
        <BigCard>
          <Txt variant="secondary" color={colors.secondary} style={styles.label}>
            Wynik sejfu
          </Txt>
          <Txt accessibilityLabel={`${health} na 100`} style={styles.score}>
            {health} <Txt style={styles.of}>na 100</Txt>
          </Txt>
          <View style={styles.track}>
            <View style={[styles.bar, { width: `${health}%`, backgroundColor: colorOf(health) }]} />
          </View>
          <Txt variant="secondary" color={colors.secondary}>
            Liczymy to na telefonie i nigdzie nie wysyłamy. Najbardziej obniżają go słabe, powtórzone i stare hasła.
          </Txt>
        </BigCard>
      )}
      {groups.map(({ title, note, entries }) => (
        <View key={title}>
          <View style={styles.head}>
            <SectionHead isSmall title={title} note={String(entries.length)} />
          </View>
          <EntryList noBadge entries={entries} onOpen={({ id }) => router.push({ pathname: "/moduly/hasla/[id]", params: { id, from: "improve" } })} />
          <View style={styles.note}>
            <Note>{note}</Note>
          </View>
        </View>
      ))}
      {groups.length === 0 && <Txt color={colors.secondary}>{health === null ? "Sprawdzam hasła." : "Nic do poprawy."}</Txt>}
    </ModulePage>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 15 },
  score: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 40, letterSpacing: -1, fontVariant: ["tabular-nums"] },
  of: { fontFamily: fonts.bold, fontSize: 20, letterSpacing: -0.4 },
  track: { height: 8, borderRadius: 4, backgroundColor: "#ececeb", overflow: "hidden", marginTop: 8, marginBottom: 10 },
  bar: { height: 8, borderRadius: 4 },
  head: { marginTop: -28 },
  note: { paddingTop: 8 },
});
