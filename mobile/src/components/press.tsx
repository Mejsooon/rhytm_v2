import { useState } from "react";
import { Pressable, type PressableProps, type StyleProp, StyleSheet, type ViewStyle } from "react-native";
import Animated, { cubicBezier, useReducedMotion } from "react-native-reanimated";

type Props = Omit<PressableProps, "children" | "style"> & { children: React.ReactNode; style?: StyleProp<ViewStyle>; containerStyle?: StyleProp<ViewStyle> };

// Everything that can be pressed shrinks a little under the finger
export function Press({ children, style, containerStyle, disabled, ...props }: Props) {
  const [pressed, setPressed] = useState(false);
  const reduced = useReducedMotion();
  return (
    <Pressable
      accessibilityRole="button"
      pressRetentionOffset={16}
      {...props}
      disabled={disabled}
      style={containerStyle}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
    >
      <Animated.View style={[transition, style, pressed && (reduced ? styles.dimmed : styles.pressed), disabled && styles.disabled]}>{children}</Animated.View>
    </Pressable>
  );
}

// Outside StyleSheet.create, whose types do not know Reanimated's curves
const transition = {
  opacity: 1,
  transform: [{ scale: 1 }],
  transitionProperty: ["transform", "opacity"] as string[],
  transitionDuration: "120ms",
  transitionTimingFunction: cubicBezier(0.32, 0.72, 0, 1),
};

const styles = StyleSheet.create({
  pressed: { transform: [{ scale: 0.97 }], opacity: 0.85 },
  dimmed: { opacity: 0.85 },
  disabled: { opacity: 0.4 },
});
