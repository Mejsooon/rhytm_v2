import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { addDays } from "@/features/calendar/view-range";
import { dm } from "@/features/travel/model";

import { Button } from "~/components/button";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import type { Clock } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { dayTitle } from "./look";
import { type Calendar, listDays, shortHours } from "./model";
import { DayRows, EmptyDay, isEmpty, type OnOpen } from "./rows";

// shortcut: 16 weeks ahead is the most one answer of the server holds; further days are in the month
export const MOST_WEEKS = 16;

type Props = OnOpen & { calendar: Calendar; clock: Clock; missing: string; weeks: number; onMore: () => void };

export function List({ calendar, clock, missing, weeks, onMore, ...open }: Props) {
  const { today } = calendar;
  const [hasEarlier, setEarlier] = useState(false);
  const days = listDays(calendar, hasEarlier ? addDays(today, -1) : today, weeks * 7 + (hasEarlier ? 1 : 0));
  return (
    <>
      <View style={styles.head}>
        <Txt variant="screenTitle" accessibilityRole="header">
          Lista
        </Txt>
        <Press onPress={() => setEarlier(!hasEarlier)} style={styles.link}>
          <Txt color={colors.link} style={styles.linkText}>
            {hasEarlier ? "Ukryj wcześniejsze" : "Pokaż wcześniejsze"}
          </Txt>
        </Press>
      </View>
      {days.map((day) => (
        <View key={day.date}>
          <GroupHead title={dayTitle(day.date, today)} count={dm(day.date)} end={day.plannedMin ? shortHours(day.plannedMin) : ""} />
          {!calendar.has(day.date) ? <EmptyDay text={missing} /> : isEmpty(day) ? <EmptyDay /> : <DayRows day={day} clock={clock} {...open} />}
        </View>
      ))}
      {weeks < MOST_WEEKS && <Button kind="quiet" label="Pokaż kolejny tydzień" onPress={onMore} containerStyle={styles.more} />}
    </>
  );
}

export function GroupHead({ title, count = "", end = "" }: { title: string; count?: string; end?: string }) {
  return (
    <View style={styles.group}>
      <Txt variant="heading" accessibilityRole="header">
        {title}
        {count !== "" && <Txt variant="heading" color={colors.titleMuted} style={styles.count}>{` ${count}`}</Txt>}
      </Txt>
      {end !== "" && (
        <Txt variant="secondary" color={colors.secondary}>
          {end}
        </Txt>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingHorizontal: 4 },
  link: { height: 44, marginVertical: -11, justifyContent: "center" },
  linkText: { fontFamily: fonts.medium, fontSize: 15 },
  group: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 20, paddingHorizontal: 4, paddingBottom: 10 },
  count: { fontFamily: fonts.semibold },
  more: { marginTop: 20 },
});
