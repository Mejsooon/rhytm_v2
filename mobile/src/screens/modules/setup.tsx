import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { MODULE_KEYS, type AccountModule } from "@/features/modules/model";

import { Button } from "~/components/button";
import { Card, Row } from "~/components/card";
import { CheckMark } from "~/components/choices";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { aboutOf, labelOf, LIMIT, modulesText } from "./model";
import { Note } from "./sheets";
import { ModuleIcon } from "./tile";

// An account without modules chooses them here, in place of the tiles
export function Setup({ isLimited, onAdd, onSkip }: { isLimited: boolean; onAdd: (keys: AccountModule[]) => void; onSkip: () => void }) {
  const [chosen, setChosen] = useState<AccountModule[]>([]);
  const isLast = isLimited && chosen.length >= LIMIT;
  const count = chosen.length;
  return (
    <>
      <Card style={styles.card}>
        <View style={styles.head}>
          <Txt variant="sheetTitle" accessibilityRole="header">
            Wybierz moduły
          </Txt>
          <Txt variant="secondary" color={colors.secondary} accessibilityLiveRegion="polite" style={styles.count}>
            {isLimited ? (count > 0 ? `${count} z ${LIMIT}` : `do ${LIMIT}`) : count > 0 ? String(count) : ""}
          </Txt>
        </View>
        <Txt color={colors.secondary} style={styles.lead}>
          Każdy łączy się z Dziś i Kalendarzem. Zmienisz je, kiedy chcesz.
        </Txt>
        {MODULE_KEYS.map((key, i) => {
          const isOn = chosen.includes(key);
          return (
            <View key={key}>
              {i > 0 && <View style={styles.line} />}
              <Row
                title={labelOf(key)}
                detail={aboutOf(key)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isOn, disabled: !isOn && isLast }}
                disabled={!isOn && isLast}
                leading={<ModuleIcon tileKey={key} />}
                trailing={<CheckMark isOn={isOn} />}
                onPress={() => setChosen(isOn ? chosen.filter((other) => other !== key) : [...chosen, key])}
              />
            </View>
          );
        })}
        <View style={styles.buttons}>
          <Button label={count > 0 ? `Dodaj ${modulesText(count)}` : "Wybierz moduły"} disabled={count === 0} onPress={() => onAdd(chosen)} />
          <Press onPress={onSkip} style={styles.skip}>
            <Txt color={colors.link} style={styles.skipText}>
              Na razie bez modułów
            </Txt>
          </Press>
        </View>
      </Card>
      <Note>Sport i Hasła masz na każdym koncie.</Note>
    </>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 28, paddingTop: 22, paddingHorizontal: 4, paddingBottom: 10 },
  head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingHorizontal: 16 },
  count: { fontFamily: fonts.semibold },
  lead: { paddingTop: 4, paddingHorizontal: 16, paddingBottom: 8 },
  line: { position: "absolute", top: 0, left: 66, right: 16, height: StyleSheet.hairlineWidth, backgroundColor: colors.line, zIndex: 1 },
  buttons: { paddingTop: 12, paddingHorizontal: 12, gap: 4 },
  skip: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  skipText: { fontFamily: fonts.medium },
});
