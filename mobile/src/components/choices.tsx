import Check from "lucide-react-native/icons/check";
import { Children, useEffect, useRef, useState } from "react";
import { type NativeScrollEvent, type NativeSyntheticEvent, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, View, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { type CSSTransitionProperties } from "react-native-reanimated";

import { colors, fonts } from "~/theme";

import { Dot } from "./card";
import { Press } from "./press";
import { Txt } from "./text";

// The round mark of something done; the row around it is what one presses
export function CheckMark({ isOn, size = 26 }: { isOn: boolean; size?: number }) {
  return (
    <Animated.View style={[styles.mark, change, { width: size, height: size, borderRadius: size / 2 }, isOn && styles.markOn]}>{isOn && <Check size={size - 10} color="#ffffff" strokeWidth={3} />}</Animated.View>
  );
}

export function RadioMark({ isOn }: { isOn: boolean }) {
  return <View style={[styles.radio, isOn && styles.radioOn]} />;
}

type Option<Value> = { value: Value; label: string };

export function Segments<Value extends string>({ options, value, onChange, label }: { options: Option<Value>[]; value: Value; onChange: (value: Value) => void; label: string }) {
  return (
    <View style={styles.segments} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((option) => {
        const isOn = option.value === value;
        return (
          <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: isOn }} onPress={() => onChange(option.value)} style={[styles.segment, isOn && styles.segmentOn]}>
            <Txt color={isOn ? colors.text : colors.closeIcon} numberOfLines={1} adjustsFontSizeToFit style={[styles.segmentText, isOn && styles.strong]}>
              {option.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

// `role`: one of a group, or a button that stays pressed
// `isWhite`: on the gray of a sheet, not on a card; `isGray`: on the background of a screen
export function Chip({ label, isOn = false, isWhite, isGray, isGreen, isSmall, isTight, isStrong, dot, value, role, onPress, accessibilityLabel }: { label: string; dot?: string; value?: string; isOn?: boolean; isWhite?: boolean; isGray?: boolean; isGreen?: boolean; isSmall?: boolean; isTight?: boolean; isStrong?: boolean; role?: "radio"; onPress: () => void; accessibilityLabel?: string }) {
  return (
    <Press accessibilityLabel={accessibilityLabel} accessibilityRole={role ?? "button"} accessibilityState={role ? { checked: isOn } : { selected: isOn }} onPress={onPress} style={[styles.chip, isGreen && styles.chipGreen, isWhite && styles.chipWhite, isGray && styles.chipGray, (isSmall || isTight) && styles.chipSmall, isOn && styles.chipOn]}>
      {dot && <Dot color={dot} />}
      <Txt color={isOn ? "#ffffff" : isGreen ? colors.greenDark : colors.text} style={[styles.chipText, isSmall && styles.smallText, isStrong && styles.strongText]}>
        {label}
      </Txt>
      {value && (
        <Txt color={isOn ? "#ffffff" : colors.text} style={[styles.chipText, styles.chipValue]}>
          {value}
        </Txt>
      )}
    </Press>
  );
}

export const Chips = ({ label, isTight, children }: { label: string; isTight?: boolean; children: React.ReactNode }) => (
  <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.chips, isTight && styles.tight]}>
    {children}
  </View>
);
const BEFORE_FIRST = 40;
// One line that goes to the edges of the sheet. `first`: the chip chosen before it opened, moved into view.
export function ChipLine({ label, first = 0, children }: { label: string; first?: number; children: React.ReactNode }) {
  const list = useRef<ScrollViewInstance>(null);
  const [at] = useState(first);
  return (
    <ScrollView ref={list} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityLabel={label} style={styles.chipLine} contentContainerStyle={styles.chipLineBody}>
      {Children.map(children, (chip, i) => (i === at && at > 0 ? <View onLayout={(e) => list.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - BEFORE_FIRST), animated: false })}>{chip}</View> : chip))}
    </ScrollView>
  );
}

const ROW = 44;
const pad = (n: number) => String(n).padStart(2, "0");
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const HOURS_WITH_END = [...HOURS, 24];
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const QUARTERS = [0, 15, 30, 45];
const EVERY_MINUTE = Array.from({ length: 60 }, (_, i) => i);

// Minutes from midnight, in steps of 5 or in quarters. `hasEnd`: also 24:00, for the end of something.
// `byMinute`: every minute, for a length.
export function TimeWheel({ value, onChange, inQuarters, hasEnd, byMinute }: { value: number; onChange: (value: number) => void; inQuarters?: boolean; hasEnd?: boolean; byMinute?: boolean }) {
  const hour = Math.floor(value / 60);
  const minute = value % 60;
  const isEnd = hour === 24;
  return (
    <View style={styles.wheel}>
      <View style={styles.band} />
      <Column label="Godzina" values={hasEnd ? HOURS_WITH_END : HOURS} value={hour} onChange={(next) => onChange(next === 24 ? 1440 : next * 60 + minute)} />
      <Column key={isEnd ? "end" : "minutes"} label="Minuty" values={isEnd ? [0] : inQuarters ? QUARTERS : byMinute ? EVERY_MINUTE : MINUTES} value={minute} onChange={(next) => onChange(hour * 60 + next)} />
      <LinearGradient pointerEvents="none" colors={[colors.card, "rgba(255,255,255,0)"]} style={[styles.shade, { top: 0 }]} />
      <LinearGradient pointerEvents="none" colors={["rgba(255,255,255,0)", colors.card]} style={[styles.shade, { bottom: 0 }]} />
    </View>
  );
}

function Column({ label, values, value, onChange }: { label: string; values: number[]; value: number; onChange: (value: number) => void }) {
  const list = useRef<ScrollViewInstance>(null);
  // A time from a sentence can fall between the steps ("7:12"): the wheel stands at the one before
  const current = values.findLast((item) => item <= value) ?? values[0];
  const [start] = useState(values.indexOf(current) * ROW);
  // Not every platform takes the first position from contentOffset
  useEffect(() => {
    const timer = setTimeout(() => list.current?.scrollTo({ y: start, animated: false }), 0);
    return () => clearTimeout(timer);
  }, [start]);
  const follow = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = values[Math.min(values.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.y / ROW)))];
    if (next !== current) onChange(next);
  };
  const step = (by: number) => {
    const next = values[values.indexOf(current) + by];
    if (next !== undefined) list.current?.scrollTo({ y: values.indexOf(next) * ROW, animated: true });
  };
  return (
    <ScrollView
      ref={list}
      nestedScrollEnabled
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: pad(value) }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === "increment" ? 1 : -1)}
      showsVerticalScrollIndicator={false}
      snapToInterval={ROW}
      decelerationRate="fast"
      contentOffset={{ x: 0, y: start }}
      scrollEventThrottle={16}
      onScroll={follow}
      style={styles.column}
      contentContainerStyle={styles.columnBody}
    >
      {values.map((item, i) => (
        <Pressable key={item} onPress={() => list.current?.scrollTo({ y: i * ROW, animated: true })} style={styles.item}>
          <Txt color={item === current ? colors.text : "#6b6b73"} style={[styles.itemText, item === current && styles.strong]}>
            {pad(item)}
          </Txt>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const change = { transitionProperty: ["backgroundColor", "borderColor"], transitionDuration: "180ms" } satisfies CSSTransitionProperties<ViewStyle>;

const styles = StyleSheet.create({
  mark: { borderWidth: 1.75, borderColor: colors.outline, backgroundColor: "rgba(63,115,80,0)", alignItems: "center", justifyContent: "center" },
  markOn: { backgroundColor: colors.green, borderColor: colors.green },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.75, borderColor: colors.outline },
  radioOn: { borderWidth: 7.5, borderColor: colors.text },
  segments: { height: 46, flexDirection: "row", backgroundColor: "#e9e9e8", borderRadius: 23, paddingHorizontal: 3, alignItems: "center" },
  segment: { flex: 1, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", paddingHorizontal: 5 },
  segmentOn: { backgroundColor: "#ffffff", boxShadow: "0 1px 4px rgba(0,0,0,0.12)" },
  segmentText: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
  strong: { fontFamily: fonts.semibold },
  chip: { flexDirection: "row", gap: 8, minHeight: 44, borderRadius: 22, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", backgroundColor: colors.quiet },
  chipGreen: { backgroundColor: "#e4efe6" },
  chipWhite: { backgroundColor: "#ffffff" },
  chipGray: { backgroundColor: "#e9e9e8" },
  chipOn: { backgroundColor: colors.text },
  chipSmall: { paddingHorizontal: 13 },
  smallText: { fontSize: 14 },
  chipText: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
  strongText: { fontFamily: fonts.semibold },
  chipValue: { opacity: 0.7 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tight: { gap: 6 },
  chipLine: { marginHorizontal: -16, flexGrow: 0 },
  chipLineBody: { paddingHorizontal: 16, gap: 8 },
  wheel: { height: 176, flexDirection: "row", justifyContent: "center", gap: 6 },
  band: { position: "absolute", left: 14, right: 14, top: 68, height: 40, borderRadius: 12, backgroundColor: colors.quiet },
  column: { width: 84, flexGrow: 0 },
  columnBody: { paddingVertical: 66 },
  item: { height: ROW, alignItems: "center", justifyContent: "center" },
  itemText: { fontSize: 21, lineHeight: 26, fontVariant: ["tabular-nums"] },
  shade: { position: "absolute", left: 0, right: 0, height: 60 },
});
