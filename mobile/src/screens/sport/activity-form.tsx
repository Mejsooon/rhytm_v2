import { useState } from "react";
import { StyleSheet, View } from "react-native";

import type { SportItem } from "@/features/sport/model";

import { Button } from "~/components/button";
import { Chip, ChipLine } from "~/components/choices";
import type { SheetParts } from "~/components/sheet";
import { decimal } from "~/screens/today/words";

import { activityDraft, DURATIONS, readActivity, sportsFor } from "./form-model";
import { Rating, SportPicker, usePickers, WhenDone } from "./form-parts";
import { BigField, Label, Note } from "./look";
import { lengthText, secondsOf } from "./model";
import { useSport } from "./provider";

export function activityParts(id: number, item: SportItem | null): SheetParts {
  return { title: item?.planned ? "Jak poszło?" : item ? "Edytuj trening" : "Inny sport", subtitle: item?.planned ? `${item.title}, plan: ${lengthText(item.durationMin * 60)}` : undefined, body: <ActivityForm key={id} item={item} /> };
}

function ActivityForm({ item }: { item: SportItem | null }) {
  const { data, sport, actions, close } = useSport();
  const { pickLength } = usePickers();
  const [draft, setDraft] = useState(() => activityDraft(sport, item));
  const change = (next: Partial<typeof draft>) => setDraft((now) => ({ ...now, ...next }));
  const { all } = sportsFor(data, item);
  const read = readActivity(draft, all, data.profile.weightKg);
  const last = item ? undefined : sport.visible.findLast(({ kind, planned }) => kind === "other" && !planned);
  const lastMinutes = last && Math.max(1, Math.round(secondsOf(last) / 60));
  const isOther = !DURATIONS.includes(draft.minutes);
  return (
    <>
      {last && lastMinutes && (
        <View style={styles.start}>
          <Chip isGreen label={`Powtórz ostatni: ${last.title}, ${lengthText(lastMinutes * 60)}`} onPress={() => change({ name: all.find(({ name }) => name.toLowerCase() === last.title.toLowerCase())?.name ?? last.title, minutes: lastMinutes, km: last.distanceKm === null ? "" : decimal(last.distanceKm) })} />
        </View>
      )}
      <SportPicker choice={draft} item={item} onChange={(next) => change({ ...next, ...(next.name !== undefined && { km: "" }) })} />
      <WhenDone draft={draft} minutes={draft.minutes} onChange={change} />
      <View>
        <Label>Czas trwania</Label>
        <ChipLine label="Czas trwania">
          {DURATIONS.map((minutes) => (
            <Chip key={minutes} role="radio" isWhite label={lengthText(minutes * 60)} isOn={minutes === draft.minutes} onPress={() => change({ minutes })} />
          ))}
          <Chip role="radio" isWhite label={isOther ? lengthText(draft.minutes * 60) : "Inny czas"} isOn={isOther} onPress={() => pickLength(draft.minutes, (minutes) => change({ minutes }))} />
        </ChipLine>
      </View>
      {read.sport?.hasDistance && (
        <View style={styles.numbers}>
          <View style={styles.fields}>
            <BigField label="Dystans, km" placeholder="8" keyboardType="decimal-pad" value={draft.km} isWrong={read.isKmBad} onChange={(km) => change({ km })} />
          </View>
          {read.isKmBad && <Note isError>Wpisz dystans w kilometrach, np. 20, albo zostaw puste.</Note>}
        </View>
      )}
      <Rating draft={draft} onChange={change} />
      {read.kcal !== null && <Note>{`≈ ${read.kcal} kcal ponad spoczynek`}</Note>}
      <Button label={item?.planned ? "Zapisz wynik" : item ? "Zapisz zmiany" : "Zapisz trening"} disabled={!read.canSave} onPress={() => read.sport && void actions.saveActivity(draft, read, read.sport, close)} />
    </>
  );
}

const styles = StyleSheet.create({ start: { alignItems: "flex-start" }, numbers: { gap: 8 }, fields: { flexDirection: "row" } });
