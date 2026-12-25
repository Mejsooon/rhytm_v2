import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Line } from "react-native-svg";

import { formatMoney } from "@/features/money/model";

import { Card } from "~/components/card";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { chartOf, compareText, headline, monthWord, paceText } from "./model";
import { useMoney } from "./provider";

const IN_LIMIT = "#7fae8d";
const OVER = "#d9836f";
const FIXED = "#dccb94";
const TRIPS = "#6fa9b8";
const CHART = 112;
// How far from its top a bar higher than the chart fades out
const FADE = 22;
const px = (part: number) => part * CHART;

// What is left and the spending of every day. A tap or a sideways move shows one day, a second tap goes back.
export function MonthCard() {
  const { data, stats } = useMoney();
  const [picked, setPicked] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const { days, limit, most, hasTrips } = chartOf(stats);
  const { label, value, note } = headline(data, stats, picked);
  const pace = paceText(data, stats);
  const compared = compareText(data, stats);
  const last = days.length - 1;
  const at = (x: number) => Math.min(last, Math.max(0, Math.floor((x / width) * days.length)));
  const drag = Gesture.Pan().runOnJS(true).activeOffsetX([-6, 6]).failOffsetY([-10, 10]).onUpdate(({ x }) => setPicked(at(x)));
  const tap = Gesture.Tap().runOnJS(true).withTestId("money-days").onEnd(({ x }) => setPicked((shown) => (shown === at(x) ? null : at(x))));
  const legend = [["w limicie", IN_LIMIT], ["ponad", OVER], ["stałe", FIXED], ...(hasTrips ? [["podróże", TRIPS]] : [])];
  return (
    <Card style={styles.card}>
      <Txt color={colors.secondary} style={styles.label}>
        {label}
      </Txt>
      <Txt numberOfLines={1} adjustsFontSizeToFit style={styles.value}>
        {value}
      </Txt>
      <Txt variant="secondary" color={colors.secondary} numberOfLines={2} style={styles.note}>
        {note}
      </Txt>
      <GestureDetector gesture={Gesture.Race(drag, tap)}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`Wydatki dziennie, ${monthWord(data.month)}. Najwięcej: ${formatMoney(most, data.currency)}`}
          accessibilityValue={{ text: `${label}: ${value}, ${note}` }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) => setPicked((shown) => Math.min(last, Math.max(0, shown === null ? stats.day - 1 : shown + (e.nativeEvent.actionName === "increment" ? 1 : -1))))}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          style={styles.chart}
        >
          {days.map(({ free, fixed, trips, isCut, isOver, isAhead }, i) => {
            const isFaded = picked !== null && picked !== i;
            if (isAhead) return <View key={i} style={[styles.column, styles.ahead, picked === i && styles.aheadPicked]} />;
            return (
              <View key={i} style={[styles.column, isFaded && styles.faded]}>
                {trips > 0 && (isCut ? <LinearGradient colors={["#6fa9b800", TRIPS]} locations={[0, Math.min(1, FADE / px(trips))]} style={[styles.bar, { height: px(trips) }]} /> : <View style={[styles.bar, { height: Math.max(3, px(trips)), backgroundColor: TRIPS }]} />)}
                {free > 0 && <View style={[styles.bar, { height: Math.max(3, px(free)), backgroundColor: isOver ? OVER : IN_LIMIT }]} />}
                {free === 0 && fixed === 0 && trips === 0 && <View style={[styles.bar, styles.none]} />}
                {fixed > 0 && <View style={[styles.bar, { height: px(fixed), backgroundColor: FIXED }]} />}
              </View>
            );
          })}
          {limit !== null && (
            <View pointerEvents="none" style={[styles.limit, { bottom: px(limit) }]}>
              <Dashes />
            </View>
          )}
        </View>
      </GestureDetector>
      <View style={styles.axis}>
        <Txt variant="caption" color={colors.secondary}>
          {stats.past || stats.day > 3 ? "1" : ""}
        </Txt>
        {!stats.past && (
          <Txt variant="caption" style={[styles.today, { left: `${((stats.day - 0.5) / stats.days) * 100}%` }]}>
            dziś
          </Txt>
        )}
        <Txt variant="caption" color={colors.secondary}>
          {stats.past || stats.daysLeft > 3 ? String(stats.days) : ""}
        </Txt>
      </View>
      <View style={styles.legend}>
        {legend.map(([name, color]) => (
          <View key={name} style={styles.item}>
            <View style={[styles.dot, { backgroundColor: color }]} />
            <Txt variant="caption" color={colors.secondary}>
              {name}
            </Txt>
          </View>
        ))}
        {stats.dayLimit !== null && (
          <View style={[styles.item, styles.end]}>
            <View style={styles.dash}>
              <Dashes />
            </View>
            <Txt variant="caption" color={colors.secondary}>
              {`limit dnia ${formatMoney(stats.dayLimit, data.currency, 0)}`}
            </Txt>
          </View>
        )}
      </View>
      <View style={styles.pace}>
        <Txt variant="secondary" color={pace.color} style={styles.strong}>
          {pace.text}
        </Txt>
        {compared && (
          <Txt variant="secondary" color={colors.secondary} style={styles.compared}>
            {compared}
          </Txt>
        )}
      </View>
    </Card>
  );
}

const Dashes = () => (
  <Svg width="100%" height={2}>
    <Line x1="0" y1="1" x2="100%" y2="1" stroke={colors.chevron} strokeWidth={1.5} strokeDasharray="4 3" />
  </Svg>
);

const styles = StyleSheet.create({
  card: { paddingTop: 18, paddingHorizontal: 16, paddingBottom: 14, borderRadius: 28 },
  label: { fontSize: 15, lineHeight: 20 },
  value: { fontFamily: fonts.bold, fontSize: 42, lineHeight: 48, letterSpacing: -1.43, fontVariant: ["tabular-nums"] },
  note: { height: 38 },
  chart: { height: CHART, flexDirection: "row", alignItems: "flex-end", gap: 3, marginTop: 14 },
  column: { flex: 1, gap: 1.5 },
  faded: { opacity: 0.35 },
  bar: { borderRadius: 3 },
  none: { height: 3, backgroundColor: "#cfcfd3" },
  ahead: { height: 4, borderRadius: 3, backgroundColor: "#e6e6e5" },
  aheadPicked: { backgroundColor: colors.chevron },
  limit: { position: "absolute", left: 0, right: 0, marginBottom: -1 },
  axis: { flexDirection: "row", justifyContent: "space-between", paddingTop: 6 },
  today: { position: "absolute", top: 6, fontFamily: fonts.bold, transform: [{ translateX: "-50%" }] },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4, paddingTop: 10, paddingBottom: 12 },
  item: { flexDirection: "row", alignItems: "center", gap: 6 },
  end: { marginLeft: "auto" },
  dot: { width: 9, height: 9, borderRadius: 3 },
  dash: { width: 14 },
  pace: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: 12 },
  compared: { paddingTop: 4 },
  strong: { fontFamily: fonts.semibold },
});
