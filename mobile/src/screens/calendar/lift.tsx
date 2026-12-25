// A block held for a moment is lifted: moved to another time or day, or with a menu when it stays. Holding a free place
// starts a new block.
import { impactAsync, ImpactFeedbackStyle } from "expo-haptics";
import Clock3 from "lucide-react-native/icons/clock-3";
import Info from "lucide-react-native/icons/info";
import MessageCircle from "lucide-react-native/icons/message-circle";
import { useRef } from "react";
import { StyleSheet, useWindowDimensions, View, type ViewStyle } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import Animated, { type AnimatedRef, type AnimatedStyle, cubicBezier, measure, scrollTo, useAnimatedStyle, useFrameCallback, useReducedMotion, useScrollOffset, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import type { IsoDate } from "@/components/controls/calendar-math";
import { STEP } from "@/features/calendar/drag";
import { addDays } from "@/features/calendar/view-range";

import { MenuFrame, MenuRow } from "~/components/menu";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { type Clock, spanText } from "~/screens/today/words";
import { colors, fonts } from "~/theme";
import { motion } from "~/utils/motion";

import { BLACK, mix, WHITE } from "./look";
import { type Calendar, NO_CATEGORY, type Placed } from "./model";

const HOLD_MS = 330;
export const HOUR = 64;
const DAY_MIN = 1440;
const HALF_HOUR = 30;
// So close to the edges of the hours the finger scrolls them
const EDGE_TOP = 60;
const EDGE_BOTTOM = 150;
const PULL = 8;
const MOST_SPEED = 9;
const FRAME_MS = 1000 / 60;

type Place = { date: IsoDate; startMin: number };
// `item`: null for a new block. `top`: where it was on the screen, for the menu.
export type Lift = { item: Placed | null; durationMin: number; from: Place; to: Place; hasMoved: boolean; top: number };

type Props = { calendar: Calendar; date: IsoDate; span: 1 | 3; width: number; axis: AnimatedRef<Animated.ScrollView>; lift: Lift | null; newMin: number; onLift: (lift: Lift | null) => void; onDrop: (lift: Lift) => void };

// Why this one cannot be moved
function refusal({ source, status }: Placed): string | null {
  if (source.kind === "skipped") return "Pominięty blok najpierw przywróć.";
  if (source.kind === "trip" && source.event.kind !== "point") return `Godziny${source.event.kind === "flight" ? " lotu" : ""} zmienisz w rezerwacji.`;
  return source.kind === "sport" && status === "done" ? "Zrobiony trening zmienisz w module Sport." : null;
}

// `x` as a part of the column
export const itemAt = (items: Placed[], x: number, min: number) =>
  items.findLast((item) => min >= item.startMin && min < item.startMin + Math.max(item.durationMin, 18) && x >= item.col / item.cols && x < (item.col + 1) / item.cols) ?? null;

export function useLift({ calendar, date, span, width, axis, lift, newMin, onLift, onDrop }: Props) {
  const toast = useToast();
  const scroll = useScrollOffset(axis);
  // On the UI thread, or the block would lag behind the finger
  const isDown = useSharedValue(false);
  const isLifted = useSharedValue(false);
  // A finger held still near an edge wants the menu, not another hour
  const hasPulled = useSharedValue(false);
  const finger = useSharedValue({ x: 0, y: 0 });
  const start = useSharedValue({ x: 0, y: 0, scroll: 0 });
  const origin = useSharedValue({ column: 0, startMin: 0, durationMin: 0 });
  const place = useSharedValue({ column: 0, startMin: 0 });
  const x = useSharedValue(0);
  // The finger can move or let go before the screen has drawn the lift
  const held = useRef<Lift | null>(null);
  const y = useSharedValue(0);

  const letGo = (isFinished: boolean) => {
    edge.setActive(false);
    const last = held.current;
    held.current = null;
    if (!last) return;
    const isBack = last.to.date === last.from.date && last.to.startMin === last.from.startMin;
    if (!isFinished || (last.item && isBack && last.hasMoved)) return onLift(null);
    // A block that never moved keeps its menu
    if (!last.item || !isBack) onDrop(last);
  };
  const grab = (pressX: number, pressY: number, top: number) => {
    if (lift) return;
    const column = Math.max(0, Math.min(span - 1, Math.floor(pressX / width)));
    const day = addDays(date, column);
    const min = (pressY / HOUR) * 60;
    const item = itemAt(calendar.dayOf(day).items, pressX / width - column, min);
    const refused = item && refusal(item);
    if (refused) return toast(refused);
    const durationMin = item?.durationMin ?? newMin;
    const startMin = item?.startMin ?? Math.max(0, Math.min(DAY_MIN - newMin, Math.floor(min / HALF_HOUR) * HALF_HOUR));
    const from = { date: day, startMin };
    origin.set({ column, startMin, durationMin });
    place.set({ column, startMin });
    x.set(0);
    y.set(0);
    isLifted.set(true);
    edge.setActive(true);
    // Nothing happens on a phone without it
    impactAsync(ImpactFeedbackStyle.Light).catch(() => {});
    held.current = { item, durationMin, from, to: from, hasMoved: false, top: top + (startMin / 60) * HOUR - pressY };
    onLift(held.current);
    // Let go before this could run: nobody else would end it
    if (!isDown.get()) {
      isLifted.set(false);
      letGo(true);
    }
  };
  const move = (column: number, startMin: number) => {
    if (!held.current) return;
    held.current = { ...held.current, to: { date: addDays(date, column), startMin }, hasMoved: true };
    onLift(held.current);
  };
  const follow = () => {
    "worklet";
    const { column, startMin, durationMin } = origin.get();
    const dx = finger.get().x - start.get().x;
    const dy = finger.get().y - start.get().y + scroll.get() - start.get().scroll;
    x.set(span === 1 ? 0 : dx);
    y.set(Math.max((-startMin / 60) * HOUR, Math.min(((DAY_MIN - durationMin - startMin) / 60) * HOUR, dy)));
    // A block at an odd time keeps it until the finger really moves
    const nextMin = Math.abs(dy) < 4 ? startMin : Math.max(0, Math.min(DAY_MIN - durationMin, Math.round((startMin + (dy / HOUR) * 60) / STEP) * STEP));
    const nextColumn = span === 1 ? column : Math.max(0, Math.min(span - 1, column + Math.round(dx / width)));
    const now = place.get();
    if (nextMin === now.startMin && nextColumn === now.column) return;
    place.set({ column: nextColumn, startMin: nextMin });
    scheduleOnRN(move, nextColumn, nextMin);
  };

  const edge = useFrameCallback(({ timeSincePreviousFrame }) => {
    if (!isLifted.get() || !hasPulled.get()) return;
    const box = measure(axis);
    if (!box) return;
    const at = finger.get().y - box.pageY;
    const speed = at < EDGE_TOP ? (at - EDGE_TOP) / 6 : at > box.height - EDGE_BOTTOM ? (at - box.height + EDGE_BOTTOM) / 12 : 0;
    if (!speed) return;
    const step = Math.max(-MOST_SPEED, Math.min(MOST_SPEED, speed)) * ((timeSincePreviousFrame ?? FRAME_MS) / FRAME_MS);
    scrollTo(axis, 0, Math.max(0, scroll.get() + step), false);
    follow();
  }, false);

  // The callbacks run when the screen is touched, never while it renders
  /* eslint-disable react-hooks/refs */
  const gesture = Gesture.Pan()
    .withTestId("lift")
    .activateAfterLongPress(HOLD_MS)
    .onStart((e) => {
      isDown.set(true);
      hasPulled.set(false);
      finger.set({ x: e.absoluteX, y: e.absoluteY });
      start.set({ x: e.absoluteX, y: e.absoluteY, scroll: scroll.get() });
      scheduleOnRN(grab, e.x, e.y, e.absoluteY);
    })
    .onUpdate((e) => {
      finger.set({ x: e.absoluteX, y: e.absoluteY });
      if (Math.hypot(e.absoluteX - start.get().x, e.absoluteY - start.get().y) >= PULL) hasPulled.set(true);
      if (isLifted.get()) follow();
    })
    .onFinalize((_e, isFinished) => {
      isDown.set(false);
      if (!isLifted.get()) return;
      isLifted.set(false);
      const [now, first] = [place.get(), origin.get()];
      x.set(withTiming((now.column - first.column) * width, { duration: 200 }));
      y.set(withTiming(((now.startMin - first.startMin) / 60) * HOUR, { duration: 200 }));
      scheduleOnRN(letGo, isFinished);
    });
  /* eslint-enable react-hooks/refs */

  const ghost = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { translateY: y.get() }] }));
  return { gesture, ghost };
}

const boxOf = (startMin: number, durationMin: number, width: number) => ({ top: (startMin / 60) * HOUR + 1.5, height: Math.max((durationMin / 60) * HOUR - 3, 18), width: width - 4 });

export function Ghost({ lift: { item, from, to, durationMin }, clock, left, target, width, style }: { lift: Lift; clock: Clock; left: number; target: number; width: number; style: AnimatedStyle<ViewStyle> }) {
  const reduced = useReducedMotion();
  const color = item?.color ?? NO_CATEGORY;
  return (
    <>
      <View pointerEvents="none" style={[styles.target, boxOf(to.startMin, durationMin, width), { left: target + 2 }]} />
      <Animated.View pointerEvents="none" style={[styles.place, boxOf(from.startMin, durationMin, width), { left: left + 2 }, style]}>
        <Animated.View style={[styles.ghost, { backgroundColor: mix(color, WHITE, 0.5) }, !reduced && rise]}>
          <Txt numberOfLines={1} style={styles.title}>
            {item?.title ?? "Nowy blok"}
          </Txt>
          <Txt numberOfLines={1} color={mix(color, BLACK, 0.42)} style={styles.times}>
            {spanText(to.startMin, durationMin, clock)}
          </Txt>
        </Animated.View>
      </Animated.View>
    </>
  );
}

const MENU_HEIGHT = 172;
type MenuProps = { lift: Lift; onClose: () => void; onAsk: (item: Placed) => void; onMove: (item: Placed) => void; onDetails: (item: Placed) => void };

export function BlockMenu({ lift, onClose, onAsk, onMove, onDetails }: MenuProps) {
  const { height } = useWindowDimensions();
  const { item, top, durationMin } = lift;
  if (!item) return null;
  const below = top + (durationMin / 60) * HOUR + 8;
  // With the menu under it the tab bar would cover the last row
  const place = { top: below + MENU_HEIGHT < height - 60 ? below : Math.max(110, top - MENU_HEIGHT), right: 24, transformOrigin: "50% 0" };
  const pick = (go: () => void) => () => {
    onClose();
    go();
  };
  // Another time would take the mark of a done block back
  const canMove = item.source.kind !== "trip" && item.status !== "done";
  return (
    <MenuFrame label="Blok" width={268} place={place} onClose={onClose}>
      <MenuRow label="Zapytaj o ten blok" Icon={MessageCircle} onPress={pick(() => onAsk(item))} />
      {canMove && <MenuRow label="Przenieś na inny termin" Icon={Clock3} onPress={pick(() => onMove(item))} />}
      <MenuRow label="Szczegóły" Icon={Info} onPress={pick(() => onDetails(item))} />
    </MenuFrame>
  );
}

const rise = motion({
  animationName: { from: { transform: [{ scale: 1 }] }, to: { transform: [{ scale: 1.03 }] } },
  animationDuration: "220ms",
  animationFillMode: "both",
  animationTimingFunction: cubicBezier(0.32, 0.72, 0, 1),
});

const styles = StyleSheet.create({
  target: { position: "absolute", borderRadius: 12, borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.chevron, zIndex: 2 },
  place: { position: "absolute", zIndex: 3 },
  ghost: { flex: 1, borderRadius: 12, paddingVertical: 7, paddingHorizontal: 12, overflow: "hidden", boxShadow: "0 14px 34px rgba(24,24,27,0.24), 0 0 0 0.5px rgba(24,24,27,0.08)" },
  title: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 19 },
  times: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 17 },
});
