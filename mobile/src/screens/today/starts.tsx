// Days without a plan: a free day, a new account and the moment before the data comes.
import { useEffect, useState } from "react";
import { type DimensionValue, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";

import { templateBlocks } from "@/features/today/flow-model";
import type { FirstStepKey } from "@/features/today/first-steps-model";
import { todaySuggestions } from "@/features/today/slots-model";
import { plPlural } from "@/features/sport/model";

import { Card, CardList, Dot, Row } from "~/components/card";
import { CheckMark, Chip } from "~/components/choices";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { colorOf, type Day, HABIT_COLOR, type LoadedDay } from "./day";
import { Chevron } from "./sections";
import type { Actions } from "./use-actions";
import { lastWeekday, spanText, weekdayName } from "./words";

type Props = { data: LoadedDay; day: Day; actions: Actions };

export function FreeDay({ data, day, actions, onTemplate }: Props & { onTemplate: () => void }) {
  // Counted once: an added block is on today already, so it would lose its row with "Dodane"
  const [suggestions] = useState(() => todaySuggestions({ blocks: day.blocks, habits: data.habits, checks: data.checks, weekStart: data.profile.weekStart, today: day.today, nowMin: day.nowMin }));
  const [added, setAdded] = useState<Record<string, (() => void) | undefined>>({});
  const template = templateBlocks(data.occurrences, day.today);
  if (suggestions.length + template.length === 0) return null;
  const forget = (key: string) => setAdded((now) => Object.fromEntries(Object.entries(now).filter(([other]) => other !== key)));
  return (
    <CardList inset={37}>
      {suggestions.map((s) => {
        const undo = added[s.key];
        const label = undo ? "Dodane" : "Dodaj";
        return (
          <Row
            key={s.key}
            title={s.title}
            detail={undo ? spanText(s.startMin, s.durationMin, data.profile.clock) : s.meta.replaceAll(" · ", ", ")}
            leading={<Dot color={s.habitId ? HABIT_COLOR : colorOf(data, s.categoryId)} />}
            trailing={
              <Chip
                label={label}
                isOn={undo !== undefined}
                accessibilityLabel={undo ? `Usuń z dziś: ${s.title}` : `Dodaj na dziś: ${s.title}`}
                onPress={undo ?? (() => void actions.addSuggestion(s, (back) => setAdded((now) => ({ ...now, [s.key]: back })), () => forget(s.key)))}
              />
            }
          />
        );
      })}
      {template.length > 0 && (
        <Row
          key="template"
          title={`Z szablonu „${weekdayName(day.today)}”`}
          detail={`${plPlural(template.length, "blok", "bloki", "bloków")} jak w ${lastWeekday(day.today)}`}
          leading={<View style={styles.noDot} />}
          trailing={<Chevron />}
          onPress={onTemplate}
        />
      )}
    </CardList>
  );
}

const STEPS: Record<FirstStepKey, { title: string; detail: string }> = {
  blok: { title: "Dodaj pierwszy blok", detail: "Czas i zadania na ten czas" },
  nawyk: { title: "Utwórz pierwszy nawyk", detail: "Codziennie albo w wybrane dni" },
  sen: { title: "Zapisz pierwszą noc", detail: "Godzina zaśnięcia i pobudki" },
  trening: { title: "Zapisz trening", detail: "Pojawi się też w kalendarzu" },
  push: { title: "Włącz przypomnienia", detail: "5 minut przed blokiem i nawykiem" },
};

export function firstStepsOf({ firstSteps: { done }, hasHealth }: Pick<LoadedDay, "firstSteps" | "hasHealth">) {
  const steps = (Object.keys(STEPS) as FirstStepKey[]).filter((key) => key in done && (hasHealth || key !== "sen"));
  return { steps, doneCount: steps.filter((key) => done[key]).length };
}

export function FirstSteps({ data, day, actions, onStep }: Props & { onStep: (step: FirstStepKey) => void }) {
  // Changed here at once, until the data says something new: "Pomoc i opinie" can also bring the list back
  const { hidden } = data.firstSteps;
  const [shown, setShown] = useState({ from: hidden, isHidden: hidden });
  if (shown.from !== hidden) setShown({ from: hidden, isHidden: hidden });
  const { isHidden } = shown;
  const setHidden = (next: boolean) => setShown({ from: hidden, isHidden: next });
  const { steps, doneCount } = firstStepsOf(data);
  if (isHidden) {
    return (
      <Card style={styles.hidden}>
        <Txt variant="secondary" color={colors.secondary} style={styles.grow}>
          Lista „Pierwsze kroki” jest ukryta. Wrócisz do niej z menu Pomoc i opinie.
        </Txt>
        <Chip label="Pokaż" onPress={() => void actions.hideSteps(false, () => setHidden(false))} />
      </Card>
    );
  }
  return (
    <Card style={styles.steps}>
      <View style={styles.stepsHead}>
        <View style={styles.stepsTitle}>
          <Txt accessibilityRole="header" style={styles.stepsName}>
            Pierwsze kroki
          </Txt>
          <Txt variant="secondary" color={colors.secondary}>{`${doneCount} z ${steps.length}`}</Txt>
        </View>
        <View style={styles.progress} accessible accessibilityRole="progressbar" accessibilityLabel="Pierwsze kroki" accessibilityValue={{ min: 0, max: steps.length, now: doneCount }}>
          {steps.map((key, i) => (
            <View key={key} style={[styles.part, i < doneCount && styles.partDone]} />
          ))}
        </View>
      </View>
      {steps.map((key, i) => (
        <View key={key}>
          {i > 0 && <View style={styles.line} />}
          <Row {...STEPS[key]} accessibilityLabel={`${STEPS[key].title}${day.steps[key] ? ", zrobione" : ""}`} leading={<CheckMark isOn={day.steps[key] ?? false} />} trailing={<Chevron />} onPress={() => onStep(key)} />
        </View>
      ))}
      {doneCount === steps.length && (
        <Txt variant="secondary" color={colors.secondary} style={styles.ready}>
          Gotowe. Możesz ukryć tę listę.
        </Txt>
      )}
      <Press onPress={() => void actions.hideSteps(true, () => setHidden(true))} style={styles.hide}>
        <Txt color={colors.secondary} style={styles.hideText}>
          Ukryj listę
        </Txt>
      </Press>
    </Card>
  );
}

function Bone({ width = "100%", height, top = 0, round = 8 }: { width?: DimensionValue; height: number; top?: number; round?: number }) {
  const [isFaint, setFaint] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setFaint((now) => !now), 1000);
    return () => clearInterval(timer);
  }, []);
  return <Animated.View style={[pulse, { width, height, marginTop: top, borderRadius: round, backgroundColor: "#e7e7e6", opacity: isFaint ? 0.45 : 1 }]} />;
}

const FOUR = [0, 1, 2, 3];

export function Loading() {
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Wczytujemy Twój dzień">
      <Card style={styles.loadNow}>
        <View style={styles.grow}>
          <Bone width="40%" height={14} />
          <Bone width="78%" height={24} top={10} />
          <Bone width="56%" height={14} top={10} />
        </View>
        <Bone width={78} height={78} round={39} />
      </Card>
      <Card style={styles.loadNumbers}>
        <Bone height={12} />
        <View style={styles.loadStats}>
          {FOUR.map((i) => (
            <View key={i} style={styles.grow}>
              <Bone height={20} />
              <Bone width="70%" height={11} top={8} />
            </View>
          ))}
        </View>
      </Card>
      <View style={styles.loadTitle}>
        <Bone width={150} height={22} />
      </View>
      <CardList inset={84}>
        {FOUR.map((i) => (
          <View key={i} style={styles.loadRow}>
            <View style={styles.loadTime}>
              <Bone width={42} height={14} />
            </View>
            <View style={styles.grow}>
              <Bone width={`${[62, 48, 70, 54][i]}%`} height={15} />
              <Bone width={`${[40, 56, 36, 46][i]}%`} height={12} top={7} />
            </View>
          </View>
        ))}
      </CardList>
    </View>
  );
}

const pulse = { transitionProperty: "opacity", transitionDuration: "1000ms", transitionTimingFunction: "ease-in-out" } as const;

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  noDot: { width: 9 },
  hidden: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingVertical: 9, paddingHorizontal: 16 },
  steps: { paddingTop: 16, paddingBottom: 4 },
  stepsHead: { paddingHorizontal: 16, paddingBottom: 8 },
  stepsTitle: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  stepsName: { fontFamily: fonts.semibold, fontSize: 17 },
  progress: { flexDirection: "row", gap: 4, paddingTop: 12 },
  part: { flex: 1, height: 6, borderRadius: 3, backgroundColor: "#e3e8e4" },
  partDone: { backgroundColor: colors.green },
  line: { position: "absolute", top: 0, left: 54, right: 16, height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  ready: { paddingTop: 8, paddingHorizontal: 16 },
  hide: { height: 44, alignItems: "center", justifyContent: "center" },
  hideText: { fontFamily: fonts.medium, fontSize: 15 },
  loadNow: { flexDirection: "row", alignItems: "center", gap: 16, padding: 20 },
  loadNumbers: { padding: 20, marginTop: 12 },
  loadStats: { flexDirection: "row", gap: 16, paddingTop: 22 },
  loadTitle: { paddingTop: 32, paddingHorizontal: 4, paddingBottom: 14 },
  loadRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 9 },
  loadTime: { width: 56 },
});
