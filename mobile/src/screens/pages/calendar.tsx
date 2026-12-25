import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { StyleSheet, View } from "react-native";

import { MONTHS_GENITIVE } from "@/features/calendar/pl";
import { boardField, calendarDays, cellText, cellValue, dateField, rowTitle } from "@/features/pages/page-model";
import { rowsLabel } from "@/features/pages/rows-label";
import { inMonthOf } from "@/features/sport/stats-model";

import { Card, CardList } from "~/components/card";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { addMonths } from "~/screens/calendar/model";
import { monthName } from "~/screens/calendar/look";
import { colors, fonts } from "~/theme";

import { Cell, isEmpty } from "./cell";
import type { ViewProps } from "./database";
import { useLook } from "./provider";

const WEEKDAYS = ["pn.", "wt.", "śr.", "czw.", "pt.", "sob.", "nd."];
const dayMonth = (iso: string) => `${Number(iso.slice(8))} ${MONTHS_GENITIVE[Number(iso.slice(5, 7)) - 1]}`;

export function CalendarView({ store, view, onOpen, onAdd }: ViewProps) {
  const [look, change] = useLook(store.id);
  const { fields, rows, settings, today } = store;
  const field = dateField(fields, settings)!;
  const pill = boardField(fields);
  const month = look.month ?? today.slice(0, 7);
  const { days, undated } = calendarDays(month, field, view.tree);
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));
  const { day } = look;
  const shown = days.filter(({ iso, outside }) => (day ? iso === day : !outside)).flatMap((one) => one.rows);
  // The first one after this month
  const next = view.tree.nodes
    .flatMap(({ row, children }) => [row, ...children])
    .filter((row) => (view.tree.matching?.has(row.id) ?? true) && String(row.values[field.id] ?? "").slice(0, 7) > month)
    .sort((a, b) => String(a.values[field.id]).localeCompare(String(b.values[field.id])))[0];
  const go = (by: number) => change({ month: addMonths(`${month}-01`, by).slice(0, 7), day: null });

  return (
    <View>
      <Card style={styles.card}>
        <View style={styles.head}>
          <Txt variant="bodyStrong" accessibilityLiveRegion="polite" style={styles.grow}>{`${monthName(`${month}-01`)} ${month.slice(0, 4)}`}</Txt>
          <Press accessibilityLabel="Poprzedni miesiąc" onPress={() => go(-1)} style={styles.arrow}>
            <ChevronLeft size={20} color={colors.text} strokeWidth={2.25} />
          </Press>
          <Press accessibilityLabel="Następny miesiąc" onPress={() => go(1)} style={styles.arrow}>
            <ChevronRight size={20} color={colors.text} strokeWidth={2.25} />
          </Press>
        </View>
        <View style={styles.week}>
          {WEEKDAYS.map((name) => (
            <Txt key={name} variant="caption" color={colors.secondary} style={styles.weekday}>
              {name}
            </Txt>
          ))}
        </View>
        {weeks.map((week) => (
          <View key={week[0].iso} style={styles.week}>
            {week.map((one) => {
              const isOn = one.iso === day;
              const isToday = one.iso === today;
              return (
                <Press key={one.iso} accessibilityLabel={`${dayMonth(one.iso)}${one.rows.length ? `, ${rowsLabel(one.rows.length)}` : ""}`} accessibilityState={{ selected: isOn }} onPress={() => change({ day: isOn ? null : one.iso })} containerStyle={styles.grow} style={[styles.day, isOn && styles.dayOn]}>
                  <Txt color={isOn ? "#ffffff" : isToday ? "#b54708" : one.outside ? "#a0a0a6" : colors.text} style={[styles.number, isToday && styles.bold]}>
                    {one.day}
                  </Txt>
                  {one.rows.length > 0 && <View style={[styles.dot, isOn && styles.dotOn]} />}
                </Press>
              );
            })}
          </View>
        ))}
      </Card>
      {shown.length === 0 && <Txt color={colors.secondary} style={styles.note}>{day ? "Nic tego dnia." : `Nic ${inMonthOf(`${month}-01`)}.${next ? ` Najbliższy termin: ${rowTitle(next, fields)}, ${cellText(cellValue(next, field, rows), field)}.` : ""}`}</Txt>}
      {(shown.length > 0 || day) && (
        <View style={styles.list}>
          <CardList>
            {shown.map((row) => (
              <Press key={row.id} accessibilityLabel={rowTitle(row, fields)} onPress={() => onOpen(row.id)} style={styles.row}>
                <View style={styles.grow}>
                  <Txt style={styles.medium}>{rowTitle(row, fields)}</Txt>
                  <Txt variant="secondary" color={colors.secondary}>
                    {cellText(cellValue(row, field, rows), field)}
                  </Txt>
                </View>
                {pill && !isEmpty(row, pill, rows) && <Cell row={row} field={pill} rows={rows} place="props" />}
              </Press>
            ))}
            {day && (
              <Press key="add" onPress={() => onAdd()} style={styles.add}>
                <Txt color={colors.link} style={styles.medium}>{`Dodaj wiersz na ${dayMonth(day)}`}</Txt>
              </Press>
            )}
          </CardList>
        </View>
      )}
      {undated > 0 && <Txt variant="secondary" color={colors.secondary} style={styles.undated}>{`Bez daty: ${undated}. Tych wierszy tu nie widać.`}</Txt>}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  medium: { fontFamily: fonts.medium },
  bold: { fontFamily: fonts.bold },
  card: { borderRadius: 24, paddingTop: 4, paddingBottom: 8 },
  head: { flexDirection: "row", alignItems: "center", paddingLeft: 16, paddingRight: 4 },
  arrow: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  week: { flexDirection: "row", paddingHorizontal: 6 },
  weekday: { flex: 1, textAlign: "center", fontSize: 12, lineHeight: 24 },
  day: { height: 46, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  dayOn: { backgroundColor: colors.text },
  number: { lineHeight: 26, fontVariant: ["tabular-nums"] },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 2, backgroundColor: colors.green },
  dotOn: { backgroundColor: "#ffffff" },
  note: { fontSize: 16, lineHeight: 22, paddingTop: 12, paddingHorizontal: 4 },
  list: { marginTop: 12 },
  row: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  add: { minHeight: 48, justifyContent: "center", paddingHorizontal: 16 },
  undated: { paddingTop: 8, paddingHorizontal: 16 },
});
