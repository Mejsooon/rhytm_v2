// Moving a block and leaving it undone: the same panels in the sheet of a block and in "Podsumowanie dnia"
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import { MISS_REASONS, type MissReason } from "@/features/today/miss-reasons";
import { type Busy, dayChoices } from "@/features/today/slots-model";
import type { TodayBlock } from "@/features/today/status-model";
import { hoursText } from "@/features/travel/model";

import { Button } from "~/components/button";
import { Card, CardList, Row } from "~/components/card";
import { Chip, RadioMark, Segments, TimeWheel } from "~/components/choices";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import type { BlockDay } from "./day";
import { isPartly, proposalsFor, type Scope, type Slot } from "./summary";
import { capital, type Clock, clockText, dayText, spanText, weekdayName } from "./words";

export const Label = ({ children }: { children: string }) => (
  <Txt variant="secondary" color={colors.secondary} style={styles.label}>
    {children}
  </Txt>
);

// Also a workout, which has no tasks
export type Movable = Pick<TodayBlock, "day" | "startMin" | "durationMin" | "tasksDone" | "tasksTotal">;
type MoveProps = { block: Movable; busy: Busy[]; day: BlockDay; clock: Clock; onMove: (to: Slot, scope: Scope) => void };

export function MovePanel({ block, busy, day, clock, onMove }: MoveProps) {
  const { today, nowMin } = day;
  const { durationMin } = block;
  const hasBoth = isPartly(block);
  const [scope, setScope] = useState<Scope>(hasBoth ? "rest" : "all");
  // Counted once: a minute later they would change under the finger
  const [proposals] = useState(() => proposalsFor(block, busy, day, clock));
  const [chosen, setChosen] = useState(proposals.length ? 0 : -1);
  const [own, setOwn] = useState({ date: dayChoices(today)[1].date, startMin: Math.floor(block.startMin / 5) * 5 });
  const isOwn = chosen < 0;
  const slot = isOwn ? own : proposals[chosen];
  const end = slot.startMin + durationMin;
  const error = slot.date === today && slot.startMin < nowMin ? "Ta godzina już minęła." : end > 1440 ? "Blok skończy się po północy. Wybierz wcześniejszą godzinę." : null;
  return (
    <>
      {hasBoth && (
        <View>
          <Label>Co przenieść?</Label>
          <Segments
            label="Co przenieść?"
            options={[
              { value: "rest", label: `Niezrobione zadania (${block.tasksTotal - block.tasksDone})` },
              { value: "all", label: "Cały blok" },
            ]}
            value={scope}
            onChange={setScope}
          />
        </View>
      )}
      {isOwn ? (
        <OwnTerm
          value={own}
          onChange={setOwn}
          today={today}
          onBack={proposals.length ? () => setChosen(0) : undefined}
          note={error ?? `do ${clockText(end, clock)}, ${hoursText(durationMin)}, tyle co blok`}
          isWrong={error !== null}
        />
      ) : (
        <View accessibilityRole="radiogroup" accessibilityLabel="Termin">
          <CardList>
            {proposals.map(({ date, startMin, why }, i) => (
              <Row
                key={`${date} ${startMin}`}
                title={`${proposalDay(date, today)}, ${spanText(startMin, durationMin, clock)}`}
                detail={why}
                accessibilityRole="radio"
                accessibilityState={{ checked: chosen === i }}
                onPress={() => setChosen(i)}
                trailing={<RadioMark isOn={chosen === i} />}
              />
            ))}
            <Row key="own" title="Wybierz inny termin" detail="dzień i godzina" accessibilityRole="radio" accessibilityState={{ checked: false }} onPress={() => setChosen(-1)} trailing={<RadioMark isOn={false} />} />
          </CardList>
        </View>
      )}
      <Button label={`Przenieś na ${dayText(slot.date, today)}, ${clockText(slot.startMin, clock)}`} disabled={error !== null} onPress={() => onMove({ date: slot.date, startMin: slot.startMin }, scope)} />
    </>
  );
}

export function ReasonPanel({ label, onSave }: { label: string; onSave: (reason: MissReason | null) => void }) {
  const [reason, setReason] = useState<MissReason | null>(null);
  return (
    <>
      <View>
        <Label>Co stanęło na drodze? Możesz pominąć.</Label>
        <View style={styles.chips}>
          {(Object.keys(MISS_REASONS) as MissReason[]).map((key) => (
            <Chip key={key} label={MISS_REASONS[key]} isOn={reason === key} onPress={() => setReason(reason === key ? null : key)} />
          ))}
        </View>
      </View>
      <Button label={label} onPress={() => onSave(reason)} />
    </>
  );
}

// All proposals are within a week, so the name of the day is enough
export const proposalDay = (date: IsoDate, today: IsoDate) => (dayText(date, today).includes(" ") ? weekdayName(date) : capital(dayText(date, today)));

function OwnTerm({ value, onChange, today, onBack, note, isWrong }: { value: Slot; onChange: (value: Slot) => void; today: IsoDate; onBack?: () => void; note: string; isWrong: boolean }) {
  return (
    <Card style={styles.own}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayChips} accessibilityRole="radiogroup" accessibilityLabel="Dzień">
        {dayChoices(today).map(({ date }) => (
          <Chip key={date} role="radio" label={dayText(date, today)} isOn={date === value.date} onPress={() => onChange({ ...value, date })} />
        ))}
      </ScrollView>
      <TimeWheel value={value.startMin} onChange={(startMin) => onChange({ ...value, startMin })} />
      <Txt variant="secondary" color={isWrong ? colors.danger : colors.secondary} accessibilityLiveRegion="polite" style={styles.ownNote}>
        {note}
      </Txt>
      {onBack ? (
        <Press onPress={onBack} style={styles.textButton}>
          <Txt color={colors.link} style={styles.textButtonLabel}>
            Wróć do propozycji
          </Txt>
        </Press>
      ) : (
        <View style={styles.ownEnd} />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  label: { paddingTop: 2, paddingHorizontal: 4, paddingBottom: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  own: { paddingTop: 14, overflow: "hidden" },
  dayChips: { gap: 8, paddingHorizontal: 16 },
  ownNote: { paddingTop: 8, paddingHorizontal: 18, textAlign: "center" },
  ownEnd: { height: 16 },
  textButton: { height: 44, alignItems: "center", justifyContent: "center" },
  textButtonLabel: { fontFamily: fonts.medium, fontSize: 15 },
});
