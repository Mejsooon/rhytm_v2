import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { planDays } from "@/features/food/plan-model";

import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Press } from "~/components/press";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { Numbers } from "~/screens/habits";
import { LinkText, Quiet } from "~/screens/learn/look";
import { dayRange, weekdayLower } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { FoodPage, MacroBar } from "./look";
import { averagesOf, balanceRows, dayView, goalText, kcal, macrosOf, missingOf, weekChart } from "./model";
import { useFood } from "./provider";

export function BalanceScreen() {
  const { data, index } = useFood();
  const router = useRouter();
  const { today, clock } = data;
  const view = dayView({ data, index }, today);
  const missing = missingOf(view);
  const averages = averagesOf(planDays(data, index));
  return (
    <FoodPage title="Bilans" lead={`${weekdayLower(today)}, ${dayRange(today, today)}`}>
      <Card style={styles.card}>
        <Txt variant="secondary" color={colors.secondary} style={styles.inset}>
          Zapotrzebowanie
        </Txt>
        <Txt style={styles.need}>{kcal(view.need)}</Txt>
        {balanceRows(view, clock).map(({ label, detail, value, isDanger }, i, rows) => (
          <View key={i}>
            {i > 0 && <View style={styles.line} />}
            <View style={styles.row} accessible>
              <View style={styles.grow}>
                <Txt>{label}</Txt>
                {detail && (
                  <Txt variant="secondary" color={colors.secondary}>
                    {detail}
                  </Txt>
                )}
              </View>
              <Txt variant="bodyStrong" color={isDanger ? colors.danger : colors.text} style={[styles.number, i === rows.length - 1 && styles.bold]}>
                {value}
              </Txt>
            </View>
          </View>
        ))}
      </Card>
      {missing && (
        <Card style={styles.missing}>
          <Txt variant="bodyStrong" accessibilityRole="header">
            {missing.title}
          </Txt>
          <Txt variant="secondary" color={colors.secondary} style={styles.missingText}>
            {missing.text}
          </Txt>
          <Button label={missing.needs === "weight" ? "Otwórz Ustawienia" : "Otwórz w Sporcie"} onPress={() => router.navigate(missing.needs === "weight" ? "/moduly/ustawienia/profil" : "/moduly/sport")} />
        </Card>
      )}
      <SectionHead title="Makro" />
      <Card style={styles.macros}>
        {macrosOf(view).map((macro) => (
          <View key={macro.key} accessible accessibilityLabel={macro.about}>
            <View style={styles.macro}>
              <Txt style={styles.grow}>{macro.label}</Txt>
              <Txt style={styles.eaten}>{macro.eaten}</Txt>
              {macro.goal && (
                <Txt variant="secondary" color={colors.secondary}>
                  {macro.goal}
                </Txt>
              )}
            </View>
            {macro.goal && <MacroBar macro={macro} isLarge />}
            <Txt variant="secondary" color={colors.secondary} style={styles.note}>
              {macro.note}
            </Txt>
          </View>
        ))}
      </Card>
      {view.target.p !== null && <Quiet style={styles.goals}>{goalText(view)}</Quiet>}
      <LinkText label="Zmień cele" onPress={() => router.navigate("/moduly/ustawienia/cele")} />
      <SectionHead title="Ten tydzień" />
      <WeekChart />
      {averages.count > 0 && (
        <Card style={styles.averages}>
          <Numbers cells={averages.cells} />
        </Card>
      )}
    </FoodPage>
  );
}

function WeekChart() {
  const { data, index } = useFood();
  const [picked, setPicked] = useState<string | null>(null);
  const bars = weekChart({ data, index });
  const shown = bars.find(({ date }) => date === picked) ?? bars.find(({ date }) => date === data.today) ?? bars[0];
  return (
    <Card style={styles.card}>
      <View style={styles.inset} accessible accessibilityLiveRegion="polite">
        <Txt variant="secondary" color={colors.secondary}>
          {shown.title}
        </Txt>
        <Txt style={styles.shown}>{shown.value}</Txt>
        <Txt variant="secondary" color={colors.secondary}>
          {shown.note}
        </Txt>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Dni tygodnia" style={styles.chart}>
        {bars.map(({ date, day, eaten, plan, need, isWaiting, about }) => {
          const isOn = date === shown.date;
          return (
            <Press key={date} accessibilityRole="radio" accessibilityLabel={about} accessibilityState={{ checked: isOn }} onPress={() => setPicked(date)} containerStyle={styles.grow} style={[styles.day, isOn && styles.dayOn]}>
              <View style={styles.bar}>
                {plan > 0 && <View style={[styles.part, { height: plan, backgroundColor: isWaiting ? "#c9c9cd" : "#a9c8b1" }]} />}
                {eaten > 0 && <View style={[styles.part, { height: eaten, backgroundColor: colors.green }]} />}
                <View style={[styles.mark, { bottom: need }]} />
              </View>
              <Txt color={isOn ? colors.text : colors.secondary} style={[styles.dayText, isOn && styles.strong]}>
                {day}
              </Txt>
            </Press>
          );
        })}
      </View>
      <Txt variant="secondary" color={colors.secondary} style={[styles.inset, styles.legend]}>
        Kreska to zapotrzebowanie dnia. Jaśniejszy słupek to plan.
      </Txt>
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  strong: { fontFamily: fonts.semibold },
  bold: { fontFamily: fonts.bold },
  number: { fontVariant: ["tabular-nums"] },
  inset: { paddingHorizontal: 16 },
  card: { borderRadius: 28, paddingTop: 16, overflow: "hidden" },
  need: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 40, letterSpacing: -1.02, fontVariant: ["tabular-nums"], paddingHorizontal: 16, paddingBottom: 10 },
  line: { position: "absolute", top: 0, left: 16, right: 16, height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  row: { minHeight: 50, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  missing: { borderRadius: 28, padding: 16, marginTop: 12 },
  missingText: { fontSize: 15, lineHeight: 20, paddingTop: 2, paddingBottom: 14 },
  macros: { borderRadius: 28, padding: 16, gap: 18 },
  macro: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  eaten: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 22, fontVariant: ["tabular-nums"] },
  note: { paddingTop: 6 },
  goals: { paddingTop: 10, paddingBottom: 8 },
  shown: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.58, fontVariant: ["tabular-nums"] },
  chart: { flexDirection: "row", gap: 4, marginTop: 10, marginHorizontal: 8 },
  day: { alignItems: "center", gap: 8, paddingTop: 12, paddingBottom: 6, borderRadius: 14 },
  dayOn: { backgroundColor: "#f1f1f0" },
  dayText: { fontSize: 13, lineHeight: 17 },
  bar: { width: 22, height: 140, justifyContent: "flex-end", gap: 2 },
  part: { borderRadius: 4 },
  mark: { position: "absolute", left: -6, right: -6, height: 2, borderRadius: 1, backgroundColor: colors.text },
  legend: { paddingTop: 10, paddingBottom: 16 },
  averages: { borderRadius: 24, overflow: "hidden", marginTop: 12 },
});
