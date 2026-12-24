import Minus from "lucide-react-native/icons/minus";
import Plus from "lucide-react-native/icons/plus";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { IsoDate } from "@/components/controls/calendar-math";
import { WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { FEELINGS, nightTitle, SLEEP_TAGS, type SleepLog, TAG_LABELS } from "@/features/habits/sleep";
import { dm } from "@/features/travel/model";

import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { Chip, TimeWheel } from "~/components/choices";
import { Expandable } from "~/components/form-rows";
import { Press } from "~/components/press";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { capital, type Clock, clockText } from "~/screens/today/words";
import { bottomEdge, colors, fonts, GUTTER } from "~/theme";

import { Dial } from "./dial";
import { minTime, newNight, type Night, timeMin } from "./night-model";

type Props = {
  date: IsoDate;
  // The one the sheet was opened with: an older one keeps its place among the last three
  first: IsoDate;
  // null: nothing saved yet
  log: SleepLog | null;
  today: IsoDate;
  goalMin: number;
  clock: Clock;
  // What was entered for this night before going to another one
  draft?: Night;
  // `entered`: null when nothing was changed
  onDate: (date: IsoDate, entered: Night | null) => void;
  onSave: (night: Night) => void;
};

export const nightParts = (id: number, props: Props): SheetParts => ({
  title: props.log ? "Edytuj noc" : "Zapisz noc",
  subtitle: capital(nightTitle(props.date).replace("Noc ", "")),
  isTall: true,
  body: <NightBody {...props} key={id} />,
});

const MOST_WAKEUPS = 9;

function NightBody({ date, first, log, draft, today, goalMin, clock, onDate, onSave }: Props) {
  const insets = useSafeAreaInsets();
  const [start] = useState<Night>(() => draft ?? log ?? newNight(date));
  const [night, setNight] = useState(start);
  const [open, setOpen] = useState<"from" | "to" | null>(null);
  const change = (next: Partial<Night>) => setNight((now) => ({ ...now, ...next }));
  const toggle = (field: typeof open) => setOpen(open === field ? null : field);
  const [from, to] = [timeMin(night.sleptAt), timeMin(night.wokeAt)];
  // An old entry without their number shows 0, and saving does not make it up
  const wakeups = night.wakeups ?? 0;
  const recent = [today, addDays(today, -1), addDays(today, -2)];
  const nights = recent.includes(first) ? recent : [first, ...recent];
  return (
    <>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.nights} contentContainerStyle={styles.nightsBody} accessibilityRole="radiogroup" accessibilityLabel="Noc">
          {nights.map((day) => (
            <Chip isWhite key={day} role="radio" isOn={day === date} onPress={() => day !== date && onDate(day, night === start ? null : night)} label={recent.includes(day) ? `${day === today ? "dziś, " : ""}${WEEKDAYS_SHORT[weekdayOf(day)]}. ${dm(day)}` : `Noc na ${dm(day)}`} />
          ))}
        </ScrollView>
        <Card style={styles.times}>
          <Dial
            times={{ from, to }}
            goalMin={goalMin}
            clock={clock}
            onChange={(times) => {
              // A wheel does not follow the dial
              setOpen(null);
              change({ sleptAt: minTime(times.from), wokeAt: minTime(times.to) });
            }}
          />
          <View style={styles.rows}>
            <Expandable label="Zaśnięcie" value={clockText(from, clock)} isOpen={open === "from"} onToggle={() => toggle("from")}>
              <TimeWheel value={from} onChange={(min) => change({ sleptAt: minTime(min) })} />
            </Expandable>
            <View style={styles.line} />
            <Expandable label="Pobudka" value={clockText(to, clock)} isOpen={open === "to"} onToggle={() => toggle("to")}>
              <TimeWheel value={to} onChange={(min) => change({ wokeAt: minTime(min) })} />
            </Expandable>
          </View>
        </Card>
        <View>
          <Label text="Samopoczucie po pobudce" />
          <View style={styles.feelings} accessibilityRole="radiogroup" accessibilityLabel="Samopoczucie">
            {FEELINGS.map((name, i) => {
              const isOn = night.feeling === i + 1;
              const color = isOn ? "#ffffff" : colors.closeIcon;
              return (
                <Pressable key={name} accessibilityRole="radio" accessibilityLabel={`${i + 1}, ${name}`} accessibilityState={{ checked: isOn }} onPress={() => change({ feeling: isOn ? null : i + 1 })} style={[styles.feeling, isOn && styles.on]}>
                  <Txt color={color} style={styles.feelingNumber}>
                    {i + 1}
                  </Txt>
                  <Txt variant="caption" color={color} numberOfLines={1} adjustsFontSizeToFit>
                    {feelingText(i + 1)}
                  </Txt>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View>
          <Label text="Co mogło wpłynąć" />
          <View style={styles.tags}>
            {SLEEP_TAGS.map((tag) => {
              const isOn = night.tags.includes(tag);
              return <Chip isWhite key={tag} label={TAG_LABELS[tag]} isOn={isOn} onPress={() => change({ tags: isOn ? night.tags.filter((other) => other !== tag) : [...night.tags, tag] })} />;
            })}
          </View>
        </View>
        <CardList>
          <View key="wakeups" style={styles.wakeups}>
            <Txt style={styles.grow}>Pobudki w nocy</Txt>
            <Press accessibilityLabel="Mniej" disabled={wakeups === 0} onPress={() => change({ wakeups: wakeups - 1 })} style={styles.round}>
              <Minus size={18} color={colors.text} strokeWidth={2.5} />
            </Press>
            <Txt style={styles.count} accessibilityLiveRegion="polite" accessibilityLabel={`Pobudki: ${wakeups}`}>
              {wakeups}
            </Txt>
            <Press accessibilityLabel="Więcej" disabled={wakeups === MOST_WAKEUPS} onPress={() => change({ wakeups: wakeups + 1 })} style={styles.round}>
              <Plus size={18} color={colors.text} strokeWidth={2.5} />
            </Press>
          </View>
          <TextInput key="note" value={night.note ?? ""} onChangeText={(note) => change({ note: note || null })} accessibilityLabel="Notatka" placeholder="Notatka" placeholderTextColor="#75757c" maxLength={1000} autoComplete="off" returnKeyType="done" style={styles.note} />
        </CardList>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: bottomEdge(insets.bottom, 30) }]}>
        <Button isLarge label={log ? "Zapisz zmiany" : "Zapisz noc"} disabled={from === to} onPress={() => onSave(night)} />
      </View>
    </>
  );
}

export const feelingText = (feeling: number) => (feeling === 3 ? "OK" : FEELINGS[feeling - 1].toLowerCase());

const Label = ({ text }: { text: string }) => (
  <Txt variant="secondary" color={colors.secondary} style={styles.label}>
    {text}
  </Txt>
);

const styles = StyleSheet.create({
  grow: { flex: 1 },
  body: { paddingHorizontal: GUTTER, paddingBottom: 24, gap: 16 },
  nights: { marginHorizontal: -GUTTER, flexGrow: 0 },
  nightsBody: { gap: 8, paddingHorizontal: GUTTER },
  times: { paddingTop: 18, paddingBottom: 6 },
  rows: { paddingTop: 12 },
  line: { height: StyleSheet.hairlineWidth, marginHorizontal: 16, backgroundColor: colors.line },
  label: { paddingHorizontal: 4, paddingBottom: 8 },
  feelings: { flexDirection: "row", gap: 4, padding: 4, borderRadius: 20, backgroundColor: "#e9e9e8" },
  feeling: { flex: 1, minHeight: 56, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  feelingNumber: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 22 },
  on: { backgroundColor: colors.text },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  wakeups: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 16, paddingRight: 8, paddingVertical: 6 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.quiet, alignItems: "center", justifyContent: "center" },
  count: { width: 36, textAlign: "center", fontFamily: fonts.semibold, fontSize: 18, lineHeight: 24, fontVariant: ["tabular-nums"] },
  note: { height: 56, paddingHorizontal: 16, fontFamily: fonts.regular, fontSize: 17, color: colors.text, outlineWidth: 0 },
  footer: { paddingTop: 10, paddingHorizontal: GUTTER },
});
