import Minus from "lucide-react-native/icons/minus";
import Plus from "lucide-react-native/icons/plus";
import { useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { WEEKDAYS, WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { HABIT_ICONS } from "@/features/habits/icons";
import { type Habit, type HabitColorKey, longestStreak, TODAY_LIMIT, totalChecks } from "@/features/habits/model";
import type { HabitPreset } from "@/features/habits/presets";

import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { Segments, TimeWheel } from "~/components/choices";
import { Expandable, Option } from "~/components/form-rows";
import { Press } from "~/components/press";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { clockText } from "~/screens/today/words";
import { bottomEdge, colors, fonts, GUTTER, shadow } from "~/theme";

import { amountHint, canSave, countsMinutes, type Draft, newDraft, PHONE_PRESETS, scheduleHint } from "./form-model";
import { HABIT_COLORS, HabitDrawing, HabitTile } from "./look";
import { checksText, countText, type Habits, type LoadedHabits } from "./model";

type Props = {
  // null: a new one
  habit: Habit | null;
  draft: Draft;
  othersOnToday: number;
  data: LoadedHabits;
  habits: Habits;
  onRestore: (habit: Habit) => void;
  onSave: (draft: Draft) => void;
};

export const formParts = (id: number, props: Props): SheetParts => ({ title: props.habit ? "Edytuj nawyk" : "Nowy nawyk", isTall: true, body: <FormBody {...props} key={id} /> });

const GOALS = [
  { value: "check", label: "Zrobione" },
  { value: "amount", label: "Ilość" },
] as const;
const SCHEDULES = [
  { value: "daily", label: "Codziennie" },
  { value: "weekdays", label: "W dni" },
  { value: "times_per_week", label: "Kilka razy" },
] as const;

function FormBody({ habit, draft: first, othersOnToday, data, habits, onRestore, onSave }: Props) {
  const insets = useSafeAreaInsets();
  const { today, archived } = habits;
  const { clock, weekStart } = data.profile;
  const [draft, setDraft] = useState(first);
  const [open, setOpen] = useState<"look" | "time" | "block" | null>(null);
  const change = (next: Partial<Draft>) => setDraft((now) => ({ ...now, ...next }));
  const toggle = (field: typeof open) => setOpen(open === field ? null : field);
  const pickPreset = (preset: HabitPreset) => setDraft(newDraft(othersOnToday, preset));

  const name = draft.name.trim();
  const match = habit ? undefined : archived.find((other) => other.habit.name.trim().toLowerCase() === name.toLowerCase())?.habit;
  const block = data.series.find(({ id }) => id === draft.blockId);
  const isTodayFull = !draft.showOnToday && !habit?.showOnToday && othersOnToday >= TODAY_LIMIT;
  const days = weekStart === "sun" ? [7, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 7];
  return (
    <>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
        <Card style={styles.name}>
          <Press accessibilityLabel="Zmień ikonę i kolor" accessibilityState={{ expanded: open === "look" }} onPress={() => toggle("look")}>
            <HabitTile habit={draft} size={44} />
          </Press>
          <TextInput value={draft.name} onChangeText={(value) => change({ name: value })} accessibilityLabel="Nazwa" placeholder="Nazwa, np. Woda 2 l" placeholderTextColor="#75757c" maxLength={80} autoComplete="off" returnKeyType="done" style={styles.nameInput} />
        </Card>
        {open === "look" && (
          <Card style={styles.look}>
            <View style={styles.icons} accessibilityRole="radiogroup" accessibilityLabel="Ikona">
              {HABIT_ICONS.map(({ key, label }) => {
                const isOn = draft.icon === key;
                return (
                  <Press key={key} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: isOn }} onPress={() => change({ icon: key })} containerStyle={styles.iconPlace} style={[styles.icon, isOn && styles.iconOn]}>
                    <HabitDrawing icon={key} size={22} color={isOn ? colors.text : colors.closeIcon} />
                  </Press>
                );
              })}
            </View>
            <View style={styles.palette} accessibilityRole="radiogroup" accessibilityLabel="Kolor">
              {(Object.keys(HABIT_COLORS) as HabitColorKey[]).map((key) => (
                <Press key={key} accessibilityRole="radio" accessibilityLabel={HABIT_COLORS[key].label} accessibilityState={{ checked: draft.color === key }} onPress={() => change({ color: key })} containerStyle={styles.grow} style={styles.swatchPlace}>
                  <View style={[styles.swatch, { backgroundColor: HABIT_COLORS[key].dot }, draft.color === key && styles.swatchOn]} />
                </Press>
              ))}
            </View>
          </Card>
        )}
        {match && (
          <View style={styles.match} accessibilityRole="alert">
            <Txt style={styles.matchText}>{`Ten nawyk jest w archiwum: ${checksText(totalChecks(match.id, data.checks))}, najdłuższa seria ${countText(match, longestStreak(match, data.checks, today, weekStart).value, today)}.`}</Txt>
            <Press onPress={() => onRestore(match)} style={styles.matchButton}>
              <Txt variant="bodyStrong" color={colors.link} style={styles.matchText}>
                Przywróć z historią
              </Txt>
            </Press>
          </View>
        )}
        {!habit && name === "" && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.presets} contentContainerStyle={styles.presetsBody} accessibilityLabel="Gotowe nawyki">
            {PHONE_PRESETS.map((preset) => (
              <Press key={preset.name} onPress={() => pickPreset(preset)} style={styles.preset}>
                <Txt style={styles.presetText}>{preset.name}</Txt>
              </Press>
            ))}
          </ScrollView>
        )}
        <View>
          <Label text="Cel na dzień" />
          <Segments options={[...GOALS]} value={draft.hasAmount ? "amount" : "check"} onChange={(value) => change({ hasAmount: value === "amount" })} label="Cel na dzień" />
          {draft.hasAmount && (
            <>
              <View style={styles.after}>
                <CardList>
                  <View key="amount" style={styles.amount}>
                    <Txt style={styles.grow}>Ilość</Txt>
                    <TextInput value={draft.qty} onChangeText={(qty) => change({ qty })} accessibilityLabel="Ilość" keyboardType="decimal-pad" maxLength={8} autoComplete="off" style={[styles.amountInput, styles.qty]} />
                    <TextInput value={draft.unit} onChangeText={(unit) => change({ unit })} accessibilityLabel="Jednostka" autoCapitalize="none" maxLength={12} autoComplete="off" style={[styles.amountInput, styles.unit]} />
                  </View>
                  {countsMinutes(draft) && <Toggle inCard key="reading" label="Licz jako czytanie" detail="Minuty trafią też do Nauki" isOn={draft.countsReading} onChange={(countsReading) => change({ countsReading })} />}
                </CardList>
              </View>
              <Hint text={amountHint(draft)} />
            </>
          )}
        </View>
        <View>
          <Label text="Jak często" />
          <Segments options={[...SCHEDULES]} value={draft.schedule === "paused" ? "daily" : draft.schedule} onChange={(schedule) => change({ schedule })} label="Jak często" />
          {draft.schedule === "weekdays" && (
            <View style={styles.weekdays} accessibilityLabel="Dni tygodnia">
              {days.map((day) => {
                const isOn = draft.weekdays.includes(day);
                return (
                  <Press key={day} accessibilityLabel={WEEKDAYS[day]} accessibilityState={{ selected: isOn }} onPress={() => change({ weekdays: isOn ? draft.weekdays.filter((other) => other !== day) : [...draft.weekdays, day].sort() })} containerStyle={styles.grow} style={[styles.weekday, isOn && styles.on]}>
                    <Txt color={isOn ? "#ffffff" : colors.text} style={styles.presetText}>
                      {WEEKDAYS_SHORT[day]}
                    </Txt>
                  </Press>
                );
              })}
            </View>
          )}
          {draft.schedule === "times_per_week" && (
            <Card style={styles.times}>
              <Txt style={styles.grow}>Razy w tygodniu</Txt>
              <Press accessibilityLabel="Mniej" disabled={draft.times <= 1} onPress={() => change({ times: draft.times - 1 })} style={styles.round}>
                <Minus size={20} color={colors.text} />
              </Press>
              <Txt accessibilityLiveRegion="polite" style={styles.timesValue}>
                {draft.times}
              </Txt>
              <Press accessibilityLabel="Więcej" disabled={draft.times >= 6} onPress={() => change({ times: draft.times + 1 })} style={styles.round}>
                <Plus size={20} color={colors.text} />
              </Press>
            </Card>
          )}
          <Hint text={scheduleHint(draft, habit !== null, today)} />
        </View>
        <CardList>
          <Toggle inCard key="remind" label="Przypomnienie" isOn={draft.hasReminder} onChange={(hasReminder) => change({ hasReminder })} />
          {draft.hasReminder && (
            <Expandable key="time" label="Godzina" value={clockText(draft.remindMin, clock)} isOpen={open === "time"} onToggle={() => toggle("time")}>
              <TimeWheel value={draft.remindMin} onChange={(remindMin) => change({ remindMin })} />
            </Expandable>
          )}
          {data.series.length > 0 && (
            <Expandable key="block" label="W planie dnia" value={block?.title ?? "Osobno"} isOpen={open === "block"} onToggle={() => toggle("block")}>
              <View accessibilityRole="radiogroup" accessibilityLabel="W planie dnia" style={styles.blocks}>
                <Option label="Osobno" detail="odhaczasz o dowolnej porze" isOn={!block} isFirst onPress={() => { change({ blockId: null }); setOpen(null); }} />
                {data.series.map(({ id, title, startMin }) => (
                  <Option key={id} label={title} detail={`zadanie w bloku o ${clockText(startMin, clock)}`} isOn={draft.blockId === id} isFirst={false} onPress={() => { change({ blockId: id }); setOpen(null); }} />
                ))}
              </View>
            </Expandable>
          )}
          <Toggle inCard key="today" label="Pokazuj na ekranie Dziś" isOn={draft.showOnToday} disabled={isTodayFull} onChange={(showOnToday) => change({ showOnToday })} />
        </CardList>
        {isTodayFull && <Hint text={`Na Dziś jest już ${TODAY_LIMIT} z ${TODAY_LIMIT} nawyków. Wyłącz któryś, żeby dodać ten.`} />}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: bottomEdge(insets.bottom, 30) }]}>
        <Button isLarge label={habit ? "Zapisz" : "Dodaj nawyk"} disabled={!canSave(draft)} onPress={() => onSave(draft)} />
      </View>
    </>
  );
}

const Label = ({ text }: { text: string }) => (
  <Txt variant="secondary" color={colors.secondary} style={styles.label}>
    {text}
  </Txt>
);
const Hint = ({ text }: { text: string }) => (
  <Txt variant="secondary" color={colors.secondary} style={styles.hint}>
    {text}
  </Txt>
);

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  body: { paddingHorizontal: GUTTER, paddingBottom: 24, gap: 16 },
  name: { minHeight: 56, paddingLeft: 12, paddingRight: 18, flexDirection: "row", alignItems: "center", gap: 12 },
  nameInput: { flex: 1, minWidth: 0, minHeight: 56, padding: 0, fontFamily: fonts.semibold, fontSize: 18, letterSpacing: -0.2, color: colors.text, outlineWidth: 0 },
  look: { paddingTop: 14, paddingHorizontal: 11, paddingBottom: 8 },
  icons: { flexDirection: "row", flexWrap: "wrap", rowGap: 6 },
  iconPlace: { width: "20%", paddingHorizontal: 3 },
  icon: { height: 52, borderRadius: 16, borderWidth: 2, borderColor: "transparent", backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  iconOn: { borderColor: colors.text, backgroundColor: colors.card },
  palette: { flexDirection: "row", paddingTop: 8 },
  swatchPlace: { height: 44, alignItems: "center", justifyContent: "center" },
  swatch: { width: 32, height: 32, borderRadius: 16 },
  swatchOn: { boxShadow: "0 0 0 2.5px #fafaf9, 0 0 0 5px #18181b" },
  match: { borderRadius: 20, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 4, backgroundColor: "#e6efe8" },
  matchText: { fontSize: 15, lineHeight: 21 },
  matchButton: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  presets: { marginHorizontal: -GUTTER, flexGrow: 0 },
  presetsBody: { gap: 8, paddingHorizontal: GUTTER },
  preset: { minHeight: 44, borderRadius: 22, paddingHorizontal: 16, justifyContent: "center", backgroundColor: colors.card, boxShadow: shadow.card },
  presetText: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
  label: { paddingHorizontal: 4, paddingBottom: 8 },
  hint: { paddingHorizontal: 4, paddingTop: 8 },
  after: { marginTop: 10 },
  amount: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  amountInput: { width: 64, height: 52, padding: 0, fontSize: 17, outlineWidth: 0 },
  qty: { textAlign: "right", fontFamily: fonts.semibold, color: colors.text },
  unit: { fontFamily: fonts.regular, color: colors.closeIcon },
  weekdays: { flexDirection: "row", gap: 4, paddingTop: 10 },
  weekday: { height: 44, borderRadius: 14, backgroundColor: "#e9e9e8", alignItems: "center", justifyContent: "center" },
  on: { backgroundColor: colors.text },
  times: { marginTop: 10, paddingVertical: 6, paddingLeft: 16, paddingRight: 8, flexDirection: "row", alignItems: "center", gap: 4 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.quiet, alignItems: "center", justifyContent: "center" },
  timesValue: { width: 36, textAlign: "center", fontFamily: fonts.semibold, fontSize: 18, lineHeight: 24, fontVariant: ["tabular-nums"] },
  blocks: { paddingBottom: 8 },
  footer: { paddingTop: 10, paddingHorizontal: GUTTER, backgroundColor: colors.background },
});
