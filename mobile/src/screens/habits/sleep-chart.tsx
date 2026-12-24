import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { cubicBezier } from "react-native-reanimated";
import Svg, { Line } from "react-native-svg";

import type { IsoDate } from "@/components/controls/calendar-math";

import { Txt } from "~/components/text";
import { colors } from "~/theme";
import { motion } from "~/utils/motion";

import { type Bar, LAST, NIGHT, SHORT } from "./night-model";

type Props = { bars: Bar[]; line: { top: number; label: string }; picked: IsoDate | null; label: string; value: string; onPick: (date: IsoDate | null) => void };

export function SleepChart({ bars, line, picked, label, value, onPick }: Props) {
  const [width, setWidth] = useState(0);
  const dateAt = (x: number) => bars[Math.min(bars.length - 1, Math.max(0, Math.floor((x / width) * bars.length)))].date;
  // The page scrolls up and down, so only a sideways move picks nights
  const drag = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-6, 6])
    .failOffsetY([-10, 10])
    .onUpdate(({ x }) => onPick(dateAt(x)));
  const tap = Gesture.Tap()
    .runOnJS(true)
    .withTestId("nights")
    .onEnd(({ x }) => {
      const date = dateAt(x);
      onPick(date === picked ? null : date);
    });
  const step = (by: number) => {
    const next = bars[picked ? bars.findIndex(({ date }) => date === picked) + by : bars.length - 1];
    if (next) onPick(next.date);
  };
  const colorOf = ({ date, isShort }: Bar) => (picked && date !== picked ? "#d3d8e6" : picked || date === bars.at(-1)?.date ? LAST : isShort ? SHORT : NIGHT);
  const [gap, radius] = bars.length === 30 ? [3, 3] : bars.length === 14 ? [6, 6] : [12, 6];
  return (
    <GestureDetector gesture={Gesture.Race(drag, tap)}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: value }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => step(e.nativeEvent.actionName === "increment" ? 1 : -1)}
        onLayout={(e) => {
          setWidth(e.nativeEvent.layout.width);
        }}
        style={[styles.chart, { gap }]}
      >
        {bars.map((bar) => (
          <View key={bar.date} style={styles.grow}>
            {bar.height ? <Animated.View style={[styles.bar, move, { borderRadius: radius, top: `${bar.top}%`, height: `${bar.height}%`, backgroundColor: colorOf(bar) }]} /> : <View style={[styles.bar, styles.none, bar.date === picked && styles.nonePicked]} />}
          </View>
        ))}
        <View pointerEvents="none" style={[styles.line, { top: `${line.top}%` }]}>
          <Svg width="100%" height={2}>
            <Line x1="0" y1="1" x2="100%" y2="1" stroke={colors.chevron} strokeWidth={1.5} strokeDasharray="4 3" />
          </Svg>
          <Txt variant="caption" color={colors.closeIcon} style={styles.lineLabel}>
            {line.label}
          </Txt>
        </View>
      </View>
    </GestureDetector>
  );
}

const move = motion({ transitionProperty: ["top", "height"], transitionDuration: "400ms", transitionTimingFunction: cubicBezier(0.32, 0.72, 0, 1) });

const styles = StyleSheet.create({
  grow: { flex: 1 },
  chart: { height: 150, flexDirection: "row" },
  bar: { position: "absolute", left: 0, right: 0 },
  none: { bottom: 0, height: 3, backgroundColor: "#e2e2e1" },
  nonePicked: { backgroundColor: LAST },
  line: { position: "absolute", left: 0, right: 0, marginTop: -1 },
  lineLabel: { position: "absolute", right: 0, top: -18, paddingHorizontal: 4, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.86)" },
});
