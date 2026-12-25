import { type ReactNode, useState } from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

type Props = { count: number; picked: number | null; about: string; text: string; testId: string; style?: StyleProp<ViewStyle>; children: ReactNode; onPick: (change: (now: number | null) => number | null) => void };

// A chart read with a finger: a sideways move shows one item after another, a second tap on the same one goes back
export function Scrub({ count, picked, about, text, testId, style, children, onPick }: Props) {
  const [width, setWidth] = useState(0);
  const last = count - 1;
  const at = (x: number) => Math.min(last, Math.max(0, Math.floor((x / width) * count)));
  const drag = Gesture.Pan().runOnJS(true).activeOffsetX([-6, 6]).failOffsetY([-10, 10]).onUpdate(({ x }) => onPick(() => at(x)));
  const tap = Gesture.Tap().runOnJS(true).withTestId(testId).onEnd(({ x }) => onPick((now) => (now === at(x) ? null : at(x))));
  return (
    <GestureDetector gesture={Gesture.Race(drag, tap)}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={about}
        accessibilityValue={{ text: picked === null ? "" : text }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => onPick((now) => (now === null ? last : Math.min(last, Math.max(0, now + (e.nativeEvent.actionName === "increment" ? 1 : -1)))))}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={style}
      >
        {children}
      </View>
    </GestureDetector>
  );
}
