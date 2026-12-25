import { useKeepAwake } from "expo-keep-awake";
import Check from "lucide-react-native/icons/check";
import X from "lucide-react-native/icons/x";
import { useEffect } from "react";
import { Linking, StyleSheet, View } from "react-native";
import Animated, { type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue } from "react-native-reanimated";

import { minutesText } from "@/features/assistant/chat-texts";

import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";
import { motion } from "~/utils/motion";

import { NO_PERMISSION, type Voice } from "./voice";

const STEP_MS = 60;
const BARS = 34;
const BAR_PX = 32;
const LOWEST = 0.14;
const QUIET = Array.from({ length: BARS }, () => 0);

function WaveBar({ levels, at }: { levels: SharedValue<number[]>; at: number }) {
  const height = useAnimatedStyle(() => ({ transform: [{ scaleY: LOWEST + (1 - LOWEST) * levels.get()[at] }] }));
  return <Animated.View style={[styles.bar, height]} />;
}

// The loudness of the last seconds, one bar for each STEP_MS
function Wave({ level }: { level: () => number }) {
  // A long message goes without a touch, and a locked screen would cut it
  useKeepAwake();
  const reduced = useReducedMotion();
  const levels = useSharedValue(QUIET);
  useEffect(() => {
    if (reduced) return;
    const timer = setInterval(() => levels.set([...levels.get().slice(1), level()]), STEP_MS);
    return () => clearInterval(timer);
  }, [reduced, levels, level]);
  return (
    <View style={styles.wave} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {QUIET.map((_, i) => (
        <WaveBar key={i} levels={levels} at={i} />
      ))}
    </View>
  );
}

// In place of the field, from the question about the microphone to the text
export function VoiceBar({ voice }: { voice: Voice }) {
  const reduced = useReducedMotion();
  const { state } = voice;
  return (
    <View accessibilityLabel="Nagrywanie głosówki" style={styles.box}>
      <Press onPress={voice.cancel} accessibilityLabel="Anuluj nagranie" style={styles.button}>
        <X size={21} color={colors.text} strokeWidth={2.25} />
      </Press>
      {state === "recording" ? (
        <>
          <Animated.View style={[styles.dot, !reduced && blink]} />
          <Txt style={styles.time}>{minutesText(voice.seconds)}</Txt>
          <Wave level={voice.level} />
          <Press onPress={voice.finish} accessibilityLabel="Gotowe, zamień na tekst" style={[styles.button, styles.black]}>
            <Check size={21} color="#ffffff" strokeWidth={2.5} />
          </Press>
        </>
      ) : (
        <Txt accessibilityLiveRegion="polite" style={styles.text}>
          {state === "asking" ? "Zezwól na mikrofon." : "Zamieniam na tekst…"}
        </Txt>
      )}
    </View>
  );
}

export function VoiceError({ voice, disabled }: { voice: Voice; disabled: boolean }) {
  if (!voice.error) return null;
  const needsSettings = voice.error === NO_PERMISSION;
  return (
    <Card style={styles.error}>
      <Txt accessibilityRole="alert">{voice.error}</Txt>
      {(needsSettings || voice.canRetry) && <Button kind="quiet" label={needsSettings ? "Otwórz ustawienia" : "Spróbuj ponownie"} disabled={!needsSettings && disabled} onPress={needsSettings ? () => void Linking.openSettings() : voice.retry} />}
    </Card>
  );
}

const blink = motion({ animationName: { "0%": { opacity: 1 }, "49%": { opacity: 1 }, "50%": { opacity: 0.25 }, "100%": { opacity: 0.25 } }, animationDuration: "1100ms", animationIterationCount: "infinite", animationTimingFunction: "linear" });

const styles = StyleSheet.create({
  box: { flexDirection: "row", alignItems: "center", minHeight: 56, padding: 6, borderRadius: 28, backgroundColor: colors.card, boxShadow: "0 0 0 0.5px rgba(24,24,27,0.1), 0 6px 24px rgba(24,24,27,0.09)" },
  button: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  black: { backgroundColor: colors.text },
  dot: { width: 10, height: 10, borderRadius: 5, marginLeft: 2, marginRight: 6, backgroundColor: "#c62f22" },
  time: { minWidth: 38, fontFamily: fonts.semibold, fontVariant: ["tabular-nums"] },
  wave: { flex: 1, height: 44, flexDirection: "row", alignItems: "center", gap: 2.5, paddingHorizontal: 8, overflow: "hidden" },
  bar: { width: 3, height: BAR_PX, borderRadius: 2, backgroundColor: colors.green },
  text: { flex: 1, paddingHorizontal: 4 },
  error: { padding: 16, gap: 12, marginBottom: 8 },
});
