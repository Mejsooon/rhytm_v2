// The assistant over the screen it was opened from: its lower half for a question about that screen, or all of it
import { useCallback, useEffect, useState } from "react";
import { BackHandler, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { useCountedSheet } from "~/components/open-sheets";
import { colors, radius } from "~/theme";

const CURVE = Easing.bezier(0.32, 0.72, 0, 1);
const HALF = 436 / 874;
const PULL_UP = 40;
const PULL_DOWN = 90;
const FAST = 900;

type Props = {
  isHalf: boolean;
  onFull: () => void;
  // After it has slid away
  onClosed: () => void;
  // Returns true when there was something inside to go back from
  onBack: () => boolean;
  // `handle`: what drags the half
  children: (parts: { close: () => void; drag: (handle: React.ReactElement) => React.ReactNode }) => React.ReactNode;
};

export function Frame({ isHalf, onFull, onClosed, onBack, children }: Props) {
  const { height } = useWindowDimensions();
  const half = Math.round(height * HALF);
  const [isClosing, setClosing] = useState(false);
  const top = useSharedValue(isHalf ? half : 0);
  const offset = useSharedValue(height);
  // Covers the rest of the app like a sheet does, also our banner of a notification
  useCountedSheet(true);

  useEffect(() => {
    if (isClosing) return;
    offset.set(withTiming(0, { duration: 420, easing: CURVE }));
    top.set(withTiming(isHalf ? half : 0, { duration: 420, easing: CURVE }));
  }, [isClosing, isHalf, half, offset, top]);

  const close = useCallback(() => {
    setClosing(true);
    offset.set(
      withTiming(height, { duration: 300, easing: CURVE }, (isFinished) => {
        if (isFinished) scheduleOnRN(onClosed);
      }),
    );
  }, [height, offset, onClosed]);

  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!onBack()) close();
      return true;
    });
    return () => back.remove();
  }, [onBack, close]);

  const pan = Gesture.Pan()
    .enabled(isHalf && !isClosing)
    .onUpdate(({ translationY }) => {
      if (translationY < 0) top.set(Math.max(0, half + translationY));
      else offset.set(translationY);
    })
    .onEnd(({ translationY, velocityY }) => {
      if (translationY > PULL_DOWN || velocityY > FAST) return scheduleOnRN(close);
      offset.set(withTiming(0, { duration: 300, easing: CURVE }));
      if (translationY < -PULL_UP || velocityY < -FAST) scheduleOnRN(onFull);
      else top.set(withTiming(half, { duration: 300, easing: CURVE }));
    });

  const panel = useAnimatedStyle(() => {
    const round = top.get() > 0 || offset.get() > 0 ? radius.sheet : 0;
    return { top: top.get(), transform: [{ translateY: offset.get() }], borderTopLeftRadius: round, borderTopRightRadius: round };
  });
  const shade = useAnimatedStyle(() => ({ opacity: interpolate(offset.get(), [0, height - half], [1, 0], "clamp") }));
  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.shade, shade]}>
        <Pressable style={styles.fill} onPress={close} accessibilityRole="button" accessibilityLabel="Zamknij tło" />
      </Animated.View>
      <Animated.View accessibilityViewIsModal pointerEvents={isClosing ? "none" : "auto"} style={[styles.panel, panel]}>
        {children({ close, drag: (handle) => <GestureDetector gesture={pan}>{handle}</GestureDetector> })}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shade: { backgroundColor: colors.shade },
  panel: { position: "absolute", left: 0, right: 0, bottom: 0, overflow: "hidden", backgroundColor: colors.background },
});
