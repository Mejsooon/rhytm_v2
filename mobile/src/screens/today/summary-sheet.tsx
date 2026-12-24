import ChevronLeft from "lucide-react-native/icons/chevron-left";
import X from "lucide-react-native/icons/x";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeInRight } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "~/components/button";
import { CardList, Dot, Row } from "~/components/card";
import { Landscape } from "~/components/place";
import { Press } from "~/components/press";
import { Sheet } from "~/components/sheet";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { bottomEdge, colors, fonts } from "~/theme";

import { colorOf, type Day, type LoadedDay } from "./day";
import { busyFor, type Choice, type Choices, resultRows, type Step, suggested, summarySteps, withSuggestions } from "./summary";
import { MovePanel, ReasonPanel } from "./term";
import type { Actions } from "./use-actions";
import { capital, categoryName, clockText, dayText, joined, spanText } from "./words";

type Props = { isOpen: boolean; onClose: () => void; data: LoadedDay; day: Day; actions: Actions; onMealsLater: (isLater: boolean) => void };
type Saved = { choices: Choices; doneBefore: number; undo: (onUndone: () => void) => void };

const BLOCK_ANSWERS = [
  { answer: "done", label: "Zrobione" },
  { answer: "move", label: "Przenieś" },
  { answer: "missed", label: "Niezrobione" },
] as const;
const MEAL_ANSWERS = [
  { answer: "eaten", label: "Zjedzone" },
  { answer: "skipped", label: "Pominięte" },
  { answer: "later", label: "Zdecyduję później" },
] as const;

export function SummarySheet({ isOpen, onClose, data, day, actions, onMealsLater }: Props) {
  // The list from the moment of opening: a block that ends in the meantime waits for the next time
  const [steps] = useState(() => summarySteps(data, day));
  const [choices, setChoices] = useState<Choices>({});
  const [index, setIndex] = useState(0);
  const [panel, setPanel] = useState<"move" | "why" | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { clock } = data.profile;
  const bottom = { paddingBottom: bottomEdge(insets.bottom) + 8 };

  const save = (made: Choices) => {
    const all = withSuggestions(steps, made, day, clock);
    const doneBefore = day.counts.done;
    void actions.saveSummary(steps, all, (undo) => {
      onMealsLater(steps.some((step) => all[step.key].answer === "later"));
      setSaved({ choices: all, doneBefore, undo });
    });
  };
  const choose = (choice: Choice) => {
    const made = { ...choices, [steps[index].key]: choice };
    setChoices(made);
    setPanel(null);
    if (index + 1 < steps.length) setIndex(index + 1);
    else save(made);
  };

  if (steps.length === 0) return null;
  if (saved) {
    const { tomorrow } = day;
    return (
      <Sheet open={isOpen} onClose={onClose} full>
        <View style={styles.sky}>
          <Landscape source={require("../../../assets/today/night.png")} ratio={804 / 600} />
        </View>
        <View style={[styles.body, styles.doneBody, bottom]}>
          <Title>Dzień podsumowany</Title>
          <Txt color={LEAD} style={styles.lead}>{`Dobranoc.${tomorrow ? ` Jutro o ${clockText(tomorrow.startMin, clock)}: ${tomorrow.title}.` : ""}`}</Txt>
          <View style={styles.results}>
            <CardList>
              {resultRows(steps, saved.choices, saved.doneBefore).map(([label, n]) => (
                <Row key={label} isPlain title={label} trailing={<Txt variant="bodyStrong">{n}</Txt>} />
              ))}
            </CardList>
          </View>
          <View style={styles.space} />
          <Button
            isLarge
            label="Gotowe"
            onPress={() => {
              onClose();
              toast("Zapisano podsumowanie dnia");
            }}
          />
          <TextButton
            label="Cofnij podsumowanie"
            onPress={() =>
              saved.undo(() => {
                onMealsLater(false);
                setSaved(null);
                setIndex(0);
              })
            }
          />
        </View>
      </Sheet>
    );
  }

  const step = steps[index];
  const back = () => {
    if (panel) setPanel(null);
    else if (index > 0) setIndex(index - 1);
    else onClose();
  };
  const isStart = index === 0 && !panel;
  return (
    <Sheet open={isOpen} onClose={onClose} full>
      <View style={styles.head}>
        <Press accessibilityLabel={isStart ? "Zamknij" : "Wstecz"} onPress={back} style={styles.round}>
          {isStart ? <X size={20} color={colors.closeIcon} /> : <ChevronLeft size={22} color={colors.closeIcon} />}
        </Press>
        <Txt variant="bodyStrong" accessibilityLiveRegion="polite">{`${index + 1} z ${steps.length}`}</Txt>
        <View style={styles.headEnd} />
      </View>
      <View style={styles.bars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {steps.map(({ key }, i) => (
          <View key={key} style={[styles.bar, i < index ? styles.barDone : i === index && styles.barNow]} />
        ))}
      </View>
      <View style={[styles.body, bottom]}>
        <Animated.View key={step.key} entering={FadeInRight.duration(360)} style={styles.question}>
          <Question step={step} data={data} day={day} />
        </Animated.View>
        {"block" in step && panel ? (
          <View key={`${step.key} ${panel}`} style={styles.panel}>
            {panel === "move" ? (
              <MovePanel block={step.block} busy={busyFor(step.block, steps, choices, day)} day={day} clock={clock} onMove={(to, scope) => choose({ answer: "move", to, scope })} />
            ) : (
              <ReasonPanel label="Zapisz jako niezrobione" onSave={(reason) => choose({ answer: "missed", reason })} />
            )}
          </View>
        ) : (
          <View style={styles.answers}>
            {"block" in step ? (
              <Answers options={BLOCK_ANSWERS} best={suggested(step, steps, choices, day, clock).answer} onAnswer={(answer) => (answer === "done" ? choose({ answer }) : setPanel(answer === "move" ? "move" : "why"))} />
            ) : (
              <Answers options={MEAL_ANSWERS} onAnswer={(answer) => choose({ answer })} />
            )}
            <TextButton label="Resztę zapisz tak, jak podpowiadamy" onPress={() => save(choices)} />
          </View>
        )}
      </View>
    </Sheet>
  );
}

function Question({ step, data, day }: { step: Step; data: LoadedDay; day: Day }) {
  const isBlock = "block" in step;
  const when = isBlock
    ? joined(`${step.block.day === day.today ? "" : `${capital(dayBefore(step.block.day, day.today))} `}${spanText(step.block.startMin, step.block.durationMin, data.profile.clock)}`, categoryName(data, step.block.categoryId))
    : `${step.meal.meal}, ${Math.round(step.meal.kcal)} kcal`;
  return (
    <>
      <View style={styles.when}>
        <Dot color={isBlock ? colorOf(data, step.block.categoryId) : MEAL_COLOR} />
        <Txt color={colors.secondary} style={styles.shrink}>
          {when}
        </Txt>
      </View>
      <Title>{isBlock ? step.block.title : step.meal.name}</Title>
      <Txt color={LEAD} style={styles.lead}>
        {isBlock ? step.text : "Bez decyzji zostanie na jutro w\u00a0Odżywianiu."}
      </Txt>
    </>
  );
}

// Only yesterday waits next to today
const dayBefore = (date: string, today: string) => (date < today ? "wczoraj" : dayText(date, today));

const Title = ({ children }: { children: string }) => (
  <Txt accessibilityRole="header" style={styles.title}>
    {children}
  </Txt>
);

function Answers<Answer extends string>({ options, best, onAnswer }: { options: readonly { answer: Answer; label: string }[]; best?: string; onAnswer: (answer: Answer) => void }) {
  return options.map(({ answer, label }) => <Button key={answer} isLarge kind={answer === best ? "primary" : "quiet"} label={label} onPress={() => onAnswer(answer)} />);
}

const TextButton = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Press onPress={onPress} style={styles.textButton}>
    <Txt color={colors.link} style={styles.textButtonLabel}>
      {label}
    </Txt>
  </Press>
);

const LEAD = "#4b4b52";
const MEAL_COLOR = "#8fb79b";

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 22, paddingHorizontal: 12 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#e9e9e8", alignItems: "center", justifyContent: "center" },
  headEnd: { width: 44 },
  bars: { flexDirection: "row", gap: 5, paddingTop: 14, paddingHorizontal: 20 },
  bar: { flex: 1, height: 5, borderRadius: 3, backgroundColor: "#dcdcdb" },
  barDone: { backgroundColor: colors.green },
  barNow: { backgroundColor: colors.text },
  body: { flexGrow: 1, paddingHorizontal: 20 },
  question: { flexGrow: 1, justifyContent: "center", paddingVertical: 24 },
  when: { flexDirection: "row", alignItems: "center", gap: 7 },
  shrink: { flexShrink: 1 },
  title: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 40, letterSpacing: -1, paddingVertical: 8 },
  lead: { fontSize: 17, lineHeight: 24 },
  panel: { gap: 14 },
  answers: { gap: 10 },
  textButton: { height: 44, alignItems: "center", justifyContent: "center" },
  textButtonLabel: { fontFamily: fonts.medium, fontSize: 15 },
  sky: { height: 300 },
  doneBody: { paddingTop: 20 },
  results: { paddingTop: 22 },
  space: { flexGrow: 1, minHeight: 24 },
});
