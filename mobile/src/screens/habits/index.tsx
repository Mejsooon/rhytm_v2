import Archive from "lucide-react-native/icons/archive";
import Plus from "lucide-react-native/icons/plus";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import { WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { dayStats, type Habit } from "@/features/habits/model";
import { dm } from "@/features/travel/model";

import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { Glass } from "~/components/glass";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { RoundButtons } from "~/components/round-buttons";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { capital, decimal, weekdayLower } from "~/screens/today/words";
import { colors, fonts, shadow } from "~/theme";

import { PHONE_PRESETS } from "./form-model";
import { History } from "./history";
import { DayRing, HabitMark, HabitTile } from "./look";
import { dayName, type DayRow, readDay, readStats } from "./model";
import { useHabits } from "./provider";
import { SleepScreen } from "./sleep";

export function HabitsScreen() {
  const { data, habits, addHabit } = useHabits();
  const router = useRouter();
  const [isSleep, setSleep] = useState(false);
  // null: today, also after midnight
  const [chosen, setChosen] = useState<IsoDate | null>(null);
  const { today, active } = habits;
  const day = chosen && chosen > addDays(today, -7) ? chosen : today;
  const open = (habit: Habit) => router.push({ pathname: "/nawyki/[id]", params: { id: habit.id } });

  const left = (
    <Glass radius={22} style={styles.tabs}>
      <View style={styles.tabsRow} accessibilityRole="radiogroup" accessibilityLabel="Widok">
        <Tab label="Nawyki" isOn={!isSleep} onPress={() => setSleep(false)} />
        <Tab label="Sen" isOn={isSleep} onPress={() => setSleep(true)} />
      </View>
    </Glass>
  );
  if (isSleep) return <SleepScreen key="sleep" left={left} />;
  const right = (
    <RoundButtons
      actions={[
        { Icon: Archive, label: "Archiwum nawyków", onPress: () => router.push("/nawyki/archiwum") },
        { Icon: Plus, label: "Dodaj nawyk", onPress: () => addHabit() },
      ]}
    />
  );
  if (active.length === 0) {
    return (
      <Place left={left} right={right} shortTitle="Nawyki">
        <Empty />
      </Place>
    );
  }
  return (
    <Place left={left} right={right} shortTitle="">
      <View style={styles.days} accessibilityLabel="Ostatnie 7 dni">
        {[-6, -5, -4, -3, -2, -1, 0].map((n) => {
          const date = addDays(today, n);
          return <DayButton key={date} date={date} isOn={date === day} onPress={() => setChosen(date === today ? null : date)} />;
        })}
      </View>
      <DayList day={day} onOpen={open} />
      <SectionHead title="Ostatnie 30 dni" />
      <Stats onOpen={open} />
      <SectionHead title="Pół roku" />
      <History data={data} habits={active} today={today} />
    </Place>
  );
}

function Tab({ label, isOn = false, onPress }: { label: string; isOn?: boolean; onPress?: () => void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: isOn }} onPress={onPress} style={[styles.tab, isOn && styles.tabOn]}>
      <Txt color={isOn ? "#ffffff" : colors.closeIcon} style={isOn ? styles.strong : styles.medium}>
        {label}
      </Txt>
    </Pressable>
  );
}

function DayButton({ date, isOn, onPress }: { date: IsoDate; isOn: boolean; onPress: () => void }) {
  const { data, habits } = useHabits();
  const { done, planned } = dayStats(data.habits, data.checks, date, habits.today);
  const part = planned ? done / planned : 0;
  const color = part >= 1 ? "#ffffff" : date === habits.today ? colors.now : colors.text;
  return (
    <Press accessibilityLabel={`${capital(weekdayLower(date))} ${dm(date)}, ${done} z ${planned}`} accessibilityState={{ selected: isOn }} onPress={onPress} containerStyle={styles.grow} style={[styles.day, isOn && styles.dayOn]}>
      <Txt variant="caption" color={isOn ? colors.text : colors.secondary} style={isOn && styles.strong}>
        {WEEKDAYS_SHORT[weekdayOf(date)]}
      </Txt>
      <DayRing part={part}>
        <Txt color={color} maxFontSizeMultiplier={1.2} style={styles.number}>
          {Number(date.slice(8))}
        </Txt>
      </DayRing>
    </Press>
  );
}

function DayList({ day, onOpen }: { day: IsoDate; onOpen: (habit: Habit) => void }) {
  const { data, habits } = useHabits();
  const { today } = habits;
  const { rows, off, done, planned, lead } = readDay(data, habits, day);
  return (
    <>
      <View style={styles.head}>
        <View style={styles.headRow}>
          <Txt variant="screenTitle" accessibilityRole="header" style={styles.grow}>
            {dayName(day, today)}
            <Txt variant="screenTitle" color={colors.titleMuted}>{` ${dm(day)}`}</Txt>
          </Txt>
          <Txt variant="bodyStrong" style={styles.numbers}>{`${done} z ${planned}`}</Txt>
        </View>
        <Txt color={colors.secondary} style={styles.lead}>
          {lead}
        </Txt>
      </View>
      {rows.length > 0 && (
        <CardList inset={60}>
          {rows.map((row) => (
            <HabitRow key={row.habit.id} row={row} day={day} onOpen={() => onOpen(row.habit)} />
          ))}
        </CardList>
      )}
      {off.length > 0 && (
        <>
          <Txt variant="secondary" color={colors.secondary} style={styles.offTitle}>
            {day === today ? "Dziś poza planem" : "Poza planem tego dnia"}
          </Txt>
          <CardList>
            {off.map(({ habit, detail }) => (
              <Press key={habit.id} accessibilityLabel={`${habit.name}, ${detail}, szczegóły`} onPress={() => onOpen(habit)} style={styles.off}>
                <View style={styles.grow}>
                  <Txt style={styles.medium}>{habit.name}</Txt>
                  <Txt variant="secondary" color={colors.secondary}>
                    {detail}
                  </Txt>
                </View>
                <HabitTile habit={habit} />
              </Press>
            ))}
          </CardList>
        </>
      )}
    </>
  );
}

function HabitRow({ row: { habit, isDone, amount, detail }, day, onOpen }: { row: DayRow; day: IsoDate; onOpen: () => void }) {
  const { actions, askAmount } = useHabits();
  return (
    <View style={styles.row}>
      <Press accessibilityRole="checkbox" accessibilityLabel={`${isDone ? "Cofnij odhaczenie" : "Odhacz"}: ${habit.name}`} accessibilityState={{ checked: isDone }} onPress={() => actions.toggle(habit, day)} containerStyle={styles.check} style={styles.checkBody}>
        <HabitMark isOn={isDone} part={amount ? Math.min(1, amount.qty / amount.goal) : 0} />
      </Press>
      <Press accessibilityLabel={`${habit.name}, ${detail}, szczegóły`} onPress={onOpen} containerStyle={styles.grow} style={styles.body}>
        <View style={styles.grow}>
          <Txt variant="bodyStrong">{habit.name}</Txt>
          <Txt variant="secondary" color={colors.secondary}>
            {detail}
          </Txt>
        </View>
        {!amount && <HabitTile habit={habit} />}
      </Press>
      {amount && (
        <Press accessibilityLabel={`Wpisz ilość: ${habit.name}, ${decimal(amount.qty)} z ${decimal(amount.goal)} ${amount.unit}`} hitSlop={8} onPress={() => askAmount(habit, day)} style={styles.amount}>
          <Txt style={[styles.medium, styles.small]}>{`${decimal(amount.qty)}/${decimal(amount.goal)} ${amount.unit}`}</Txt>
        </Press>
      )}
    </View>
  );
}

function Stats({ onOpen }: { onOpen: (habit: Habit) => void }) {
  const { data, habits } = useHabits();
  const { today, active } = habits;
  const { week, weekNote, streak, streakNote, rates } = useMemo(() => readStats(data, { today, active }), [data, today, active]);
  return (
    <Card style={styles.stats}>
      <Numbers cells={[{ label: "Ten tydzień", value: week, note: weekNote }, { label: "Najdłuższa seria", value: streak, note: streakNote }]} />
      {rates.map(({ habit, rate }) => (
        <Press key={habit.id} accessibilityLabel={`${habit.name}, ${rate === null ? "brak danych" : `${rate}%`}, szczegóły`} onPress={() => onOpen(habit)} style={styles.rate}>
          <View style={styles.rateHead}>
            <Txt style={styles.grow}>{habit.name}</Txt>
            <Txt variant="bodyStrong" style={styles.numbers}>
              {rate === null ? "–" : `${rate}%`}
            </Txt>
          </View>
          <View style={styles.bar}>
            <View style={[styles.fill, { width: `${rate ?? 0}%`, backgroundColor: (rate ?? 0) >= 80 ? colors.green : (rate ?? 0) >= 65 ? "#93bb9e" : "#d9b56a" }]} />
          </View>
        </Press>
      ))}
    </Card>
  );
}

// Two in a row, with thin lines between them
export function Numbers({ cells }: { cells: { label: string; value: string; note: string }[] }) {
  return (
    <View style={styles.cells}>
      {cells.map(({ label, value, note }, i) => (
        <View key={label} style={[styles.cell, i % 2 === 0 && styles.cellLeft]} accessible>
          <Txt variant="secondary" color={colors.secondary}>
            {label}
          </Txt>
          <Txt style={styles.value}>{value}</Txt>
          <Txt variant="secondary" color={colors.secondary}>
            {note}
          </Txt>
        </View>
      ))}
    </View>
  );
}

function Empty() {
  const { addHabit } = useHabits();
  return (
    <>
      <Txt variant="screenTitle" accessibilityRole="header" style={styles.emptyTitle}>
        Nawyki
      </Txt>
      <Card style={styles.empty}>
        <Txt variant="sheetTitle">Dodaj pierwszy nawyk</Txt>
        <Txt color={colors.secondary} style={styles.emptyText}>
          Odhaczysz go tutaj albo na ekranie Dziś. Wybierz gotowy lub ułóż własny.
        </Txt>
        <View style={styles.presets}>
          {PHONE_PRESETS.map((preset, i) => (
            <View key={preset.name}>
              {i > 0 && <View style={styles.line} />}
              <Press accessibilityLabel={`Dodaj: ${preset.name}`} onPress={() => addHabit(preset)} style={styles.preset}>
                <HabitTile habit={preset} />
                <Txt style={styles.grow}>{preset.name}</Txt>
                <Plus size={20} color={colors.secondary} />
              </Press>
            </View>
          ))}
        </View>
        <Button label="Ułóż własny" onPress={() => addHabit()} />
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  strong: { fontFamily: fonts.semibold },
  medium: { fontFamily: fonts.medium },
  small: { fontSize: 15, lineHeight: 20, fontVariant: ["tabular-nums"] },
  numbers: { fontVariant: ["tabular-nums"] },
  tabs: { width: 186 },
  tabsRow: { flexDirection: "row" },
  tab: { flex: 1, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  tabOn: { backgroundColor: colors.text },
  days: { flexDirection: "row", marginHorizontal: -6 },
  day: { height: 76, borderRadius: 20, alignItems: "center", justifyContent: "center", gap: 4 },
  dayOn: { backgroundColor: colors.card, boxShadow: shadow.card },
  number: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, fontVariant: ["tabular-nums"] },
  head: { paddingTop: 18, paddingHorizontal: 4, paddingBottom: 12 },
  headRow: { flexDirection: "row", alignItems: "baseline", gap: 12 },
  lead: { fontSize: 15, lineHeight: 20 },
  row: { flexDirection: "row", alignItems: "stretch" },
  check: { width: 60, justifyContent: "center" },
  checkBody: { paddingLeft: 4, alignItems: "center", minHeight: 44, justifyContent: "center" },
  body: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingVertical: 9, paddingRight: 14 },
  amount: { height: 36, borderRadius: 12, backgroundColor: colors.quiet, paddingHorizontal: 12, marginRight: 14, marginVertical: 14, justifyContent: "center" },
  offTitle: { paddingTop: 18, paddingHorizontal: 4, paddingBottom: 8 },
  off: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 9 },
  stats: { overflow: "hidden" },
  cells: { flexDirection: "row", flexWrap: "wrap" },
  cell: { width: "50%", paddingTop: 14, paddingHorizontal: 16, paddingBottom: 13, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  cellLeft: { borderRightWidth: StyleSheet.hairlineWidth },
  value: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.6, fontVariant: ["tabular-nums"] },
  rate: { paddingTop: 12, paddingHorizontal: 16, paddingBottom: 13 },
  rateHead: { flexDirection: "row", gap: 12, paddingBottom: 7 },
  bar: { height: 6, borderRadius: 3, backgroundColor: "#e9e9e8", overflow: "hidden" },
  fill: { height: 6, borderRadius: 3 },
  emptyTitle: { paddingTop: 6, paddingHorizontal: 4, paddingBottom: 14 },
  empty: { padding: 20 },
  emptyText: { paddingTop: 4, paddingBottom: 16 },
  presets: { backgroundColor: "#f7f7f6", borderRadius: 20, marginBottom: 16 },
  preset: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 16, paddingVertical: 9 },
  line: { position: "absolute", top: 0, left: 66, right: 16, height: StyleSheet.hairlineWidth, backgroundColor: colors.line, zIndex: 1 },
});
