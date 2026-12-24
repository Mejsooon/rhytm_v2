import Plus from "lucide-react-native/icons/plus";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";

import { exerciseCatalog } from "@/features/sport/library";
import { plPlural } from "@/features/sport/model";

import { CardList, Row } from "~/components/card";
import { Chip } from "~/components/choices";
import { Place } from "~/components/place";
import { BackPill, RoundButtons } from "~/components/round-buttons";
import { SearchField } from "~/components/search-field";
import { Txt } from "~/components/text";
import { joined } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { bestSets, EXERCISE_FILTERS, type ExerciseFilter, exerciseMeta, exerciseRoute, findExercises, groupFor } from "./exercise-model";
import { AddRow } from "./exercise-sheets";
import { ChipLine } from "./form-parts";
import { Go } from "./look";
import { useSport } from "./provider";

const FILTERS = EXERCISE_FILTERS.toSpliced(2, 0, ["hidden", "Ukryte"]);

export function ExercisesScreen() {
  const { data, openExercise } = useSport();
  const router = useRouter();
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<ExerciseFilter>("all");
  const all = useMemo(() => exerciseCatalog(data.exercises), [data.exercises]);
  const best = useMemo(() => bestSets(data), [data]);
  const { found, canAdd, none } = findExercises(all, text, filter);
  const add = (name: string) => openExercise({ into: null, name, group: groupFor(filter) });
  return (
    <Place
      title="Ćwiczenia"
      lead={`${plPlural(all.length, "ćwiczenie", "ćwiczenia", "ćwiczeń")}, gotowe i własne`}
      left={<BackPill label="Sport" accessibilityLabel="Wróć: Sport" onPress={() => router.dismissTo("/moduly/sport")} />}
      right={<RoundButtons actions={[{ Icon: Plus, label: "Nowe ćwiczenie", onPress: () => add("") }]} />}
    >
      <SearchField label="Szukaj ćwiczenia" placeholder="Nazwa, partia albo sprzęt" value={text} onChange={setText} />
      <View style={styles.filters}>
        <ChipLine label="Partia">
          {FILTERS.map(([value, label]) => (
            <Chip key={value} role="radio" isWhite label={label} isOn={value === filter} onPress={() => setFilter(value)} />
          ))}
        </ChipLine>
      </View>
      {found.length > 0 && (
        <CardList>
          {found.map((one) => {
            const value = one.id && best.get(one.id);
            return (
              <Row
                key={one.name}
                title={one.name}
                detail={exerciseMeta(one)}
                accessibilityLabel={joined(one.name, exerciseMeta(one), value)}
                trailing={
                  <>
                    {value && (
                      <Txt variant="secondary" color={colors.secondary} style={styles.value}>
                        {value}
                      </Txt>
                    )}
                    <Go />
                  </>
                }
                onPress={() => router.push(exerciseRoute(one, "Ćwiczenia"))}
              />
            );
          })}
        </CardList>
      )}
      {canAdd && (
        <View style={found.length > 0 && styles.add}>
          <AddRow text={text} onPress={() => add(text.trim())} />
        </View>
      )}
      {found.length === 0 && !canAdd && (
        <Txt color={colors.secondary} style={styles.none}>
          {none}
        </Txt>
      )}
    </Place>
  );
}

const styles = StyleSheet.create({
  filters: { paddingTop: 10, paddingBottom: 12 },
  value: { fontFamily: fonts.medium, fontVariant: ["tabular-nums"] },
  add: { marginTop: 10 },
  none: { paddingHorizontal: 4 },
});
