import { useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Line } from "react-native-svg";

import { Card } from "~/components/card";
import { Chip } from "~/components/choices";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { COURSES, READING } from "./look";
import { weekChart } from "./model";
import { useLearn } from "./provider";
import { Scrub } from "./scrub";

const CHART = 104;
const SPACE = 2;

export function WeekCard() {
  const { data, openGoal } = useLearn();
  const [picked, setPicked] = useState<number | null>(null);
  const { head, bars, norm, legend, about } = weekChart(data, picked);
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View style={styles.grow}>
          <Txt color={colors.secondary} style={styles.label}>
            {head.label}
          </Txt>
          <Txt numberOfLines={1} adjustsFontSizeToFit style={styles.value}>
            {head.value}
          </Txt>
          <Txt variant="secondary" color={colors.secondary}>
            {head.note}
          </Txt>
        </View>
        <Chip isStrong label={`Cel ${data.goalHours} h`} onPress={openGoal} />
      </View>
      <Scrub count={bars.length} picked={picked} about={about} text={`${head.label}: ${head.value}, ${head.note}`} testId="learn-week" style={styles.chart} onPick={setPicked}>
        {bars.map(({ date, courses, reading }, i) => (
          <View key={date} style={[styles.column, picked !== null && picked !== i && styles.faded]}>
            {reading > 0 && <View style={[styles.bar, { height: reading * CHART, backgroundColor: READING }]} />}
            {courses > 0 && <View style={[styles.bar, { height: Math.max(SPACE, courses * CHART - (reading > 0 ? SPACE : 0)), backgroundColor: COURSES }]} />}
            {courses + reading === 0 && <View style={[styles.bar, styles.none]} />}
          </View>
        ))}
        <View pointerEvents="none" style={[styles.norm, { bottom: norm * CHART }]}>
          <Dashes />
        </View>
      </Scrub>
      <View style={styles.days} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {bars.map(({ date, label }) => (
          <Txt key={date} variant="caption" color={label === "dziś" ? colors.now : colors.secondary} style={[styles.day, label === "dziś" && styles.today]}>
            {label}
          </Txt>
        ))}
      </View>
      <View style={styles.legend}>
        <Key text={legend.courses} color={COURSES} />
        <Key text={legend.reading} color={READING} />
        <Key text={legend.norm} />
      </View>
    </Card>
  );
}

const Key = ({ text, color }: { text: string; color?: string }) => (
  <View style={styles.key}>
    {color ? (
      <View style={[styles.dot, { backgroundColor: color }]} />
    ) : (
      <View style={styles.dash}>
        <Dashes />
      </View>
    )}
    <Txt variant="caption" color={colors.secondary}>
      {text}
    </Txt>
  </View>
);
const Dashes = () => (
  <Svg width="100%" height={2}>
    <Line x1="0" y1="1" x2="100%" y2="1" stroke="#6b6b73" strokeWidth={1.5} strokeDasharray="4 3" />
  </Svg>
);

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  card: { paddingTop: 16, paddingHorizontal: 16, paddingBottom: 14, borderRadius: 28 },
  head: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  label: { fontSize: 15, lineHeight: 20 },
  value: { fontFamily: fonts.bold, fontSize: 38, lineHeight: 44, letterSpacing: -1.29, fontVariant: ["tabular-nums"] },
  chart: { height: CHART, flexDirection: "row", alignItems: "flex-end", gap: 10, marginTop: 16 },
  column: { flex: 1, gap: SPACE },
  faded: { opacity: 0.35 },
  bar: { borderRadius: 6 },
  none: { height: 4, backgroundColor: "#d8d8da" },
  norm: { position: "absolute", left: 0, right: 0, marginBottom: -1 },
  days: { flexDirection: "row", gap: 10, paddingTop: 6 },
  day: { flex: 1, textAlign: "center" },
  today: { fontFamily: fonts.bold },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4, paddingTop: 12 },
  key: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 9, height: 9, borderRadius: 3 },
  dash: { width: 14 },
});
