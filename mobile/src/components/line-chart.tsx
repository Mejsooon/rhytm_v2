import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Line, Polyline } from "react-native-svg";

import { fonts } from "~/theme";

import { Txt } from "./text";

const HEIGHT = 150;

// In percent of the height, with a margin above and below; `isLessUp`: the smallest value at the top
export function heights(values: number[], isLessUp?: boolean): number[] {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  if (high === low) return values.map(() => 50);
  return values.map((value) => {
    const part = (value - low) / (high - low);
    return isLessUp ? 12 + part * 76 : 88 - part * 76;
  });
}

type Props = { tops: number[]; color: string; picked: number | null; onPick: (index: number | null) => void; label: string; value: string };

// A tap or a sideways move shows one of the points
export function LineChart({ tops, color, picked, onPick, label, value }: Props) {
  const [width, setWidth] = useState(0);
  const count = tops.length;
  const last = count - 1;
  const at = (x: number) => Math.min(last, Math.max(0, Math.floor((x / width) * count)));
  // The page scrolls up and down, so only a sideways move picks
  const drag = Gesture.Pan().runOnJS(true).activeOffsetX([-6, 6]).failOffsetY([-10, 10]).onUpdate(({ x }) => onPick(at(x)));
  const tap = Gesture.Tap().runOnJS(true).withTestId("line-chart").onEnd(({ x }) => onPick(at(x) === picked ? null : at(x)));
  const xOf = (index: number) => ((index + 0.5) / count) * width;
  const yOf = (index: number) => (tops[index] / 100) * HEIGHT;
  const shown = picked ?? last;
  return (
    <GestureDetector gesture={Gesture.Race(drag, tap)}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: value }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => onPick(Math.min(last, Math.max(0, shown + (e.nativeEvent.actionName === "increment" ? 1 : -1))))}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={styles.chart}
      >
        {width > 0 && (
          <>
            <Svg width={width} height={HEIGHT} style={styles.lines}>
              {picked !== null && <Line x1={xOf(picked)} x2={xOf(picked)} y1={0} y2={HEIGHT} stroke="#b4b4ba" strokeWidth={1} />}
              <Polyline points={tops.map((_, i) => `${xOf(i)},${yOf(i)}`).join(" ")} fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
            <View style={[styles.dot, { left: xOf(shown) - 6, top: yOf(shown) - 6, backgroundColor: color }]} />
          </>
        )}
      </View>
    </GestureDetector>
  );
}

const LABELED = 130;
// `points` with their values written above; `label` empty: only a dot
export function LabeledLine({ tops, labels, line, dot, about }: { tops: number[]; labels: string[]; line: string; dot: string; about: string }) {
  const [width, setWidth] = useState(0);
  const xOf = (index: number) => ((index + 0.5) / tops.length) * width;
  const yOf = (index: number) => (tops[index] / 100) * LABELED;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={about} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={styles.labeled}>
      {width > 0 && (
        <>
          <Svg width={width} height={LABELED} style={styles.lines}>
            <Polyline points={tops.map((_, i) => `${xOf(i)},${yOf(i)}`).join(" ")} fill="none" stroke={line} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
          {tops.map((_, i) => (
            <View key={i} style={[styles.point, { left: xOf(i) - 22, top: yOf(i) - 28 }]}>
              <Txt variant="caption" style={styles.pointText}>
                {labels[i]}
              </Txt>
              <View style={[styles.pointDot, { backgroundColor: dot }]} />
            </View>
          ))}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { height: HEIGHT },
  labeled: { height: LABELED },
  lines: { position: "absolute", left: 0, top: 0, overflow: "visible" },
  dot: { position: "absolute", width: 12, height: 12, borderRadius: 6, borderWidth: 2.5, borderColor: "#ffffff", boxShadow: "0 0 0 1px rgba(24,24,27,0.08)" },
  point: { position: "absolute", width: 44, height: 32, alignItems: "center", justifyContent: "space-between" },
  pointText: { fontFamily: fonts.semibold, lineHeight: 16 },
  pointDot: { width: 8, height: 8, borderRadius: 4 },
});
