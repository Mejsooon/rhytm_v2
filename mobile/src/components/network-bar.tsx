import { usePathname } from "expo-router";
import Wifi from "lucide-react-native/icons/wifi";
import WifiOff from "lucide-react-native/icons/wifi-off";
import { StyleSheet } from "react-native";
import Animated, { FadeInDown, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useNetworkNotice } from "~/data/network";
import { colors, fonts, GUTTER, topEdge } from "~/theme";

import { Txt } from "./text";

// Screens move their content down by this much
export const NETWORK_BAR_SPACE = 64;

// Under the row of round buttons, over the content
export function NetworkBar() {
  const insets = useSafeAreaInsets();
  const notice = useNetworkNotice();
  const isInVault = usePathname().startsWith("/moduly/hasla");
  if (!notice) return null;
  const online = notice === "back";
  const Icon = online ? Wifi : WifiOff;
  const [background, color] = online ? [colors.good, colors.greenDark] : [colors.warning, colors.warningText];
  return (
    <Animated.View
      key={notice}
      entering={FadeInDown.duration(300)}
      exiting={FadeOut.duration(150)}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      pointerEvents="none"
      style={[styles.bar, { top: topEdge(insets.top) + 52, backgroundColor: background }]}
    >
      {(online || !isInVault) && <Icon size={20} color={color} />}
      <Txt variant="secondary" color={color} style={styles.text}>
        {online ? "Znów online." : `Jesteś offline. Zmiany nie zapiszą się, dopóki nie wróci internet.${isInVault ? " Hasła możesz czytać i kopiować." : ""}`}
      </Txt>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: { position: "absolute", left: GUTTER, right: GUTTER, minHeight: 52, borderRadius: 20, paddingVertical: 9, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 12 },
  text: { flex: 1, fontFamily: fonts.medium },
});
