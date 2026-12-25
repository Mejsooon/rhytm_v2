import { useLocalSearchParams } from "expo-router";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { MAX_WEEKS_AHEAD, weekDays } from "@/features/food/model";

import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { Press } from "~/components/press";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { useScreen } from "~/data/screens";
import { Numbers } from "~/screens/habits";
import { Failed } from "~/screens/habits/provider";
import { LinkText, Quiet } from "~/screens/learn/look";
import { dayRange } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { FoodPage, Meals, StackBar } from "./look";
import { dayHead, dayView, type Food, type Gaps, gapLines, gapsOf, mealsText, weekAgo, weekOf, weekText, weekView } from "./model";
import { useFood } from "./provider";

// The main copy reads entries from this many days back
const LOADED_DAYS = 31;

export function PlanScreen() {
  const { data, index } = useFood();
  const { today, weekStart } = data;
  const { week: linkedWeek, link } = useLocalSearchParams<{ week?: string; link?: string }>();
  const linkedDate = () => weekDays(today, weekStart, Math.min(Number(linkedWeek) || 0, MAX_WEEKS_AHEAD))[0];
  const [date, setDate] = useState(() => (Number(linkedWeek) ? linkedDate() : addDays(today, 1)));
  const [openedLink, setOpenedLink] = useState(link);
  if (openedLink !== link) {
    setOpenedLink(link);
    if (Number(linkedWeek)) setDate(linkedDate());
  }
  const week = weekOf(date, data);
  const days = weekDays(today, weekStart, week);
  const go = (next: number) => setDate(next === 0 ? today : weekDays(today, weekStart, next)[0]);
  const isOld = days[0] < addDays(today, -LOADED_DAYS);
  const props = { date, onDate: setDate };
  return (
    <FoodPage title="Plan posiłków" lead={weekText(week)}>
      <Card style={styles.switcher}>
        <Press accessibilityLabel="Poprzedni tydzień" onPress={() => go(week - 1)} style={styles.arrow}>
          <ChevronLeft size={20} color={colors.text} strokeWidth={2.25} />
        </Press>
        <Txt variant="bodyStrong" accessibilityLiveRegion="polite" style={styles.range}>
          {dayRange(days[0], days[6])}
        </Txt>
        <Press accessibilityLabel="Następny tydzień" disabled={week >= MAX_WEEKS_AHEAD} accessibilityState={{ disabled: week >= MAX_WEEKS_AHEAD }} onPress={() => go(week + 1)} style={styles.arrow}>
          <ChevronRight size={20} color={colors.text} strokeWidth={2.25} />
        </Press>
      </Card>
      {Math.abs(week) > 1 && (
        <View style={styles.back}>
          <LinkText label="Wróć do tego tygodnia" onPress={() => go(0)} />
        </View>
      )}
      {isOld ? <OldWeek key={week} week={week} {...props} /> : <Week food={{ data: { ...data, week }, index }} {...props} />}
    </FoodPage>
  );
}

type Props = { date: IsoDate; onDate: (date: IsoDate) => void };
function OldWeek({ week, ...props }: Props & { week: number }) {
  const { data, index } = useFood();
  const { data: copy, hasFailed, refresh } = useScreen("foodWeek", week);
  // Weeks are counted from the current one, so a saved copy may be of another week
  const old = copy?.from === weekDays(data.today, data.weekStart, week)[0] ? copy : null;
  if (!old) return hasFailed ? <Failed what="tygodnia" onRetry={() => void refresh()} /> : <Quiet>Wczytuję tydzień.</Quiet>;
  return <Week food={{ data: { ...data, entries: old.entries, trainings: old.trainings, week }, index }} {...props} />;
}

function Week({ food, date, onDate }: Props & { food: Food }) {
  const { data } = food;
  const { today, week } = data;
  const { tiles, isEmpty, averages, gaps } = weekView(food);
  const dayGaps = !isEmpty && !data.entries.some((entry) => entry.date === date) ? gapsOf(data, [date]) : null;
  return (
    <>
      <View accessibilityRole="radiogroup" accessibilityLabel="Dzień" style={styles.tiles}>
        {tiles.map((tile) => {
          const isOn = tile.date === date;
          return (
            <Press key={tile.date} accessibilityRole="radio" accessibilityLabel={tile.about} accessibilityState={{ checked: isOn }} onPress={() => onDate(tile.date)} containerStyle={styles.grow} style={[styles.tile, isOn && styles.tileOn]}>
              <Txt color={isOn ? "#d4d4d8" : colors.secondary} maxFontSizeMultiplier={1.2} style={styles.short}>
                {tile.short}
              </Txt>
              <Txt color={isOn ? "#ffffff" : tile.date === today ? colors.now : colors.text} maxFontSizeMultiplier={1.2} style={styles.day}>
                {tile.number}
              </Txt>
              <View style={[styles.tone, tile.color !== null && { backgroundColor: tile.color }]} />
            </Press>
          );
        })}
      </View>
      {isEmpty && <EmptyWeek isPast={week < 0} gaps={gaps} />}
      {dayGaps && dayGaps.meals > 0 && <SameDay date={date} gaps={dayGaps} food={food} />}
      <DayCard food={food} date={date} />
      <Meals food={food} date={date} />
      {!isEmpty && gaps.meals > 0 && <FillRow gaps={gaps} />}
      {!isEmpty && averages.count > 0 && (
        <>
          <SectionHead title="Makro tygodnia" note={`${averages.count} z 7 dni`} />
          <Card style={styles.averages}>
            <Numbers cells={averages.cells} />
          </Card>
        </>
      )}
    </>
  );
}

function useCopy() {
  const { change } = useFood();
  return ({ ops, meals }: Gaps) => void change(ops, `Skopiowano: ${mealsText(meals)}`);
}

function EmptyWeek({ isPast, gaps }: { isPast: boolean; gaps: Gaps }) {
  const copy = useCopy();
  return (
    <Card style={styles.notice}>
      <Txt variant="heading" accessibilityRole="header">
        {isPast ? "W tym tygodniu nie było planu" : "Ten tydzień jest pusty"}
      </Txt>
      <Txt color={colors.secondary} style={styles.noticeText}>
        {isPast ? "Posiłki można poprawiać do 7 dni wstecz." : gaps.meals > 0 ? `Możesz wziąć cały poprzedni, ${mealsText(gaps.meals)}. Dodasz i zmienisz, co zechcesz.` : "Poprzedni też. Dodaj posiłek plusem przy porze dnia."}
      </Txt>
      {gaps.meals > 0 && <Button label="Skopiuj poprzedni tydzień" onPress={() => copy(gaps)} />}
    </Card>
  );
}

function SameDay({ date, gaps, food: { index } }: { date: IsoDate; gaps: Gaps; food: Food }) {
  const copy = useCopy();
  return (
    <Card style={styles.sameDay}>
      <Txt variant="secondary" color={colors.secondary} style={styles.ago}>
        {weekAgo(date)}
      </Txt>
      <View style={styles.names}>
        {gapLines(gaps, index).map((line, i) => (
          <Txt key={i} style={styles.name}>
            {line}
          </Txt>
        ))}
      </View>
      <Button label="Uzupełnij tak samo" onPress={() => copy(gaps)} />
    </Card>
  );
}

function FillRow({ gaps }: { gaps: Gaps }) {
  const copy = useCopy();
  return (
    <CardList>
      <Press onPress={() => copy(gaps)} style={styles.fill}>
        <Txt color={colors.link} style={styles.medium}>
          Uzupełnij z poprzedniego tygodnia
        </Txt>
        <Txt variant="secondary" color={colors.secondary}>
          {`Wypełni tylko puste: ${mealsText(gaps.meals)}`}
        </Txt>
      </Press>
    </CardList>
  );
}

function DayCard({ food, date }: { food: Food; date: IsoDate }) {
  const { name, sum, need, stack, note, macros } = dayHead(dayView(food, date), food.data.today);
  return (
    <Card style={styles.dayCard}>
      <View style={styles.dayHead}>
        <Txt variant="heading" accessibilityRole="header" style={styles.grow}>
          {name}
        </Txt>
        <Txt style={styles.sum}>{sum}</Txt>
        <Txt variant="secondary" color={colors.secondary} style={styles.need}>
          {need}
        </Txt>
      </View>
      <StackBar stack={stack} style={styles.stack} />
      <Txt variant="secondary" color={colors.secondary}>
        {note}
      </Txt>
      {macros !== "" && (
        <Txt variant="secondary" color={colors.secondary}>
          {macros}
        </Txt>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  medium: { fontFamily: fonts.medium },
  switcher: { height: 52, borderRadius: 26, flexDirection: "row", alignItems: "center", paddingHorizontal: 4, marginBottom: 10 },
  arrow: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  range: { flex: 1, textAlign: "center" },
  back: { alignItems: "center", paddingVertical: 6 },
  tiles: { flexDirection: "row", gap: 4, paddingBottom: 14 },
  tile: { height: 70, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: colors.card, boxShadow: "0 0 0 0.5px rgba(24,24,27,0.1)" },
  tileOn: { backgroundColor: colors.text },
  short: { fontSize: 13, lineHeight: 17 },
  day: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 23, letterSpacing: -0.36, fontVariant: ["tabular-nums"] },
  tone: { width: 16, height: 4, borderRadius: 2, marginTop: 4 },
  notice: { borderRadius: 28, paddingTop: 20, paddingHorizontal: 16, paddingBottom: 16, marginBottom: 12 },
  noticeText: { paddingTop: 4, paddingBottom: 16 },
  sameDay: { borderRadius: 28, padding: 16, marginBottom: 12 },
  ago: { fontSize: 15, lineHeight: 20 },
  names: { paddingTop: 4, paddingBottom: 14 },
  name: { lineHeight: 26 },
  fill: { minHeight: 60, justifyContent: "center", paddingHorizontal: 16, paddingVertical: 9 },
  dayCard: { borderRadius: 28, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 16, marginBottom: 12 },
  dayHead: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  sum: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: 26, fontVariant: ["tabular-nums"] },
  need: { fontFamily: fonts.medium, fontVariant: ["tabular-nums"] },
  stack: { marginTop: 10, marginBottom: 8 },
  averages: { overflow: "hidden" },
});
