import ScanFace from "lucide-react-native/icons/scan-face";
import Fingerprint from "lucide-react-native/icons/fingerprint-pattern";
import Eye from "lucide-react-native/icons/eye";
import EyeOff from "lucide-react-native/icons/eye-off";
import type { LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { Platform, StyleSheet, TextInput, type TextInputProps, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

import { initials, score, type Category, type Entry } from "@/features/passwords/model";

import { Card } from "~/components/card";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { type Tint, TINTS } from "~/screens/settings/rows";
import { colors, fonts } from "~/theme";

import { charactersText, STRENGTH, STRENGTH_COLORS, tintOf } from "./model";

// shortcut: iPhones with a button (SE) say "Face ID" too, though they have Touch ID; ask expo-local-authentication when
// someone uses one
export const FACE: { Icon: LucideIcon; name: string; unlock: string; use: string } =
  Platform.OS === "android"
    ? { Icon: Fingerprint, name: "Odcisk palca", unlock: "Odblokuj odciskiem palca", use: "Użyj odcisku palca" }
    : { Icon: ScanFace, name: "Face ID", unlock: "Odblokuj przez Face ID", use: "Użyj Face ID" };

// Nothing here goes to the keyboard's dictionary or to another password manager
export const SECRET_INPUT = { autoCapitalize: "none", autoCorrect: false, autoComplete: "off", spellCheck: false, textContentType: "none", importantForAutofill: "no" } as const satisfies TextInputProps;

export function BigCard({ title, text, children }: { title?: string; text?: string; children?: React.ReactNode }) {
  return (
    <Card style={styles.big}>
      {title && (
        <Txt variant="sheetTitle" accessibilityRole="header">
          {title}
        </Txt>
      )}
      {text && (
        <Txt color={colors.secondary} style={styles.text}>
          {text}
        </Txt>
      )}
      {children}
    </Card>
  );
}

export const Note = ({ children }: { children: string }) => (
  <Txt variant="secondary" color={colors.secondary} style={styles.note}>
    {children}
  </Txt>
);
export const ErrorText = ({ children }: { children: string }) => (
  <Txt variant="secondary" color={colors.danger} accessibilityRole="alert" style={styles.error}>
    {children}
  </Txt>
);

export function EntryTile({ entry, categories }: { entry: Pick<Entry, "service" | "categoryId">; categories: Category[] }) {
  const { background, color } = TINTS[tintOf(categories, entry.categoryId)];
  return (
    <View style={[styles.tile, { backgroundColor: background }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Txt color={color} maxFontSizeMultiplier={1.2} style={styles.initials}>
        {initials(entry.service)}
      </Txt>
    </View>
  );
}
export const CategoryDot = ({ tint }: { tint: Tint }) => <View style={[styles.dot, { backgroundColor: TINTS[tint].color }]} />;

export function Bars({ password }: { password: string }) {
  const points = score(password);
  return (
    <View style={styles.bars} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {[1, 2, 3, 4].map((bar) => (
        <View key={bar} style={[styles.bar, { backgroundColor: STRENGTH_COLORS[bar <= points ? points : 0] }]} />
      ))}
    </View>
  );
}
export const Strength = ({ password, empty }: { password: string; empty?: string }) => (
  <View>
    <Bars password={password} />
    <Txt variant="secondary" color={colors.secondary} accessibilityLiveRegion="polite" style={styles.strength}>
      {password === "" && empty ? empty : `${STRENGTH[score(password)]}, ${charactersText([...password].length)}`}
    </Txt>
  </View>
);

const colorOf = (character: string) => (/\d/.test(character) ? "#2643a8" : /[^\p{L}]/u.test(character) ? "#b23a0a" : colors.text);
// Digits and symbols stand out, so that it can be typed on another device
export const Plain = ({ password }: { password: string }) => (
  <Txt accessibilityLabel={password} style={styles.plain}>
    {[...password].map((character, i) => (
      <Txt key={i} color={colorOf(character)} style={styles.plain}>
        {character}
      </Txt>
    ))}
  </Txt>
);
export const Dots = () => (
  <Txt accessibilityLabel="Hasło ukryte" style={styles.dots}>
    {"•".repeat(12)}
  </Txt>
);

export const RoundIcon = ({ Icon, label, onPress }: { Icon: LucideIcon; label: string; onPress: () => void }) => (
  <Press accessibilityLabel={label} onPress={onPress} hitSlop={4} style={styles.round}>
    <Icon size={20} color={colors.text} />
  </Press>
);

export function SecretField({ value, isShown, onShow, onChange }: { value: string; isShown: boolean; onShow: () => void; onChange: (value: string) => void }) {
  const [isFocused, setFocused] = useState(false);
  const Icon = isShown ? EyeOff : Eye;
  return (
    <Card style={[styles.secret, isFocused && styles.focused]}>
      <TextInput accessibilityLabel="Hasło" placeholder="Hasło" placeholderTextColor="#75757c" {...SECRET_INPUT} secureTextEntry={!isShown} value={value} onChangeText={onChange} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={[styles.input, styles.mono]} />
      <Press accessibilityLabel={isShown ? "Ukryj hasło" : "Pokaż hasło"} onPress={onShow} style={styles.eye}>
        <Icon size={20} color={colors.secondary} />
      </Press>
    </Card>
  );
}

// A field in a card with others
export const LineField = ({ label, ...input }: TextInputProps & { label: string }) => <TextInput accessibilityLabel={label} placeholderTextColor="#75757c" autoComplete="off" autoCorrect={false} {...input} style={[styles.input, styles.line]} />;

const THUMB = 28;
export function Slider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  const [width, setWidth] = useState(0);
  const room = Math.max(1, width - THUMB);
  const move = (x: number) => {
    const next = Math.min(max, Math.max(min, Math.round(min + ((x - THUMB / 2) / room) * (max - min))));
    if (next !== value) onChange(next);
  };
  const drag = Gesture.Pan().runOnJS(true).activeOffsetX([-4, 4]).failOffsetY([-10, 10]).onUpdate(({ x }) => move(x));
  const tap = Gesture.Tap().runOnJS(true).onEnd(({ x }) => move(x));
  return (
    <GestureDetector gesture={Gesture.Race(drag, tap)}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min, max, now: value }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => onChange(Math.min(max, Math.max(min, value + (e.nativeEvent.actionName === "increment" ? 1 : -1))))}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={styles.slider}
      >
        <View style={styles.track} />
        <View style={[styles.thumb, { left: ((value - min) / (max - min)) * room }]} />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  big: { borderRadius: 28, paddingTop: 18, paddingHorizontal: 16, paddingBottom: 16, marginBottom: 24 },
  text: { paddingTop: 4 },
  note: { paddingHorizontal: 16, paddingBottom: 24, lineHeight: 20 },
  error: { paddingHorizontal: 4 },
  tile: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  initials: { fontFamily: fonts.semibold, fontSize: 15, letterSpacing: 0 },
  dot: { width: 16, height: 16, borderRadius: 8 },
  bars: { flexDirection: "row", gap: 4, paddingHorizontal: 4 },
  bar: { flex: 1, height: 5, borderRadius: 3 },
  strength: { paddingTop: 6, paddingHorizontal: 4 },
  plain: { fontFamily: fonts.mono, fontSize: 21, lineHeight: 30, letterSpacing: 0 },
  dots: { fontFamily: fonts.medium, fontSize: 21, lineHeight: 30, letterSpacing: 4 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#e9e9e8", alignItems: "center", justifyContent: "center" },
  secret: { minHeight: 56, paddingLeft: 18, paddingRight: 4, flexDirection: "row", alignItems: "center" },
  focused: { boxShadow: "0 0 0 1.5px #3f7350" },
  input: { flex: 1, minWidth: 0, minHeight: 56, padding: 0, fontFamily: fonts.regular, fontSize: 17, color: colors.text, outlineWidth: 0 },
  mono: { fontFamily: fonts.mono, fontSize: 16 },
  line: { paddingHorizontal: 16 },
  eye: { width: 48, height: 56, alignItems: "center", justifyContent: "center" },
  slider: { height: 44, justifyContent: "center" },
  track: { height: 6, borderRadius: 3, backgroundColor: "#dcdcdb" },
  thumb: { position: "absolute", width: THUMB, height: THUMB, borderRadius: THUMB / 2, backgroundColor: "#ffffff", boxShadow: "0 0 0 0.5px rgba(24,24,27,0.12), 0 2px 7px rgba(24,24,27,0.24)" },
});
