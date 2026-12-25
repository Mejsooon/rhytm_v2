import { BlurView } from "expo-blur";
import { Platform, type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";

import { shadow } from "~/theme";

// The shadow and the clipping need two views. Android shows solid white: its blur needs every screen wrapped as a
// target and costs frames.
export function Glass({ children, style, radius, isDense }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; radius: number; isDense?: boolean }) {
  return (
    <View style={[{ borderRadius: radius, boxShadow: shadow.glass }, style]}>
      <View style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]}>
        {Platform.OS !== "android" && <BlurView intensity={60} tint="light" style={StyleSheet.absoluteFill} />}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: Platform.OS === "android" ? "rgba(255,255,255,0.96)" : isDense ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.72)" }]} />
      </View>
      {children}
    </View>
  );
}
