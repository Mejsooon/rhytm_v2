import type { LucideIcon } from "lucide-react-native";
import Activity from "lucide-react-native/icons/activity";
import Apple from "lucide-react-native/icons/apple";
import Folder from "lucide-react-native/icons/folder";
import GraduationCap from "lucide-react-native/icons/graduation-cap";
import Lock from "lucide-react-native/icons/lock";
import Moon from "lucide-react-native/icons/moon";
import Plane from "lucide-react-native/icons/plane";
import Wallet from "lucide-react-native/icons/wallet";
import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";

import { type GoalKey, GOALS, HEALTH_GOALS, modulesForGoals, SPORTS } from "@/features/onboarding/model";
import { LIMIT_INFO } from "@/features/plan/limits";

import { Card } from "~/components/card";
import { CheckMark, Chip } from "~/components/choices";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts, GUTTER, shadow } from "~/theme";

import { Footer, Heading, type StepProps, useBottomSpace, useTopSpace } from "./parts";

const ICONS: Record<GoalKey, LucideIcon> = { train: Activity, sleep: Moon, learn: GraduationCap, proj: Folder, money: Wallet, food: Apple, travel: Plane, pass: Lock };
const LIMIT = LIMIT_INFO.modules.limit;
// More than this many is a lot for a start
const MANY = 4;

export function GoalsStep({ draft, onChange, hasHealth, isFree, ...footer }: StepProps & { hasHealth: boolean; isFree: boolean }) {
  const top = useTopSpace();
  const bottom = useBottomSpace();
  const [isAtLimit, setAtLimit] = useState(false);
  const { goals, sports } = draft;

  function toggle(key: GoalKey) {
    const isOn = goals.includes(key);
    const next = isOn ? goals.filter((goal) => goal !== key) : [...goals, key];
    const isTooMany = !isOn && isFree && GOALS.find((goal) => goal.key === key)!.module !== null && modulesForGoals(next).length > LIMIT;
    setAtLimit(isTooMany);
    if (!isTooMany) onChange({ ...draft, goals: next });
  }

  const shown = GOALS.filter(({ key }) => hasHealth || !HEALTH_GOALS.includes(key));
  // Training opens its sports across both columns
  const wide = shown.filter(({ key }) => key === "train" && goals.includes(key));
  const narrow = shown.filter((goal) => !wide.includes(goal));
  const pairs = narrow.flatMap((goal, i) => (i % 2 ? [] : [narrow.slice(i, i + 2)]));
  const isMany = goals.length > MANY && !isAtLimit;
  const note = isAtLimit ? `Plan Free ma ${LIMIT} moduły do wyboru. Odznacz jeden z nich albo dołóż ten później w Pro. ${hasHealth ? "Trening, sen i hasła są" : "Hasła są"} bez limitu.` : undefined;
  return (
    <>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: top, paddingHorizontal: GUTTER, paddingBottom: bottom + (isAtLimit ? 180 : 96) }}>
        <Heading title="Co chcesz ogarnąć?">Wybierz dwie albo trzy rzeczy na start. Resztę dołożysz później.</Heading>
        <Card style={styles.name}>
          <Txt style={styles.nameLabel} importantForAccessibility="no" accessibilityElementsHidden>
            Mów mi
          </Txt>
          <TextInput
            accessibilityLabel="Mów mi"
            value={draft.name}
            onChangeText={(name) => onChange({ ...draft, name })}
            placeholder="np. Mejson"
            placeholderTextColor="#75757c"
            maxLength={40}
            autoComplete="given-name"
            textContentType="givenName"
            returnKeyType="done"
            style={styles.nameInput}
          />
        </Card>
        <View style={styles.goals}>
          {wide.map(({ key, title }) => (
            <View key={key} style={[styles.goal, styles.on]}>
              <Press accessibilityState={{ selected: true }} accessibilityLabel={title} onPress={() => toggle(key)} style={[styles.face, styles.wideFace]}>
                <Activity size={22} color={colors.tabLabel} strokeWidth={1.8} />
                <Txt style={[styles.title, styles.wideTitle]}>{title}</Txt>
                <CheckMark isOn />
              </Press>
              <View style={styles.sports}>
                <Txt variant="secondary" color={colors.secondary}>
                  Co trenujesz?
                </Txt>
                <View style={styles.chips}>
                  {SPORTS.map((sport) => {
                    const isOn = sports.includes(sport);
                    return <Chip key={sport} label={sport} isOn={isOn} onPress={() => onChange({ ...draft, sports: isOn ? sports.filter((other) => other !== sport) : [...sports, sport] })} />;
                  })}
                </View>
              </View>
            </View>
          ))}
          {pairs.map((pair) => (
            <View key={pair[0].key} style={styles.pair}>
              {pair.map(({ key, title }) => {
                const isOn = goals.includes(key);
                const Icon = ICONS[key];
                return (
                  <View key={key} style={[styles.goal, styles.half, isOn && styles.on]}>
                    <Press accessibilityState={{ selected: isOn }} accessibilityLabel={title} onPress={() => toggle(key)} style={styles.face}>
                      <Icon size={22} color={colors.tabLabel} strokeWidth={1.8} />
                      <Txt style={styles.title}>{title}</Txt>
                      <View style={styles.check}>
                        <CheckMark isOn={isOn} />
                      </View>
                    </Press>
                  </View>
                );
              })}
              {pair.length === 1 && <View style={styles.half} />}
            </View>
          ))}
        </View>
        {!hasHealth && (
          <Txt variant="secondary" color={colors.secondary} style={styles.note}>
            Trening, sen i odżywianie dołożysz po włączeniu danych o zdrowiu w Ustawieniach, w zakładce Konto.
          </Txt>
        )}
        {isMany && (
          <Txt variant="secondary" color={colors.secondary} accessibilityLiveRegion="polite" style={styles.note}>
            To sporo na start. Nic nie szkodzi, ale łatwiej zacząć od trzech.
          </Txt>
        )}
      </KeyboardAwareScrollView>
      <Footer note={note} {...footer} />
    </>
  );
}

const styles = StyleSheet.create({
  name: { marginTop: 16, flexDirection: "row", alignItems: "center", minHeight: 56, paddingHorizontal: 18 },
  nameLabel: { width: 84, fontFamily: fonts.medium },
  nameInput: { flex: 1, minWidth: 0, height: 54, padding: 0, fontFamily: fonts.regular, fontSize: 17, color: colors.text, outlineWidth: 0 },
  goals: { paddingTop: 14, gap: 10 },
  pair: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
  goal: { backgroundColor: colors.card, borderRadius: 22, boxShadow: shadow.card },
  on: { boxShadow: `0 0 0 2px ${colors.green}` },
  face: { minHeight: 92, padding: 14, justifyContent: "space-between", gap: 12 },
  wideFace: { minHeight: 54, flexDirection: "row", alignItems: "center", paddingRight: 12 },
  title: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 19, letterSpacing: -0.18 },
  wideTitle: { flex: 1 },
  check: { position: "absolute", right: 12, top: 12 },
  sports: { paddingHorizontal: 14, paddingBottom: 14, gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  note: { paddingTop: 12, paddingHorizontal: 4 },
});
