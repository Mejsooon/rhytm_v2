import type { LucideIcon } from "lucide-react-native";
import { useEffect } from "react";
import { BackHandler, Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import Animated, { cubicBezier, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, GUTTER, topEdge } from "~/theme";
import { motion } from "~/utils/motion";

import { Glass } from "./glass";
import { Press } from "./press";
import { Txt } from "./text";

export type MenuItem = { label: string; Icon: LucideIcon; isDanger?: boolean; onPress: () => void };

// Drops from the round buttons at the top. Drawn on the screen, not in a window of its own: iOS would not open a sheet
// while that window is still closing.
export function Menu({ label, width, items, onClose }: { label: string; width?: number; items: MenuItem[]; onClose: () => void }) {
  return (
    <MenuFrame label={label} width={width} onClose={onClose}>
      {items.map((item) => (
        <MenuRow
          key={item.label}
          {...item}
          onPress={() => {
            onClose();
            item.onPress();
          }}
        />
      ))}
    </MenuFrame>
  );
}

export const MenuRow = ({ label, Icon, isDanger, onPress }: MenuItem) => (
  <Press accessibilityRole="menuitem" onPress={onPress} style={styles.item}>
    <Txt color={isDanger ? colors.danger : colors.text} style={styles.label}>
      {label}
    </Txt>
    <Icon size={20} color={isDanger ? colors.danger : colors.text} />
  </Press>
);

// `place`: elsewhere than under the round buttons
export function MenuFrame({ label, width = 250, place, onClose, children }: { label: string; width?: number; place?: ViewStyle; onClose: () => void; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => back.remove();
  }, [onClose]);
  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Zamknij menu" />
      <Animated.View style={[styles.place, { top: topEdge(insets.top) + 52, width }, place, !reduced && pop]} accessibilityRole="menu" accessibilityLabel={label}>
        <Glass radius={28} isDense style={styles.list}>
          {children}
        </Glass>
      </Animated.View>
    </View>
  );
}

const pop = motion({
  animationName: { from: { opacity: 0, transform: [{ scale: 0.9 }] }, to: { opacity: 1, transform: [{ scale: 1 }] } },
  animationDuration: "260ms",
  animationTimingFunction: cubicBezier(0.32, 0.72, 0, 1),
});

const styles = StyleSheet.create({
  place: { position: "absolute", right: GUTTER, transformOrigin: "top right" },
  list: { paddingVertical: 8 },
  item: { minHeight: 46, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", gap: 12 },
  label: { flex: 1 },
});
