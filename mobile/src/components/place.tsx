import { LinearGradient } from "expo-linear-gradient";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useNetworkNotice } from "~/data/network";
import { bottomEdge, colors, GUTTER, TAB_BAR_HEIGHT, topEdge } from "~/theme";

import { NETWORK_BAR_SPACE } from "./network-bar";
import { Txt } from "./text";

const CLEAR = "rgba(244,244,243,0)";

type Props = { title: string; large?: boolean; onTitleLongPress?: () => void; children?: React.ReactNode };

// Background of a tab: content scrolls under a faded top and under the tab bar. The title stands under the row
// of round buttons.
export function Place({ title, large, onTitleLongPress, children }: Props) {
  const insets = useSafeAreaInsets();
  const top = topEdge(insets.top);
  const bottom = bottomEdge(insets.bottom);
  const barSpace = useNetworkNotice() ? NETWORK_BAR_SPACE : 0;
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: GUTTER, paddingTop: top + (large ? 56 : 62) + barSpace, paddingBottom: bottom + TAB_BAR_HEIGHT + 40 }} showsVerticalScrollIndicator={false}>
        <Txt variant={large ? "title" : "screenTitle"} accessibilityRole="header" onLongPress={onTitleLongPress} style={styles.title}>
          {title}
        </Txt>
        {children}
      </ScrollView>
      <LinearGradient pointerEvents="none" colors={[colors.background, colors.background, CLEAR]} locations={[0, 0.48, 1]} style={[styles.edge, { top: 0, height: top + 60 }]} />
      <LinearGradient
        pointerEvents="none"
        colors={[CLEAR, colors.background, colors.background]}
        locations={[0, 0.58, 1]}
        style={[styles.edge, { bottom: 0, height: bottom + TAB_BAR_HEIGHT + 40 }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  title: { paddingHorizontal: 4, paddingBottom: 14 },
  edge: { position: "absolute", left: 0, right: 0 },
});
