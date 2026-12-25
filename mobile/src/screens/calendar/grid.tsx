import Check from "lucide-react-native/icons/check";
import Minus from "lucide-react-native/icons/minus";
import { memo, useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { type AnimatedRef, cubicBezier, Easing, type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, clampDay } from "@/features/calendar/view-range";
import { dm } from "@/features/travel/model";

import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { type Clock, blocksText, clockText, joined, weekdayName } from "~/screens/today/words";
import { colors, fonts } from "~/theme";
import { motion } from "~/utils/motion";

import { Ghost, HOUR, type Lift, useLift } from "./lift";
import { backgroundOf, BLACK, hourText, infoColors, isCrossed, labelOf, letters, longDay, mix, timesOf, WHITE } from "./look";
import { type Calendar, type CalendarDay, dayBars, dayIndex, daySummary, type Info, isDone, type Placed, weekOf } from "./model";

const AXIS_LEFT = 48;
const AXIS_RIGHT = 8;
const AXIS_TOP = 14;
const AXIS_HEIGHT = 24 * HOUR;
export const STRIP_HEIGHT = 71;
const STRIP_MARGIN = 10;
const HEAD_MARGIN = 20;
const HOURS = Array.from({ length: 25 }, (_, i) => i);
const CURVE = { duration: 380, easing: Easing.bezier(0.22, 0.9, 0.3, 1) };
// How much of its speed a swipe keeps after the finger is gone, in seconds
const FLING = 0.18;

type GridProps = {
  calendar: Calendar;
  clock: Clock;
  weekStart: "mon" | "sun";
  date: IsoDate;
  // How many days side by side
  span: 1 | 3;
  // Everything is placed by its distance from this day
  origin: IsoDate;
  top: number;
  startMin: number;
  // Instead of the number of blocks on a day that is not loaded
  missing: string;
  onDate: (date: IsoDate) => void;
  onItem: (item: Placed) => void;
  onInfo: (info: Info) => void;
  axis: AnimatedRef<Animated.ScrollView>;
  lift: Lift | null;
  onLift: (lift: Lift | null) => void;
  // Let go in another place, or with `item: null` on a free one
  onDrop: (lift: Lift) => void;
  // How long a new block is
  newMin: number;
};

// Position on a strip of days or weeks: the finger moves it, and a new day slides in
function useStrip(index: number, step: number) {
  const reduced = useReducedMotion();
  const position = useSharedValue(index);
  const target = useRef(index);
  useEffect(() => {
    if (target.current === index) return;
    const isFar = Math.abs(target.current - index) > step;
    target.current = index;
    position.set(isFar || reduced ? index : withTiming(index, CURVE));
  }, [index, step, reduced, position]);
  return { position, onSettled: (next: number) => (target.current = next) };
}

// How many of `most` steps still lead to a day of the calendar
function room(date: IsoDate, days: number, most: number) {
  let steps = most;
  while (steps > 0 && clampDay(addDays(date, days * steps)) !== addDays(date, days * steps)) steps--;
  return steps;
}

function useSwipe({ position, onSettled }: ReturnType<typeof useStrip>, index: number, [back, forth]: [number, number], width: number, onMove: (by: number) => void) {
  const start = useSharedValue(0);
  const settle = (by: number) => {
    if (!by) return;
    onSettled(index + by);
    onMove(by);
  };
  return Gesture.Pan()
    .activeOffsetX([-9, 9])
    .failOffsetY([-9, 9])
    .onStart(() => {
      start.set(position.get());
    })
    .onUpdate((e) => {
      position.set(start.get() - e.translationX / width);
    })
    .onEnd((e) => {
      const landing = position.get() - (e.velocityX * FLING) / width;
      const by = Math.max(-back, Math.min(forth, Math.round(landing - index)));
      position.set(withTiming(index + by, CURVE));
      scheduleOnRN(settle, by);
    });
}

const useTrack = (position: SharedValue<number>, width: number) => useAnimatedStyle(() => ({ transform: [{ translateX: -position.get() * width }] }));

export function Grid(props: GridProps) {
  const { calendar, clock, date, span, origin, top, startMin, onDate, axis } = props;
  const { width: screen } = useWindowDimensions();
  const { today, nowMin } = calendar;
  const index = dayIndex(date, origin);
  const width = (screen - AXIS_LEFT - AXIS_RIGHT) / span;
  const headWidth = span === 1 ? screen : width;
  const strip = useStrip(index, span);
  const swipe = useSwipe(strip, index, [room(date, -1, span), room(date, 1, span)], width, (by) => onDate(addDays(date, by)));
  const { gesture: lifting, ghost } = useLift({ ...props, width });
  const track = useTrack(strip.position, width);
  const headTrack = useTrack(strip.position, headWidth);

  const shown = Array.from({ length: span * 3 }, (_, i) => calendar.dayOf(addDays(date, i - span)));
  const visible = shown.slice(span, span * 2);
  // In narrow columns the words about a day without data take the place of one
  const mostInfos = Math.max(...visible.map((day) => (span === 3 && !calendar.has(day.date) ? 1 : day.infos.length)));
  const headHeight = span === 1 ? 40 + (mostInfos ? 54 : 0) : 30 + (mostInfos ? mostInfos * 32 + 6 : 0);
  const hasToday = visible.some((day) => day.date === today);

  // Not every platform takes the first position from contentOffset
  const [startY] = useState((startMin / 60) * HOUR);
  useEffect(() => {
    const timer = setTimeout(() => axis.current?.scrollTo({ y: startY, animated: false }), 0);
    return () => clearTimeout(timer);
  }, [axis, startY]);

  return (
    <>
      <WeekStrip {...props} selected={visible.map((day) => day.date)} />
      <GestureDetector gesture={swipe}>
        <View style={[styles.fill, { top: top + STRIP_HEIGHT }]}>
          <View style={[styles.heads, { left: span === 1 ? 0 : AXIS_LEFT, height: headHeight }]}>
            <Animated.View style={[StyleSheet.absoluteFill, headTrack]}>
              {shown.map((day, i) => (
                <View key={day.date} style={[styles.head, { left: (index + i - span) * headWidth, width: headWidth }, span === 1 && styles.headWide]} importantForAccessibility={visible.includes(day) ? "auto" : "no-hide-descendants"} accessibilityElementsHidden={!visible.includes(day)}>
                  {span === 1 ? <DayHead day={day} {...props} /> : <NarrowHead day={day} missing={calendar.has(day.date) ? null : props.missing} isToday={day.date === today} onInfo={props.onInfo} />}
                </View>
              ))}
            </Animated.View>
          </View>
          <Animated.View style={[styles.sheet, slide, { top: headHeight }]}>
            <Animated.ScrollView ref={axis} contentOffset={{ x: 0, y: startY }} contentContainerStyle={styles.axis} showsVerticalScrollIndicator={false}>
              {HOURS.map((hour) => (
                <View key={hour} style={[styles.line, { top: AXIS_TOP + hour * HOUR }]}>
                  {/* The time of now stands in the same place */}
                  {!(hasToday && span === 3 && Math.abs(hour * 60 - nowMin) < 25) && (
                    <Txt variant="mono" color="#6b6b73" style={styles.hour}>
                      {hourText(hour, clock)}
                    </Txt>
                  )}
                </View>
              ))}
              <GestureDetector gesture={lifting}>
              <View style={styles.window} collapsable={false}>
                <Animated.View style={[StyleSheet.absoluteFill, track]}>
                  {shown.map((day, i) => (
                    <View key={day.date} style={[styles.column, { left: (index + i - span) * width, width }]} importantForAccessibility={visible.includes(day) ? "auto" : "no-hide-descendants"} accessibilityElementsHidden={!visible.includes(day)}>
                      {day.date === today && span === 3 && <View style={[styles.nowLine, { top: (nowMin / 60) * HOUR - 1 }]} />}
                      {day.items.map((item) => (
                        <Block key={item.key} item={item} clock={clock} isNarrow={span === 3} nowMin={nowMin} isLifted={props.lift?.item?.key === item.key} onItem={props.onItem} />
                      ))}
                    </View>
                  ))}
                  {props.lift && <Ghost lift={props.lift} clock={clock} left={dayIndex(props.lift.from.date, origin) * width} target={dayIndex(props.lift.to.date, origin) * width} width={width} style={ghost} />}
                </Animated.View>
              </View>
              </GestureDetector>
              {hasToday && span === 3 && (
                <View style={[styles.now, { top: AXIS_TOP + (nowMin / 60) * HOUR - 10 }]} pointerEvents="none">
                  <Txt color="#ffffff" numberOfLines={1} adjustsFontSizeToFit style={styles.nowText}>
                    {clockText(nowMin, clock)}
                  </Txt>
                </View>
              )}
            </Animated.ScrollView>
          </Animated.View>
        </View>
      </GestureDetector>
    </>
  );
}

function DayHead({ day, calendar, missing, onInfo }: GridProps & { day: CalendarDay }) {
  return (
    <>
      <View style={styles.headRow}>
        <Txt variant="screenTitle" accessibilityRole="header" style={styles.headTitle}>
          {weekdayName(day.date)}
          <Txt variant="screenTitle" color={colors.titleMuted} style={styles.headTitle}>{` ${dm(day.date)}`}</Txt>
        </Txt>
        <Txt variant="secondary" color={colors.secondary}>
          {calendar.has(day.date) ? daySummary(day, calendar.today) : missing}
        </Txt>
      </View>
      {day.infos.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.infos} contentContainerStyle={styles.infosBody}>
          {day.infos.map((info) => {
            const [background, color] = infoColors(info);
            return (
              <Press key={info.key} onPress={() => onInfo(info)} style={[styles.info, { backgroundColor: background }]}>
                <Txt color={color} numberOfLines={1} style={styles.infoText}>
                  {info.title}
                </Txt>
              </Press>
            );
          })}
        </ScrollView>
      )}
    </>
  );
}

function NarrowHead({ day, missing, isToday, onInfo }: { day: CalendarDay; missing: string | null; isToday: boolean; onInfo: (info: Info) => void }) {
  return (
    <>
      <Txt color={isToday ? colors.now : colors.tabLabel} accessibilityRole="header" accessibilityLabel={longDay(day.date)} style={styles.narrowTitle}>
        {`${letters(day.date)} ${Number(day.date.slice(8))}`}
      </Txt>
      <View style={styles.narrowInfos}>
        {missing && (
          <Txt color={colors.secondary} numberOfLines={2} style={styles.narrowMissing}>
            {missing}
          </Txt>
        )}
        {day.infos.map((info) => {
          const [background, color] = infoColors(info);
          return (
            <Press key={info.key} accessibilityLabel={info.title} onPress={() => onInfo(info)} hitSlop={2} style={[styles.narrowInfo, { backgroundColor: background }]}>
              <Txt color={color} numberOfLines={1} style={styles.narrowInfoText}>
                {info.short}
              </Txt>
            </Press>
          );
        })}
      </View>
    </>
  );
}

const SMALL = 42;
type BlockProps = { item: Placed; clock: Clock; isNarrow: boolean; nowMin: number; isLifted: boolean; onItem: (item: Placed) => void };

const Block = memo(function Block({ item, clock, isNarrow, nowMin, isLifted, onItem }: BlockProps) {
  // At least one line of text also for a point of a few minutes
  const height = Math.max((item.durationMin / 60) * HOUR - 3, 18);
  const isSmall = height < SMALL;
  const isOff = isCrossed(item);
  const passed = item.status === "running" ? Math.min(100, ((nowMin - item.startMin) / item.durationMin) * 100) : 0;
  const note = isSmall ? "" : item.status === "skipped" ? "pominięty" : item.source.kind === "sport" ? "trening" : item.status === "partial" ? "częściowo" : item.status === "running" ? `zostało ${item.startMin + item.durationMin - nowMin} min` : "";
  const hasTimes = isNarrow ? height > 62 : true;
  const lines = Math.max(1, Math.floor((height - (height > 62 ? 26 : 10)) / 15));
  const place = { top: (item.startMin / 60) * HOUR + 1.5, height, left: `${(100 * item.col) / item.cols}%`, width: `${100 / item.cols}%` } as const;
  return (
    <View style={[styles.place, place, isLifted && styles.lifted]}>
      <Press
        accessibilityLabel={labelOf(item, clock)}
        onPress={() => onItem(item)}
        // Without it a block held for long would open when it is let go
        onLongPress={() => {}}
        containerStyle={styles.grow}
        style={[styles.block, isNarrow && styles.narrowBlock, isSmall && (isNarrow ? styles.smallNarrow : styles.small), { backgroundColor: backgroundOf(item) }, isOff && styles.off]}
      >
        {passed > 0 && <View style={[styles.passed, { height: `${passed}%`, backgroundColor: mix(item.color, WHITE, 0.62) }]} />}
        <Txt numberOfLines={isNarrow ? lines : isSmall ? 1 : Math.max(1, Math.floor((height - 30) / 19))} color={isOff ? "#63636b" : isDone(item) ? colors.closeIcon : colors.text} style={[isNarrow ? styles.narrowText : styles.text, isSmall && styles.shrink, isOff && styles.struck]}>
          {item.title}
        </Txt>
        {hasTimes && !(isNarrow && isSmall) && (
          <Txt numberOfLines={1} color={isOff ? colors.secondary : mix(item.color, BLACK, 0.42)} style={[styles.times, isNarrow && styles.narrowTimes]}>
            {isNarrow ? clockText(item.startMin, clock) : joined(timesOf(item, clock), note)}
          </Txt>
        )}
        {!isNarrow && <Badge status={item.status} />}
      </Press>
    </View>
  );
});

function Badge({ status }: { status: Placed["status"] }) {
  if (status !== "done" && status !== "partial" && status !== "pending") return null;
  const color = { done: "#3f7350", partial: "#8a6a1f", pending: "#b45309" }[status];
  return (
    <View style={[styles.badge, { backgroundColor: color }]}>
      {status === "done" ? (
        <Check size={12} color="#ffffff" strokeWidth={3.5} />
      ) : status === "partial" ? (
        <Minus size={12} color="#ffffff" strokeWidth={3.5} />
      ) : (
        <Txt color="#ffffff" style={styles.question}>
          ?
        </Txt>
      )}
    </View>
  );
}

// Seven days with the hours of each category under them; a swipe moves by a week
function WeekStrip({ calendar, missing, date, origin, weekStart, top, onDate, selected }: GridProps & { selected: IsoDate[] }) {
  const { width: screen } = useWindowDimensions();
  const width = screen - 2 * STRIP_MARGIN;
  const firstWeek = weekOf(origin, weekStart)[0];
  const index = dayIndex(weekOf(date, weekStart)[0], firstWeek) / 7;
  const strip = useStrip(index, 1);
  const swipe = useSwipe(strip, index, [room(date, -7, 1), room(date, 7, 1)], width, (by) => onDate(addDays(date, by * 7)));
  const track = useTrack(strip.position, width);
  return (
    <GestureDetector gesture={swipe}>
      <View style={[styles.strip, { top, width }]}>
        <Animated.View style={[StyleSheet.absoluteFill, track]}>
          {[-1, 0, 1].map((shift) => {
            const days = weekOf(addDays(date, shift * 7), weekStart);
            return (
              <View key={days[0]} style={[styles.week, { left: (index + shift) * width, width }]} importantForAccessibility={shift ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={shift !== 0}>
                {days.map((day) => (
                  <DayCell key={day} day={calendar.dayOf(day)} missing={calendar.has(day) ? undefined : missing} today={calendar.today} isSelected={selected.includes(day)} letter={letters(day)} onPress={() => onDate(day)} />
                ))}
              </View>
            );
          })}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

type CellProps = { day: CalendarDay; missing?: string; today: IsoDate; isSelected: boolean; letter?: string; isOutside?: boolean; label?: string; onPress: () => void };

export function DayCell({ day, missing, today, isSelected, letter, isOutside, label, onPress }: CellProps) {
  const isToday = day.date === today;
  const color = isSelected ? "#ffffff" : isToday ? colors.now : isOutside ? "#a0a0a6" : colors.text;
  return (
    <Press accessibilityLabel={`${joined(longDay(day.date), missing ?? blocksText(day.items.length))}${label ? `. ${label}` : ""}`} accessibilityState={{ selected: isSelected }} onPress={onPress} containerStyle={styles.grow} style={letter ? styles.stripCell : styles.monthCell}>
      {letter && (
        <Txt variant="caption" color={colors.secondary}>
          {letter}
        </Txt>
      )}
      <View style={[styles.circle, isSelected && { backgroundColor: isToday ? colors.now : colors.text }]}>
        <Txt color={color} maxFontSizeMultiplier={1.3} style={[styles.number, (isToday || isSelected) && styles.strong]}>
          {Number(day.date.slice(8))}
        </Txt>
      </View>
      <View style={[styles.bars, !letter && styles.monthBars, isOutside && styles.faded]}>
        {dayBars(day).map((bar, i) => (
          <View key={i} style={[styles.bar, { width: bar.width, backgroundColor: bar.color }]} />
        ))}
      </View>
      {!letter && day.infos.length > 0 && <View style={styles.mark} />}
    </Press>
  );
}

const slide = motion({ transitionProperty: ["top"], transitionDuration: "380ms", transitionTimingFunction: cubicBezier(0.22, 0.9, 0.3, 1) });

const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, right: 0, bottom: 0 },
  grow: { flex: 1 },
  strong: { fontFamily: fonts.semibold },
  strip: { position: "absolute", left: STRIP_MARGIN, height: STRIP_HEIGHT, overflow: "hidden" },
  week: { position: "absolute", top: 0, bottom: 0, flexDirection: "row" },
  stripCell: { height: 66, alignItems: "center", gap: 2 },
  monthCell: { height: 56, alignItems: "center", paddingTop: 4 },
  circle: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  number: { fontFamily: fonts.medium, fontSize: 18, lineHeight: 22, fontVariant: ["tabular-nums"] },
  bars: { flexDirection: "row", gap: 1.5, height: 4, maxWidth: 40, overflow: "hidden" },
  monthBars: { marginTop: 3 },
  bar: { height: 4, borderRadius: 2 },
  faded: { opacity: 0.4 },
  mark: { position: "absolute", top: 8, right: 8, width: 5, height: 5, borderRadius: 2.5, backgroundColor: colors.titleMuted },
  heads: { position: "absolute", top: 0, right: 0, overflow: "hidden" },
  head: { position: "absolute", top: 0, bottom: 0 },
  headWide: { paddingHorizontal: HEAD_MARGIN },
  headRow: { height: 34, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  headTitle: { fontSize: 26, lineHeight: 32, letterSpacing: -0.7 },
  infos: { marginTop: 8, marginHorizontal: -HEAD_MARGIN, flexGrow: 0 },
  infosBody: { gap: 8, paddingHorizontal: HEAD_MARGIN },
  info: { height: 44, borderRadius: 14, paddingHorizontal: 14, justifyContent: "center" },
  infoText: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
  narrowTitle: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20, height: 26, paddingLeft: 8 },
  narrowInfos: { gap: 4, paddingHorizontal: 2 },
  narrowInfo: { height: 28, borderRadius: 9, paddingHorizontal: 8, justifyContent: "center" },
  narrowMissing: { height: 28, paddingHorizontal: 6, fontSize: 12, lineHeight: 14 },
  narrowInfoText: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16 },
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: colors.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: "hidden" },
  axis: { height: AXIS_TOP + AXIS_HEIGHT + 120 },
  line: { position: "absolute", left: AXIS_LEFT, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: "#e4e4e4" },
  hour: { position: "absolute", right: "100%", width: 40, top: -8, marginRight: 8, fontSize: 12, lineHeight: 16, textAlign: "right" },
  window: { position: "absolute", top: AXIS_TOP, left: AXIS_LEFT, right: AXIS_RIGHT, height: AXIS_HEIGHT, overflow: "hidden" },
  column: { position: "absolute", top: 0, bottom: 0 },
  now: { position: "absolute", left: 3, width: 43, height: 20, borderRadius: 10, paddingHorizontal: 4, backgroundColor: colors.now, alignItems: "center", justifyContent: "center" },
  nowText: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, fontVariant: ["tabular-nums"] },
  nowLine: { position: "absolute", left: 0, right: 0, height: 2, borderRadius: 1, backgroundColor: colors.now, zIndex: 1 },
  place: { position: "absolute", paddingHorizontal: 2 },
  lifted: { opacity: 0.35 },
  block: { flex: 1, borderRadius: 12, paddingTop: 7, paddingRight: 10, paddingBottom: 6, paddingLeft: 12, overflow: "hidden" },
  small: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 0, paddingBottom: 0 },
  narrowBlock: { borderRadius: 9, paddingTop: 5, paddingRight: 5, paddingBottom: 4, paddingLeft: 7 },
  smallNarrow: { justifyContent: "center", paddingTop: 0, paddingBottom: 0 },
  off: { borderWidth: 1, borderColor: "#d4d4d6" },
  passed: { position: "absolute", top: 0, left: 0, right: 0 },
  text: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 19, paddingRight: 24 },
  shrink: { flexShrink: 1, paddingRight: 0 },
  narrowText: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 15, letterSpacing: -0.12 },
  struck: { textDecorationLine: "line-through" },
  times: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 17, flexShrink: 0 },
  narrowTimes: { fontSize: 12, lineHeight: 15 },
  badge: { position: "absolute", top: 7, right: 8, width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  question: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 17 },
});
