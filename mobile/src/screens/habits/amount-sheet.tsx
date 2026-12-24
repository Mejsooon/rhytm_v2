import Minus from "lucide-react-native/icons/minus";
import Plus from "lucide-react-native/icons/plus";
import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { Habit } from "@/features/habits/model";
import { dm } from "@/features/travel/model";

import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Press } from "~/components/press";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { decimal } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { type Amount, amountOn, dayName, type LoadedHabits } from "./model";

type Props = { habit: Habit; day: IsoDate; data: LoadedHabits; today: IsoDate; onSave: (amount: Amount) => void };
const MOST = 100_000;

export function amountParts(id: number, props: Props): SheetParts {
  const { habit, day, today } = props;
  return { title: habit.name, subtitle: `${dayName(day, today)} ${dm(day)}, cel ${decimal(habit.goalQty ?? 0)} ${habit.goalUnit ?? ""}`, body: <AmountBody {...props} key={id} /> };
}

function AmountBody({ habit, day, data, today, onSave }: Props) {
  const goal = habit.goalQty ?? 1;
  const unit = habit.goalUnit ?? "";
  const step = Math.max(0.01, Math.round((goal / 4) * 100) / 100);
  const [text, setText] = useState(() => decimal(amountOn(data, habit, day, today)?.qty ?? 0));
  const value = Number(text.trim().replace(",", "."));
  const isGood = text.trim() !== "" && value >= 0 && value <= MOST;
  const move = (by: number) => setText(decimal(Math.min(MOST, Math.max(0, (isGood ? value : 0) + by * step))));
  return (
    <>
      <Card style={styles.card}>
        <Press accessibilityLabel={`Mniej o ${decimal(step)}`} onPress={() => move(-1)} style={styles.round}>
          <Minus size={20} color={colors.text} />
        </Press>
        <View style={styles.amount}>
          <TextInput value={text} onChangeText={setText} accessibilityLabel="Zrobiona ilość" keyboardType="decimal-pad" autoComplete="off" selectTextOnFocus maxLength={8} style={[styles.input, { width: Math.max(44, text.length * 21 + 8) }]} />
          <Txt color={colors.secondary}>{unit}</Txt>
        </View>
        <Press accessibilityLabel={`Więcej o ${decimal(step)}`} onPress={() => move(1)} style={styles.round}>
          <Plus size={20} color={colors.text} />
        </Press>
      </Card>
      <Txt variant="secondary" color={colors.secondary} style={styles.hint}>
        {`Dzień liczy się po osiągnięciu celu.${habit.countsReading ? " Każda minuta trafia też do Nauki." : ""}`}
      </Txt>
      <View style={styles.buttons}>
        <Button kind="quiet" label="Cały cel" onPress={() => onSave({ qty: goal, goal, unit })} containerStyle={styles.grow} />
        <Button label="Zapisz" disabled={!isGood} onPress={() => onSave({ qty: Math.round(value * 100) / 100, goal, unit })} containerStyle={styles.grow} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  card: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, paddingVertical: 10 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.quiet, alignItems: "center", justifyContent: "center" },
  amount: { flexDirection: "row", alignItems: "center", gap: 6 },
  input: { height: 60, padding: 0, textAlign: "right", fontFamily: fonts.bold, fontSize: 34, letterSpacing: -1, fontVariant: ["tabular-nums"], color: colors.text, outlineWidth: 0 },
  hint: { paddingHorizontal: 4 },
  buttons: { flexDirection: "row", gap: 10 },
});
