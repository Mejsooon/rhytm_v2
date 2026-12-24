import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { ACTIVITY_COLORS } from "@/features/sport/activities";
import type { SportItem } from "@/features/sport/model";

import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { Chip, TimeWheel } from "~/components/choices";
import { Field } from "~/components/field";
import { ValueRow } from "~/components/form-rows";
import { Press } from "~/components/press";
import { Toggle } from "~/components/toggle";
import { MonthPicker } from "~/screens/calendar/month-picker";
import { capital, clockText } from "~/screens/today/words";
import { colors } from "~/theme";

import { type SportChoice, sportsFor } from "./form-model";
import { EffortSlider, Label, Note } from "./look";
import { dayWord, lengthText } from "./model";
import { useSport } from "./provider";
import { clashText, useBusy } from "./use-busy";

export const Chips = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.chips}>
    {children}
  </View>
);
// One line that goes to the edges of the sheet
export const ChipLine = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityLabel={label} style={styles.line} contentContainerStyle={styles.lineBody}>
    {children}
  </ScrollView>
);

function DayBody({ value, from, to, onPick }: { value: IsoDate; from?: IsoDate; to?: IsoDate; onPick: (day: IsoDate) => void }) {
  const { data, sport } = useSport();
  return (
    <Card style={styles.month}>
      <MonthPicker value={value} today={sport.clock.today} weekStart={data.profile.weekStart} from={from} to={to} onChange={onPick} />
    </Card>
  );
}
function WheelBody({ value, byMinute, least = 0, onPick }: { value: number; byMinute?: boolean; least?: number; onPick: (value: number) => void }) {
  const [time, setTime] = useState(value);
  return (
    <>
      <Card style={styles.wheel}>
        <TimeWheel value={time} byMinute={byMinute} onChange={setTime} />
      </Card>
      <Button label="Gotowe" disabled={time < least} onPress={() => onPick(time)} />
    </>
  );
}

// A day, an hour or a length takes the place of the form for a moment
export function usePickers() {
  const { pick, closePick } = useSport();
  const done = <Value,>(onPick: (value: Value) => void) => (value: Value) => {
    onPick(value);
    closePick();
  };
  return {
    pickDay: (value: IsoDate, onPick: (day: IsoDate) => void, limits: { from?: IsoDate; to?: IsoDate }) => pick({ title: "Wybierz dzień", body: <DayBody value={value} {...limits} onPick={done(onPick)} /> }),
    pickTime: (value: number, onPick: (min: number) => void) => pick({ title: "Godzina startu", body: <WheelBody value={value} onPick={done(onPick)} /> }),
    pickLength: (value: number, onPick: (min: number) => void) => pick({ title: "Czas trwania", body: <WheelBody value={value} byMinute least={1} onPick={done(onPick)} /> }),
  };
}

// `onLength`: the length is chosen here too
type WhenProps = { onLength?: (minutes: number) => void; draft: { item: Pick<SportItem, "key"> | null; day: IsoDate; startMin: number }; minutes: number; onChange: (next: { day?: IsoDate; startMin?: number }) => void };

// The day and the start of something already done
export function WhenDone({ draft: { item, day, startMin }, minutes, onLength, onChange }: WhenProps) {
  const { sport, data } = useSport();
  const { pickDay, pickTime, pickLength } = usePickers();
  const { today } = sport.clock;
  const { busy } = useBusy(item?.key ?? null, day);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, -i));
  const isOther = !days.includes(day);
  const clash = clashText(busy, day, startMin, minutes, data.profile.clock);
  return (
    <>
      <View>
        <Label>Dzień</Label>
        <ChipLine label="Dzień">
          {days.map((date) => (
            <Chip key={date} role="radio" isWhite label={capital(dayWord(date, today))} isOn={date === day} onPress={() => onChange({ day: date })} />
          ))}
          <Chip role="radio" isWhite label={isOther ? capital(dayWord(day, today)) : "Inny dzień"} isOn={isOther} onPress={() => pickDay(day, (date) => onChange({ day: date }), { to: today })} />
        </ChipLine>
      </View>
      <CardList>
        <ValueRow label="Start" value={clockText(startMin, data.profile.clock)} isOpen={false} onPress={() => pickTime(startMin, (min) => onChange({ startMin: min }))} />
        {onLength && <ValueRow label="Czas trwania" value={lengthText(minutes * 60)} isOpen={false} onPress={() => pickLength(minutes, onLength)} />}
      </CardList>
      {clash && <Note isWarning>{clash}</Note>}
    </>
  );
}

export const Rating = ({ draft, onChange }: { draft: { effort: number | null; note: string }; onChange: (next: { effort?: number; note?: string }) => void }) => (
  <>
    <EffortSlider value={draft.effort} onChange={(effort) => onChange({ effort })} />
    <Field label="Notatka" placeholder="Notatka" value={draft.note} onChange={(note) => onChange({ note })} maxLength={1000} />
  </>
);

export function SportPicker({ choice, item, hasAll, onChange }: { choice: SportChoice; item: SportItem | null; hasAll?: boolean; onChange: (next: Partial<SportChoice>) => void }) {
  const { data } = useSport();
  const { first, all } = sportsFor(data, item);
  const [isMore, setMore] = useState(false);
  const isLong = hasAll || isMore || (choice.name !== "" && !first.some(({ name }) => name === choice.name));
  return (
    <>
      <Chips label="Sport">
        {(isLong ? all : first).map(({ name }) => (
          <Chip key={name} role="radio" isWhite label={name} isOn={name === choice.name} onPress={() => onChange({ name })} />
        ))}
        <Chip role="radio" isWhite label="Własny" isOn={choice.name === ""} onPress={() => onChange({ name: "" })} />
        {!isLong && <Chip isWhite isGreen label="Więcej" onPress={() => setMore(true)} />}
      </Chips>
      {choice.name === "" && (
        <>
          <Field label="Nazwa sportu" placeholder="Nazwa, np. Kajaki" value={choice.ownName} onChange={(ownName) => onChange({ ownName })} maxLength={40} />
          <View>
            <Label>Kolor</Label>
            <Card style={styles.colors}>
              {ACTIVITY_COLORS.map((color, i) => (
                <Press key={color} accessibilityRole="radio" accessibilityLabel={`Kolor ${i + 1}`} accessibilityState={{ checked: color === choice.ownColor }} onPress={() => onChange({ ownColor: color })} containerStyle={styles.grow} style={styles.color}>
                  <View style={[styles.circle, { backgroundColor: color }, color === choice.ownColor && styles.chosen]} />
                </Press>
              ))}
            </Card>
          </View>
          <Card>
            <Toggle inCard label="Z dystansem" isOn={choice.ownHasDistance} onChange={(ownHasDistance) => onChange({ ownHasDistance })} />
          </Card>
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  line: { marginHorizontal: -16, flexGrow: 0 },
  lineBody: { paddingHorizontal: 16, gap: 8 },
  month: { paddingTop: 6 },
  wheel: { paddingBottom: 8 },
  colors: { flexDirection: "row", paddingVertical: 8, paddingHorizontal: 6 },
  color: { height: 44, alignItems: "center", justifyContent: "center" },
  circle: { width: 32, height: 32, borderRadius: 16 },
  chosen: { boxShadow: `0 0 0 2.5px ${colors.sheet}, 0 0 0 5px ${colors.text}` },
});
