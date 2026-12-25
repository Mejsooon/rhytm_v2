import { useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { Project } from "@/features/projects/model";

import { Card } from "~/components/card";
import { Txt } from "~/components/text";
import { Scrub } from "~/screens/learn/scrub";
import { tasksText } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { chartOf, colorOf, type ProjectState } from "./model";

const HEIGHT = 130;

// How many tasks were left day by day, and whether it goes fast enough
export function Burndown({ project, state, today }: { project: Project; state: ProjectState; today: IsoDate }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const chart = chartOf(project, state, today);
  if (!chart) return null;
  const { count, at, fact, forecast, needed, now, startText, endText, about } = chart;
  // The chart could have become shorter
  const index = picked === null ? null : Math.min(picked, count - 1);
  const shown = index === null ? null : at(index);
  const line = (points: [number, number][]) => points.map(([x, y], i) => `${i ? "L" : "M"}${((x / 100) * width).toFixed(1)} ${((y / 100) * HEIGHT).toFixed(1)}`).join("");
  const color = colorOf(project);
  return (
    <Card style={styles.card}>
      <Txt variant="secondary" color={colors.secondary} style={styles.label}>
        {shown?.label ?? "Zostało zadań"}
      </Txt>
      <Txt style={styles.count}>{shown?.left ?? state.open}</Txt>
      <Scrub count={count} picked={index} about={about} text={shown ? `${shown.label}, ${tasksText(shown.left)}` : ""} testId="burndown" style={styles.chart} onPick={setPicked}>
        <View style={StyleSheet.absoluteFill} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {width > 0 && (
            <Svg width={width} height={HEIGHT}>
              <Path d={`${line(fact)}V${HEIGHT}H0Z`} fill={`${color}24`} />
              <Path d={line(needed)} stroke="#a1a1aa" strokeWidth={1.5} strokeDasharray="1 5" strokeLinecap="round" fill="none" />
              <Path d={line(fact)} stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" fill="none" />
              {forecast && <Path d={line(forecast)} stroke={state.key === "risk" ? colors.now : colors.text} strokeWidth={2} strokeDasharray="5 5" strokeLinecap="round" fill="none" />}
            </Svg>
          )}
          {shown && <View style={[styles.picked, { left: `${shown.x}%` }]} />}
        </View>
      </Scrub>
      <View style={styles.dates}>
        <Txt style={styles.tiny} color={colors.secondary}>
          {startText}
        </Txt>
        <View style={[styles.now, { left: `${now}%` }]}>
          <Txt style={[styles.tiny, styles.nowText]} color={colors.now}>
            dziś
          </Txt>
        </View>
        <Txt style={styles.tiny} color={colors.secondary}>
          {endText}
        </Txt>
      </View>
      <View style={styles.legend}>
        {forecast && <Mark color={state.key === "risk" ? colors.now : colors.text} dash="5 4" text="w tym tempie" />}
        <Mark color="#a1a1aa" dash="1 4" text="żeby zdążyć" />
      </View>
    </Card>
  );
}
const Mark = ({ color, dash, text }: { color: string; dash: string; text: string }) => (
  <View style={styles.mark}>
    <Svg width={16} height={2}>
      <Path d="M1 1H15" stroke={color} strokeWidth={2} strokeDasharray={dash} strokeLinecap="round" />
    </Svg>
    <Txt style={styles.tiny} color={colors.secondary}>
      {text}
    </Txt>
  </View>
);

const styles = StyleSheet.create({
  card: { borderRadius: 28, padding: 16, marginTop: 12 },
  label: { fontSize: 15, lineHeight: 20 },
  count: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 36, letterSpacing: -0.84, paddingBottom: 8, fontVariant: ["tabular-nums"] },
  chart: { height: HEIGHT, borderBottomWidth: 1, borderColor: colors.line },
  picked: { position: "absolute", top: 0, bottom: 0, width: 1.5, backgroundColor: colors.text },
  dates: { flexDirection: "row", justifyContent: "space-between", paddingTop: 6 },
  tiny: { fontSize: 12, lineHeight: 16 },
  now: { position: "absolute", top: 6, width: 40, marginLeft: -20, alignItems: "center" },
  nowText: { fontFamily: fonts.bold },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4, paddingTop: 10 },
  mark: { flexDirection: "row", alignItems: "center", gap: 6 },
});
