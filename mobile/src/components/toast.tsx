import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeInDown, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { bottomEdge, colors, GUTTER, radius, TAB_BAR_HEIGHT } from "~/theme";

import { Press } from "./press";
import { Txt } from "./text";

const VISIBLE_MS = 6000;

type Show = (message: string, undo?: () => void) => void;
type Current = { id: number; message: string; undo?: () => void };

const ToastContext = createContext<Show>(() => {});
export const useToast = () => useContext(ToastContext);

// shortcut: hidden under an open Sheet and, on iOS, under the assistant; before the first undo there, draw it above them
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState<Current | null>(null);
  const nextId = useRef(0);

  const show = useCallback<Show>((message, undo) => {
    nextId.current += 1;
    setCurrent({ id: nextId.current, message, undo });
  }, []);

  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => setCurrent(null), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [current]);

  const undo = () => {
    setCurrent(null);
    current?.undo?.();
  };

  return (
    <ToastContext value={show}>
      {children}
      {current && (
        <Animated.View
          key={current.id}
          entering={FadeInDown.duration(300)}
          exiting={FadeOut.duration(150)}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={[styles.toast, { bottom: bottomEdge(insets.bottom) + TAB_BAR_HEIGHT + 12 }]}
        >
          <View style={styles.text}>
            <Txt style={styles.message} color="#ffffff">
              {current.message}
            </Txt>
          </View>
          {current.undo && (
            <Press onPress={undo} style={styles.undo}>
              <Txt variant="bodyStrong" color={colors.greenOnDark}>
                Cofnij
              </Txt>
            </Press>
          )}
        </Animated.View>
      )}
    </ToastContext>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: "absolute",
    left: GUTTER,
    right: GUTTER,
    minHeight: 52,
    borderRadius: radius.toast,
    backgroundColor: colors.toast,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 6,
    paddingRight: 8,
    paddingLeft: 20,
  },
  text: { flex: 1 },
  message: { fontSize: 15, lineHeight: 20 },
  undo: { height: 44, paddingHorizontal: 14, justifyContent: "center" },
});
