import Minus from "lucide-react-native/icons/minus";
import Plus from "lucide-react-native/icons/plus";
import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import { DAY_TO, type DraftBlock, hhmm, lengthLabel, MAX_BLOCKS, parseOwnBlock, QUARTER } from "@/features/onboarding/model";

import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { Chip } from "~/components/choices";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

export const ENOUGH = `Na start wystarczy ${MAX_BLOCKS} bloków.`;

const Problem = ({ children }: { children: string }) => (
  <Txt variant="secondary" color={colors.danger} accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.problem}>
    {children}
  </Txt>
);

type OwnProps = { blocks: DraftBlock[]; min: number; onAdd: (block: Omit<DraftBlock, "id">) => void };

export function OwnBlock({ blocks, min, onAdd }: OwnProps) {
  const [text, setText] = useState("");
  const parsed = parseOwnBlock(text, blocks, min);
  const isFull = blocks.length >= MAX_BLOCKS;
  const problem = isFull ? ENOUGH : text.trim() && !parsed.ok ? parsed.message : null;
  const isReady = parsed.ok && !isFull;
  const add = () => {
    if (isReady) onAdd({ title: parsed.title, category: "Dom", start: parsed.start, end: parsed.end });
  };
  return (
    <>
      <Card style={styles.field}>
        <TextInput
          accessibilityLabel="Godzina i nazwa"
          value={text}
          onChangeText={setText}
          onSubmitEditing={add}
          submitBehavior="submit"
          placeholder="18:00 Kolacja"
          placeholderTextColor="#75757c"
          maxLength={130}
          autoComplete="off"
          autoCorrect={false}
          returnKeyType="done"
          style={styles.input}
        />
      </Card>
      {problem && <Problem>{problem}</Problem>}
      <View style={styles.chips}>
        {["18:00 Kolacja", "14:00 Zakupy", "21:00 Serial"].map((example) => (
          <Chip isSmall key={example} label={example} onPress={() => setText(example)} />
        ))}
      </View>
      <Button isLarge label={isReady ? `Dodaj o ${hhmm(parsed.start)}` : "Dodaj"} disabled={!isReady} onPress={add} />
    </>
  );
}

export function FromCalendar() {
  return (
    <>
      <Txt color={colors.closeIcon} style={styles.lead}>
        Wczytasz wydarzenia na oś, a w swoim kalendarzu nic nie zmienisz. Na razie dodaj je jako własne bloki.
      </Txt>
      <CardList>
        {["Google", "Outlook"].map((name) => (
          <View key={name} style={styles.row}>
            <Txt style={styles.provider}>{name}</Txt>
            <Txt variant="secondary" color={colors.secondary}>
              wkrótce
            </Txt>
          </View>
        ))}
      </CardList>
    </>
  );
}

const LENGTHS = [30, 60, 90, 120, 240];
type EditProps = { block: DraftBlock; blocks: DraftBlock[]; min: number; onSave: (block: DraftBlock) => void; onRemove: () => void };

export function EditBlock({ block, blocks, min, onSave, onRemove }: EditProps) {
  const [{ start, end }, setTimes] = useState({ start: block.start, end: block.end });
  const duration = end - start;
  const setStart = (next: number) => setTimes({ start: next, end: next + duration });
  const other = blocks.find((b) => b.id !== block.id && start < b.end && end > b.start);
  // A block that has already begun may stay where it is
  const isPast = start < min && start !== block.start;
  const problem = other ? `Zachodzi na: ${other.title}, ${hhmm(other.start)}–${hhmm(other.end)}.` : isPast ? "Ta godzina już minęła." : null;
  return (
    <>
      <Card style={styles.start}>
        <Txt style={styles.grow}>Początek</Txt>
        <Step Icon={Minus} label="Wcześniej o 15 minut" onPress={() => setStart(Math.max(Math.min(min, block.start), start - QUARTER))} />
        <Txt accessibilityLiveRegion="polite" style={styles.time}>
          {hhmm(start)}
        </Txt>
        <Step Icon={Plus} label="Później o 15 minut" onPress={() => setStart(Math.min(DAY_TO - duration, start + QUARTER))} />
      </Card>
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Długość">
        {LENGTHS.map((length) => (
          <Chip
            key={length}
            role="radio"
            label={lengthLabel(length)}
            isOn={length === duration}
            onPress={() => {
              const next = Math.min(DAY_TO - length, start);
              setTimes({ start: next, end: next + length });
            }}
          />
        ))}
      </View>
      {problem && <Problem>{problem}</Problem>}
      <Button isLarge label={`Zapisz ${hhmm(start)}–${hhmm(end)}`} disabled={problem !== null} onPress={() => onSave({ ...block, start, end })} />
      <Press onPress={onRemove} style={styles.remove}>
        <Txt color={colors.danger} style={styles.removeText}>
          Usuń z planu
        </Txt>
      </Press>
    </>
  );
}

const Step = ({ Icon, label, onPress }: { Icon: typeof Plus; label: string; onPress: () => void }) => (
  <Press accessibilityLabel={label} onPress={onPress} style={styles.step}>
    <Icon size={20} color={colors.text} />
  </Press>
);

const styles = StyleSheet.create({
  problem: { paddingHorizontal: 4 },
  lead: { paddingHorizontal: 4 },
  field: { paddingHorizontal: 18 },
  input: { height: 54, padding: 0, fontFamily: fonts.regular, fontSize: 17, color: colors.text, outlineWidth: 0 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  row: { flexDirection: "row", alignItems: "center", minHeight: 52, paddingHorizontal: 16 },
  provider: { flex: 1, fontFamily: fonts.medium },
  start: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingHorizontal: 16 },
  grow: { flex: 1 },
  step: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.quiet },
  time: { width: 64, textAlign: "center", fontFamily: fonts.monoStrong, fontSize: 20, lineHeight: 26, letterSpacing: -0.4 },
  removeText: { fontFamily: fonts.medium },
  remove: { height: 44, alignItems: "center", justifyContent: "center" },
});
