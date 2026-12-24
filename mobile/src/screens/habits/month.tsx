import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { StyleSheet, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import { WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { weekdayOf } from "@/features/calendar/view-range";
import { type Habit, monthDayState, scheduleOn } from "@/features/habits/model";
import { dm } from "@/features/travel/model";

import { Card } from "~/components/card";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { monthName } from "~/screens/calendar/look";
import { addMonths, monthDays } from "~/screens/calendar/model";
import { capital, weekdayLower } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { firstDayOf, type LoadedHabits, statusOn } from "./model";

type Props = { data: LoadedHabits; habit: Habit; today: IsoDate; month: IsoDate; day: IsoDate; onMonth: (month: IsoDate) => void; onDay: (day: IsoDate) => void };

export function MonthCard({ data, habit, today, month, day, onMonth, onDay }: Props) {
  const days = monthDays(month, data.profile.weekStart);
  const key = month.slice(0, 7);
  const notes = new Set(data.notes.filter(({ habitId }) => habitId === habit.id).map(({ date }) => date));
  const oldest = [firstDayOf(habit, today), ...(data.checks.get(habit.id) ?? [])].reduce((a, b) => (b < a ? b : a));
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Txt accessibilityRole="header" style={styles.title}>
          {`${monthName(month).split(" ")[0]} ${month.slice(0, 4)}`}
        </Txt>
        <Press accessibilityLabel="Poprzedni miesiąc" disabled={key <= oldest.slice(0, 7)} onPress={() => onMonth(addMonths(month, -1))} style={styles.arrow}>
          <ChevronLeft size={20} color={colors.text} strokeWidth={2.25} />
        </Press>
        <Press accessibilityLabel="Następny miesiąc" disabled={key >= today.slice(0, 7)} onPress={() => onMonth(addMonths(month, 1))} style={styles.arrow}>
          <ChevronRight size={20} color={colors.text} strokeWidth={2.25} />
        </Press>
      </View>
      <View style={styles.week} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {weeks[0].map(({ date }) => (
          <Txt key={date} variant="caption" color={colors.secondary} style={styles.weekday}>
            {WEEKDAYS_SHORT[weekdayOf(date)]}
          </Txt>
        ))}
      </View>
      {weeks.map((week) => (
        <View key={week[0].date} style={styles.week}>
          {week.map(({ date, isOutside }) => (isOutside ? <View key={date} style={styles.cell} /> : <DayCell key={date} data={data} habit={habit} date={date} today={today} isOn={date === day} hasNote={notes.has(date)} onPress={() => onDay(date)} />))}
        </View>
      ))}
    </Card>
  );
}

function DayCell({ data, habit, date, today, isOn, hasNote, onPress }: { data: LoadedHabits; habit: Habit; date: IsoDate; today: IsoDate; isOn: boolean; hasNote: boolean; onPress: () => void }) {
  const state = monthDayState(habit, data.checks, date, today);
  const isDone = state === "done";
  // Any day of the week will do, so none of them is expected
  const isFree = scheduleOn(habit, date)?.type === "times_per_week";
  const color = isDone ? "#ffffff" : date === today ? colors.now : isOn ? colors.text : state === "skip" ? colors.closeIcon : "#6b6b73";
  return (
    <Press accessibilityLabel={`${capital(weekdayLower(date))} ${dm(date)}, ${statusOn(data, habit, date, today)}${hasNote ? ", ma notatkę" : ""}`} accessibilityState={{ selected: isOn }} onPress={onPress} containerStyle={styles.cell} style={styles.cellBody}>
      {isOn && <View style={styles.outline} />}
      <View style={[styles.circle, isDone ? styles.done : state === "skip" ? styles.skip : state === "future" && date > today && !isFree && styles.future]}>
        <Txt color={color} maxFontSizeMultiplier={1.2} style={[styles.number, (isDone || isOn || date === today) && styles.strong]}>
          {Number(date.slice(8))}
        </Txt>
      </View>
      {hasNote && <View style={styles.note} />}
    </Press>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 12, paddingTop: 8, paddingHorizontal: 8, paddingBottom: 12 },
  head: { flexDirection: "row", alignItems: "center", paddingLeft: 10, paddingBottom: 4 },
  title: { flex: 1, fontFamily: fonts.bold, fontSize: 18, lineHeight: 24, letterSpacing: -0.32 },
  arrow: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  week: { flexDirection: "row" },
  weekday: { flex: 1, textAlign: "center", lineHeight: 20 },
  cell: { flex: 1, height: 50 },
  cellBody: { height: 50, alignItems: "center", justifyContent: "center" },
  circle: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  done: { backgroundColor: colors.green },
  skip: { borderWidth: 1.75, borderColor: "#b9b9be" },
  future: { borderWidth: 1, borderColor: "#dcdcdd" },
  outline: { position: "absolute", width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: colors.text },
  number: { fontFamily: fonts.medium, fontVariant: ["tabular-nums"] },
  strong: { fontFamily: fonts.semibold },
  note: { position: "absolute", top: 2, left: "50%", marginLeft: 11, width: 11, height: 11, borderRadius: 6, borderWidth: 2, borderColor: colors.card, backgroundColor: colors.now },
});
