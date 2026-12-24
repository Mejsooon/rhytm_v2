import ChevronRight from "lucide-react-native/icons/chevron-right";
import Trophy from "lucide-react-native/icons/trophy";
import { useState } from "react";
import { StyleSheet, TextInput, type TextInputProps, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Path } from "react-native-svg";

import type { SportItem } from "@/features/sport/model";

import { Card, CardList, Row } from "~/components/card";
import { CheckMark } from "~/components/choices";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { joined } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { EFFORTS } from "./form-model";
import { colorsOf, type Entry, type Kind, rowText, rowValue, type Sport } from "./model";

export const GOLD = "#a5751a";
const PATHS: Record<Kind, string> = {
  run: "M17 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0M13 8l-1.5 5M11.5 13 8 16H5M11.5 13l3 3-.5 5M13 8l3 2 3-1M13 8l-3 1-2 2",
  gym: "M17.596 12.768a2 2 0 1 0 2.829-2.829l-1.768-1.767a2 2 0 0 0 2.828-2.829l-2.828-2.828a2 2 0 0 0-2.829 2.828l-1.767-1.768a2 2 0 1 0-2.829 2.829zM2.5 21.5l1.4-1.4M20.1 3.9l1.4-1.4M5.343 21.485a2 2 0 1 0 2.829-2.828l1.767 1.768a2 2 0 1 0 2.829-2.829l-6.364-6.364a2 2 0 1 0-2.829 2.829l1.768 1.767a2 2 0 0 0-2.828 2.829zM9.6 14.4l4.8-4.8",
  other: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM5.2 4.7a10 10 0 0 1 0 14.6M18.8 4.7a10 10 0 0 0 0 14.6",
};

export const KindIcon = ({ kind, color, size = 20 }: { kind: Kind; color: string; size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <Path d={PATHS[kind]} />
  </Svg>
);

export function KindTile({ item, isLarge, isFaded }: { item: Pick<SportItem, "kind" | "color">; isLarge?: boolean; isFaded?: boolean }) {
  const { background, text } = colorsOf(item);
  return (
    <View style={[styles.tile, isLarge && styles.large, { backgroundColor: background }, isFaded && styles.faded]}>
      <KindIcon kind={item.kind} color={text} size={isLarge ? 24 : 20} />
    </View>
  );
}

export const RecordBadge = () => (
  <View style={styles.badge}>
    <Trophy size={13} color="#76510a" />
    <Txt variant="caption" color="#76510a" style={styles.strong}>
      rekord
    </Txt>
  </View>
);

export const RecordRows = ({ records }: { records: { label: string; value: string; day: string }[] }) => (
  <CardList inset={46}>
    {records.map(({ label, value, day }) => (
      <Row key={label} title={value} detail={label} leading={<Trophy size={18} color={GOLD} />} trailing={<Txt variant="secondary" color={colors.secondary}>{day}</Txt>} />
    ))}
  </CardList>
);

export const Go = () => <ChevronRight size={18} color={colors.chevron} />;

// `isPicked`: while workouts are being selected
export function WorkoutRow({ entry, sport, isPicked, onPress }: { entry: Entry; sport: Sport; isPicked?: boolean; onPress: () => void }) {
  const { item, status } = entry;
  const text = rowText(entry, sport.clock.today, sport.details.profile.clock);
  const value = rowValue(entry, sport.details);
  const isRecord = status === "done" && sport.recordKeys.has(item.key);
  const isNow = status === "live" || status === "toConfirm";
  return (
    <Press accessibilityRole={isPicked === undefined ? "button" : "checkbox"} accessibilityState={{ checked: isPicked }} accessibilityLabel={joined(item.title, text, value, isRecord && "rekord")} onPress={onPress} style={styles.row}>
      {isPicked !== undefined && <CheckMark isOn={isPicked} />}
      <KindTile item={item} isFaded={status === "missed"} />
      <View style={styles.grow}>
        <Txt variant="bodyStrong">{item.title}</Txt>
        <Txt variant="secondary" color={isNow ? colors.now : colors.secondary} style={isNow && styles.strong}>
          {text}
        </Txt>
      </View>
      {isRecord && <Trophy size={18} color={GOLD} />}
      {value !== "" && <Txt style={styles.value}>{value}</Txt>}
      <Go />
    </Press>
  );
}

// A row that leads somewhere or does something
export function LinkRow({ label, leading, value, isAction, isDanger, onPress }: { label: string; leading?: React.ReactNode; value?: string; isAction?: boolean; isDanger?: boolean; onPress: () => void }) {
  return (
    <Press accessibilityLabel={label} onPress={onPress} style={[styles.row, styles.link]}>
      {leading}
      <Txt color={isDanger ? colors.danger : colors.text} style={styles.grow}>
        {label}
      </Txt>
      {value && (
        <Txt variant="secondary" color={colors.secondary}>
          {value}
        </Txt>
      )}
      {!isAction && !isDanger && <Go />}
    </Press>
  );
}

export const Label = ({ children }: { children: string }) => <Txt style={styles.label}>{children}</Txt>;
export const Note = ({ children, isError, isWarning }: { children: string; isError?: boolean; isWarning?: boolean }) => (
  <Txt variant="secondary" accessibilityRole={isError ? "alert" : undefined} color={isError ? colors.danger : isWarning ? colors.now : colors.secondary} style={styles.note}>
    {children}
  </Txt>
);

// A number to type in, large, with its name above
export function BigField({ label, isWrong, onChange, ...input }: Omit<TextInputProps, "style" | "onChange" | "onChangeText"> & { label: string; isWrong?: boolean; onChange: (text: string) => void }) {
  const [isFocused, setFocused] = useState(false);
  return (
    <Card style={[styles.big, isFocused && styles.focused, isWrong && styles.wrong]}>
      <Txt variant="secondary" color={colors.secondary} importantForAccessibility="no">
        {label}
      </Txt>
      <TextInput accessibilityLabel={label} placeholderTextColor="#75757c" autoComplete="off" {...input} onChangeText={onChange} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={styles.bigInput} />
    </Card>
  );
}

const LEVELS = Array.from({ length: 10 }, (_, i) => i + 1);

export function EffortSlider({ value, onChange }: { value: number | null; onChange: (value: number) => void }) {
  const [width, setWidth] = useState(0);
  const pick = (x: number) => {
    const next = Math.min(10, Math.max(1, Math.ceil((x / width) * 10)));
    if (width && next !== value) onChange(next);
  };
  // The sheet scrolls up and down, so only a sideways move rates
  const drag = Gesture.Pan().runOnJS(true).activeOffsetX([-6, 6]).failOffsetY([-10, 10]).onUpdate(({ x }) => pick(x));
  const tap = Gesture.Tap().runOnJS(true).withTestId("effort").onEnd(({ x }) => pick(x));
  const text = value === null ? "przesuń, żeby ocenić" : `${value}, ${EFFORTS[value]}`;
  return (
    <View>
      <View style={styles.effortHead}>
        <Label>Wysiłek</Label>
        <Txt variant="secondary" color={colors.secondary}>
          {text}
        </Txt>
      </View>
      <Card style={styles.effort}>
        <GestureDetector gesture={Gesture.Race(drag, tap)}>
          <View
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel="Wysiłek od 1 do 10"
            accessibilityValue={{ min: 1, max: 10, now: value ?? undefined, text }}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            onAccessibilityAction={(e) => onChange(Math.min(10, Math.max(1, (value ?? 0) + (e.nativeEvent.actionName === "increment" ? 1 : -1))))}
            onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
            style={styles.levels}
          >
            {LEVELS.map((level) => (
              <View key={level} style={[styles.level, { height: 10 + level * 4, backgroundColor: value !== null && level <= value ? colors.text : "#d8d8da" }]} />
            ))}
          </View>
        </GestureDetector>
      </Card>
    </View>
  );
}

export const EffortBars = ({ value }: { value: number }) => (
  <View style={styles.bars}>
    {LEVELS.map((level) => (
      <View key={level} style={[styles.bar, { height: 6 + level * 2, backgroundColor: level <= value ? colors.text : "#dcdcdd" }]} />
    ))}
  </View>
);

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  strong: { fontFamily: fonts.semibold },
  tile: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  large: { width: 44, height: 44, borderRadius: 14 },
  faded: { opacity: 0.55 },
  badge: { height: 22, borderRadius: 11, flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 7, paddingRight: 9, backgroundColor: "#fbf0d3" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 9 },
  link: { minHeight: 52 },
  value: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, fontVariant: ["tabular-nums"] },
  label: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, paddingHorizontal: 4, paddingBottom: 8 },
  note: { paddingHorizontal: 4 },
  big: { flex: 1, minWidth: 0, paddingTop: 11, paddingHorizontal: 16, paddingBottom: 3 },
  bigInput: { height: 44, padding: 0, fontFamily: fonts.bold, fontSize: 26, letterSpacing: -0.7, color: colors.text, fontVariant: ["tabular-nums"], outlineWidth: 0 },
  focused: { boxShadow: "0 0 0 1.5px #3f7350" },
  wrong: { boxShadow: "0 0 0 1.5px #b42318" },
  effortHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingRight: 4 },
  effort: { paddingVertical: 6, paddingHorizontal: 16 },
  levels: { height: 64, flexDirection: "row", alignItems: "flex-end", gap: 5, paddingVertical: 4 },
  level: { flex: 1, borderRadius: 6 },
  bars: { width: 120, height: 28, flexDirection: "row", alignItems: "flex-end", gap: 4 },
  bar: { flex: 1, borderRadius: 3 },
});
