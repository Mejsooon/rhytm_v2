import { useState } from "react";
import { StyleSheet, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import { type Habit, linkOn, totalChecks } from "@/features/habits/model";

import { Button } from "~/components/button";
import { CardList } from "~/components/card";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";

import { checksText, type LoadedHabits } from "./model";

type Props = { habit: Habit; isForever: boolean; data: LoadedHabits; today: IsoDate; onArchive: () => void; onDelete: () => void };

export const deleteParts = (id: number, props: Props): SheetParts => ({ title: `Usunąć „${props.habit.name}”${props.isForever ? " na zawsze?" : "?"}`, body: <DeleteBody {...props} key={id} /> });

function DeleteBody({ habit, isForever, data, today, onArchive, onDelete }: Props) {
  const [hasAgreed, setAgreed] = useState(false);
  const checks = checksText(totalChecks(habit.id, data.checks));
  const notes = data.notes.filter(({ habitId }) => habitId === habit.id).length;
  const block = data.series.find(({ id }) => id === linkOn(habit, today)?.blockId);
  const text = isForever
    ? `Zniknie historia: ${checks} i wszystkie notatki. Tego nie da się cofnąć.`
    : `Trafi do Kosza razem z historią: ${checks}${notes ? ` i notatki (${notes})` : ""}. Przywrócisz go przez 30 dni.${block ? ` Zadanie zniknie z bloku ${block.title}.` : ""} Jeśli chcesz tylko przestać go śledzić, wybierz Archiwizuj.`;
  return (
    <>
      <Txt style={styles.text}>{text}</Txt>
      <View style={styles.buttons}>
        {isForever ? (
          <CardList>
            <Toggle inCard label="Rozumiem, historia zniknie" isOn={hasAgreed} onChange={setAgreed} />
          </CardList>
        ) : (
          <Button label="Archiwizuj" onPress={onArchive} />
        )}
        <Button kind="quiet" isDanger label={isForever ? "Usuń na zawsze" : "Usuń nawyk"} disabled={isForever && !hasAgreed} onPress={onDelete} />
      </View>
    </>
  );
}

export const limitParts = (onPlans: () => void, onClose: () => void): SheetParts => ({
  title: "Masz już 10 aktywnych nawyków",
  subtitle: "Tyle mieści plan Free. Zarchiwizuj jeden z nich, a zwolni się miejsce, albo przejdź na Pro.",
  body: (
    <View style={styles.buttons}>
      <Button label="Zobacz plany" onPress={onPlans} />
      <Button kind="quiet" label="Zostaw jak jest" onPress={onClose} />
    </View>
  ),
});

const styles = StyleSheet.create({ text: { paddingHorizontal: 4 }, buttons: { gap: 10 } });
