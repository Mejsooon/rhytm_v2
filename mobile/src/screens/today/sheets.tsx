import CalendarClock from "lucide-react-native/icons/calendar-clock";
import MessageCircle from "lucide-react-native/icons/message-circle";
import SkipForward from "lucide-react-native/icons/skip-forward";
import Timer from "lucide-react-native/icons/timer";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { finishTargets, type FinishTarget, templateBlocks } from "@/features/today/flow-model";
import type { TodayBlock } from "@/features/today/status-model";

import { Button } from "~/components/button";
import { Card, CardList, Dot, Row } from "~/components/card";
import { CheckMark, RadioMark, Segments } from "~/components/choices";
import { Press } from "~/components/press";
import { Sheet } from "~/components/sheet";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { type BlockData, type BlockDay, busyWithout, colorOf, type Day, type LoadedDay } from "./day";
import { insightTitle } from "./sections";
import { Label, MovePanel, ReasonPanel } from "./term";
import type { Actions } from "./use-actions";
import type { BlockActions, RestChoice } from "./use-block-actions";
import { blocksText, capital, categoryName, clockText, dayText, itemsOf, joined, lastWeekday, spanText, weekdayName } from "./words";

export type SheetName = "block" | "finish" | "move" | "insight" | "template";
export type OpenSheet = { name: SheetName; key: string | null; id: number };

type Props = { data: LoadedDay; day: Day; actions: Actions; onOpen: (name: SheetName, block?: TodayBlock) => void; onAsk: () => void };
type BlockProps = Props & { block: TodayBlock };

// The sheet keeps its content while it slides away, so the last block is still needed when `isOpen` is false
export function TodaySheet({ sheet, isOpen, onClose, ...props }: Props & { sheet: OpenSheet; isOpen: boolean; onClose: () => void }) {
  const { data, day } = props;
  const found = day.blocks.find((b) => b.key === sheet.key);
  const [last, setLast] = useState(found);
  if (found && found !== last) setLast(found);
  const block = found ?? last;
  const frame = { open: isOpen, onClose };
  const { clock } = data.profile;

  if (sheet.name === "insight" && day.insight) {
    return (
      <Sheet {...frame} title={insightTitle(day.insight.best)} subtitle="Odsetek zrobionych bloków według godziny startu">
        <InsightBody {...props} insight={day.insight} />
      </Sheet>
    );
  }
  if (sheet.name === "template") {
    const items = templateBlocks(data.occurrences, day.today);
    return (
      <Sheet {...frame} title={`Szablon „${weekdayName(day.today)}”`} subtitle={`${blocksText(items.length)} jak w ${lastWeekday(day.today)}. Wybierz, które wstawić.`}>
        <TemplateBody {...props} key={sheet.id} items={items} />
      </Sheet>
    );
  }
  if (!block) return null;
  if (sheet.name === "finish" || sheet.name === "move") return <EndSheet {...props} {...frame} key={sheet.id} name={sheet.name} block={block} />;
  const span = spanText(block.startMin, block.durationMin, clock);
  return (
    <Sheet {...frame} title={block.title} subtitle={joined(span, categoryName(data, block.categoryId))}>
      <BlockBody {...props} block={block} />
    </Sheet>
  );
}

// The end of a block: "finish" asks about its open tasks, "move" about another time. Shared with the calendar.
export function EndSheet({ name, open, onClose, ...props }: BodyProps & { name: "finish" | "move"; open: boolean; onClose: () => void }) {
  const { data, day, block } = props;
  if (name === "finish") {
    const left = itemsOf(data, day, block).filter((item) => !item.isDone);
    const isTasks = block.tasksTotal > block.tasksDone;
    const n = isTasks ? block.tasksTotal - block.tasksDone : left.length;
    return (
      <Sheet open={open} onClose={onClose} title={leftTitle(n, isTasks)} subtitle={left.map((item) => item.title).join(", ")}>
        <FinishBody {...props} hasOpenTasks={isTasks} />
      </Sheet>
    );
  }
  const span = spanText(block.startMin, block.durationMin, data.profile.clock);
  return (
    <Sheet open={open} onClose={onClose} title={block.title} subtitle={joined(`${capital(dayText(block.day, day.today))} ${span}`, categoryName(data, block.categoryId))}>
      <MoveBody {...props} />
    </Sheet>
  );
}

function leftTitle(n: number, isTasks: boolean) {
  const [one, few, many] = isTasks ? ["zadanie", "zadania", "zadań"] : ["nawyk", "nawyki", "nawyków"];
  if (n === 1) return `Został${isTasks ? "o" : ""} 1 ${one}`;
  const isFew = n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14);
  return isFew ? `Zostały ${n} ${few}` : `Zostało ${n} ${many}`;
}

function BlockBody({ data, day, actions, onOpen, onAsk, block }: BlockProps) {
  const items = itemsOf(data, day, block);
  const isLive = block.status === "running";
  const { clock } = data.profile;
  const better = day.candidate?.block.key === block.key ? day.candidate.slot : null;
  const icon = { size: 20, color: colors.text };
  return (
    <>
      {better && day.insight && (
        <View style={styles.note}>
          <Txt style={styles.noteText}>{`Po 18:00 kończysz ${day.insight.evening.rate}% bloków, a między ${day.insight.best.from} a ${day.insight.best.to} aż ${day.insight.best.rate}%.`}</Txt>
          <Press onPress={() => actions.move(block, better, "all")} style={styles.noteLink}>
            <Txt color={colors.orangeText} style={styles.noteLinkText}>
              {`Przenieś na ${dayText(better.date, day.today)}, ${clockText(better.startMin, clock)}`}
            </Txt>
          </Press>
        </View>
      )}
      {items.length > 0 && (
        <CardList inset={54}>
          {items.map((item) => (
            <Press key={item.key} accessibilityRole="checkbox" accessibilityState={{ checked: item.isDone, disabled: !item.canToggle }} disabled={!item.canToggle} onPress={() => item.toggle(actions)} style={styles.line}>
              <CheckMark isOn={item.isDone} />
              <Txt color={item.isDone ? colors.done : colors.text} style={[styles.grow, item.isDone && styles.struck]}>
                {item.title}
              </Txt>
              {item.project && (
                <Txt variant="caption" color={colors.secondary} numberOfLines={1} style={styles.project}>
                  {item.project}
                </Txt>
              )}
            </Press>
          ))}
        </CardList>
      )}
      {(isLive || block.status === "planned") && (
        <CardList inset={54}>
          {isLive && <Line key="extend" label="Przedłuż o 15 minut" end={`do ${clockText(block.startMin + block.durationMin + 15, clock)}`} icon={<Timer {...icon} />} onPress={() => void actions.extend(block)} />}
          <Line key="move" label="Przenieś na inny termin" icon={<CalendarClock {...icon} />} onPress={() => onOpen("move", block)} />
          <Line key="skip" label="Pomiń dzisiaj" color={colors.danger} icon={<SkipForward {...icon} color={colors.danger} />} onPress={() => actions.skip(block)} />
        </CardList>
      )}
      <Card>
        <Line label="Zapytaj o ten blok" icon={<MessageCircle {...icon} />} onPress={onAsk} />
      </Card>
    </>
  );
}

function Line({ label, end, icon, color = colors.text, onPress }: { label: string; end?: string; icon: React.ReactNode; color?: string; onPress: () => void }) {
  return (
    <Press onPress={onPress} style={styles.line}>
      {icon}
      <Txt color={color} style={styles.grow}>
        {label}
      </Txt>
      {end && (
        <Txt variant="mono" color={colors.secondary}>
          {end}
        </Txt>
      )}
    </Press>
  );
}

const RESULTS = [
  { value: "partial", label: "Częściowo" },
  { value: "done", label: "Zrobiony" },
  { value: "missed", label: "Niezrobiony" },
] as const;

type BodyProps = { data: BlockData; day: BlockDay; actions: BlockActions; block: TodayBlock };

function FinishBody({ data, day, actions, block, hasOpenTasks }: BodyProps & { hasOpenTasks: boolean }) {
  const { today, nowMin } = day;
  const { clock } = data.profile;
  const targets = finishTargets({ occurrences: data.occurrences, current: block, today, nowMin });
  const [rest, setRest] = useState<RestChoice>(!hasOpenTasks ? "drop" : targets.tomorrow ? "tomorrow" : targets.next ? "next" : "drop");
  const [status, setStatus] = useState<(typeof RESULTS)[number]["value"]>("partial");
  const where = (target: FinishTarget) => `${dayText(target.day, today)}, ${clockText(target.startMin, clock)}, ${target.title}`;
  const options = [
    { value: "tomorrow", title: "Przenieś na jutro", detail: targets.tomorrow ? `${clockText(targets.tomorrow.startMin, clock)}, ${targets.tomorrow.title}` : "Jutro nie ma bloku tej kategorii", isOff: !targets.tomorrow },
    { value: "next", title: "Dołącz do następnego bloku", detail: targets.next ? where(targets.next) : "Nie ma kolejnego bloku tej kategorii", isOff: !targets.next },
    { value: "drop", title: "Usuń z planu", detail: "Zadania znikną, blok zostanie", isOff: false },
  ] as const;
  return (
    <>
      {hasOpenTasks && (
        <View accessibilityRole="radiogroup" accessibilityLabel="Co z zadaniami">
          <CardList>
            {options.map(({ value, title, detail, isOff }) => (
              <Row
                key={value}
                title={title}
                detail={detail}
                disabled={isOff}
                accessibilityRole="radio"
                accessibilityState={{ checked: rest === value, disabled: isOff }}
                onPress={() => setRest(value)}
                trailing={<RadioMark isOn={rest === value} />}
              />
            ))}
          </CardList>
        </View>
      )}
      <View>
        <Label>Jak zapisać blok?</Label>
        <Segments label="Jak zapisać blok?" options={[...RESULTS]} value={status} onChange={setStatus} />
      </View>
      <Button label="Zakończ blok" onPress={() => void actions.finish(block, status, rest)} />
    </>
  );
}

// "Przenieś albo zostaw"
function MoveBody({ data, day, actions, block }: BodyProps) {
  const canLeave = block.status !== "planned";
  const [answer, setAnswer] = useState<"move" | "leave">("move");
  const isLeaving = answer === "leave" && canLeave;
  return (
    <>
      {canLeave && (
        <Segments
          label="Co z blokiem"
          options={[
            { value: "move", label: "Przenieś" },
            { value: "leave", label: "Zostaw" },
          ]}
          value={answer}
          onChange={setAnswer}
        />
      )}
      {isLeaving ? (
        <ReasonPanel label="Zostaw jako niezrobiony" onSave={(reason) => actions.leave(block, reason)} />
      ) : (
        <MovePanel block={block} busy={busyWithout(day.busy, block)} day={day} clock={data.profile.clock} onMove={(to, scope) => void actions.move(block, to, scope)} />
      )}
    </>
  );
}

function InsightBody({ data, day, actions, insight }: Props & { insight: NonNullable<Day["insight"]> }) {
  const { best, evening, n } = insight;
  const { candidate, today } = day;
  return (
    <>
      <Card style={styles.insight}>
        <Rate label={`Start ${best.from}–${best.to}`} rate={best.rate} color={colors.green} track="#e6ece7" />
        <Rate label="Start po 18:00" rate={evening.rate} color="#cf8a2a" track="#f6e8d3" />
      </Card>
      <Txt variant="secondary" color={colors.secondary} style={styles.insightNote}>
        {`Policzone z ${n} bloków z 4 tygodni: od ${best.from} do ${best.to} zrobione ${best.done} z ${best.n}, wieczorem ${evening.done} z ${evening.n}.${candidate ? ` Dziś o ${clockText(candidate.block.startMin, data.profile.clock)} masz „${candidate.block.title}”.` : ""}`}
      </Txt>
      {candidate && <Button label={`Przenieś na ${dayText(candidate.slot.date, today)}, ${clockText(candidate.slot.startMin, data.profile.clock)}`} onPress={() => void actions.move(candidate.block, candidate.slot, "all")} />}
    </>
  );
}

function Rate({ label, rate, color, track }: { label: string; rate: number; color: string; track: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${rate}%`}>
      <View style={styles.rateHead}>
        <Txt>{label}</Txt>
        <Txt style={styles.rate}>{`${rate}%`}</Txt>
      </View>
      <View style={[styles.rateTrack, { backgroundColor: track }]}>
        <View style={[styles.rateBar, { width: `${rate}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

function TemplateBody({ data, day, actions, items }: Props & { items: ReturnType<typeof templateBlocks> }) {
  const [left, setLeft] = useState<string[]>([]);
  const keyOf = (item: (typeof items)[number]) => `${item.blockId}:${item.date}`;
  const wanted = items.filter((item) => !left.includes(keyOf(item)));
  return (
    <>
      <CardList inset={54}>
        {items.map((item) => {
          const key = keyOf(item);
          const isOn = !left.includes(key);
          return (
            <Row
              key={key}
              title={item.title}
              detail={joined(spanText(item.startMin, item.durationMin, data.profile.clock), categoryName(data, item.categoryId))}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isOn }}
              onPress={() => setLeft(isOn ? [...left, key] : left.filter((other) => other !== key))}
              leading={<CheckMark isOn={isOn} />}
              trailing={<Dot color={colorOf(data, item.categoryId)} />}
            />
          );
        })}
      </CardList>
      <Button label={`Wstaw (${wanted.length})`} disabled={wanted.length === 0} onPress={() => void actions.insertTemplate(wanted.map(({ blockId, date }) => ({ blockId, date })), weekdayName(day.today))} />
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  line: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 50, paddingHorizontal: 16, paddingVertical: 9 },
  struck: { textDecorationLine: "line-through", textDecorationColor: "#b4b4ba" },
  project: { maxWidth: 120 },
  note: { backgroundColor: colors.warning, borderRadius: 20, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 4 },
  noteText: { fontSize: 15, lineHeight: 21 },
  noteLink: { minHeight: 44, justifyContent: "center" },
  noteLinkText: { fontFamily: fonts.semibold, fontSize: 15 },
  insight: { paddingVertical: 18, paddingHorizontal: 20, gap: 16 },
  insightNote: { paddingHorizontal: 4 },
  rateHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  rate: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, letterSpacing: -0.55 },
  rateTrack: { height: 10, borderRadius: 5, marginTop: 6 },
  rateBar: { height: 10, borderRadius: 5 },
});
