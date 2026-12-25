// The day from 7 to 23. A block goes on it from the shelf, or is held for a moment and moved.
import { impactAsync, ImpactFeedbackStyle } from "expo-haptics";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { type AnimatedRef, cubicBezier, measure, scrollTo, useAnimatedStyle, useFrameCallback, useReducedMotion, useScrollOffset, useSharedValue } from "react-native-reanimated";
import Svg, { Defs, Line, Pattern, Rect } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";

import { CATEGORY_COLORS, type CategoryName, DAY_FROM, DAY_TO, type DraftBlock, hhmm, overlaps } from "@/features/onboarding/model";
import { PASTEL } from "@/features/today/today-stats";

import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { mix, WHITE } from "~/screens/calendar/look";
import { colors, fonts } from "~/theme";
import { motion } from "~/utils/motion";

import { landing, NOWHERE } from "./landing";

const HOUR = 40;
// Over 7:00, for its label
const PAD = 8;
const LEFT = 62;
const HOLD_MS = 200;
// So close to the edges of the axis the finger scrolls it
const EDGE = 36;
const SPEED = 9;
// A finger held still near an edge wants to change the block, not to scroll
const PULL = 6;
const FRAME_MS = 1000 / 60;
const HOURS = Array.from({ length: (DAY_TO - DAY_FROM) / 60 }, (_, i) => DAY_FROM + i * 60);

export const yOf = (min: number) => ((min - DAY_FROM) / 60) * HOUR;
export const pastelOf = (category: CategoryName) => PASTEL[CATEGORY_COLORS[category]];

// `id`: null for one from the shelf. `at`: where it would land; null = not over the axis.
export type Dragged = { id: string | null; title: string; category: CategoryName; duration: number; at: number | null };
type Item = Omit<Dragged, "at">;

export function useAxisDrag(axis: AnimatedRef<Animated.ScrollView>, min: number, onDrop: (item: Item, at: number) => void, onHold: (id: string) => void) {
  const [dragged, setDragged] = useState<Dragged | null>(null);
  const scroll = useScrollOffset(axis);
  const finger = useSharedValue({ x: 0, y: 0 });
  const isDragging = useSharedValue(false);
  const hasPulled = useSharedValue(false);
  // The minutes between the start of the block and the finger, its length, and where it would land
  const grab = useSharedValue(0);
  const length = useSharedValue(0);
  const at = useSharedValue(NOWHERE);

  const minuteUnder = () => {
    "worklet";
    const box = measure(axis);
    if (!box) return null;
    const { x, y } = finger.get();
    if (x < box.pageX || x > box.pageX + box.width || y < box.pageY || y > box.pageY + box.height) return null;
    return DAY_FROM + ((y - box.pageY + scroll.get() - PAD) / HOUR) * 60;
  };
  const begin = (item: Item, start: number) => {
    edge.setActive(true);
    impactAsync(ImpactFeedbackStyle.Light).catch(() => {});
    setDragged({ ...item, at: start === NOWHERE ? null : start });
  };
  const land = (next: number) => setDragged((now) => now && { ...now, at: next === NOWHERE ? null : next });
  const end = (item: Item, last: number, isFinished: boolean, isMoved: boolean) => {
    edge.setActive(false);
    setDragged(null);
    if (!isFinished) return;
    // Held and let go in place: a slow tap
    if (!isMoved && item.id !== null) onHold(item.id);
    else if (last !== NOWHERE) onDrop(item, last);
  };

  const follow = () => {
    "worklet";
    const minute = minuteUnder();
    const next = minute === null ? NOWHERE : landing(minute, grab.get(), length.get(), min);
    if (next === at.get()) return;
    at.set(next);
    scheduleOnRN(land, next);
  };
  const edge = useFrameCallback(({ timeSincePreviousFrame }) => {
    if (!isDragging.get() || !hasPulled.get()) return;
    const box = measure(axis);
    if (!box || minuteUnder() === null) return;
    const y = finger.get().y - box.pageY;
    const by = y < EDGE ? -SPEED : y > box.height - EDGE ? SPEED : 0;
    if (!by) return;
    const furthest = yOf(DAY_TO) + 2 * PAD - box.height;
    scrollTo(axis, 0, Math.max(0, Math.min(furthest, scroll.get() + by * ((timeSincePreviousFrame ?? FRAME_MS) / FRAME_MS))), false);
    follow();
  }, false);

  // `start`: of a block on the axis, or null on the shelf
  const gestureOf = (item: Item, start: number | null) => {
    const pan = Gesture.Pan()
      .maxPointers(1)
      .withTestId(item.id ?? item.title)
      .onStart((e) => {
        finger.set({ x: e.absoluteX, y: e.absoluteY });
        length.set(item.duration);
        const minute = start === null ? null : minuteUnder();
        grab.set(start === null || minute === null ? item.duration / 2 : minute - start);
        at.set(start ?? NOWHERE);
        isDragging.set(true);
        hasPulled.set(start === null);
        scheduleOnRN(begin, item, start ?? NOWHERE);
      })
      .onUpdate((e) => {
        finger.set({ x: e.absoluteX, y: e.absoluteY });
        if (Math.hypot(e.translationX, e.translationY) >= PULL) hasPulled.set(true);
        // A block at an odd time keeps it until the finger really moves
        if (hasPulled.get()) follow();
      })
      .onFinalize((_e, isFinished) => {
        if (!isDragging.get()) return;
        isDragging.set(false);
        scheduleOnRN(end, item, at.get(), isFinished, hasPulled.get());
      });
    // From the shelf upwards, because sideways it scrolls
    return start === null ? pan.activeOffsetY(-8).failOffsetX([-10, 10]) : pan.activateAfterLongPress(HOLD_MS);
  };

  const chip = useAnimatedStyle(() => ({ transform: [{ translateX: finger.get().x }, { translateY: finger.get().y }] }));
  // The first position sends no scroll event
  const startAt = (y: number) => scroll.set(y);
  return { dragged, gestureOf, chip, startAt };
}

type Drag = ReturnType<typeof useAxisDrag>;
type Props = { axis: AnimatedRef<Animated.ScrollView>; drag: Drag; blocks: DraftBlock[]; newId: string | null; nowMin: number | null; onOpen: (block: DraftBlock) => void };

export function Axis({ axis, drag: { dragged, gestureOf, startAt }, blocks, newId, nowMin, onOpen }: Props) {
  // At the first block, or a little before now
  const [start] = useState(() => Math.max(0, blocks[0] ? yOf(blocks[0].start) : yOf(nowMin ?? DAY_FROM) - 20));
  const isPlaced = useRef(false);
  const place = (height: number) => {
    if (isPlaced.current) return;
    isPlaced.current = true;
    const y = Math.max(0, Math.min(start, styles.axis.height - height));
    axis.current?.scrollTo({ y, animated: false });
    startAt(y);
  };
  const now = nowMin !== null && nowMin > DAY_FROM ? yOf(Math.min(nowMin, DAY_TO)) + PAD : null;
  return (
    <Animated.ScrollView ref={axis} style={StyleSheet.absoluteFill} nestedScrollEnabled onLayout={(e) => place(e.nativeEvent.layout.height)} showsVerticalScrollIndicator={false} contentOffset={{ x: 0, y: start }} contentContainerStyle={styles.axis}>
      {now !== null && <Past height={now} />}
      {HOURS.map((hour) => (
        <View key={hour} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.hour, { top: yOf(hour) + PAD }]}>
          <Txt variant="mono" color={colors.secondary} style={styles.hourText}>
            {hhmm(hour)}
          </Txt>
          <View style={styles.line} />
        </View>
      ))}
      {now !== null && <View style={[styles.now, { top: now }]} />}
      {blocks.map((block) => {
        const { id, title, category, start: from, end } = block;
        const isLifted = dragged?.id === id;
        const at = isLifted ? (dragged.at ?? from) : from;
        return (
          <GestureDetector key={id} gesture={gestureOf({ id, title, category, duration: end - from }, from)}>
            <View collapsable={false} style={[styles.place, boxOf(at, end - from), isLifted && styles.above]}>
              <Press accessibilityLabel={`${title}, ${hhmm(from)}–${hhmm(end)}, zmień`} onPress={() => onOpen(block)} containerStyle={styles.fill} style={styles.fill}>
                <Block title={title} category={category} start={at} end={at + end - from} isLifted={isLifted} isNew={id === newId} isRefused={isLifted && overlaps(blocks, at, at + end - from, id)} />
              </Press>
            </View>
          </GestureDetector>
        );
      })}
      {dragged && dragged.id === null && dragged.at !== null && (
        <View pointerEvents="none" style={[styles.place, boxOf(dragged.at, dragged.duration), styles.above]}>
          <Block title={dragged.title} category={dragged.category} start={dragged.at} end={dragged.at + dragged.duration} isLifted isRefused={overlaps(blocks, dragged.at, dragged.at + dragged.duration)} />
        </View>
      )}
    </Animated.ScrollView>
  );
}

const boxOf = (start: number, duration: number) => ({ top: yOf(start) + PAD + 1, height: Math.max((duration / 60) * HOUR - 2, 8) });

type BlockProps = { title: string; category: CategoryName; start: number; end: number; isLifted?: boolean; isNew?: boolean; isRefused?: boolean };

function Block({ title, category, start, end, isLifted, isNew, isRefused }: BlockProps) {
  const reduced = useReducedMotion();
  const color = pastelOf(category);
  const duration = end - start;
  return (
    <Animated.View style={[styles.block, duration >= 60 && styles.long, { backgroundColor: mix(color, WHITE, isLifted ? 0.62 : 0.42) }, isLifted && styles.lifted, isRefused && styles.refused, isNew && !reduced && pop]}>
      <View style={[styles.bar, duration < 30 && styles.lowBar, { backgroundColor: color }]} />
      <Txt numberOfLines={1} maxFontSizeMultiplier={1.2} style={[styles.title, duration < 30 && styles.lowTitle]}>
        {title}
      </Txt>
      {duration >= 30 && (
        <Txt variant="mono" color={colors.tabLabel} maxFontSizeMultiplier={1.2} style={styles.times}>
          {`${hhmm(start)}–${hhmm(end)}`}
        </Txt>
      )}
    </Animated.View>
  );
}

function Past({ height }: { height: number }) {
  return (
    <Svg width="100%" height={height} style={styles.past}>
      <Defs>
        <Pattern id="past" width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <Line x1={0.5} y1={0} x2={0.5} y2={7} stroke={colors.text} strokeOpacity={0.05} strokeWidth={1} />
        </Pattern>
      </Defs>
      <Rect width="100%" height={height} fill="url(#past)" />
    </Svg>
  );
}

const pop = motion({ animationName: { from: { transform: [{ scale: 0.94 }], opacity: 0 }, to: { transform: [{ scale: 1 }], opacity: 1 } }, animationDuration: "300ms", animationTimingFunction: cubicBezier(0.23, 1, 0.32, 1) });

const styles = StyleSheet.create({
  fill: { flex: 1 },
  axis: { height: yOf(DAY_TO) + 2 * PAD },
  past: { position: "absolute", left: 0, top: 0 },
  hour: { position: "absolute", left: 14, right: 0, flexDirection: "row" },
  hourText: { width: 40, marginTop: -8, fontSize: 12, lineHeight: 16 },
  line: { flex: 1, marginLeft: LEFT - 14 - 40, height: StyleSheet.hairlineWidth, backgroundColor: "#e2e2e2" },
  now: { position: "absolute", left: 58, right: 0, height: 2, borderRadius: 1, backgroundColor: "#d0682a", zIndex: 2 },
  place: { position: "absolute", left: LEFT, right: 12 },
  above: { zIndex: 3 },
  block: { flex: 1, borderRadius: 12, overflow: "hidden", flexDirection: "row", alignItems: "center", gap: 8, paddingRight: 12, paddingLeft: 16 },
  long: { alignItems: "flex-start", paddingTop: 9 },
  lifted: { transform: [{ scale: 1.03 }], boxShadow: "0 10px 26px rgba(24,24,27,0.22)" },
  refused: { borderWidth: 2, borderColor: colors.danger, paddingLeft: 14, paddingRight: 10 },
  bar: { position: "absolute", left: 6, top: 5, bottom: 5, width: 3, borderRadius: 2 },
  lowBar: { top: 2, bottom: 2 },
  title: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 14, lineHeight: 18 },
  lowTitle: { fontSize: 11, lineHeight: 12 },
  times: { marginLeft: "auto", fontSize: 12, lineHeight: 18 },
});
