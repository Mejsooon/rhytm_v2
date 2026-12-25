import { useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cubicBezier } from "react-native-reanimated";

import { colors } from "~/theme";
import { motion } from "~/utils/motion";

import { Press } from "./press";
import { Txt } from "./text";

// The same on both phones: the system switch of Android looks different. `inCard`: as high as the rows of a card, not of a menu.
export function Toggle({ label, detail, isOn, disabled, inCard, isStrong, leading, onChange }: { label: string; detail?: string; isOn: boolean; disabled?: boolean; inCard?: boolean | "low"; isStrong?: boolean; leading?: React.ReactNode; onChange: (isOn: boolean) => void }) {
  return (
    <Press accessibilityRole="switch" accessibilityLabel={label} accessibilityHint={detail} accessibilityState={{ checked: isOn, disabled }} disabled={disabled} onPress={() => onChange(!isOn)} style={[styles.row, inCard && styles.card, inCard === "low" && styles.low]}>
      {leading}
      <View style={styles.label}>
        <Txt variant={isStrong ? "bodyStrong" : "body"}>{label}</Txt>
        {detail && (
          <Txt variant="secondary" color={colors.secondary}>
            {detail}
          </Txt>
        )}
      </View>
      <Animated.View style={[styles.track, fade, { backgroundColor: isOn ? colors.green : "#d4d4d6" }]}>
        <Animated.View style={[styles.thumb, slide, { transform: [{ translateX: isOn ? 20 : 0 }] }]} />
      </Animated.View>
    </Press>
  );
}

// Saved at once: shows the new state until the server answers, and then what was saved
export function SavedToggle({ isOn, detail, onSave, ...props }: { label: string; detail: (isOn: boolean) => string; isOn: boolean; disabled?: boolean; inCard?: boolean; onSave: (isOn: boolean) => Promise<unknown> }) {
  const [next, setNext] = useState<boolean | null>(null);
  const shown = next ?? isOn;
  const change = (value: boolean) => {
    if (next !== null) return;
    setNext(value);
    void onSave(value).finally(() => setNext(null));
  };
  return <Toggle {...props} detail={detail(shown)} isOn={shown} onChange={change} />;
}

const fade = motion({ transitionProperty: ["backgroundColor"], transitionDuration: "200ms" });
const slide = motion({ transitionProperty: ["transform"], transitionDuration: "260ms", transitionTimingFunction: cubicBezier(0.32, 0.72, 0, 1) });

const styles = StyleSheet.create({
  row: { minHeight: 46, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", gap: 12 },
  low: { minHeight: 52, paddingVertical: 8 },
  card: { minHeight: 60, paddingHorizontal: 16, paddingVertical: 8 },
  label: { flex: 1 },
  track: { width: 51, height: 31, borderRadius: 16, padding: 2 },
  thumb: { width: 27, height: 27, borderRadius: 13.5, backgroundColor: "#ffffff", boxShadow: "0 2px 5px rgba(0,0,0,0.18)" },
});
