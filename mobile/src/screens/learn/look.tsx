import CalendarDays from "lucide-react-native/icons/calendar-days";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Star from "lucide-react-native/icons/star";
import { type ReactNode, useState } from "react";
import { ScrollView, type StyleProp, StyleSheet, TextInput, View, type ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

import type { Book, Course } from "@/features/learn/model";

import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { weekdayShortOf } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { bookText, coverOf, RATINGS, tileOf } from "./model";

export const COURSES = "#7b93d6";
export const READING = "#8dbb9a";
export const BOOKS = "#6b9a78";

export const Go = () => <ChevronRight size={18} color={colors.chevron} />;
export const Quiet = ({ children, style }: { children: string; style?: StyleProp<ViewStyle> }) => (
  <View style={style}>
    <Txt variant="secondary" color={colors.secondary} style={styles.quiet}>
      {children}
    </Txt>
  </View>
);
export const Empty = ({ children }: { children: string }) => (
  <Txt color={colors.secondary} style={styles.empty}>
    {children}
  </Txt>
);

export function CourseTile({ course }: { course: Pick<Course, "platform" | "title"> }) {
  const { text, color } = tileOf(course);
  return (
    <View style={[styles.tile, { backgroundColor: color }]}>
      <Txt color="#ffffff" maxFontSizeMultiplier={1.2} style={styles.initials}>
        {text}
      </Txt>
    </View>
  );
}

// `small`: only the color, beside the title
export function Cover({ book, size }: { book: Book; size: "small" | "tiny" | "shelf" | "page" }) {
  const isPlain = size === "small" || size === "tiny";
  return (
    <View style={[styles.cover, styles[size], { backgroundColor: coverOf(book.id) }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={[styles.spine, isPlain && styles.thinSpine]} />
      {!isPlain && (
        <>
          <Txt color="#ffffff" numberOfLines={5} maxFontSizeMultiplier={1.2} style={styles.coverTitle}>
            {book.title}
          </Txt>
          <Txt color="#ffffff" numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.coverAuthor}>
            {bookText(book).author}
          </Txt>
        </>
      )}
    </View>
  );
}

export const Bar = ({ part, color, isLarge, style }: { part: number; color: string; isLarge?: boolean; style?: StyleProp<ViewStyle> }) => (
  <View style={[styles.bar, isLarge && styles.largeBar, style]}>
    <View style={[styles.fill, { width: `${Math.min(1, part) * 100}%`, backgroundColor: color }]} />
  </View>
);
// "14 z 32 lekcji   44%"
export const BigCount = ({ value, unit, percent }: { value: string; unit: string; percent: string }) => (
  <View style={styles.count}>
    <Txt style={styles.grow}>
      <Txt style={styles.big}>{value}</Txt>
      <Txt color={colors.secondary}>{` ${unit}`}</Txt>
    </Txt>
    <Txt style={styles.percent}>{percent}</Txt>
  </View>
);

export function NextLesson({ step, name, when }: { step: string; name: string; when: string }) {
  return (
    <View>
      <Txt variant="secondary" color={colors.secondary}>
        {step}
      </Txt>
      <Txt style={styles.next}>{name}</Txt>
      <View style={styles.when}>
        <CalendarDays size={15} color={colors.secondary} />
        <Txt variant="secondary" color={colors.secondary} style={styles.shrink}>
          {when}
        </Txt>
      </View>
    </View>
  );
}

const STARS = [1, 2, 3, 4, 5];
// A tap or a sideways move rates; saved when the finger leaves. `onChange` can take a while, and the new stars stay.
export function Stars({ value, size, note, onChange }: { value: number; size: number; note: (value: number) => ReactNode; onChange: (value: number) => void | Promise<unknown> }) {
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const shown = picked ?? value;
  const at = (x: number) => Math.min(5, Math.max(1, Math.ceil((x / width) * 5)));
  const rate = (next: number) => {
    if (next === value) return setPicked(null);
    setPicked(next);
    void Promise.resolve(onChange(next)).finally(() => setPicked(null));
  };
  const drag = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-6, 6])
    .failOffsetY([-10, 10])
    .onUpdate(({ x }) => setPicked(at(x)))
    .onEnd(({ x }) => rate(at(x)));
  const tap = Gesture.Tap().runOnJS(true).withTestId("stars").onEnd(({ x }) => rate(at(x)));
  return (
    <View style={styles.rating}>
      <GestureDetector gesture={Gesture.Race(drag, tap)}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Ocena"
          accessibilityValue={{ min: 0, max: 5, now: shown, text: shown ? `${shown} z 5, ${RATINGS[shown]}` : "bez oceny" }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) => rate(Math.min(5, Math.max(1, shown + (e.nativeEvent.actionName === "increment" ? 1 : -1))))}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          style={styles.stars}
        >
          {STARS.map((star) => (
            <View key={star} style={styles.star}>
              <Star size={size} strokeWidth={1.6} color={star <= shown ? "#b98408" : colors.chevron} fill={star <= shown ? "#d9a21b" : "none"} />
            </View>
          ))}
        </View>
      </GestureDetector>
      {note(shown)}
    </View>
  );
}

// What scrolls, and one button under it, which says what is missing
// `isHeld`: a finger moves something inside, so the form must not scroll
export const Form = ({ problem, label, isHeld = false, children, onSave }: { problem: string; label: string; isHeld?: boolean; children: ReactNode; onSave: () => void }) => (
  <>
    <ScrollView scrollEnabled={!isHeld} style={styles.scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
    <View style={styles.foot}>
      <Button label={problem || label} disabled={problem !== ""} onPress={onSave} />
    </View>
  </>
);
export const DeleteButton = ({ label, onPress }: { label: string; onPress: () => void }) => <Button kind="quiet" isDanger label={label} onPress={onPress} />;

export function TextArea({ label, placeholder, value, rows, maxLength, onChange }: { label: string; placeholder: string; value: string; rows: number; maxLength?: number; onChange: (text: string) => void }) {
  const [isFocused, setFocused] = useState(false);
  return (
    <Card style={[styles.area, isFocused && styles.focused]}>
      <TextInput accessibilityLabel={label} placeholder={placeholder} placeholderTextColor="#75757c" multiline maxLength={maxLength} value={value} onChangeText={onChange} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={[styles.text, { height: 24 * rows + 24 }]} />
    </Card>
  );
}

export const LinkRow = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Press onPress={onPress} style={styles.linkRow}>
    <Txt color={colors.link} style={styles.link}>
      {label}
    </Txt>
  </Press>
);
export const LinkText = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Press onPress={onPress} style={styles.linkText}>
    <Txt color={colors.link} style={styles.link}>
      {label}
    </Txt>
  </Press>
);

const DAYS = [1, 2, 3, 4, 5, 6, 7];
const LETTERS = ["Pn", "Wt", "Śr", "Cz", "Pt", "Sb", "Nd"];
export const Weekdays = ({ days, onChange }: { days: number[]; onChange: (days: number[]) => void }) => (
  <Card style={styles.week}>
    {DAYS.map((day) => {
      const isOn = days.includes(day);
      return (
        <Press key={day} accessibilityRole="checkbox" accessibilityLabel={weekdayShortOf(day)} accessibilityState={{ checked: isOn }} onPress={() => onChange(isOn ? days.filter((one) => one !== day) : [...days, day].sort())} containerStyle={styles.grow} style={[styles.day, isOn && styles.dayOn]}>
          <Txt color={isOn ? "#ffffff" : colors.text} style={[styles.dayText, isOn && styles.strong]}>
            {LETTERS[day - 1]}
          </Txt>
        </Press>
      );
    })}
  </Card>
);

const MONTHS = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
export const DateTile = ({ day, isSoon }: { day: string; isSoon?: boolean }) => (
  <View style={[styles.date, isSoon && styles.soon]}>
    <Txt color={isSoon ? "#8a3f16" : colors.text} maxFontSizeMultiplier={1.2} style={styles.dateDay}>
      {Number(day.slice(8))}
    </Txt>
    <Txt color={isSoon ? "#8a3f16" : colors.text} maxFontSizeMultiplier={1.2} style={styles.dateMonth}>
      {MONTHS[Number(day.slice(5, 7)) - 1]}
    </Txt>
  </View>
);

const styles = StyleSheet.create({
  strong: { fontFamily: fonts.semibold },
  week: { flexDirection: "row", padding: 8 },
  day: { height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  dayOn: { backgroundColor: colors.text },
  dayText: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
  date: { width: 42, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#f2f2f1" },
  soon: { backgroundColor: "#fbe9df" },
  dateDay: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 19 },
  dateMonth: { fontSize: 12, lineHeight: 14 },
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  quiet: { paddingHorizontal: 4 },
  empty: { paddingVertical: 22, paddingHorizontal: 4 },
  tile: { width: 44, height: 44, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  initials: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 18 },
  cover: { justifyContent: "space-between", overflow: "hidden", borderTopLeftRadius: 5, borderBottomLeftRadius: 5, borderTopRightRadius: 9, borderBottomRightRadius: 9, boxShadow: "0 1px 3px rgba(24,24,27,0.18)" },
  small: { width: 44, height: 64, borderTopLeftRadius: 3, borderBottomLeftRadius: 3, borderTopRightRadius: 6, borderBottomRightRadius: 6 },
  tiny: { width: 34, height: 50, borderTopLeftRadius: 3, borderBottomLeftRadius: 3, borderTopRightRadius: 6, borderBottomRightRadius: 6 },
  shelf: { width: "100%", aspectRatio: 2 / 3, paddingTop: 12, paddingRight: 8, paddingBottom: 9, paddingLeft: 14 },
  page: { width: 104, height: 156, paddingTop: 12, paddingRight: 8, paddingBottom: 9, paddingLeft: 14 },
  spine: { position: "absolute", left: 0, top: 0, bottom: 0, width: 5, backgroundColor: "rgba(0,0,0,0.14)" },
  thinSpine: { width: 5 },
  coverTitle: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 16, letterSpacing: -0.13 },
  coverAuthor: { fontSize: 11, lineHeight: 14 },
  bar: { height: 6, borderRadius: 3, backgroundColor: "#e9e9e8", overflow: "hidden" },
  largeBar: { height: 10, borderRadius: 5 },
  fill: { height: "100%", borderRadius: 5 },
  count: { flexDirection: "row", alignItems: "baseline", gap: 12 },
  big: { fontFamily: fonts.bold, fontSize: 36, lineHeight: 42, letterSpacing: -1.15, fontVariant: ["tabular-nums"] },
  percent: { fontFamily: fonts.semibold, fontVariant: ["tabular-nums"] },
  next: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, letterSpacing: -0.4 },
  when: { flexDirection: "row", alignItems: "center", gap: 6, paddingTop: 3 },
  rating: { alignItems: "center" },
  stars: { flexDirection: "row" },
  star: { width: 52, height: 52, alignItems: "center", justifyContent: "center" },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { paddingHorizontal: 16, paddingBottom: 12, gap: 14 },
  foot: { paddingTop: 4, paddingHorizontal: 16, paddingBottom: 18 },
  area: { paddingHorizontal: 18 },
  focused: { boxShadow: "0 0 0 1.5px #3f7350" },
  text: { paddingVertical: 12, paddingHorizontal: 0, textAlignVertical: "top", fontFamily: fonts.regular, fontSize: 16, lineHeight: 24, color: colors.text, outlineWidth: 0 },
  linkRow: { minHeight: 52, justifyContent: "center", paddingHorizontal: 16 },
  linkText: { height: 44, justifyContent: "center", paddingHorizontal: 4, marginVertical: -8 },
  link: { fontFamily: fonts.medium },
});
