import { impactAsync, ImpactFeedbackStyle } from "expo-haptics";
import GripVertical from "lucide-react-native/icons/grip-vertical";
import { useLayoutEffect } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { Easing, type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { colors } from "~/theme";

import { Card } from "./card";

const OVER = 14;
const CURVE = Easing.bezier(0.32, 0.72, 0, 1);
const NONE = -1;

const tick = () => void impactAsync(ImpactFeedbackStyle.Light).catch(() => {});

// `refusals` grows when a move was not even tried, so the order stays as it was. `inset`: where the line between rows starts.
type Props<Key extends string> = { keys: Key[]; rowHeight: number; inset: number; handleWidth?: number; refusals?: number; labelOf: (key: Key) => string; row: (key: Key) => React.ReactNode; onMove: (key: Key, to: number) => void };

// A row held by its handle follows the finger, and the others make place for it
export function OrderList<Key extends string>({ keys, refusals = 0, ...props }: Props<Key>) {
  const from = useSharedValue(NONE);
  const offset = useSharedValue(0);
  const list = keys.join();
  // The moved row now stands in its new place, or goes back, so nothing is shifted any more
  useLayoutEffect(() => {
    from.set(NONE);
    offset.set(0);
  }, [list, refusals, from, offset]);
  return (
    <Card>
      {keys.map((key, index) => (
        <OrderRow key={key} name={key} index={index} count={keys.length} from={from} offset={offset} {...props} />
      ))}
    </Card>
  );
}

type RowProps<Key extends string> = Omit<Props<Key>, "keys" | "refusals"> & { name: Key; index: number; count: number; from: SharedValue<number>; offset: SharedValue<number> };

function OrderRow<Key extends string>({ name, index, count, from, offset, rowHeight, inset, handleWidth = 56, labelOf, row, onMove }: RowProps<Key>) {
  const placeOf = (y: number) => {
    "worklet";
    return Math.max(0, Math.min(count - 1, index + Math.round(y / rowHeight)));
  };
  const drag = Gesture.Pan()
    .minDistance(0)
    .onStart(() => {
      if (from.get() !== NONE) return;
      from.set(index);
      scheduleOnRN(tick);
    })
    .onUpdate((e) => {
      if (from.get() === index) offset.set(Math.max(-index * rowHeight - OVER, Math.min((count - 1 - index) * rowHeight + OVER, e.translationY)));
    })
    .onFinalize(() => {
      if (from.get() !== index) return;
      const to = placeOf(offset.get());
      offset.set(
        withTiming((to - index) * rowHeight, { duration: 200, easing: CURVE }, () => {
          if (to === index) from.set(NONE);
          else scheduleOnRN(onMove, name, to);
        }),
      );
    });
  const moving = useAnimatedStyle(() => {
    const held = from.get();
    if (held === index) return { zIndex: 2, borderRadius: 18, boxShadow: "0 12px 30px rgba(24,24,27,0.18), 0 0 0 0.5px rgba(24,24,27,0.08)", transform: [{ translateY: offset.get() }, { scale: 1.02 }] };
    const to = held === NONE ? NONE : Math.max(0, Math.min(count - 1, held + Math.round(offset.get() / rowHeight)));
    const shift = held === NONE ? 0 : index > held && index <= to ? -rowHeight : index < held && index >= to ? rowHeight : 0;
    // Back in place at once after the list has changed its order
    return { zIndex: 0, borderRadius: 24, boxShadow: "0 0 0 0 rgba(24,24,27,0)", transform: [{ translateY: held === NONE ? 0 : withTiming(shift, { duration: 280, easing: CURVE }) }, { scale: 1 }] };
  });
  return (
    <Animated.View style={[styles.row, { minHeight: rowHeight }, moving]}>
      {index > 0 && <View style={[styles.line, { left: inset }]} />}
      {row(name)}
      <GestureDetector gesture={drag}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`Przesuń: ${labelOf(name)}`}
          accessibilityValue={{ text: `pozycja ${index + 1} z ${count}` }}
          accessibilityActions={[{ name: "increment", label: "Wyżej" }, { name: "decrement", label: "Niżej" }]}
          onAccessibilityAction={(e) => {
            const to = index + (e.nativeEvent.actionName === "increment" ? -1 : 1);
            if (to >= 0 && to < count) onMove(name, to);
          }}
          style={[styles.handle, { width: handleWidth, height: rowHeight }]}
        >
          <GripVertical size={20} color={colors.chevron} />
        </View>
      </GestureDetector>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", backgroundColor: colors.card },
  line: { position: "absolute", top: 0, right: 16, height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  handle: { alignItems: "center", justifyContent: "center" },
});
