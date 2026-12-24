// The parts of an ordinary day under the card "now".
import Check from "lucide-react-native/icons/check";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Lightbulb from "lucide-react-native/icons/lightbulb";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import X from "lucide-react-native/icons/x";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";

import { lastSevenDays } from "@/features/habits/model";
import { sleepMinutes } from "@/features/habits/sleep";
import { flowBar, type FlowRow, pastSummary } from "@/features/today/flow-model";
import type { TodayBlock } from "@/features/today/status-model";
import { PASTEL } from "@/features/today/today-stats";
import { hoursText } from "@/features/travel/model";
import { addDays } from "@/features/calendar/view-range";

import { Card, CardList, Dot, Row } from "~/components/card";
import { CheckMark } from "~/components/choices";
import { Press } from "~/components/press";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { colorOf, type Day, HABIT_COLOR, type LoadedDay } from "./day";
import type { SheetName } from "./sheets";
import type { Actions } from "./use-actions";
import { clockText, dayRange, decimal, joined, rowText, spanText, tasksDone, weekdayLower } from "./words";

type Props = { data: LoadedDay; day: Day; actions: Actions; onOpen: (name: SheetName, block?: TodayBlock) => void; onTab: (name: "kalendarz" | "nawyki") => void };

export const Chevron = () => <ChevronRight size={18} color={colors.chevron} />;

const SLEEP_COLOR = "#c3ccdb";
const rowColor = (data: LoadedDay, row: Pick<FlowRow, "kind" | "categoryId">) => (row.kind === "habit" ? HABIT_COLOR : row.kind === "sleep" ? SLEEP_COLOR : colorOf(data, row.categoryId));

export function Numbers({ data, day }: Pick<Props, "data" | "day">) {
  const bar = flowBar(day.rows, day.nowMin);
  const { counts, habits, night } = day;
  const sleep = night && sleepMinutes(night.sleptAt, night.wokeAt);
  const stats = [
    { label: "Bloki", value: `${counts.done} z ${counts.total}` },
    { label: "W blokach", value: `${decimal(counts.doneMin / 60)} h` },
    { label: "Nawyki", value: `${habits.filter((habit) => habit.done).length} z ${habits.length}` },
    ...(data.hasHealth ? [{ label: "Sen", value: sleep ? `${Math.floor(sleep / 60)}:${String(sleep % 60).padStart(2, "0")}` : "–" }] : []),
  ];
  return (
    <Card style={styles.numbers}>
      <View style={styles.bar} accessible accessibilityRole="image" accessibilityLabel={`Dzień od 6 do 24: ${blocksToday(day)}`}>
        {bar.segments.map((segment) => (
          <View
            key={segment.key}
            style={[styles.segment, { left: `${segment.left}%`, width: `${segment.width}%`, backgroundColor: rowColor(data, segment), opacity: segment.state === "missed" ? 0.25 : segment.state === "planned" || segment.state === "sleepPlan" ? 0.5 : 1 }]}
          />
        ))}
        <View style={[styles.now, { left: `${bar.now}%` }]} />
      </View>
      <View style={styles.hours} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {["06", "12", "18", "24"].map((hour) => (
          <Txt key={hour} variant="mono" color="#6b6b73" style={styles.hour}>
            {hour}
          </Txt>
        ))}
      </View>
      <View style={styles.stats}>
        {stats.map(({ label, value }) => (
          <View key={label} accessible accessibilityLabel={`${label}: ${value}`} style={styles.text}>
            <Txt numberOfLines={1} adjustsFontSizeToFit style={styles.number}>
              {value}
            </Txt>
            <Txt variant="caption" color={colors.secondary}>
              {label}
            </Txt>
          </View>
        ))}
      </View>
    </Card>
  );
}

const STATE_WORDS = { done: "zrobiony", partial: "częściowo", missed: "niezrobiony", pending: "do potwierdzenia", running: "trwa", planned: "przed Tobą" } as const;
const blocksToday = (day: Day) => day.blocks.filter((b) => b.day === day.today).map((b) => `${b.title} ${STATE_WORDS[b.status]}`).join(", ");

export function ToConfirm({ data, day, actions, onOpen }: Props) {
  // The evening card asks about them already, but one by one is still possible here
  if (day.toConfirm.length === 0) return null;
  return (
    <>
      <SectionHead title="Do potwierdzenia" />
      <CardList inset={37}>
        {day.toConfirm.map((b) => (
          <Row
            key={b.key}
            title={b.title}
            detail={b.day === day.today ? joined(spanText(b.startMin, b.durationMin, data.profile.clock), tasksDone(b)) : joined("wczoraj", hoursText(b.durationMin), tasksDone(b))}
            leading={<Dot color={colorOf(data, b.categoryId)} />}
            trailing={
              <View style={styles.answers}>
                <Press accessibilityLabel={`Niezrobiony: ${b.title}`} onPress={() => onOpen("move", b)} style={styles.answer}>
                  <X size={19} color={colors.closeIcon} strokeWidth={2.25} />
                </Press>
                <Press accessibilityLabel={`Zrobiony: ${b.title}`} onPress={() => actions.markDone(b)} style={[styles.answer, styles.yes]}>
                  <Check size={19} color={colors.link} strokeWidth={2.5} />
                </Press>
              </View>
            }
          />
        ))}
      </CardList>
    </>
  );
}

export function Flow({ data, day, actions, onOpen, onTab }: Props) {
  const [isPastOpen, setPastOpen] = useState(false);
  const { flowList } = day;
  const past = day.mode === "free" || day.mode === "new" ? [] : day.past;
  if (past.length + flowList.length === 0) return null;
  const { clock, sleepGoalMin } = data.profile;
  const row = (item: FlowRow) => {
    const b = item.block;
    const isHabit = item.kind === "habit" && item.habitId !== null;
    const isDone = item.state === "habitDone";
    const canOpen = b !== null;
    const isTooLate = b && day.candidate?.block.key === b.key && day.insight;
    const text = rowText(item, day, sleepGoalMin, clock);
    const press = isHabit ? () => actions.checkHabit(item.habitId!, day.today) : canOpen ? () => onOpen("block", b) : undefined;
    return (
      <Row
        key={item.key}
        title={item.state === "sleep" ? "Ostatnia noc" : item.title}
        detail={text}
        dot={rowColor(data, item)}
        note={isTooLate ? `O tej porze kończysz ${isTooLate.evening.rate}% bloków` : undefined}
        accessibilityLabel={joined(clockText(item.startMin, clock), item.title, text)}
        accessibilityRole={isHabit ? "checkbox" : "button"}
        accessibilityState={isHabit ? { checked: isDone } : undefined}
        onPress={press}
        leading={
          <View style={styles.time}>
            <Txt variant="mono" style={styles.timeText}>
              {clockText(item.startMin, clock)}
            </Txt>
            {item.endMin > item.startMin && (
              <Txt variant="mono" color={colors.secondary} style={styles.duration}>
                {item.kind === "sleep" ? item.dur.replace(" h", "") : item.dur}
              </Txt>
            )}
          </View>
        }
        trailing={isHabit ? <CheckMark isOn={isDone} /> : canOpen && <Chevron />}
      />
    );
  };
  return (
    <>
      <SectionHead title={day.onTrip ? "Poza wyjazdem" : "Przebieg dnia"} link="Kalendarz" onLink={() => onTab("kalendarz")} />
      <CardList inset={84}>
        {past.length > 0 && (
          <Row
            key="past"
            title="Do tej pory"
            detail={pastSummary(past)}
            accessibilityState={{ expanded: isPastOpen }}
            onPress={() => setPastOpen(!isPastOpen)}
            leading={
              <View style={styles.time}>
                <CheckMark isOn size={24} />
              </View>
            }
            trailing={
              <Animated.View style={[turn, { transform: [{ rotate: isPastOpen ? "180deg" : "0deg" }] }]}>
                <ChevronDown size={18} color={colors.chevron} />
              </Animated.View>
            }
          />
        )}
        {isPastOpen && past.map(row)}
        {flowList.map(row)}
      </CardList>
      {day.onTrip && day.skipped.length > 0 && (
        <Txt variant="secondary" color={colors.secondary} style={styles.skipped}>
          {`Na czas wyjazdu pomijamy: ${listText([...new Set(day.skipped.map((item) => item.title))])}.`}
        </Txt>
      )}
    </>
  );
}

const listText = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} i ${names.at(-1)}`);

export function Habits({ data, day, actions, onTab }: Props) {
  const { habits, today } = day;
  if (habits.length === 0) return null;
  return (
    <>
      <SectionHead title="Nawyki" count={`${habits.filter((habit) => habit.done).length} z ${habits.length}`} link="Wszystkie" linkLabel="Wszystkie nawyki" onLink={() => onTab("nawyki")} />
      <CardList inset={54}>
        {habits.map((habit) => {
          const full = data.habits.find((h) => h.id === habit.id)!;
          const planned = day.rows.find((row) => row.habitId === habit.id && !row.yesterday);
          const detail = !habit.done && planned && planned.startMin > day.nowMin ? `dziś o ${clockText(planned.startMin, data.profile.clock)}` : habit.streak.value > 0 ? habit.streakLabel : data.checks.get(habit.id)?.size ? "zacznij passę" : "nowy nawyk";
          return (
            <Row
              key={habit.id}
              title={habit.name}
              detail={detail}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: habit.done }}
              accessibilityLabel={`${habit.name}, ${detail}`}
              onPress={() => actions.checkHabit(habit.id, today)}
              leading={<CheckMark isOn={habit.done} />}
              trailing={
                <View style={styles.squares}>
                  {lastSevenDays(full, data.checks, today).map((state, i) => (
                    <View key={i} style={[styles.square, state === "done" ? styles.squareOn : state === "future" && styles.squareToday]} />
                  ))}
                </View>
              }
            />
          );
        })}
      </CardList>
    </>
  );
}

const HOUR_HEIGHT = 13.5;
const BARS_HEIGHT = 108;

export function Week({ day, onTab }: Pick<Props, "day" | "onTab">) {
  const [chosen, setChosen] = useState<number | null>(null);
  const { days, rows, total } = day.week;
  if (total.sum.plan === 0) return null;
  const sum = chosen === null ? total.sum : total.cells[chosen];
  // A day with more than 8 hours in blocks would not fit
  const scale = Math.min(HOUR_HEIGHT, BARS_HEIGHT / Math.max(...total.cells.map((cell) => cell.plan)));
  const shown = rows.map((row) => ({ ...row, cell: chosen === null ? row.sum : row.cells[chosen] })).filter(({ cell }) => cell.plan > 0);
  return (
    <>
      <SectionHead title="Tydzień" link="Kalendarz" onLink={() => onTab("kalendarz")} />
      <Card style={styles.week}>
        <View style={styles.weekHead}>
          <Txt style={styles.number}>{`${decimal(sum.done)} z ${decimal(sum.plan)} h`}</Txt>
          <Txt variant="secondary" color={colors.secondary}>
            {chosen === null ? dayRange(days[0].day, days[6].day) : weekdayLower(days[chosen].day)}
          </Txt>
        </View>
        <View style={styles.days}>
          {days.map(({ day: date, label, state }, i) => {
            const isChosen = chosen === i;
            const isToday = state === "today";
            const cell = total.cells[i];
            return (
              <Pressable
                key={date}
                accessibilityRole="button"
                accessibilityState={{ selected: isChosen }}
                accessibilityLabel={`${weekdayLower(date)}, ${decimal(cell.done)} z ${decimal(cell.plan)} h`}
                onPress={() => setChosen(isChosen ? null : i)}
                style={styles.day}
              >
                <View style={[styles.stack, { opacity: chosen === null || isChosen ? 1 : 0.35 }]}>
                  {rows
                    .filter((row) => row.cells[i].plan > 0)
                    .map((row) => {
                      const { done, plan } = row.cells[i];
                      const color = PASTEL[row.color.toLowerCase()] ?? "#c4c4cc";
                      return (
                        <View key={row.key} style={[styles.part, { height: plan * scale, backgroundColor: `${color}55` }]}>
                          <View style={{ height: `${(done / plan) * 100}%`, backgroundColor: color }} />
                        </View>
                      );
                    })}
                </View>
                <View style={[styles.dayLabel, isToday && styles.today]}>
                  <Txt variant="caption" maxFontSizeMultiplier={1.15} color={isToday ? "#ffffff" : isChosen ? colors.text : colors.secondary} style={(isToday || isChosen) && styles.strong}>
                    {label}
                  </Txt>
                </View>
              </Pressable>
            );
          })}
        </View>
        {shown.map(({ key, name, color, cell }, i) => (
          <View key={key} style={[styles.category, i > 0 && styles.categoryLine]}>
            <Dot color={PASTEL[color.toLowerCase()] ?? "#c4c4cc"} />
            <Txt style={styles.text}>{name}</Txt>
            <Txt variant="mono" style={styles.monoStrong}>
              {decimal(cell.done)}
              <Txt variant="mono" color={colors.secondary}>{` z ${decimal(cell.plan)} h`}</Txt>
            </Txt>
          </View>
        ))}
      </Card>
    </>
  );
}

export function WorthKnowing({ data, day, onOpen, onMoney }: Props & { onMoney: () => void }) {
  const { insight } = day;
  // An older copy may name days that have passed
  const renewals = data.renewals.filter(({ next }) => next === day.today || next === addDays(day.today, 1));
  if (!insight && renewals.length === 0) return null;
  return (
    <>
      <SectionHead title="Warto wiedzieć" />
      <CardList inset={60}>
        {insight && (
          <Row
            key="insight"
            title={insightTitle(insight.best)}
            detail={`${insight.best.rate}% bloków od ${insight.best.from} do ${insight.best.to}, po 18:00 ${insight.evening.rate}%`}
            leading={<Tile color={colors.good} icon={<Lightbulb size={18} color={colors.link} />} />}
            trailing={<Chevron />}
            onPress={() => onOpen("insight")}
          />
        )}
        {renewals.map((renewal) => (
          <Row
            key={renewal.rowId}
            title={`${renewal.name} odnawia się ${renewal.next === day.today ? "dziś" : "jutro"}`}
            detail={joined(renewal.price !== null && `${renewal.price.toFixed(2).replace(".", ",")} ${data.profile.currency}`, renewal.cycle === "month" ? "co miesiąc" : "co rok")}
            leading={<Tile color={colors.quiet} icon={<RefreshCw size={17} color={colors.closeIcon} />} />}
            trailing={<Chevron />}
            onPress={onMoney}
          />
        ))}
      </CardList>
    </>
  );
}

export const insightTitle = ({ from }: { from: number }) => (from < 12 ? "Rano kończysz więcej" : "Po południu kończysz więcej");

const Tile = ({ color, icon }: { color: string; icon: React.ReactNode }) => <View style={[styles.tile, { backgroundColor: color }]}>{icon}</View>;

const turn = { transitionProperty: "transform", transitionDuration: "300ms" } as const;

const styles = StyleSheet.create({
  text: { flex: 1, minWidth: 0 },
  strong: { fontFamily: fonts.semibold },
  number: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, letterSpacing: -0.5, fontVariant: ["tabular-nums"] },
  numbers: { marginTop: 12, paddingTop: 18, paddingHorizontal: 20, paddingBottom: 14 },
  bar: { height: 12, borderRadius: 6, backgroundColor: colors.track },
  segment: { position: "absolute", top: 0, bottom: 0, borderRadius: 3 },
  now: { position: "absolute", top: -4, bottom: -4, width: 3, marginLeft: -1.5, borderRadius: 2, backgroundColor: colors.now, boxShadow: "0 0 0 2px #ffffff" },
  hours: { flexDirection: "row", justifyContent: "space-between", paddingTop: 6 },
  hour: { fontSize: 11, lineHeight: 14 },
  stats: { flexDirection: "row", gap: 8, paddingTop: 12 },
  answers: { flexDirection: "row", gap: 8, marginRight: -4 },
  answer: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.quiet, alignItems: "center", justifyContent: "center" },
  yes: { backgroundColor: colors.good },
  time: { width: 56 },
  timeText: { fontFamily: fonts.mono, lineHeight: 20 },
  duration: { fontSize: 12, lineHeight: 16 },
  skipped: { paddingTop: 10, paddingHorizontal: 4 },
  squares: { flexDirection: "row", gap: 3 },
  square: { width: 13, height: 13, borderRadius: 4, backgroundColor: "#e6e6e5" },
  squareOn: { backgroundColor: colors.green },
  squareToday: { backgroundColor: "#ffffff", borderWidth: 1.5, borderColor: "#b9b9be" },
  week: { paddingTop: 16, paddingHorizontal: 16, paddingBottom: 6 },
  weekHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingHorizontal: 4 },
  days: { flexDirection: "row", gap: 2, paddingTop: 10, paddingBottom: 8 },
  day: { flex: 1, height: 146, alignItems: "center", justifyContent: "flex-end", gap: 8 },
  stack: { width: 26, gap: 2, justifyContent: "flex-end" },
  part: { borderRadius: 5, overflow: "hidden", justifyContent: "flex-end" },
  dayLabel: { height: 24, minWidth: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  today: { backgroundColor: colors.text },
  category: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44, paddingHorizontal: 4 },
  categoryLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  monoStrong: { fontFamily: fonts.monoStrong },
  tile: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
});
