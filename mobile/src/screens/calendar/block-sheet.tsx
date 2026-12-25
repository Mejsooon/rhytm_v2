import CalendarClock from "lucide-react-native/icons/calendar-clock";
import Check from "lucide-react-native/icons/check";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import ListPlus from "lucide-react-native/icons/list-plus";
import Minus from "lucide-react-native/icons/minus";
import Pencil from "lucide-react-native/icons/pencil";
import Plane from "lucide-react-native/icons/plane";
import Plus from "lucide-react-native/icons/plus";
import RotateCcw from "lucide-react-native/icons/rotate-ccw";
import Trash2 from "lucide-react-native/icons/trash-2";
import X from "lucide-react-native/icons/x";
import { Fragment, useEffect, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import type { BlockTaskOption } from "@/features/projects/block-tasks";
import { PROJECT_COLORS } from "@/features/projects/model";
import { repeatsText } from "@/features/calendar/recurrence-text";
import { formatDuration, type SportItem } from "@/features/sport/model";
import type { Occurrence } from "@/features/calendar/occurrences";
import type { TodayBlock } from "@/features/today/status-model";
import { dm, hoursText, type TripEvent } from "@/features/travel/model";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { Card, CardList, Row } from "~/components/card";
import { CheckMark } from "~/components/choices";
import { Press } from "~/components/press";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { busyWithout } from "~/screens/today/day";
import { MovePanel } from "~/screens/today/term";
import { capital, dayText, decimal, itemsOf, joined, tasksText } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { STATUS_TEXT, timesOf } from "./look";
import type { Calendar, Item, LoadedCalendar } from "./model";
import type { CalendarActions } from "./use-calendar-actions";

const QUARTER = 15;
const DAY_MIN = 1440;

export type SheetProps = { data: LoadedCalendar; calendar: Calendar; actions: CalendarActions; onEdit: (occurrence: Occurrence) => void; onDelete: (occurrence: Occurrence) => void; notYet: (what: string, id?: string) => void };
type Props = SheetProps & { item: Item; onEnd: (name: "finish" | "move", block: TodayBlock) => void; onMoveWorkout: (item: Item) => void; onWorkout: (key: string) => void; onPick: (block: TodayBlock) => void };

export function entryParts(id: number, { item, ...props }: Props): SheetParts {
  const { data, calendar } = props;
  const { source, status } = item;
  const when = joined(capital(dayText(item.day, calendar.today)), timesOf(item, data.profile.clock));
  const occurrence = source.kind === "block" ? data.occurrences.find((o) => o.key === source.block.key) : undefined;
  const repeats = occurrence && (occurrence.recurrence ? `${repeatsText(occurrence.recurrence)}${occurrence.recurrence.until ? ` do ${dm(occurrence.recurrence.until)}` : ""}` : "jednorazowy");
  const isAnswered = status === "done" || status === "partial" || status === "missed";
  const what = source.kind === "sport" ? "trening" : source.kind === "trip" ? "" : item.category || "bez kategorii";
  const subtitle = `${joined(when, what, repeats)}${isAnswered ? `. ${capital(STATUS_TEXT[status])}.` : ""}`;
  const body = (
    <Fragment key={id}>
      {source.kind === "block" && <BlockBody {...props} block={source.block} occurrence={occurrence} />}
      {source.kind === "sport" && <SportBody {...props} item={item} sport={source.sport} />}
      {source.kind === "trip" && <TripBody {...props} event={source.event} />}
      {source.kind === "skipped" && (
        <>
          <Footnote>Pominięty, bo w tym czasie trwa wyjazd. Nie liczy się do statystyk.</Footnote>
          <Card>
            <ActionRow label="Przywróć ten blok" Icon={RotateCcw} onPress={() => void props.actions.restoreSkip(source.skip)} />
          </Card>
        </>
      )}
    </Fragment>
  );
  return { title: item.title, subtitle, body };
}

type BodyProps = Omit<Props, "item">;

function BlockBody({ data, calendar, actions, block, occurrence, onEnd, onPick, onEdit, onDelete, notYet }: BodyProps & { block: TodayBlock; occurrence: Occurrence | undefined }) {
  const { status } = block;
  const note = occurrence?.note;
  const project = data.blockProjects[block.blockId];
  const isAhead = status === "planned" || status === "running";
  const canPick = isAhead && project !== undefined && (project.status === "wip" || project.status === "plan");
  return (
    <>
      {status === "pending" && (
        <View style={styles.answers}>
          <Button label="Zrobione" Icon={Check} onPress={() => actions.markDone(block)} containerStyle={styles.grow} />
          <Button kind="quiet" label="Niezrobione" onPress={() => onEnd("move", block)} containerStyle={styles.grow} />
        </View>
      )}
      {status === "running" && <Button label="Zakończ blok" onPress={() => (block.tasksDone < block.tasksTotal ? onEnd("finish", block) : actions.markDone(block))} />}
      {note && (
        <Card style={styles.note}>
          <Txt variant="secondary" color={colors.secondary}>
            Notatka
          </Txt>
          <Txt>{note}</Txt>
        </Card>
      )}
      <Tasks data={data} calendar={calendar} actions={actions} block={block} isAhead={isAhead} />
      <CardList inset={48}>
        {project && <Row key="project" isPlain title={project.title} leading={<View style={[styles.project, { backgroundColor: projectColor(project) }]} />} trailing={<Go text="projekt" />} onPress={() => notYet("Projekty", project.id)} />}
        {canPick && <ActionRow key="pick" label="Dodaj zadania z projektu" Icon={ListPlus} onPress={() => onPick(block)} />}
        <ActionRow key="edit" label="Edytuj" Icon={Pencil} onPress={() => occurrence && onEdit(occurrence)} />
        {status !== "done" && <ActionRow key="move" label="Przenieś na inny termin" Icon={CalendarClock} onPress={() => onEnd("move", block)} />}
        <ActionRow key="delete" label="Usuń" Icon={Trash2} color={colors.danger} onPress={() => occurrence && onDelete(occurrence)} />
      </CardList>
    </>
  );
}

export const projectColor = (project: { status: string; color: number }) => (project.status === "wip" ? (PROJECT_COLORS[project.color]?.col ?? "#a1a1aa") : "#a1a1aa");

function Tasks({ data, calendar, actions, block, isAhead }: Pick<BodyProps, "data" | "calendar" | "actions"> & { block: TodayBlock; isAhead: boolean }) {
  const [title, setTitle] = useState("");
  const add = () => {
    const text = title.trim();
    if (text) void actions.addTask(block, text, () => setTitle((now) => (now.trim() === text ? "" : now)));
  };
  return (
    <CardList inset={54}>
      {itemsOf(data, calendar, block).map((entry) => {
        const task = data.tasks.find((row) => row.id === entry.key);
        // A done task of a project counts there, so it stays
        const canRemove = task && (task.project_task_id === null || (!task.done && isAhead));
        return (
          <View key={entry.key} style={styles.task}>
            <Press accessibilityRole="checkbox" accessibilityState={{ checked: entry.isDone, disabled: !entry.canToggle }} disabled={!entry.canToggle} onPress={() => entry.toggle(actions)} containerStyle={styles.grow} style={[styles.check, canRemove && styles.beforeRemove]}>
              <CheckMark isOn={entry.isDone} />
              <Txt color={entry.isDone ? colors.done : colors.text} style={[styles.grow, entry.isDone && styles.struck]}>
                {entry.title}
              </Txt>
              {(task?.project_task_id || !task) && (
                <Txt variant="secondary" color={colors.secondary}>
                  {task ? "z projektu" : "nawyk"}
                </Txt>
              )}
            </Press>
            {canRemove && (
              <Press accessibilityLabel={`${task.project_task_id ? "Odepnij od bloku" : "Usuń zadanie"}: ${task.title}`} onPress={() => void actions.removeTask(task)} style={styles.icon}>
                <X size={17} color={colors.titleMuted} />
              </Press>
            )}
          </View>
        );
      })}
      <View key="new" style={styles.check}>
        <View style={styles.plus}>
          <Plus size={20} color={colors.chevron} />
        </View>
        <TextInput value={title} onChangeText={setTitle} onSubmitEditing={add} accessibilityLabel="Nowe zadanie" placeholder="Nowe zadanie" placeholderTextColor="#75757c" returnKeyType="done" submitBehavior="submit" maxLength={200} style={styles.input} />
        {title.trim() !== "" && (
          <Press onPress={add} style={styles.add}>
            <Txt variant="bodyStrong" color={colors.link}>
              Dodaj
            </Txt>
          </Press>
        )}
      </View>
    </CardList>
  );
}

const SPORT_KIND = { run: "Bieg", gym: "Siłownia", other: "Inna aktywność" };

function SportBody({ item, sport, onMoveWorkout, onWorkout }: BodyProps & { item: Item; sport: SportItem }) {
  const isDone = item.status === "done";
  const time = isDone && sport.durationS !== null ? formatDuration(sport.durationS) : hoursText(sport.durationMin);
  return (
    <>
      <Facts
        rows={[
          { k: "Rodzaj", v: `${SPORT_KIND[sport.kind]}${sport.templateId && !sport.sessionId ? ", z szablonu" : ""}` },
          ...(sport.kind === "run" && sport.distanceKm !== null ? [{ k: isDone ? "Dystans" : "Plan", v: `${decimal(sport.distanceKm)} km` }] : []),
          { k: "Czas", v: time },
        ]}
      />
      <Footnote>Szczegóły treningu są w module Sport.</Footnote>
      <CardList inset={48}>
        <ActionRow key="workout" label="Przejdź do treningu" Icon={Dumbbell} hasMore onPress={() => onWorkout(sport.key)} />
        {!isDone && <ActionRow key="move" label="Przenieś na inny termin" Icon={CalendarClock} onPress={() => onMoveWorkout(item)} />}
      </CardList>
    </>
  );
}

function TripBody({ actions, event, notYet }: BodyProps & { event: TripEvent }) {
  const { startMin, endMin } = event;
  // Until the new time comes back: the next step counts from it
  const [isSaving, setSaving] = useState(false);
  const resize = async (to: number) => {
    setSaving(true);
    await actions.resizePoint(event, to);
    setSaving(false);
  };
  const length = (endMin ?? 0) - (startMin ?? 0);
  const canChange = event.kind === "point" && startMin !== null && endMin !== null;
  const footnote = !canChange ? "Z rezerwacji w Podróżach. Godziny zmienisz w rezerwacji." : `Z planu wyjazdu. Zmiana tutaj zmienia też plan.${event.guessedEnd ? ` Bez „do” przyjęliśmy ${length === 60 ? "godzinę" : hoursText(length)}.` : ""}`;
  return (
    <>
      {event.rows.length > 0 && <Facts rows={event.rows} />}
      {canChange && (
        <Card style={styles.hours}>
          <View style={styles.grow}>
            <Txt variant="bodyStrong">Godziny</Txt>
            <Txt variant="secondary" color={colors.secondary}>
              {joined(event.time, hoursText(length))}
            </Txt>
          </View>
          <Press accessibilityLabel="Skróć o 15 minut" disabled={isSaving || length <= QUARTER} onPress={() => void resize(Math.max(startMin + QUARTER, endMin - QUARTER))} style={styles.icon}>
            <Minus size={20} color={colors.text} />
          </Press>
          <Press accessibilityLabel="Wydłuż o 15 minut" disabled={isSaving || endMin >= DAY_MIN} onPress={() => void resize(Math.min(DAY_MIN, endMin + QUARTER))} style={styles.icon}>
            <Plus size={20} color={colors.text} />
          </Press>
        </Card>
      )}
      <Footnote>{footnote}</Footnote>
      <CardList inset={48}>
        <ActionRow key="trip" label="Otwórz wyjazd" Icon={Plane} hasMore onPress={() => notYet("Podróże", event.tripId)} />
        <ActionRow key="remove" label="Usuń z Kalendarza" Icon={Trash2} color={colors.danger} onPress={() => void actions.removeTripEntry(event)} />
      </CardList>
    </>
  );
}

export function workoutParts(id: number, { item, data, calendar, actions }: Pick<SheetProps, "data" | "calendar" | "actions"> & { item: Item }): SheetParts {
  const { clock } = data.profile;
  const block = { day: item.day, startMin: item.startMin, durationMin: item.durationMin, tasksDone: 0, tasksTotal: 0 };
  return {
    title: item.title,
    subtitle: joined(capital(dayText(item.day, calendar.today)), timesOf(item, clock)),
    body: <MovePanel key={id} block={block} busy={busyWithout(calendar.busy, block)} day={calendar} clock={clock} onMove={(to) => void actions.moveWorkout(item, to)} />,
  };
}

type PickProps = Pick<SheetProps, "actions"> & { block: TodayBlock; projectId: string; onSaved: () => void };

export function pickParts(id: number, data: LoadedCalendar, props: Omit<PickProps, "projectId">): SheetParts | null {
  const project = data.blockProjects[props.block.blockId];
  return project ? { title: "Zadania z projektu", subtitle: project.title, body: <PickBody {...props} key={id} projectId={project.id} /> } : null;
}

function PickBody({ block, projectId, actions, onSaved }: PickProps) {
  const [options, setOptions] = useState<BlockTaskOption[] | "failed" | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);
  const { blockId, origDate } = block;
  useEffect(() => {
    let isCurrent = true;
    void run("loadBlockTaskOptions", projectId, { blockId, date: origDate }).then((answer) => {
      if (!isCurrent) return;
      const result = answer.ok && "result" in answer && answer.result.ok ? answer.result : null;
      setOptions(result ? result.options.filter((option) => !result.pinned.includes(option.id)) : "failed");
    });
    return () => {
      isCurrent = false;
    };
  }, [projectId, blockId, origDate, attempt]);
  const groups = Array.isArray(options) ? [...new Set(options.map((option) => option.milestone))] : [];
  return (
    <>
      {options === "failed" ? (
        <Card style={styles.failed}>
          <Txt color={colors.secondary}>Nie udało się wczytać zadań. Sprawdź internet i spróbuj ponownie.</Txt>
          <Button
            label="Spróbuj ponownie"
            onPress={() => {
              setOptions(null);
              setAttempt(attempt + 1);
            }}
          />
        </Card>
      ) : (
        <>
          {!options && <Footnote>Wczytuję zadania.</Footnote>}
          {options?.length === 0 && <Footnote>Wszystkie zadania projektu są już zrobione albo w tym bloku.</Footnote>}
          {Array.isArray(options) &&
            groups.map((group) => (
              <View key={group}>
                <Txt variant="secondary" color={colors.secondary} style={styles.group}>
                  {group}
                </Txt>
                <CardList inset={54}>
                  {options
                    .filter((option) => option.milestone === group)
                    .map((option) => {
                      const isOn = chosen.includes(option.id);
                      return (
                        <Row
                          key={option.id}
                          title={option.title}
                          detail={option.sub.replaceAll(" · ", ", ")}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: isOn }}
                          onPress={() => setChosen(isOn ? chosen.filter((id) => id !== option.id) : [...chosen, option.id])}
                          leading={<CheckMark isOn={isOn} />}
                        />
                      );
                    })}
                </CardList>
              </View>
            ))}
          <Button label={chosen.length ? `Dodaj ${tasksText(chosen.length)}` : "Wybierz zadania"} disabled={chosen.length === 0} onPress={() => void actions.pinTasks(block, chosen, onSaved)} />
        </>
      )}
    </>
  );
}

export function Facts({ rows, minHeight = 48 }: { rows: { k: string; v: string }[]; minHeight?: number }) {
  return (
    <CardList>
      {rows.map(({ k, v }) => (
        <View key={k} accessible accessibilityLabel={`${k}: ${v}`} style={[styles.fact, { minHeight }]}>
          <Txt color={colors.secondary}>{k}</Txt>
          <Txt variant="bodyStrong" style={styles.factValue}>
            {v}
          </Txt>
        </View>
      ))}
    </CardList>
  );
}

export const Footnote = ({ children }: { children: string }) => (
  <Txt variant="secondary" color={colors.secondary} style={styles.footnote}>
    {children}
  </Txt>
);

const Go = ({ text }: { text?: string }) => (
  <View style={styles.go}>
    {text && (
      <Txt variant="secondary" color={colors.secondary}>
        {text}
      </Txt>
    )}
    <ChevronRight size={18} color={colors.chevron} />
  </View>
);

export function ActionRow({ label, Icon, color = colors.text, hasMore, onPress }: { label: string; Icon: typeof Plus; color?: string; hasMore?: boolean; onPress: () => void }) {
  return (
    <Press onPress={onPress} style={styles.action}>
      <Icon size={20} color={color} />
      <Txt color={color} style={styles.grow}>
        {label}
      </Txt>
      {hasMore && <Go />}
    </Press>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  answers: { flexDirection: "row", gap: 10 },
  note: { paddingVertical: 12, paddingHorizontal: 18 },
  project: { width: 14, height: 14, borderRadius: 5, marginHorizontal: 3 },
  task: { flexDirection: "row", alignItems: "center" },
  check: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 50, paddingLeft: 16, paddingRight: 12, paddingVertical: 4 },
  beforeRemove: { paddingRight: 0 },
  struck: { textDecorationLine: "line-through", textDecorationColor: "#b4b4ba" },
  icon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  plus: { width: 26, alignItems: "center" },
  input: { flex: 1, minWidth: 0, minHeight: 42, padding: 0, fontFamily: fonts.regular, fontSize: 16, color: colors.text, outlineWidth: 0 },
  add: { minHeight: 44, justifyContent: "center", paddingLeft: 12 },
  hours: { flexDirection: "row", alignItems: "center", minHeight: 54, paddingLeft: 16, paddingRight: 6 },
  failed: { padding: 20, gap: 14 },
  group: { paddingTop: 2, paddingHorizontal: 4, paddingBottom: 8 },
  fact: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16, paddingHorizontal: 16, paddingVertical: 9 },
  factValue: { flexShrink: 1, textAlign: "right", fontVariant: ["tabular-nums"] },
  footnote: { paddingHorizontal: 4 },
  go: { flexDirection: "row", alignItems: "center", gap: 12 },
  action: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 16, paddingVertical: 9 },
});
