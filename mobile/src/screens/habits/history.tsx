import { useMemo, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Rect, Text as SvgText } from "react-native-svg";

import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { dayStats } from "@/features/habits/model";
import { habitHistory, type HistoryDay } from "@/features/habits/overview-model";
import { dm } from "@/features/travel/model";

import { Card } from "~/components/card";
import { Chip } from "~/components/choices";
import { Txt } from "~/components/text";
import { capital, weekdayLower } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { LEVELS } from "./look";
import { type LoadedHabits, statusOn } from "./model";

const WEEKS = 26;
const STEP = 13;
const SIZE = 9.5;
const MONTHS = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];

// "Pół roku": the share of done habits, or one day picked with a finger
export function History({ data, habits, today }: { data: LoadedHabits; habits: LoadedHabits["habits"]; today: IsoDate }) {
  const [habitId, setHabitId] = useState<string | null>(null);
  const [day, setDay] = useState<IsoDate | null>(null);
  const habit = habits.find(({ id }) => id === habitId) ?? null;
  const { percent, weeks } = useMemo(() => habitHistory({ habits: data.habits, habit, checks: data.checks, today, weekStart: data.profile.weekStart }), [data, habit, today]);

  const [value, label] = day ? [valueOf(), `${weekdayLower(day)} ${dm(day)}`] : [percent === null ? "–" : `${percent}%`, habit ? "dni z odhaczonym nawykiem" : "odhaczonych nawyków"];
  function valueOf(): string {
    if (habit) return capital(statusOn(data, habit, day!, today));
    const { done, planned } = dayStats(data.habits, data.checks, day!, today);
    return planned ? `${done} z ${planned}` : "Poza planem";
  }

  const [width, setWidth] = useState(0);
  const dayAt = (x: number, y: number): IsoDate | null => {
    if (!width) return null;
    const step = width / WEEKS;
    const cell = weeks[clamp(x / step, WEEKS)]?.[clamp(y / step, 7)];
    return cell ? (cell.date > today ? today : cell.date) : null;
  };
  // The page scrolls up and down, so only a sideways move picks days
  const drag = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-6, 6])
    .failOffsetY([-10, 10])
    .onUpdate(({ x, y }) => setDay(dayAt(x, y)));
  const tap = Gesture.Tap()
    .runOnJS(true)
    .withTestId("history")
    .onEnd(({ x, y }) => {
      const next = dayAt(x, y);
      setDay((now) => (now === next ? null : next));
    });
  const step = (by: number) => {
    const next = addDays(day ?? today, day ? by : 0);
    if (next <= today && next >= weeks[0][0].date) setDay(next);
  };
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Txt style={styles.value}>{value}</Txt>
        <Txt variant="secondary" color={colors.secondary} style={styles.label}>
          {label}
        </Txt>
      </View>
      <GestureDetector gesture={Gesture.Race(drag, tap)}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Mapa 26 tygodni"
          accessibilityValue={{ text: `${label}: ${value}` }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) => step(e.nativeEvent.actionName === "increment" ? 1 : -1)}
          onLayout={(e) => {
            setWidth(e.nativeEvent.layout.width);
          }}
          style={styles.map}
        >
          <Cells weeks={weeks} today={today} day={day} />
        </View>
      </GestureDetector>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips} contentContainerStyle={styles.chipsBody} accessibilityRole="radiogroup" accessibilityLabel="Nawyk na mapie">
        {[null, ...habits].map((choice) => (
          <Chip
            key={choice?.id ?? "all"}
            role="radio"
            label={choice?.name ?? "Wszystkie"}
            isOn={habit?.id === choice?.id}
            onPress={() => {
              setHabitId(choice?.id ?? null);
              setDay(null);
            }}
          />
        ))}
      </ScrollView>
    </Card>
  );
}

const clamp = (value: number, count: number) => Math.min(count - 1, Math.max(0, Math.floor(value)));

function Cells({ weeks, today, day }: { weeks: HistoryDay[][]; today: IsoDate; day: IsoDate | null }) {
  const cells = useMemo(
    () =>
      weeks.flatMap((week, x) =>
        week.filter(({ date }) => date <= today).map(({ date, level }, y) => <Rect key={date} x={x * STEP} y={y * STEP + 0.5} width={SIZE} height={SIZE} rx={2} fill={LEVELS[level ?? 0]} />),
      ),
    [weeks, today],
  );
  const x = day ? weeks.findIndex((week) => week.some(({ date }) => date === day)) : -1;
  const y = x < 0 ? -1 : weeks[x].findIndex(({ date }) => date === day);
  return (
    <Svg width="100%" height="100%" viewBox="0 0 338 108">
      {cells}
      {x >= 0 && <Rect x={x * STEP - 0.4} y={y * STEP - 0.4} width={11.3} height={11.3} rx={2.5} fill="none" stroke={colors.text} strokeWidth={1.75} />}
      {weeks.map((week, i) => {
        const first = week.find(({ date }) => date.endsWith("-01"));
        // At the very edge the name would be cut off
        return first && i <= WEEKS - 2 ? (
          <SvgText key={first.date} x={i * STEP} y={106} fontSize={12} fontFamily={fonts.regular} fill={colors.secondary}>
            {MONTHS[Number(first.date.slice(5, 7)) - 1]}
          </SvgText>
        ) : null;
      })}
    </Svg>
  );
}

const styles = StyleSheet.create({
  card: { paddingTop: 14, paddingHorizontal: 16, paddingBottom: 16 },
  head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12, minHeight: 30 },
  value: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.6, fontVariant: ["tabular-nums"] },
  label: { flexShrink: 1, textAlign: "right" },
  map: { width: "100%", aspectRatio: 338 / 108, marginTop: 10 },
  chips: { marginHorizontal: -16, marginTop: 12, flexGrow: 0 },
  chipsBody: { gap: 8, paddingHorizontal: 16 },
});
