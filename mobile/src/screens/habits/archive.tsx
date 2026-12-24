import Search from "lucide-react-native/icons/search";
import { useMemo, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import { type Habit, longestStreak, totalChecks, weeksBefore } from "@/features/habits/model";
import { foldText } from "@/features/pages/table-model";
import { dm } from "@/features/travel/model";

import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Place } from "~/components/place";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { BackButton } from "./details";
import { HabitTile, LEVELS } from "./look";
import { checksText, countText } from "./model";
import { useHabits } from "./provider";

export function ArchiveScreen() {
  const { habits, goToList } = useHabits();
  const { archived } = habits;
  const [query, setQuery] = useState("");
  const wanted = foldText(query.trim());
  const found = archived.filter(({ habit }) => foldText(habit.name).includes(wanted));
  return (
    <Place shortTitle="Archiwum" left={<BackButton onPress={goToList} />}>
      <View style={styles.header}>
        <Txt variant="screenTitle" accessibilityRole="header">
          Archiwum
        </Txt>
        <Txt color={colors.secondary} style={styles.lead}>
          Historia zostaje, a nawyk nie przypomina o sobie.
        </Txt>
      </View>
      {archived.length > 0 && (
        <Card style={styles.search}>
          <Search size={18} color={colors.secondary} />
          <TextInput value={query} onChangeText={setQuery} accessibilityLabel="Szukaj w archiwum" placeholder="Szukaj w archiwum" placeholderTextColor="#75757c" autoComplete="off" autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" style={styles.input} />
        </Card>
      )}
      {archived.length === 0 && (
        <Card style={styles.empty}>
          <Txt variant="bodyStrong">Archiwum jest puste</Txt>
          <Txt variant="secondary" color={colors.secondary}>
            Nawyk zarchiwizujesz w jego szczegółach, w menu z trzema kropkami.
          </Txt>
        </Card>
      )}
      {archived.length > 0 && found.length === 0 && <Txt style={styles.none}>Nic nie pasuje.</Txt>}
      <View style={styles.list}>
        {found.map(({ habit, since }) => (
          <Archived key={habit.id} habit={habit} since={since} />
        ))}
      </View>
    </Place>
  );
}

function Archived({ habit, since }: { habit: Habit; since: IsoDate }) {
  const { data, habits, restore, askDelete } = useHabits();
  const { today } = habits;
  const { weekStart } = data.profile;
  const best = useMemo(() => longestStreak(habit, data.checks, today, weekStart).value, [habit, data.checks, today, weekStart]);
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <HabitTile habit={habit} />
        <View style={styles.grow}>
          <Txt variant="bodyStrong">{habit.name}</Txt>
          <Txt variant="secondary" color={colors.secondary}>
            {`od ${dm(since)}, ${checksText(totalChecks(habit.id, data.checks))}, najdłużej ${countText(habit, best, today)}`}
          </Txt>
        </View>
      </View>
      <View style={styles.weeks} accessible accessibilityLabel="Aktywność w 12 tygodniach przed archiwizacją">
        {weeksBefore(data.checks, habit.id, since).map((count, i) => (
          <View key={i} style={[styles.week, { backgroundColor: LEVELS[count === 0 ? 0 : Math.min(4, Math.ceil(count / 1.75))] }]} />
        ))}
      </View>
      <Txt variant="caption" color={colors.secondary}>
        12 tygodni przed archiwizacją
      </Txt>
      <View style={styles.buttons}>
        <Button kind="quiet" label="Przywróć" onPress={() => restore(habit)} containerStyle={styles.grow} />
        <Button kind="quiet" isDanger label="Usuń" onPress={() => askDelete(habit, true)} containerStyle={styles.grow} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  header: { paddingTop: 6, paddingHorizontal: 4, paddingBottom: 14 },
  lead: { fontSize: 15, lineHeight: 20, paddingTop: 2 },
  search: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, marginBottom: 14 },
  input: { flex: 1, minWidth: 0, minHeight: 46, padding: 0, fontFamily: fonts.regular, fontSize: 17, color: colors.text, outlineWidth: 0 },
  none: { paddingHorizontal: 4, paddingBottom: 12 },
  empty: { padding: 20 },
  list: { gap: 12 },
  card: { padding: 16 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  weeks: { flexDirection: "row", gap: 4, paddingTop: 14, paddingBottom: 6 },
  week: { flex: 1, height: 22, borderRadius: 6 },
  buttons: { flexDirection: "row", gap: 10, paddingTop: 14 },
});
