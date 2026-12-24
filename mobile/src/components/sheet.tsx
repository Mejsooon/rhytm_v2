import X from "lucide-react-native/icons/x";
import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { bottomEdge, colors, radius, shadow, topEdge } from "~/theme";
import { dragOffset, shouldDismiss } from "~/utils/sheet-physics";

import { useCountedSheet } from "./open-sheets";
import { Press } from "./press";
import { Txt } from "./text";
import { ToastBar } from "./toast";

const CURVE = Easing.bezier(0.32, 0.72, 0, 1);

type Props = { open: boolean; onClose: () => void; title: string; subtitle?: string; children: React.ReactNode };

export function Sheet({ open, onClose, title, subtitle, children }: Props) {
  const { height: screen } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  useCountedSheet(mounted);

  const offset = useSharedValue(screen);
  const height = useSharedValue(screen);
  const start = useSharedValue(0);

  useEffect(() => {
    if (!mounted) return;
    if (open) {
      offset.set(withTiming(0, { duration: 420, easing: CURVE }));
      return;
    }
    offset.set(
      withTiming(screen, { duration: 300, easing: CURVE }, (finished) => {
        if (finished) scheduleOnRN(setMounted, false);
      }),
    );
  }, [open, mounted, screen, offset]);

  const close = () => {
    if (open) onClose();
  };

  // The screen may refuse to close, so the sheet goes back unless `open` changes
  const closeDragged = () => {
    offset.set(withTiming(0, { duration: 400, easing: CURVE }));
    close();
  };

  // Catching a sheet that is closing would stop its animation, and it would stay on the screen for good
  const drag = Gesture.Pan()
    .enabled(open)
    .onStart(() => {
      start.set(offset.get());
    })
    .onUpdate((e) => {
      offset.set(dragOffset(start.get() + e.translationY, height.get()));
    })
    .onEnd((e) => {
      if (shouldDismiss(offset.get(), e.velocityY, height.get())) scheduleOnRN(closeDragged);
      else offset.set(withTiming(0, { duration: 400, easing: CURVE }));
    });

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() }] }));
  const shadeStyle = useAnimatedStyle(() => ({ opacity: interpolate(offset.get(), [0, height.get()], [1, 0], "clamp") }));

  if (!mounted) return null;
  return (
    <Modal transparent visible statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={close}>
      <GestureHandlerRootView style={styles.fill}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.shade, shadeStyle]}>
          <Pressable style={styles.fill} onPress={close} accessibilityRole="button" accessibilityLabel="Zamknij tło" />
        </Animated.View>
        <Animated.View
          onLayout={(e) => height.set(e.nativeEvent.layout.height)}
          style={[styles.sheet, { bottom: bottomEdge(insets.bottom, 8), maxHeight: screen - topEdge(insets.top) - 20 }, sheetStyle]}
        >
          <GestureDetector gesture={drag}>
            <View>
              <View style={styles.grabArea}>
                <View style={styles.grabber} />
              </View>
              <View style={styles.header}>
                <View style={styles.title}>
                  <Txt variant="sheetTitle" accessibilityRole="header">
                    {title}
                  </Txt>
                  {subtitle && (
                    <Txt variant="secondary" color={colors.secondary} style={styles.subtitle}>
                      {subtitle}
                    </Txt>
                  )}
                </View>
                <Press onPress={close} accessibilityLabel="Zamknij" style={styles.close}>
                  <X size={20} color={colors.closeIcon} />
                </Press>
              </View>
            </View>
          </GestureDetector>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        </Animated.View>
        {open && <ToastBar style={{ top: topEdge(insets.top) }} />}
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shade: { backgroundColor: colors.shade },
  sheet: { position: "absolute", left: 8, right: 8, backgroundColor: colors.sheet, borderRadius: radius.sheet, boxShadow: shadow.sheet, overflow: "hidden" },
  grabArea: { height: 22, alignItems: "center", justifyContent: "center" },
  grabber: { width: 36, height: 5, borderRadius: 3, backgroundColor: colors.grabber },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingTop: 2, paddingRight: 12, paddingBottom: 14, paddingLeft: 20 },
  title: { flex: 1, paddingTop: 6 },
  subtitle: { fontSize: 15, lineHeight: 20, paddingTop: 2 },
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.close, alignItems: "center", justifyContent: "center" },
  scroll: { flexGrow: 0 },
  body: { paddingHorizontal: 16, paddingBottom: 20, gap: 14 },
});
