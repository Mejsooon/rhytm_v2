import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import { matchesWord } from "@/components/controls/match-word";

import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { TimeWheel } from "~/components/choices";
import { Expandable, Option } from "~/components/form-rows";
import { Sheet, type SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { clockOf, minutesOf, timeOf } from "./model";

// One sheet for everything a screen asks about. The content stays while the sheet slides away.
export function useSheet() {
  const [parts, setParts] = useState<(SheetParts & { id: number }) | null>(null);
  const [isOpen, setOpen] = useState(false);
  return {
    show: (next: SheetParts) => {
      setParts((old) => ({ ...next, id: (old?.id ?? 0) + 1 }));
      setOpen(true);
    },
    close: () => setOpen(false),
    sheet: (
      <Sheet open={isOpen} onClose={() => setOpen(false)} title={parts?.title} subtitle={parts?.subtitle}>
        {parts && (
          <View key={parts.id} style={styles.body}>
            {parts.body}
          </View>
        )}
      </Sheet>
    ),
  };
}

export function Pick<Value extends string | number>({ options, value, onPick }: { options: { value: Value; label: string; detail?: string }[]; value: Value; onPick: (value: Value) => void }) {
  return (
    <Card accessibilityRole="radiogroup">
      {options.map((option, i) => (
        <Option key={option.value} label={option.label} detail={option.detail} isOn={option.value === value} isFirst={i === 0} onPress={() => onPick(option.value)} />
      ))}
    </Card>
  );
}

export function OneTime({ value, onSave }: { value: string; onSave: (value: string) => void }) {
  const [time, setTime] = useState(minutesOf(value));
  return (
    <>
      <CardList>
        <TimeWheel value={time} onChange={setTime} />
      </CardList>
      <Button label="Zapisz" onPress={() => onSave(timeOf(time))} />
    </>
  );
}

export function TwoTimes({ from, to, clock, onSave }: { from: string; to: string; clock: "12" | "24"; onSave: (from: string, to: string) => void }) {
  const [times, setTimes] = useState({ from: minutesOf(from), to: minutesOf(to) });
  const [open, setOpen] = useState<"from" | "to" | null>("from");
  const isSame = times.from === times.to;
  return (
    <>
      <Card>
        {(["from", "to"] as const).map((key) => (
          <Expandable key={key} label={key === "from" ? "Od" : "Do"} value={clockOf(timeOf(times[key]), clock)} isOpen={open === key} onToggle={() => setOpen(open === key ? null : key)}>
            <TimeWheel value={times[key]} onChange={(value) => setTimes({ ...times, [key]: value })} />
          </Expandable>
        ))}
      </Card>
      <Button label={isSame ? "Wybierz dwie różne godziny" : "Zapisz"} disabled={isSame} onPress={() => onSave(timeOf(times.from), timeOf(times.to))} />
    </>
  );
}

// `word` has to be typed before something that cannot be undone
export function Confirm({ label, word, onConfirm, children }: { label: string; word?: string; onConfirm: () => void; children?: React.ReactNode }) {
  const [typed, setTyped] = useState("");
  const isReady = word === undefined || matchesWord(typed, word);
  return (
    <>
      {children}
      {word && (
        <Card style={styles.word}>
          <Txt variant="secondary" color={colors.secondary}>{`Wpisz ${word}, żeby potwierdzić`}</Txt>
          <TextInput accessibilityLabel={`Wpisz ${word}, żeby potwierdzić`} value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} autoComplete="off" maxLength={20} style={styles.input} />
        </Card>
      )}
      <Button isDanger label={isReady ? label : `Wpisz ${word}`} disabled={!isReady} onPress={onConfirm} />
    </>
  );
}

const styles = StyleSheet.create({
  body: { gap: 14 },
  word: { paddingTop: 11, paddingHorizontal: 18, paddingBottom: 3 },
  input: { height: 44, padding: 0, fontFamily: fonts.semibold, fontSize: 17, color: colors.text, outlineWidth: 0 },
});
