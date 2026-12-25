import { BlurView } from "expo-blur";
import LayoutGrid from "lucide-react-native/icons/layout-grid";
import Plus from "lucide-react-native/icons/plus";
import Trash2 from "lucide-react-native/icons/trash-2";
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { cubicBezier, useReducedMotion } from "react-native-reanimated";

import type { TileKey } from "@/features/modules/model";

import { Card } from "~/components/card";
import { MenuFrame, type MenuItem, MenuRow } from "~/components/menu";
import { Press } from "~/components/press";
import { GUTTER } from "~/theme";
import { motion } from "~/utils/motion";

import { labelOf, type Tile, TILE_ACTIONS } from "./model";
import { TileBody, tileLabel } from "./tile";

export type Held = { key: TileKey; x: number; y: number; width: number; height: number };
type Props = { held: Held; tile: Tile; canAdd: boolean; onOpen: () => void; onAdd: () => void; onOrder: () => void; onRemove: () => void; onClose: () => void };

const MENU_WIDTH = 250;
const MENU_SPACE = 190;
const GAP = 14;

// The held tile stays where it was, above a blurred screen, and its menu opens next to it
export function HeldTile({ held, tile, canAdd, onOpen, onAdd, onOrder, onRemove, onClose }: Props) {
  const { width: screen, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const isLeft = held.x + held.width / 2 < screen / 2;
  const isAbove = held.y + held.height + MENU_SPACE > height - 100;
  const left = Math.max(GUTTER, Math.min(screen - GUTTER - MENU_WIDTH, isLeft ? held.x : held.x + held.width - MENU_WIDTH));
  const items: MenuItem[] = [
    ...(canAdd ? [{ label: TILE_ACTIONS[held.key].label, Icon: Plus, onPress: onAdd }] : []),
    { label: "Zmień kolejność", Icon: LayoutGrid, onPress: onOrder },
    ...(held.key === "sport" ? [] : [{ label: "Usuń z konta", Icon: Trash2, isDanger: true, onPress: onRemove }]),
  ];
  const close = (then: () => void) => () => {
    onClose();
    then();
  };
  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, appear]}>
        {Platform.OS !== "android" && <BlurView intensity={30} tint="light" style={StyleSheet.absoluteFill} />}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: Platform.OS === "android" ? "rgba(244,244,243,0.94)" : "rgba(244,244,243,0.55)" }]} />
      </Animated.View>
      <MenuFrame
        label={labelOf(held.key)}
        width={MENU_WIDTH}
        place={{ left, right: undefined, transformOrigin: `${isLeft ? "left" : "right"} ${isAbove ? "bottom" : "top"}`, ...(isAbove ? { top: undefined, bottom: height - held.y + GAP } : { top: held.y + held.height + GAP }) }}
        onClose={onClose}
      >
        {items.map((item) => (
          <MenuRow key={item.label} {...item} onPress={close(item.onPress)} />
        ))}
      </MenuFrame>
      <Animated.View style={[styles.tile, { left: held.x, top: held.y, width: held.width }, !reduced && lift]}>
        <Press accessibilityLabel={tileLabel(held.key, tile)} onPress={close(onOpen)}>
          <Card style={[styles.card, { height: held.height }]}>
            <TileBody tileKey={held.key} tile={tile} />
          </Card>
        </Press>
      </Animated.View>
    </View>
  );
}

const CURVE = cubicBezier(0.32, 0.72, 0, 1);
const appear = motion({ animationName: { from: { opacity: 0 }, to: { opacity: 1 } }, animationDuration: "220ms", animationTimingFunction: CURVE });
const lift = motion({ animationName: { from: { transform: [{ scale: 1 }] }, to: { transform: [{ scale: 1.04 }] } }, animationDuration: "300ms", animationTimingFunction: CURVE, animationFillMode: "forwards" });

const styles = StyleSheet.create({
  tile: { position: "absolute" },
  card: { paddingTop: 14, paddingHorizontal: 16, paddingBottom: 13, boxShadow: "0 18px 44px rgba(24,24,27,0.2), 0 0 0 0.5px rgba(24,24,27,0.06)" },
});
