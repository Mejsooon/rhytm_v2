import Plus from "lucide-react-native/icons/plus";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "~/components/button";
import { Card, CardList, Row } from "~/components/card";
import { Chip, ChipLine } from "~/components/choices";
import { Place } from "~/components/place";
import { BackPill, RoundButtons } from "~/components/round-buttons";
import { SearchField } from "~/components/search-field";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { SavedToggle } from "~/components/toggle";
import { Numbers } from "~/screens/habits";
import { colors, fonts } from "~/theme";

import { LinkRow } from "./look";
import { useMoney } from "./provider";
import { kindLook, subsPageOf } from "./subs-model";

export function SubscriptionsScreen() {
  const { data, actions, openFixed, openSub, openSubsImport } = useMoney();
  const router = useRouter();
  // The category it was opened from
  const { from } = useLocalSearchParams<{ from?: string }>();
  const [picked, setKind] = useState<string | null>(null);
  const [text, setText] = useState("");
  const source = data.categories.find(({ id }) => id === from);
  // The last one of the chosen kind can be gone
  const kind = picked !== null && data.subs.subs.some((sub) => sub.active && sub.kind.label === picked) ? picked : null;
  const { lead, numbers, kinds, groups, clouds } = subsPageOf(data, kind, text.trim());
  const label = source?.name ?? "Pieniądze";
  return (
    <Place
      title="Subskrypcje"
      lead={lead}
      left={<BackPill label={label} accessibilityLabel={`Wróć: ${label}`} onPress={() => (source ? router.dismissTo({ pathname: "/moduly/pieniadze/kategoria/[id]", params: { id: source.id } }) : router.dismissTo("/moduly/pieniadze"))} />}
      right={<RoundButtons actions={[{ Icon: Plus, label: "Dodaj subskrypcję", onPress: openFixed }]} />}
    >
      {data.subs.subs.length === 0 ? (
        <Txt color={colors.secondary} style={styles.none}>
          Dodaj pierwszą, a odnowienia pojawią się w Kalendarzu.
        </Txt>
      ) : (
        <>
          <Card style={styles.clipped}>
            <Numbers cells={numbers} />
          </Card>
          {kinds.length > 0 && (
            <>
              <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.stack}>
                {kinds.map(({ label: name, monthly, color }) => (
                  <View key={name} style={[styles.part, { flexGrow: monthly, backgroundColor: color }, kind !== null && kind !== name && styles.faded]} />
                ))}
              </View>
              <ChipLine label="Rodzaj">
                {kinds.map(({ label: name, value, color }) => (
                  <Chip key={name} isWhite dot={color} label={name} value={value} isOn={kind === name} onPress={() => setKind(kind === name ? null : name)} />
                ))}
              </ChipLine>
            </>
          )}
          <View style={styles.search}>
            <SearchField label="Szukaj subskrypcji" placeholder="Szukaj subskrypcji" value={text} onChange={setText} />
          </View>
          {groups.length === 0 && (
            <Txt color={colors.secondary} style={styles.none}>
              Nic nie pasuje.
            </Txt>
          )}
          {groups.map(({ title, rows }) => (
            <View key={title}>
              <SectionHead title={title} />
              <CardList inset={66}>
                {rows.map(({ sub, detail, isSoon, value, unit }) => {
                  const { bg, fg } = kindLook(sub.kind.label);
                  return (
                    <Row
                      key={sub.rowId}
                      title={sub.name}
                      detail={detail}
                      detailColor={isSoon ? "#b54708" : undefined}
                      isDetailStrong={isSoon}
                      leading={
                        <View style={[styles.tile, { backgroundColor: bg }, !sub.active && styles.paused]}>
                          <Txt color={fg} style={styles.initials}>
                            {sub.initials}
                          </Txt>
                        </View>
                      }
                      trailing={
                        <View style={styles.right}>
                          <Txt variant="bodyStrong" style={styles.numeric}>
                            {value}
                          </Txt>
                          <Txt variant="secondary" color={colors.secondary}>
                            {unit}
                          </Txt>
                        </View>
                      }
                      onPress={() => openSub(sub)}
                    />
                  );
                })}
              </CardList>
            </View>
          ))}
          {clouds && (
            <Card style={styles.clouds}>
              <Txt variant="bodyStrong">{clouds.title}</Txt>
              <Txt color={colors.secondary} style={styles.advice}>
                {clouds.text}
              </Txt>
              <Button kind="quiet" label={`Wstrzymaj ${clouds.cheapest.name}`} onPress={() => void actions.pauseSub(clouds.cheapest)} />
            </Card>
          )}
          <View style={styles.calendar}>
            <CardList>
              <SavedToggle inCard label="Odnowienia w Kalendarzu" detail={(isOn) => (isOn ? "w dniu płatności" : "ukryte, lista zostaje tutaj")} isOn={data.showRenewals} onSave={actions.showRenewals} />
              <SavedToggle inCard label="Odnowienia na ekranie Dziś" detail={() => "dzień przed płatnością i w jej dniu"} isOn={data.todayRenewals} onSave={actions.showTodayRenewals} />
            </CardList>
          </View>
        </>
      )}
      <View style={styles.csv}>
        <CardList>
          <LinkRow label="Importuj z CSV" onPress={openSubsImport} />
        </CardList>
      </View>
    </Place>
  );
}

const styles = StyleSheet.create({
  none: { paddingTop: 22, paddingHorizontal: 4 },
  clipped: { overflow: "hidden" },
  stack: { height: 12, flexDirection: "row", gap: 2, borderRadius: 6, overflow: "hidden", marginTop: 24, marginHorizontal: 4, marginBottom: 12 },
  part: { flexBasis: 0, minWidth: 3 },
  faded: { opacity: 0.3 },
  tile: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  paused: { opacity: 0.5 },
  initials: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 18, letterSpacing: -0.14 },
  right: { alignItems: "flex-end" },
  numeric: { fontVariant: ["tabular-nums"] },
  clouds: { padding: 16, marginTop: 28 },
  advice: { fontSize: 15, lineHeight: 21, paddingTop: 4, paddingBottom: 14 },
  search: { marginTop: 12 },
  calendar: { marginTop: 28 },
  csv: { marginTop: 12 },
});
