import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { StyleSheet, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, isoWeekNumber } from "@/features/calendar/view-range";
import { dm } from "@/features/travel/model";

import { Press } from "~/components/press";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import type { Clock } from "~/screens/today/words";
import { colors } from "~/theme";

import { DayCell } from "./grid";
import { dayTitle, letters, monthName } from "./look";
import { addMonths, type Calendar, doneText, listDays, monthDays } from "./model";
import { DayRows, EmptyDay, isEmpty, type OnOpen } from "./rows";

type Props = OnOpen & { calendar: Calendar; clock: Clock; weekStart: "mon" | "sun"; hasNumbers: boolean; date: IsoDate; missing: string; onDate: (date: IsoDate) => void; onDay: () => void; onAdd: () => void };

// The Thursday in the middle says which week it is, also when weeks start on Sunday
const weekNumber = (first: IsoDate) => isoWeekNumber(addDays(first, 3));

export function Month({ calendar, clock, weekStart, hasNumbers, date, missing, onDate, onDay, onAdd, ...open }: Props) {
  const { today } = calendar;
  const cells = monthDays(date, weekStart);
  const [day] = listDays(calendar, date, 1);
  const done = doneText(day, today);
  // The current month opens on today, another one on its first day
  const move = (by: number) => {
    const first = addMonths(date, by);
    onDate(first.slice(0, 7) === today.slice(0, 7) ? today : first);
  };
  return (
    <>
      <View style={styles.head}>
        <Txt variant="screenTitle" accessibilityRole="header">
          {monthName(date)}
          <Txt variant="screenTitle" color={colors.titleMuted}>{` ${date.slice(0, 4)}`}</Txt>
        </Txt>
        <View style={styles.arrows}>
          <Press accessibilityLabel="Poprzedni miesiąc" onPress={() => move(-1)} style={styles.arrow}>
            <ChevronLeft size={22} color={colors.text} strokeWidth={2.25} />
          </Press>
          <Press accessibilityLabel="Następny miesiąc" onPress={() => move(1)} style={styles.arrow}>
            <ChevronRight size={22} color={colors.text} strokeWidth={2.25} />
          </Press>
        </View>
      </View>
      <View style={styles.week} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {hasNumbers && <View style={styles.number} />}
        {cells.slice(0, 7).map((cell) => (
          <Txt key={cell.date} variant="caption" color={colors.secondary} style={styles.letter}>
            {letters(cell.date)}
          </Txt>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, week) => (
        <View key={cells[week * 7].date} style={styles.week}>
          {hasNumbers && (
            <Txt variant="caption" color={colors.secondary} accessibilityLabel={`Tydzień ${weekNumber(cells[week * 7].date)}`} style={[styles.number, styles.numberText]}>
              {weekNumber(cells[week * 7].date)}
            </Txt>
          )}
          {cells.slice(week * 7, week * 7 + 7).map((cell) => {
            const cellDay = calendar.dayOf(cell.date);
            return <DayCell key={cell.date} day={cellDay} missing={calendar.has(cell.date) ? undefined : missing} today={today} isSelected={cell.date === date} isOutside={cell.isOutside} label={doneText(cellDay, today)} onPress={() => onDate(cell.date)} />;
          })}
        </View>
      ))}
      <View style={styles.day}>
        <SectionHead title={dayTitle(date, today)} count={dm(date)} link="Otwórz dzień" onLink={onDay} />
      </View>
      {done !== "" && (
        <Txt variant="secondary" color={colors.secondary} style={styles.done}>
          {done}
        </Txt>
      )}
      {!calendar.has(date) ? <EmptyDay text={missing} /> : isEmpty(day) ? <EmptyDay action="Dodaj blok" onAction={onAdd} /> : <DayRows day={day} clock={clock} {...open} />}
    </>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 4, paddingBottom: 6 },
  arrows: { flexDirection: "row", marginRight: -8 },
  arrow: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  week: { flexDirection: "row", marginHorizontal: -6 },
  letter: { flex: 1, textAlign: "center", lineHeight: 20 },
  number: { width: 24, alignSelf: "center" },
  numberText: { textAlign: "center" },
  day: { marginTop: -10 },
  done: { paddingHorizontal: 4, marginTop: -6, paddingBottom: 8 },
});
