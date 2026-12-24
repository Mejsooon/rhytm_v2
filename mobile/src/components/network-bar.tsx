import Wifi from "lucide-react-native/icons/wifi";
import WifiOff from "lucide-react-native/icons/wifi-off";
import { useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import Animated, { FadeInDown, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useOnline } from "~/data/network";
import { colors, fonts, GUTTER, topEdge } from "~/theme";

import { Txt } from "./text";

const BACK_MS = 4000;

// Under the row of round buttons, over the content
export function NetworkBar() {
  const insets = useSafeAreaInsets();
  const online = useOnline();
  const [wasOffline, setWasOffline] = useState(!online);
  if (!online && !wasOffline) setWasOffline(true);

  useEffect(() => {
    if (!online || !wasOffline) return;
    const timer = setTimeout(() => setWasOffline(false), BACK_MS);
    return () => clearTimeout(timer);
  }, [online, wasOffline]);

  if (online && !wasOffline) return null;
  const Icon = online ? Wifi : WifiOff;
  const [background, color] = online ? [colors.good, colors.greenDark] : [colors.warning, colors.warningText];
  return (
    <Animated.View
      key={String(online)}
      entering={FadeInDown.duration(300)}
      exiting={FadeOut.duration(150)}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      pointerEvents="none"
      style={[styles.bar, { top: topEdge(insets.top) + 52, backgroundColor: background }]}
    >
      <Icon size={20} color={color} />
      <Txt variant="secondary" color={color} style={styles.text}>
        {online ? "Znów online." : "Jesteś offline. Zmiany nie zapiszą się, dopóki nie wróci internet."}
      </Txt>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: { position: "absolute", left: GUTTER, right: GUTTER, minHeight: 52, borderRadius: 20, paddingVertical: 9, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 12 },
  text: { flex: 1, fontFamily: fonts.medium },
});
