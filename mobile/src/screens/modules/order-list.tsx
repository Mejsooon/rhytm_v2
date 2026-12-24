import { impactAsync, ImpactFeedbackStyle } from "expo-haptics";
import GripVertical from "lucide-react-native/icons/grip-vertical";
import Minus from "lucide-react-native/icons/minus";
import { useLayoutEffect } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { Easing, type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import type { TileKey } from "@/features/modules/model";

import { Card } from "~/components/card";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors } from "~/theme";

import { labelOf } from "./model";
import { ModuleIcon } from "./tile";

const ROW = 60;
const OVER = 14;
const CURVE = Easing.bezier(0.32, 0.72, 0, 1);
const NONE = -1;

const tick = () => void impactAsync(ImpactFeedbackStyle.Light).catch(() => {});

// `refusals` grows when a move was not even tried, so the order stays as it was
type Props = { keys: TileKey[]; refusals: number; onMove: (key: TileKey, to: number) => void; onRemove: (key: TileKey) => void };

// A row held by its handle follows the finger, and the others make place for it
export function OrderList({ keys, refusals, onMove, onRemove }: Props) {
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
        <OrderRow key={key} tileKey={key} index={index} count={keys.length} from={from} offset={offset} onMove={onMove} onRemove={onRemove} />
      ))}
    </Card>
  );
}

type RowProps = Omit<Props, "keys" | "refusals"> & { tileKey: TileKey; index: number; count: number; from: SharedValue<number>; offset: SharedValue<number> };

function OrderRow({ tileKey, index, count, from, offset, onMove, onRemove }: RowProps) {
  const placeOf = (y: number) => {
    "worklet";
    return Math.max(0, Math.min(count - 1, index + Math.round(y / ROW)));
  };
  const drag = Gesture.Pan()
    .minDistance(0)
    .onStart(() => {
      if (from.get() !== NONE) return;
      from.set(index);
      scheduleOnRN(tick);
    })
    .onUpdate((e) => {
      if (from.get() === index) offset.set(Math.max(-index * ROW - OVER, Math.min((count - 1 - index) * ROW + OVER, e.translationY)));
    })
    .onFinalize(() => {
      if (from.get() !== index) return;
      const to = placeOf(offset.get());
      offset.set(
        withTiming((to - index) * ROW, { duration: 200, easing: CURVE }, () => {
          if (to === index) from.set(NONE);
          else scheduleOnRN(onMove, tileKey, to);
        }),
      );
    });
  const moving = useAnimatedStyle(() => {
    const held = from.get();
    if (held === index) return { zIndex: 2, borderRadius: 18, boxShadow: "0 12px 30px rgba(24,24,27,0.18), 0 0 0 0.5px rgba(24,24,27,0.08)", transform: [{ translateY: offset.get() }, { scale: 1.02 }] };
    const to = held === NONE ? NONE : Math.max(0, Math.min(count - 1, held + Math.round(offset.get() / ROW)));
    const shift = held === NONE ? 0 : index > held && index <= to ? -ROW : index < held && index >= to ? ROW : 0;
    // Back in place at once after the list has changed its order
    return { zIndex: 0, borderRadius: 24, boxShadow: "0 0 0 0 rgba(24,24,27,0)", transform: [{ translateY: held === NONE ? 0 : withTiming(shift, { duration: 280, easing: CURVE }) }, { scale: 1 }] };
  });
  const label = labelOf(tileKey);
  return (
    <Animated.View style={[styles.row, moving]}>
      {index > 0 && <View style={styles.line} />}
      {tileKey === "sport" ? (
        <View style={styles.remove} />
      ) : (
        <Press accessibilityLabel={`Usuń z konta: ${label}`} onPress={() => onRemove(tileKey)} style={styles.remove}>
          <View style={styles.minus}>
            <Minus size={16} color="#ffffff" strokeWidth={3.25} />
          </View>
        </Press>
      )}
      <ModuleIcon tileKey={tileKey} />
      <Txt variant="bodyStrong" style={styles.name}>
        {label}
      </Txt>
      <GestureDetector gesture={drag}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`Przesuń: ${label}`}
          accessibilityValue={{ text: `pozycja ${index + 1} z ${count}` }}
          accessibilityActions={[{ name: "increment", label: "Wyżej" }, { name: "decrement", label: "Niżej" }]}
          onAccessibilityAction={(e) => {
            const to = index + (e.nativeEvent.actionName === "increment" ? -1 : 1);
            if (to >= 0 && to < count) onMove(tileKey, to);
          }}
          style={styles.handle}
        >
          <GripVertical size={20} color={colors.chevron} />
        </View>
      </GestureDetector>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: ROW, flexDirection: "row", alignItems: "center", backgroundColor: colors.card },
  line: { position: "absolute", top: 0, left: 58, right: 16, height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  remove: { width: 58, height: ROW, alignItems: "center", justifyContent: "center" },
  minus: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: colors.danger },
  name: { flex: 1, minWidth: 0, paddingLeft: 12 },
  handle: { width: 56, height: ROW, alignItems: "center", justifyContent: "center" },
});
