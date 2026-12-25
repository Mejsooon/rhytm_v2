import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";

import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { letters, longDay, monthName } from "./look";
import { addMonths, monthDays } from "./model";

// `value`: null when none is chosen yet
type Props = { value: IsoDate | null; today: IsoDate; weekStart: "mon" | "sun"; from?: IsoDate; to?: IsoDate; onChange: (day: IsoDate) => void };

// One day in a form. `from`, `to`: the first and the last one that can be chosen.
export function MonthPicker({ value, today, weekStart, from, to, onChange }: Props) {
  const [month, setMonth] = useState(value ?? today);
  const cells = monthDays(month, weekStart);
  return (
    <View style={styles.picker}>
      <View style={styles.head}>
        <Txt variant="bodyStrong">{`${monthName(month)} ${month.slice(0, 4)}`}</Txt>
        <View style={styles.row}>
          <Press accessibilityLabel="Poprzedni miesiąc" onPress={() => setMonth(addMonths(month, -1))} style={styles.arrow}>
            <ChevronLeft size={20} color={colors.text} strokeWidth={2.25} />
          </Press>
          <Press accessibilityLabel="Następny miesiąc" onPress={() => setMonth(addMonths(month, 1))} style={styles.arrow}>
            <ChevronRight size={20} color={colors.text} strokeWidth={2.25} />
          </Press>
        </View>
      </View>
      <View style={styles.row} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {cells.slice(0, 7).map((cell) => (
          <Txt key={cell.date} variant="caption" color={colors.secondary} style={styles.letter}>
            {letters(cell.date)}
          </Txt>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, week) => (
        <View key={cells[week * 7].date} style={styles.row}>
          {cells.slice(week * 7, week * 7 + 7).map(({ date, isOutside }) => {
            const isChosen = date === value;
            const isToday = date === today;
            const isOff = (from !== undefined && date < from) || (to !== undefined && date > to);
            return (
              <Press key={date} accessibilityLabel={longDay(date)} accessibilityState={{ selected: isChosen, disabled: isOff }} disabled={isOff} onPress={() => onChange(date)} containerStyle={styles.grow} style={styles.cell}>
                <View style={[styles.circle, isChosen && { backgroundColor: isToday ? colors.now : colors.text }]}>
                  <Txt color={isChosen ? "#ffffff" : isToday ? colors.now : isOutside ? "#a0a0a6" : colors.text} maxFontSizeMultiplier={1.3} style={[styles.number, (isChosen || isToday) && styles.strong]}>
                    {Number(date.slice(8))}
                  </Txt>
                </View>
              </Press>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { paddingHorizontal: 10, paddingBottom: 10 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 10 },
  row: { flexDirection: "row" },
  grow: { flex: 1 },
  arrow: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  letter: { flex: 1, textAlign: "center", paddingBottom: 4 },
  cell: { height: 44, alignItems: "center", justifyContent: "center" },
  circle: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  number: { fontFamily: fonts.medium, fontSize: 18, lineHeight: 22, fontVariant: ["tabular-nums"] },
  strong: { fontFamily: fonts.semibold },
});
