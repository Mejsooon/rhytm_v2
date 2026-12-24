import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

import { dm } from "@/features/travel/model";

import { Card, Dot } from "~/components/card";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { eightWeeks, hoursOf, lengthText } from "./model";
import { useSport } from "./provider";

const LAST = 7;

// Hours of the last weeks, by sport. A tap or a sideways move shows one of them.
export function WeeksChart() {
  const { sport } = useSport();
  const [picked, setPicked] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const { bars, average, legend } = eightWeeks(sport);
  const most = Math.max(1, ...bars.map(({ minutes }) => minutes));
  const bar = picked === null ? null : bars[picked];

  const at = (x: number) => Math.min(LAST, Math.max(0, Math.floor((x / width) * 8)));
  const drag = Gesture.Pan().runOnJS(true).activeOffsetX([-6, 6]).failOffsetY([-10, 10]).onUpdate(({ x }) => setPicked(at(x)));
  const tap = Gesture.Tap().runOnJS(true).withTestId("weeks").onEnd(({ x }) => setPicked((now) => (now === at(x) ? null : at(x))));
  const step = (by: number) => setPicked((now) => Math.min(LAST, Math.max(0, now === null ? LAST : now + by)));

  const total = hoursOf(bar ? bar.minutes : average);
  const what = !bar ? "średnio na tydzień" : picked === LAST ? "w tym tygodniu" : `tydzień od ${dm(bar.from)}`;
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Txt style={styles.total}>{total}</Txt>
        <Txt variant="secondary" color={colors.secondary}>
          {what}
        </Txt>
      </View>
      <GestureDetector gesture={Gesture.Race(drag, tap)}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Czas treningów w ostatnich 8 tygodniach"
          accessibilityValue={{ text: `${total} ${what}` }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) => step(e.nativeEvent.actionName === "increment" ? 1 : -1)}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          style={styles.chart}
        >
          {bars.map(({ from, segments }, i) => (
            <View key={from} style={[styles.bar, picked !== null && picked !== i && styles.faded]}>
              {segments.map(({ name, color, minutes }) => (
                <View key={name} style={[styles.segment, { height: `${(minutes / most) * 100}%` }]}>
                  <View style={[styles.fill, { backgroundColor: color }]} />
                </View>
              ))}
            </View>
          ))}
        </View>
      </GestureDetector>
      <View style={styles.legend}>
        {legend.map(({ name, color }) => {
          const minutes = bar?.segments.find((segment) => segment.name === name)?.minutes;
          return (
            <View key={name} style={styles.name}>
              <Dot color={color} />
              <Txt variant="secondary" color={colors.secondary} numberOfLines={1} style={styles.grow}>
                {name}
              </Txt>
              {bar && (
                <Txt variant="secondary" color={colors.secondary} style={styles.strong}>
                  {minutes ? lengthText(minutes * 60) : "–"}
                </Txt>
              )}
            </View>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  strong: { fontFamily: fonts.semibold, fontVariant: ["tabular-nums"] },
  card: { padding: 16, marginTop: 12 },
  head: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  total: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.6 },
  chart: { height: 128, flexDirection: "row", gap: 8, marginTop: 14, marginBottom: 12 },
  // The first sport stands at the bottom
  bar: { flex: 1, flexDirection: "column-reverse" },
  faded: { opacity: 0.35 },
  segment: { paddingTop: 2 },
  fill: { flex: 1, borderRadius: 4 },
  legend: { flexDirection: "row", flexWrap: "wrap", rowGap: 6, columnGap: 14 },
  name: { width: "47%", flexDirection: "row", alignItems: "center", gap: 7 },
});
