import { LinearGradient } from "expo-linear-gradient";
import { useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { Image, type ImageSourcePropType, ScrollView, type ScrollViewInstance, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useNetworkNotice } from "~/data/network";
import { bottomEdge, colors, GUTTER, TAB_BAR_HEIGHT, topEdge } from "~/theme";

import { NETWORK_BAR_SPACE } from "./network-bar";
import { Txt } from "./text";

const CLEAR = "rgba(244,244,243,0)";
const HERO_HEIGHT = 240;

type Props = {
  // Without one the content draws its own
  title?: string;
  // The quieter end of the title, such as the date
  titleEnd?: string;
  lead?: string;
  large?: boolean;
  // A landscape across the top, under the round buttons
  hero?: ImageSourcePropType;
  // The same with own content, on a dark picture
  cover?: React.ReactNode;
  // What the top row says after the title has scrolled away; the title itself when left out
  shortTitle?: string;
  // The row of round buttons
  left?: React.ReactNode;
  right?: React.ReactNode;
  onTitleLongPress?: () => void;
  // Over the content, under the row of round buttons
  instead?: React.ReactNode;
  // Above everything on the screen, such as an open menu
  overlay?: React.ReactNode;
  // For a screen that scrolls by itself: its view, and a word about where it stands
  scroll?: { view: React.RefObject<ScrollViewInstance | null>; onMove: (y: number) => void };
  // A finger is on the content
  onTouch?: () => void;
  // While a finger moves a map on it
  isHeld?: boolean;
  // Under the content, instead of the place for the tab bar
  bottomSpace?: number;
  children?: React.ReactNode;
};

// Background of a tab: content scrolls under a faded top and under the tab bar. The title stands under the row
// of round buttons.
export function Place({ title, titleEnd, lead, large, hero, cover, shortTitle, left, right, onTitleLongPress, instead, overlay, scroll, onTouch, isHeld = false, bottomSpace, children }: Props) {
  const insets = useSafeAreaInsets();
  const top = topEdge(insets.top);
  const bottom = bottomEdge(insets.bottom);
  const barSpace = useNetworkNotice() ? NETWORK_BAR_SPACE : 0;
  const [isScrolled, setScrolled] = useState(false);
  const [sides, setSides] = useState({ left: 0, right: 0 });
  // In the middle of the screen when it fits there, otherwise in the middle of what the buttons leave
  const widest = Math.max(sides.left, sides.right);
  const room = widest > 110 ? { paddingLeft: sides.left + 10, paddingRight: sides.right + 10 } : { paddingHorizontal: widest + 10 };
  const hasPicture = hero !== undefined || cover !== undefined;
  const edge = !hasPicture || isScrolled;
  return (
    <View style={styles.screen}>
      <ScrollView
        ref={scroll?.view}
        scrollEnabled={!isHeld}
        automaticallyAdjustKeyboardInsets={scroll !== undefined}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: GUTTER, paddingTop: hasPicture ? 0 : top + (large || !title ? 56 : 62) + barSpace, paddingBottom: bottomSpace ?? bottom + TAB_BAR_HEIGHT + 40 }}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onTouchStart={onTouch}
        onTouchMove={onTouch}
        onScroll={(e) => {
          const { y } = e.nativeEvent.contentOffset;
          scroll?.onMove(y);
          setScrolled(y > (cover ? 290 : hero ? 190 : 46));
        }}
      >
        {cover && <View style={styles.cover}>{cover}</View>}
        {hero && (
          <View style={styles.hero}>
            <Landscape source={hero} ratio={402 / 240} />
          </View>
        )}
        {title && (
          <View style={[styles.header, hero !== undefined && styles.underHero]}>
            <Txt variant={large ? "title" : "screenTitle"} accessibilityRole="header" onLongPress={onTitleLongPress}>
              {title}
              {titleEnd && <Txt variant={large ? "title" : "screenTitle"} color={colors.titleMuted}>{` ${titleEnd}`}</Txt>}
            </Txt>
            {lead && (
              <Txt color={colors.secondary} style={styles.lead}>
                {lead}
              </Txt>
            )}
          </View>
        )}
        {children}
      </ScrollView>
      {edge && (
        <LinearGradient
          pointerEvents="none"
          colors={[colors.background, colors.background, CLEAR]}
          locations={[0, isScrolled ? 0.78 : 0.48, 1]}
          style={[styles.edge, { top: 0, height: top + (isScrolled ? 74 : 60) }]}
        />
      )}
      <LinearGradient
        pointerEvents="none"
        colors={[CLEAR, colors.background, colors.background]}
        locations={[0, 0.58, 1]}
        style={[styles.edge, { bottom: 0, height: bottom + TAB_BAR_HEIGHT + 40 }]}
      />
      {instead}
      <View style={[styles.bar, { top }]} pointerEvents="box-none">
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.middle, fade, room, { opacity: isScrolled ? 1 : 0 }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Txt variant="bodyStrong" numberOfLines={1}>
            {shortTitle ?? [title, titleEnd].filter(Boolean).join(" ")}
          </Txt>
        </Animated.View>
        <View pointerEvents="box-none" onLayout={({ nativeEvent }) => setSides((now) => ({ ...now, left: nativeEvent.layout.width }))}>
          {left}
        </View>
        <View pointerEvents="box-none" onLayout={({ nativeEvent }) => setSides((now) => ({ ...now, right: nativeEvent.layout.width }))}>
          {right}
        </View>
      </View>
      {cover && !edge && <LightStatusBar />}
      {overlay}
    </View>
  );
}

// Other tabs stay mounted behind this one
const LightStatusBar = () => useIsFocused() && <StatusBar style="light" />;

// Pixels of the picture stay at the bottom, as wide as its frame
export function Landscape({ source, ratio }: { source: ImageSourcePropType; ratio: number }) {
  return (
    <View style={[styles.landscape, { aspectRatio: ratio }]}>
      <Image source={source} accessible={false} style={styles.picture} />
    </View>
  );
}

const fade = { transitionProperty: "opacity", transitionDuration: "200ms" } as const;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  hero: { height: HERO_HEIGHT, marginHorizontal: -GUTTER, overflow: "hidden" },
  cover: { marginHorizontal: -GUTTER, overflow: "hidden" },
  landscape: { position: "absolute", left: 0, right: 0, bottom: 0 },
  picture: { width: "100%", height: "100%" },
  header: { paddingHorizontal: 4, paddingBottom: 14 },
  underHero: { paddingTop: 20, paddingBottom: 16 },
  lead: { paddingTop: 4 },
  edge: { position: "absolute", left: 0, right: 0 },
  bar: { position: "absolute", left: GUTTER, right: GUTTER, height: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  middle: { alignItems: "center", justifyContent: "center" },
});
