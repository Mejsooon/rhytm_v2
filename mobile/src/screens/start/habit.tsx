import Plus from "lucide-react-native/icons/plus";
import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";

import { FREQUENCIES, habitIdeas, whenOptions } from "@/features/onboarding/model";

import { CardList } from "~/components/card";
import { Chip, RadioMark } from "~/components/choices";
import { Press } from "~/components/press";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { capital } from "~/screens/today/words";
import { colors, fonts, GUTTER } from "~/theme";

import { Footer, Heading, type StepProps, useBottomSpace, useTopSpace } from "./parts";

export function HabitStep({ draft, onChange, ...footer }: StepProps) {
  const top = useTopSpace();
  const bottom = useBottomSpace();
  const ideas = habitIdeas(draft.goals).slice(0, 5);
  // Its own text, because on the way it can read the same as an idea
  const [own, setOwn] = useState(ideas.includes(draft.habit) ? "" : draft.habit);
  const options = whenOptions(draft.blocks);
  const when = options.find(({ key }) => key === draft.when);
  const habit = draft.habit.trim();
  const start = FREQUENCIES.find(({ key }) => key === draft.frequency)!.start;
  const sentence = !habit ? "Wybierz nawyk, a potem porę." : when ? `${start} ${when.phrase}: ${habit.charAt(0).toLowerCase()}${habit.slice(1)}.` : "Kiedy to zrobisz?";
  return (
    <>
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: top, paddingHorizontal: GUTTER, paddingBottom: bottom + 176 }}>
        <Heading title="Wybierz jeden nawyk">Jedna mała rzecz, do której wrócisz jutro. Najłatwiej pamiętać o niej zaraz po czymś, co już robisz.</Heading>
        <View style={styles.list}>
          <CardList inset={52}>
            {ideas.map((idea) => (
              <Press key={idea} accessibilityRole="radio" accessibilityState={{ checked: !own && draft.habit === idea }}
                onPress={() => {
                  setOwn("");
                  onChange({ ...draft, habit: idea });
                }}
                style={styles.row}>
                <RadioMark isOn={!own && draft.habit === idea} />
                <Txt style={styles.grow}>{idea}</Txt>
              </Press>
            ))}
            <View key="own" style={[styles.row, styles.own]}>
              <View style={styles.plus}>
                <Plus size={20} color={colors.secondary} />
              </View>
              <TextInput
                accessibilityLabel="Własny nawyk"
                value={own}
                onChangeText={(text) => {
                  setOwn(text);
                  onChange({ ...draft, habit: text });
                }}
                placeholder="Własny, np. gitara 15 min"
                placeholderTextColor="#75757c"
                maxLength={80}
                autoComplete="off"
                returnKeyType="done"
                style={styles.input}
              />
            </View>
          </CardList>
        </View>
        <SectionHead title="Kiedy" />
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Kiedy">
          {options.map(({ key, chip }) => (
            <Chip isGray key={key} role="radio" label={capital(chip)} isOn={key === draft.when} onPress={() => onChange({ ...draft, when: key })} />
          ))}
        </View>
        <SectionHead title="Jak często" />
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Jak często">
          {FREQUENCIES.map(({ key, start: label }) => (
            <Chip isGray key={key} role="radio" label={label} isOn={key === draft.frequency} onPress={() => onChange({ ...draft, frequency: key })} />
          ))}
        </View>
      </KeyboardAwareScrollView>
      <Footer note={sentence} isStrong {...footer} />
    </>
  );
}

const styles = StyleSheet.create({
  list: { marginTop: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 16, paddingVertical: 9 },
  own: { minHeight: 56, paddingVertical: 0 },
  plus: { width: 24, alignItems: "center" },
  grow: { flex: 1 },
  input: { flex: 1, minWidth: 0, height: 54, padding: 0, fontFamily: fonts.regular, fontSize: 17, color: colors.text, outlineWidth: 0 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
