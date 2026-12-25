import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import Animated, { FadeInDown, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { bottomEdge, colors, GUTTER, radius, TAB_BAR_HEIGHT } from "~/theme";

import { useAnySheet } from "./open-sheets";
import { Press } from "./press";
import { Txt } from "./text";

export const VISIBLE_MS = 6000;

// `action` is an undo, or "Ponów" for a save that failed
// `more`: another button before it. An empty message hides the current one.
type More = { label: string; onPress: () => void };
type Show = (message: string, action?: () => void, label?: string, more?: More) => void;
type Current = { id: number; message: string; action?: () => void; label: string; more?: More };

const ToastContext = createContext<Show>(() => {});
const CurrentContext = createContext<{ current: Current | null; hide: () => void }>({ current: null, hide: () => {} });
const HideContext = createContext<(message: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);
// Hides this message, unless another one has taken its place
export const useHideToast = () => useContext(HideContext);

// shortcut: on iOS hidden under the assistant; before the first undo there, draw it above
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState<Current | null>(null);
  const nextId = useRef(0);
  const anySheet = useAnySheet();

  const show = useCallback<Show>((message, action, label = "Cofnij", more) => {
    nextId.current += 1;
    setCurrent(message ? { id: nextId.current, message, action, label, more } : null);
  }, []);

  const hideMessage = useCallback((message: string) => setCurrent((now) => (now?.message === message ? null : now)), []);

  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => setCurrent(null), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [current]);

  const shown = useMemo(() => ({ current, hide: () => setCurrent(null) }), [current]);
  return (
    <ToastContext value={show}>
      <HideContext value={hideMessage}>
        <CurrentContext value={shown}>
          {children}
          {!anySheet && <ToastBar style={{ bottom: bottomEdge(insets.bottom) + TAB_BAR_HEIGHT + 12 }} />}
        </CurrentContext>
      </HideContext>
    </ToastContext>
  );
}

// A sheet covers the whole app, so an open one draws the message itself
export function ToastBar({ style }: { style: StyleProp<ViewStyle> }) {
  const { current, hide } = useContext(CurrentContext);
  if (!current) return null;
  const { action, label, more } = current;
  const act = (press: () => void) => {
    hide();
    press();
  };
  return (
    <Animated.View key={current.id} entering={FadeInDown.duration(300)} exiting={FadeOut.duration(150)} accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.toast, style]}>
      <View style={styles.text}>
        <Txt style={styles.message} color="#ffffff">
          {current.message}
        </Txt>
      </View>
      {more && (
        <Press onPress={() => act(more.onPress)} style={[styles.action, styles.more]}>
          <Txt variant="bodyStrong" color={colors.greenOnDark}>
            {more.label}
          </Txt>
        </Press>
      )}
      {action && (
        <Press onPress={() => act(action)} style={styles.action}>
          <Txt variant="bodyStrong" color={colors.greenOnDark}>
            {label}
          </Txt>
        </Press>
      )}
    </Animated.View>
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
  action: { height: 44, paddingHorizontal: 14, justifyContent: "center" },
  more: { paddingHorizontal: 6, marginRight: -12 },
});
