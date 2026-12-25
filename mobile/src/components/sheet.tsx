import X from "lucide-react-native/icons/x";
import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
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

// "card": as high as it can be, but with a margin around like the short ones
// "fit": as high as its content, which has a button under what scrolls
type Tall = boolean | "card" | "fit";

// For screens with several sheets: they fill one, because iOS opens no window while another one closes
export type SheetParts = { title: string; subtitle?: string; isTall?: Tall; body: React.ReactNode };

// `full`: up to the top of the screen and without the header, which its content draws. `isTall`: as high, with the
// header; the content scrolls by itself, so that it can keep a button at the bottom.
type Props = { open: boolean; onClose: () => void; title?: string; subtitle?: string; full?: boolean; isTall?: Tall; children: React.ReactNode };

export function Sheet({ open, onClose, title, subtitle, full, isTall, children }: Props) {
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
        <KeyboardAvoidingView behavior="padding" pointerEvents="box-none" style={styles.frame}>
          <Animated.View
            // A second tap while it slides away would do the same again
            pointerEvents={open ? "auto" : "none"}
            onLayout={(e) => height.set(e.nativeEvent.layout.height)}
            style={[styles.sheet, full || isTall === true ? [styles.full, { height: screen - topEdge(insets.top) - 15 }] : { ...(isTall === "card" && { height: screen }), marginBottom: bottomEdge(insets.bottom, 8), maxHeight: screen - topEdge(insets.top) - 20 }, sheetStyle]}
          >
            <GestureDetector gesture={drag}>
              <View style={full && styles.fullGrab}>
                <View style={styles.grabArea}>
                  <View style={styles.grabber} />
                </View>
                {!full && (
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
                )}
              </View>
            </GestureDetector>
            {isTall ? (
              <View style={isTall === "fit" ? styles.fit : styles.fill}>{children}</View>
            ) : (
              <ScrollView style={full ? styles.fill : styles.scroll} contentContainerStyle={full ? styles.fullBody : styles.body} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                {children}
              </ScrollView>
            )}
          </Animated.View>
        </KeyboardAvoidingView>
        {open && <ToastBar style={{ top: topEdge(insets.top) }} />}
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shade: { backgroundColor: colors.shade },
  frame: { ...StyleSheet.absoluteFill, justifyContent: "flex-end" },
  full: { marginHorizontal: 0, borderBottomLeftRadius: 0, borderBottomRightRadius: 0, backgroundColor: colors.background },
  fullGrab: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 1 },
  fullBody: { flexGrow: 1 },
  sheet: { flexShrink: 1, marginHorizontal: 8, backgroundColor: colors.sheet, borderRadius: radius.sheet, boxShadow: shadow.sheet, overflow: "hidden" },
  grabArea: { height: 22, alignItems: "center", justifyContent: "center" },
  grabber: { width: 36, height: 5, borderRadius: 3, backgroundColor: colors.grabber },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingTop: 2, paddingRight: 12, paddingBottom: 14, paddingLeft: 20 },
  title: { flex: 1, paddingTop: 6 },
  subtitle: { fontSize: 15, lineHeight: 20, paddingTop: 2 },
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.close, alignItems: "center", justifyContent: "center" },
  fit: { flexShrink: 1, minHeight: 0 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { paddingHorizontal: 16, paddingBottom: 20, gap: 14 },
});
