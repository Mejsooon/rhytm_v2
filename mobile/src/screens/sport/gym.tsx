import Check from "lucide-react-native/icons/check";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import NotebookPen from "lucide-react-native/icons/notebook-pen";
import Play from "lucide-react-native/icons/play";
import Plus from "lucide-react-native/icons/plus";
import Trophy from "lucide-react-native/icons/trophy";
import X from "lucide-react-native/icons/x";
import { Redirect, useNavigation, useRouter } from "expo-router";
import { memo, useEffect, useEffectEvent, useRef, useState } from "react";
import { BackHandler, type ScrollViewInstance, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";

import { plPlural, setLabels, SET_TYPES } from "@/features/sport/model";

import { Card } from "~/components/card";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { RoundButtons } from "~/components/round-buttons";
import { Txt } from "~/components/text";
import { changeGym, currentGym, setGym, useGym } from "~/data/workouts";
import { useGymInFront } from "~/push/rest-alert";
import { capital, clockText, joined } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { useSeconds } from "./gym-bar";
import { addSet, amountOf, changeExercise, copyPrevious, describeSet, doneCount, type Field, type Gym, hasContent, hasLoad, isTimed, loadText, nextType, type Place as At, recordAt, removeSet, resultText, setsOf, startStopwatch, tick, tidy, tidyAll, timer } from "./gym-model";
import { type Cursor, Pad, PAD_SPACE, RestBar, Stopwatch, STOPWATCH_SPACE } from "./gym-pad";
import { dayWord, lengthText } from "./model";
import { useSport } from "./provider";

// The last one while the screen slides away after the end
export function useLastGym(): Gym | null {
  const gym = useGym();
  const [last, setLast] = useState(gym);
  if (gym && gym !== last) setLast(gym);
  return gym ?? last;
}

export function GymScreen() {
  const gym = useLastGym();
  return gym ? <Workout gym={gym} /> : <Redirect href="/moduly/sport" />;
}

type Row = React.ComponentRef<typeof View>;
const keyOf = ({ exercise, set }: At) => `${exercise}-${set}`;

function Workout({ gym }: { gym: Gym }) {
  const { data, sport, openFinish, openDiscard, openExercises } = useSport();
  const router = useRouter();
  const navigation = useNavigation();
  const { height } = useWindowDimensions();
  const [cursor, setCursor] = useState<Cursor | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const view = useRef<ScrollViewInstance>(null);
  const y = useRef(0);
  const rows = useRef(new Map<string, Row>());
  const { mode, title, day, startMin, minutes, exercises, rest, stopwatch } = gym;
  const isLive = mode === "live";
  const all = setsOf(gym).length;
  const done = doneCount(gym);
  const amount = amountOf(gym, data);
  useGymInFront();

  useEffect(() => changeGym(tidyAll), []);

  const move = (next: Cursor | null) => {
    if (cursor && (!next || keyOf(next) !== keyOf(cursor) || next.field !== cursor.field)) changeGym((open) => tidy(open, cursor));
    setCursor(next);
  };
  const leave = () => {
    move(null);
    if (!isLive && hasContent(gym)) return openDiscard();
    if (router.canGoBack()) router.back();
    else router.dismissTo("/moduly/sport");
    if (!isLive) setGym(null);
  };
  const goBack = useEffectEvent(() => {
    if (!navigation.isFocused()) return false;
    if (cursor) move(null);
    else leave();
    return true;
  });
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => goBack());
    return () => back.remove();
  }, []);

  // The row being filled in stays above the keypad or the stopwatch
  const shown = cursor ? keyOf(cursor) : stopwatch ? keyOf(stopwatch) : null;
  const space = cursor ? PAD_SPACE : STOPWATCH_SPACE;
  useEffect(() => {
    if (!shown) return;
    const timeout = setTimeout(() => rows.current.get(shown)?.measureInWindow((_x, top, _width, rowHeight) => {
      const over = top + rowHeight - (height - space);
      if (over > 0) view.current?.scrollTo({ y: y.current + over, animated: true });
    }), 40);
    return () => clearTimeout(timeout);
  }, [shown, space, height]);

  const check = (at: At) => {
    const next = tick(cursor ? tidy(gym, cursor) : gym, at, Date.now());
    if (typeof next === "string") return stopwatch ? undefined : move({ ...at, field: next, isFresh: true });
    setCursor(null);
    setGym(next);
  };
  const finishSet = () => {
    if (!cursor) return;
    const tidied = tidy(gym, cursor);
    // Changed after it was done: nothing to tick again
    if (tidied.exercises[cursor.exercise].sets[cursor.set].isDone) return move(null);
    check(cursor);
  };
  const actions: Actions = {
    onRow: (at, row) => void (row ? rows.current.set(keyOf(at), row) : rows.current.delete(keyOf(at))),
    onField: (at, field) => !stopwatch && move({ ...at, field, isFresh: true }),
    onTick: check,
    onStart(at) {
      if (stopwatch) return;
      move(null);
      changeGym((open) => startStopwatch(open, at, Date.now()));
    },
  };

  return (
    <Place
      title={title}
      lead={isLive ? undefined : joined(capital(dayWord(day, sport.clock.today)), clockText(startMin, data.profile.clock), lengthText(minutes * 60))}
      left={<RoundButtons actions={[isLive ? { Icon: ChevronDown, label: "Zwiń trening", onPress: leave } : { Icon: X, label: mode === "edit" ? "Anuluj zmiany" : "Zamknij wpis", onPress: leave }]} />}
      right={
        <Press
          disabled={done === 0 || stopwatch !== null}
          onPress={() => {
            move(null);
            // The field just left may have been the only result
            if (doneCount(currentGym() ?? gym) > 0) openFinish();
          }}
          style={styles.finish}
        >
          <Txt variant="bodyStrong" color="#ffffff">
            {isLive ? "Zakończ" : "Zapisz"}
          </Txt>
        </Press>
      }
      scroll={{
        view,
        onMove(next) {
          y.current = next;
        },
      }}
      bottomSpace={cursor ? 440 : stopwatch ? 330 : 150}
      overlay={
        cursor ? (
          <Pad
            gym={gym}
            cursor={cursor}
            onMove={move}
            onDone={finishSet}
            onRemove={() => {
              setCursor(null);
              changeGym((open) => removeSet(open, cursor));
            }}
          />
        ) : stopwatch ? (
          <Stopwatch gym={gym} data={data} />
        ) : (
          rest && <RestBar rest={rest} />
        )
      }
    >
      <View style={styles.numbers}>
        <NumberCell value={isLive ? <Elapsed since={gym.startedAt} /> : timer(minutes * 60)} label="czas" />
        <NumberCell value={amount.value} label={amount.label} />
        <NumberCell value={`${done} z ${all}`} label="serie" />
      </View>
      {exercises.length === 0 && (
        <Card style={styles.empty}>
          <Txt variant="bodyStrong">Trening bez szablonu</Txt>
          <Txt variant="secondary" color={colors.secondary}>
            Dodaj pierwsze ćwiczenie, a podpowiemy wynik z ostatniego razu.
          </Txt>
        </Card>
      )}
      <View style={styles.exercises}>
        {exercises.map((exercise, i) => (
          <Exercise
            key={exercise.name}
            gym={gym}
            index={i}
            record={recordAt(gym, i, data)}
            cursor={cursor?.exercise === i ? cursor : null}
            isNoteOpen={notes.includes(exercise.name)}
            onNote={() => setNotes((open) => (open.includes(exercise.name) ? open.filter((name) => name !== exercise.name) : [...open, exercise.name]))}
            {...actions}
          />
        ))}
      </View>
      <Press
        onPress={() => {
          move(null);
          openExercises("gym");
        }}
        containerStyle={styles.addPlace}
        style={styles.add}
      >
        <Plus size={18} color={colors.text} strokeWidth={2.5} />
        <Txt variant="bodyStrong">Dodaj ćwiczenie</Txt>
      </Press>
    </Place>
  );
}

const Elapsed = ({ since }: { since: number }) => timer((useSeconds() - since) / 1000);
const NumberCell = ({ value, label }: { value: React.ReactNode; label: string }) => (
  <View style={styles.cell}>
    <Txt numberOfLines={1} adjustsFontSizeToFit style={styles.number}>
      {value}
    </Txt>
    <Txt variant="secondary" color={colors.secondary} numberOfLines={1}>
      {label}
    </Txt>
  </View>
);

type Actions = { onRow: (at: At, row: Row | null) => void; onField: (at: At, field: Field) => void; onTick: (at: At) => void; onStart: (at: At) => void };
type ExerciseProps = Actions & { gym: Gym; index: number; record: number; cursor: Cursor | null; isNoteOpen: boolean; onNote: () => void };

const Exercise = memo(function Exercise({ gym, index, record, cursor, isNoteOpen, onNote, ...actions }: ExerciseProps) {
  const { name, kind, target, restS, note, sets } = gym.exercises[index];
  const labels = setLabels(sets.map(({ type }) => ({ set_type: type })));
  const meta = [target ? `${sets.length} × ${target}` : "", `przerwa ${timer(restS)}`].filter(Boolean).join(", ") + (note.trim() && !isNoteOpen ? `. ${note.trim()}` : "");
  return (
    <Card style={styles.exercise}>
      <View style={styles.head}>
        <View style={styles.about}>
          <Txt accessibilityRole="header" style={styles.name}>
            {name}
          </Txt>
          <Txt variant="secondary" color={colors.secondary}>
            {meta}
          </Txt>
        </View>
        <Press accessibilityLabel={`Notatka: ${name}`} accessibilityState={{ expanded: isNoteOpen }} onPress={onNote} style={styles.noteButton}>
          <NotebookPen size={19} color={colors.text} />
        </Press>
      </View>
      {isNoteOpen && (
        <TextInput accessibilityLabel={`Notatka do ćwiczenia: ${name}`} placeholder="Notatka do ćwiczenia" placeholderTextColor="#75757c" autoComplete="off" maxLength={500} value={note} onChangeText={(text) => changeGym((open) => changeExercise(open, index, { note: text }))} style={styles.note} />
      )}
      <View style={[styles.row, styles.labels]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Head style={styles.type}>seria</Head>
        <Head style={styles.previous}>poprzednio</Head>
        <Head style={kind === "bw" ? styles.none : styles.load}>{kind === "wbw" ? "+ kg" : kind === "dist" ? "km" : kind === "dur" ? "" : "kg"}</Head>
        <Head style={kind === "bw" || (kind === "dur" && gym.mode !== "live") ? styles.wide : styles.result}>{isTimed(kind) ? "czas" : "powt."}</Head>
        <View style={styles.tick} />
      </View>
      {sets.map((set, i) => (
        <SetRow key={i} gym={gym} at={{ exercise: index, set: i }} label={labels[i]} isRecord={record === i} active={cursor?.set === i ? cursor.field : null} {...actions} />
      ))}
      <Press accessibilityLabel={`Dodaj serię: ${name}`} onPress={() => changeGym((open) => addSet(open, index))} style={styles.addSet}>
        <Plus size={17} color={colors.greenDark} strokeWidth={2.5} />
        <Txt color={colors.greenDark} style={styles.addSetText}>
          Dodaj serię
        </Txt>
      </Press>
    </Card>
  );
});

const Head = ({ children, style }: { children: string; style: object }) => (
  <Txt variant="caption" color={colors.secondary} style={[styles.headText, style]}>
    {children}
  </Txt>
);

const TYPE_COLORS = { N: colors.closeIcon, W: "#8a5a0c", D: "#2b437f", F: colors.danger };

function SetRow({ gym, at, label, isRecord, active, onRow, onField, onTick, onStart }: Actions & { gym: Gym; at: At; label: string; isRecord: boolean; active: Field | null }) {
  const { name, kind, sets } = gym.exercises[at.exercise];
  const { type, load, result, isDone, previous } = sets[at.set];
  const number = at.set + 1;
  const isLiveTime = kind === "dur" && gym.mode === "live";
  const before = previous && describeSet(kind, previous.load, previous.result);
  const loadLabel = kind === "dist" ? "Dystans, km" : kind === "wbw" ? "Obciążenie, kg" : "Ciężar, kg";
  const about = `${name}, seria ${number}`;
  return (
    <View ref={(row) => onRow(at, row)} collapsable={false} style={[styles.row, styles.set, isDone && styles.done]}>
      <Press accessibilityLabel={`${about}, rodzaj: ${SET_TYPES.find(({ value }) => value === type)?.name}. Zmień`} onPress={() => changeGym((open) => nextType(open, at))} containerStyle={styles.type} style={styles.center}>
        <Txt variant="bodyStrong" color={TYPE_COLORS[type]}>
          {label}
        </Txt>
      </Press>
      <Press disabled={!previous} accessibilityLabel={before ? `${about}: przepisz poprzednią, ${before}${isRecord ? ", rekord" : ""}` : `${about}: brak poprzedniej serii`} onPress={() => changeGym((open) => copyPrevious(open, at))} containerStyle={styles.previous} style={[styles.center, styles.solid]}>
        {isRecord ? (
          <View style={styles.record}>
            <Trophy size={13} color="#76510a" />
            <Txt variant="caption" color="#76510a" style={styles.recordText}>
              rekord
            </Txt>
          </View>
        ) : (
          <Txt color={colors.secondary} numberOfLines={1} adjustsFontSizeToFit style={styles.before}>
            {before ?? "–"}
          </Txt>
        )}
      </Press>
      {hasLoad(kind) && <Cell label={`${about}, ${loadLabel}`} text={load} hint={previous ? loadText(previous.load) : kind === "dist" ? "km" : "kg"} isDone={isDone} isActive={active === "load"} style={styles.load} onPress={() => onField(at, "load")} />}
      {isLiveTime &&
        (isDone ? (
          <View style={styles.load} />
        ) : (
          <Press accessibilityLabel={`${about}: włącz stoper`} onPress={() => onStart(at)} containerStyle={styles.load} style={styles.start}>
            <Play size={16} color={colors.greenDark} strokeWidth={2.25} />
            <Txt color={colors.greenDark} style={styles.startText}>
              Start
            </Txt>
          </Press>
        ))}
      <Cell label={`${about}, ${isTimed(kind) ? "czas" : "powtórzenia"}`} text={result} hint={previous ? resultText(kind, previous.result) : isTimed(kind) ? "0:00" : "powt."} isDone={isDone} isActive={active === "result"} style={hasLoad(kind) || isLiveTime ? styles.result : styles.wide} onPress={() => onField(at, "result")} />
      <Press accessibilityRole="checkbox" accessibilityLabel={`${about}: zrobiona`} accessibilityState={{ checked: isDone }} onPress={() => onTick(at)} containerStyle={styles.tick} style={styles.center}>
        <View style={[styles.mark, isDone && styles.marked]}>{isDone && <Check size={18} color="#ffffff" strokeWidth={3} />}</View>
      </Press>
    </View>
  );
}

function Cell({ label, text, hint, isDone, isActive, style, onPress }: { label: string; text: string; hint: string; isDone: boolean; isActive: boolean; style: object; onPress: () => void }) {
  return (
    <Press accessibilityLabel={`${label}: ${text || "puste"}`} accessibilityState={{ selected: isActive }} onPress={onPress} containerStyle={style} style={[styles.field, isDone && styles.fieldDone, isActive && styles.fieldOn]}>
      <Txt color={text ? colors.text : "#77777f"} numberOfLines={1} adjustsFontSizeToFit style={[styles.value, !text && styles.hint]}>
        {text || hint}
      </Txt>
    </Press>
  );
}

export const setsText = (count: number) => plPlural(count, "seria", "serie", "serii");

const styles = StyleSheet.create({
  finish: { height: 44, borderRadius: 22, paddingHorizontal: 18, justifyContent: "center", backgroundColor: colors.text },
  numbers: { flexDirection: "row", gap: 8, paddingHorizontal: 4, paddingBottom: 16, marginTop: -4 },
  cell: { flex: 1, minWidth: 0 },
  number: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, letterSpacing: -0.57, fontVariant: ["tabular-nums"] },
  empty: { paddingVertical: 18, paddingHorizontal: 20, marginBottom: 12 },
  exercises: { gap: 12 },
  exercise: { overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "flex-start", paddingTop: 6, paddingRight: 6, paddingLeft: 16 },
  about: { flex: 1, minWidth: 0, paddingTop: 8, paddingBottom: 6 },
  name: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22 },
  noteButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  note: { height: 44, paddingHorizontal: 16, paddingVertical: 0, fontFamily: fonts.regular, fontSize: 16, color: colors.text, outlineWidth: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6 },
  labels: { height: 28 },
  headText: { textAlign: "center" },
  set: { height: 52 },
  done: { backgroundColor: "#eaf2ec" },
  type: { width: 44 },
  previous: { flex: 1, minWidth: 0 },
  load: { width: 78 },
  result: { width: 64 },
  wide: { width: 146 },
  none: { display: "none" },
  tick: { width: 50 },
  center: { height: 48, alignItems: "center", justifyContent: "center" },
  // "–" is not a turned-off button
  solid: { opacity: 1 },
  before: { fontSize: 15, lineHeight: 20, fontVariant: ["tabular-nums"] },
  record: { height: 22, borderRadius: 11, paddingHorizontal: 8, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#fbf0d3" },
  recordText: { fontFamily: fonts.semibold },
  field: { height: 44, borderRadius: 12, paddingHorizontal: 4, alignItems: "center", justifyContent: "center", backgroundColor: "#f2f2f1" },
  fieldDone: { backgroundColor: "rgba(255,255,255,0.75)" },
  fieldOn: { backgroundColor: colors.card, boxShadow: `inset 0 0 0 2px ${colors.text}` },
  value: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22, fontVariant: ["tabular-nums"] },
  hint: { fontFamily: fonts.medium },
  start: { height: 44, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, backgroundColor: "#e4efe6" },
  startText: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  mark: { width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderColor: colors.outline, alignItems: "center", justifyContent: "center" },
  marked: { borderWidth: 0, backgroundColor: colors.green },
  addSet: { height: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  addSetText: { fontFamily: fonts.medium },
  addPlace: { paddingTop: 14 },
  add: { minHeight: 50, borderRadius: 25, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: "#e9e9e8" },
});
