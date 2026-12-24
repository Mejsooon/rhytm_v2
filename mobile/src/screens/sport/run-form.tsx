import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { addDays } from "@/features/calendar/view-range";
import { type Feeling, FEELINGS, formatDuration, formatPace, type SportItem } from "@/features/sport/model";

import { Button } from "~/components/button";
import { Chip } from "~/components/choices";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { decimal } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { KM_ERROR, planDraft, readRun, RUN_KINDS, runDraft, TIME_ERROR } from "./form-model";
import { ChipLine, Chips, Rating, WhenDone } from "./form-parts";
import { BigField, Label, Note } from "./look";
import { kmText } from "./model";
import { useSport } from "./provider";

// A new run, a saved one, or the result of a plan
export function runParts(id: number, item: SportItem | null): SheetParts {
  if (!item?.planned) return { title: item ? "Edytuj bieg" : "Zapisz bieg", body: <RunForm key={id} item={item} /> };
  const time = item.endLocal === null ? "" : ` w ${formatDuration(item.durationMin * 60)}`;
  return { title: "Jak poszło?", subtitle: `${item.title}${item.distanceKm === null ? "" : `, plan: ${kmText(item.distanceKm)}${time}`}`, body: <RunForm key={id} item={item} /> };
}

function RunForm({ item }: { item: SportItem | null }) {
  const { sport, actions, close, openPlan } = useSport();
  const [draft, setDraft] = useState(() => runDraft(sport, item));
  const change = (next: Partial<typeof draft>) => setDraft((now) => ({ ...now, ...next }));
  const read = readRun(draft, sport);
  const isResult = item?.planned === true;
  const last = item ? undefined : sport.visible.findLast(({ kind, planned, distanceKm, durationS }) => kind === "run" && !planned && distanceKm && durationS);
  const planSeconds = isResult && item.endLocal !== null ? item.durationMin * 60 : null;
  const fill = (part: number) => change({ km: decimal(Math.round((item?.distanceKm ?? 0) * part * 10) / 10), time: formatDuration(Math.round((planSeconds ?? 0) * part)) });
  const planIt = () => {
    const { today } = sport.clock;
    const base = planDraft(sport, item ? { item } : {});
    // A run typed in for an earlier day is planned for the next one
    openPlan({ ...base, step: 2, kind: "run", runKind: draft.kind, km: draft.km, day: draft.day >= today ? (item ? base.day : draft.day) : addDays(today, item ? 0 : 1) });
  };
  return (
    <>
      {last && (
        <View style={styles.start}>
          <Chip isGreen label={`Powtórz ostatni: ${kmText(last.distanceKm!)}, ${formatDuration(last.durationS!)}`} onPress={() => change({ km: decimal(last.distanceKm!), time: formatDuration(last.durationS!), kind: last.runKind ?? "easy" })} />
        </View>
      )}
      {planSeconds !== null && item?.distanceKm && (
        <Chips label="Szybki wynik">
          <Chip isWhite label="Zgodnie z planem" onPress={() => fill(1)} />
          <Chip isWhite label="Krótsza trasa" onPress={() => fill(0.8)} />
        </Chips>
      )}
      {!isResult && (
        <ChipLine label="Rodzaj biegu">
          {RUN_KINDS.map(([kind, label]) => (
            <Chip key={kind} role="radio" isWhite label={label} isOn={kind === draft.kind} onPress={() => change({ kind })} />
          ))}
        </ChipLine>
      )}
      <View style={styles.numbers}>
        <View style={styles.fields}>
          <BigField label="Dystans, km" placeholder="8" keyboardType="decimal-pad" value={draft.km} isWrong={read.isKmBad} onChange={(km) => change({ km })} />
          <BigField label="Czas" placeholder="45:00" keyboardType="numbers-and-punctuation" value={draft.time} isWrong={read.isTimeBad} onChange={(time) => change({ time })} />
        </View>
        {(read.isKmBad || read.isTimeBad) && <Note isError>{read.isKmBad ? KM_ERROR : TIME_ERROR}</Note>}
        {read.pace !== null && (
          <Txt variant="secondary" color={colors.secondary} style={styles.pace}>
            Tempo <Txt style={styles.paceValue}>{formatPace(read.pace)} /km</Txt>, <Txt variant="secondary" color={read.faster > 0 ? colors.greenDark : colors.secondary} style={read.faster > 0 && styles.strong}>{read.paceNote}</Txt>
          </Txt>
        )}
      </View>
      <WhenDone draft={draft} minutes={read.minutes} onChange={change} />
      {isResult && (
        <View>
          <Label>Samopoczucie</Label>
          <Chips label="Samopoczucie">
            {(Object.entries(FEELINGS) as [Feeling, string][]).map(([feeling, label]) => (
              <Chip key={feeling} role="radio" isWhite label={label} isOn={feeling === draft.feeling} onPress={() => change({ feeling: feeling === draft.feeling ? null : feeling })} />
            ))}
          </Chips>
        </View>
      )}
      <Rating draft={draft} onChange={change} />
      {read.weekNote && <Note>{read.weekNote}</Note>}
      {read.kcal !== null && <Note>{`≈ ${read.kcal} kcal ponad spoczynek`}</Note>}
      <View style={styles.buttons}>
        <Button label={isResult ? "Zapisz wynik" : item ? "Zapisz zmiany" : "Zapisz bieg"} disabled={!read.canSave} onPress={() => void actions.saveRun(draft, read, close)} />
        {read.canPlan && (!item || isResult) && <Button kind="quiet" label="Bez czasu: zaplanuj ten bieg" onPress={planIt} />}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  start: { alignItems: "flex-start" },
  numbers: { gap: 8 },
  fields: { flexDirection: "row", gap: 10 },
  pace: { paddingHorizontal: 4 },
  paceValue: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 19, fontVariant: ["tabular-nums"] },
  strong: { fontFamily: fonts.semibold },
  buttons: { gap: 10 },
});
