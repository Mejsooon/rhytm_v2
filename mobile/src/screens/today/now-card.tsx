// The card at the top of the day: what goes on now, what to decide or when the next block starts.
import Check from "lucide-react-native/icons/check";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import { StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { rowsForm } from "@/features/pages/rows-label";
import { isHabitBlock, type TodayBlock } from "@/features/today/status-model";
import { hoursText } from "@/features/travel/model";

import { Button } from "~/components/button";
import { Card, Dot } from "~/components/card";
import { CheckMark } from "~/components/choices";
import { Landscape } from "~/components/place";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { colorOf, type Day, type LoadedDay } from "./day";
import type { SheetName } from "./sheets";
import type { Actions } from "./use-actions";
import { blocksText, categoryName, clockText, itemsOf, joined, spanText, tasksDone } from "./words";

type Props = { data: LoadedDay; day: Day; actions: Actions; onOpen: (name: SheetName, block: TodayBlock) => void; onLater: (block: TodayBlock) => void; onSummary: () => void };

export function NowCard(props: Props) {
  const { day } = props;
  if (day.mode === "evening") return <Evening {...props} />;
  if (day.live) return <Live {...props} block={day.live} />;
  if (day.asked) return <Ask {...props} block={day.asked} />;
  if (day.next && !day.onTrip) return <Gap {...props} block={day.next} />;
  return null;
}

const RING = 2 * Math.PI * 34;

function Live({ data, day, actions, onOpen, block }: Props & { block: TodayBlock }) {
  const end = block.startMin + block.durationMin;
  const left = end - day.nowMin;
  const items = itemsOf(data, day, block);
  const isAllDone = items.length > 0 && items.every((item) => item.isDone);
  return (
    <Card style={styles.card}>
      <View style={styles.live}>
        <View style={styles.text}>
          <Kicker color={colors.now}>{`Teraz, do ${clockText(end, data.profile.clock)}`}</Kicker>
          <Headline>{block.title}</Headline>
          <View style={styles.meta}>
            <Dot color={colorOf(data, block.categoryId)} />
            <Txt variant="secondary" color={colors.secondary}>
              {joined(categoryName(data, block.categoryId), tasksDone(block))}
            </Txt>
          </View>
        </View>
        <View accessible accessibilityRole="image" accessibilityLabel={`Zostało ${left} min`} style={styles.ring}>
          <Svg width={78} height={78} style={styles.turned}>
            <Circle cx={39} cy={39} r={34} fill="none" stroke="#f6e4d9" strokeWidth={7} />
            <Circle cx={39} cy={39} r={34} fill="none" stroke="#d0682a" strokeWidth={7} strokeLinecap="round" strokeDasharray={RING} strokeDashoffset={RING * (1 - left / block.durationMin)} />
          </Svg>
          <View style={styles.ringText}>
            <Txt maxFontSizeMultiplier={1.1} style={[styles.ringNumber, left > 99 && styles.ringLong]}>
              {left}
            </Txt>
            <Txt maxFontSizeMultiplier={1.1} color={colors.secondary} style={styles.ringUnit}>
              min
            </Txt>
          </View>
        </View>
      </View>
      {items.map((item) => (
        <Press key={item.key} accessibilityRole="checkbox" accessibilityState={{ checked: item.isDone, disabled: !item.canToggle }} disabled={!item.canToggle} onPress={() => item.toggle(actions)} style={styles.task}>
          <CheckMark isOn={item.isDone} />
          <Txt color={item.isDone ? colors.done : colors.text} style={[styles.text, item.isDone && styles.struck]}>
            {item.title}
          </Txt>
        </Press>
      ))}
      {isAllDone && (
        <Txt color={colors.link} accessibilityLiveRegion="polite" style={styles.allDone}>
          {block.tasksTotal ? "Wszystkie zadania zrobione. Zakończyć blok?" : "Wszystko zrobione. Zakończyć blok?"}
        </Txt>
      )}
      <View style={styles.buttons}>
        <Button label="Zakończ blok" containerStyle={styles.text} onPress={() => (isAllDone || items.length === 0 || isHabitBlock(block) ? actions.markDone(block) : onOpen("finish", block))} />
        <Press accessibilityLabel={`Więcej: ${block.title}`} onPress={() => onOpen("block", block)} style={styles.more}>
          <Ellipsis size={20} color={colors.text} strokeWidth={2.25} />
        </Press>
      </View>
    </Card>
  );
}

function Ask({ data, day, actions, onOpen, onLater, block }: Props & { block: TodayBlock }) {
  const items = itemsOf(data, day, block);
  const doneCount = items.filter((item) => item.isDone).length;
  return (
    <Card style={styles.card}>
      <View style={styles.intro}>
        <Kicker color="#b45309">{`Skończył się o ${clockText(block.startMin + block.durationMin, data.profile.clock)}`}</Kicker>
        <Headline>{`Jak poszło: ${block.title}?`}</Headline>
        <Txt variant="secondary" color={colors.secondary}>
          {items.length ? `Odhaczone ${doneCount} z ${items.length} ${block.tasksTotal ? "zadań" : "nawyków"}.` : spanText(block.startMin, block.durationMin, data.profile.clock)}
        </Txt>
      </View>
      <Button label="Zrobiony" Icon={Check} onPress={() => actions.markDone(block)} />
      <View style={styles.buttons}>
        <Button kind="quiet" label="Niezrobiony" containerStyle={styles.text} onPress={() => onOpen("move", block)} />
        <Button kind="quiet" label="Później" containerStyle={styles.text} onPress={() => onLater(block)} />
      </View>
    </Card>
  );
}

function Gap({ data, day, block }: Props & { block: TodayBlock }) {
  return (
    <Card style={styles.gap}>
      <Kicker color={colors.link}>Teraz wolne</Kicker>
      <Headline>{`${block.title} za ${hoursText(block.startMin - day.nowMin)}`}</Headline>
      <Txt variant="secondary" color={colors.secondary}>
        {joined(spanText(block.startMin, block.durationMin, data.profile.clock), categoryName(data, block.categoryId))}
      </Txt>
    </Card>
  );
}

function Evening({ data, day, onSummary }: Props) {
  if (!day.summarized) {
    const { pending } = day.counts;
    const meals = day.meals ? `${day.meals} ${{ one: "posiłek", few: "posiłki", many: "posiłków" }[rowsForm(day.meals)]}` : "";
    const verb = (pending && meals) || rowsForm(pending || day.meals) === "few" ? "czekają" : "czeka";
    return (
      <Card style={styles.card}>
        <View style={styles.intro}>
          <Headline>Czas na podsumowanie</Headline>
          <Txt variant="secondary" color={colors.secondary}>
            {`${[pending > 0 && blocksText(pending), meals].filter(Boolean).join(" i ")} ${verb} na decyzję.`}
          </Txt>
        </View>
        <Button label="Podsumuj dzień" onPress={onSummary} />
      </Card>
    );
  }
  const { tomorrow } = day;
  return (
    <Card style={styles.night}>
      <View style={styles.sky}>
        <Landscape source={require("../../../assets/today/night.png")} ratio={804 / 600} />
      </View>
      <View style={styles.nightText}>
        <Txt variant="heading" accessibilityRole="header">
          Dzień podsumowany
        </Txt>
        <Txt variant="secondary" color={colors.secondary}>
          {`Dobranoc.${tomorrow ? ` Jutro o ${clockText(tomorrow.startMin, data.profile.clock)}: ${tomorrow.title}.` : ""}`}
        </Txt>
      </View>
    </Card>
  );
}

export const Kicker = ({ color, children }: { color: string; children: string }) => (
  <Txt variant="secondary" color={color} style={styles.kicker}>
    {children}
  </Txt>
);

export const Headline = ({ children }: { children: string }) => (
  <Txt accessibilityRole="header" style={styles.headline}>
    {children}
  </Txt>
);

const styles = StyleSheet.create({
  card: { paddingTop: 18, paddingHorizontal: 16, paddingBottom: 16 },
  gap: { paddingVertical: 18, paddingHorizontal: 20 },
  intro: { paddingHorizontal: 4, paddingBottom: 14 },
  kicker: { fontFamily: fonts.semibold },
  headline: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.58, paddingVertical: 2 },
  live: { flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 4, paddingRight: 2, paddingBottom: 8 },
  text: { flex: 1, minWidth: 0 },
  meta: { flexDirection: "row", alignItems: "center", gap: 6 },
  ring: { width: 78, height: 78 },
  turned: { transform: [{ rotate: "-90deg" }] },
  ringText: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" },
  ringNumber: { fontFamily: fonts.bold, fontSize: 23, lineHeight: 24, letterSpacing: -0.7 },
  ringLong: { fontSize: 20 },
  ringUnit: { fontSize: 11, lineHeight: 13 },
  task: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, paddingHorizontal: 4 },
  struck: { textDecorationLine: "line-through", textDecorationColor: "#b4b4ba" },
  allDone: { paddingTop: 10, paddingHorizontal: 4, fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
  buttons: { flexDirection: "row", gap: 10, paddingTop: 12 },
  more: { width: 50, height: 50, borderRadius: 25, backgroundColor: colors.quiet, alignItems: "center", justifyContent: "center" },
  night: { overflow: "hidden" },
  sky: { height: 128, overflow: "hidden" },
  nightText: { paddingTop: 14, paddingHorizontal: 20, paddingBottom: 18 },
});
