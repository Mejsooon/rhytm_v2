import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";

import type { Range } from "@/features/sport/exercise-stats";
import type { CatalogItem } from "@/features/sport/library";
import { isBodyweightKind, plPlural } from "@/features/sport/model";

import { run } from "~/auth/session";
import { Card, CardList, Row } from "~/components/card";
import { Chip, Segments } from "~/components/choices";
import { Glass } from "~/components/glass";
import { heights, LineChart } from "~/components/line-chart";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { BackPill } from "~/components/round-buttons";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { Toggle } from "~/components/toggle";
import { useSend } from "~/data/use-send";
import { currentGym } from "~/data/workouts";
import { joined } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { chartOf, exerciseMeta, exerciseStats, findExercise, isUsed, type MeasureKey, nextWith, restOf, shortDay } from "./exercise-model";
import { Chips } from "./form-parts";
import { loadText, timer } from "./gym-model";
import { Go, LinkRow, Note, RecordBadge, RecordRows } from "./look";
import { useSport } from "./provider";

const RANGES: [Range, string][] = [["3m", "3 miesiące"], ["6m", "6 miesięcy"], ["all", "Wszystko"]];
const FIRST_ROWS = 4;

export function ExerciseScreen() {
  const { id, from = "Ćwiczenia" } = useLocalSearchParams<{ id: string; from?: string }>();
  const { data } = useSport();
  const router = useRouter();
  const back = <BackPill label={from} accessibilityLabel={`Wróć: ${from}`} onPress={() => (router.canGoBack() ? router.back() : router.dismissTo("/moduly/sport/cwiczenia"))} />;
  const exercise = findExercise(data, id);
  if (!exercise) return <Place title="Ćwiczenie" lead="Tego ćwiczenia już tu nie ma." left={back} />;
  return <Details key={id} exercise={exercise} back={back} />;
}

function Details({ exercise, back }: { exercise: CatalogItem; back: React.ReactNode }) {
  const { data, refresh, openExercise, removeExercise } = useSport();
  const router = useRouter();
  const navigation = useNavigation();
  const toast = useToast();
  const { submit, undoing } = useSend(refresh, "Nie wiadomo, czy zmiana się zapisała. Sprawdź na liście ćwiczeń.");
  const { id, name, group, equipment, hidden, own, note } = exercise;
  const isInOpenGym = id !== null && (currentGym()?.exercises.some((one) => one.id === id) ?? false);
  const canDelete = own && !isUsed(data, id) && !isInOpenGym;

  const hide = (isHidden: boolean) => run("setExerciseHidden", id ? { id } : { name }, isHidden);
  const toggleHidden = () => void submit(() => hide(!hidden), () => toast(`${hidden ? "Przywrócono" : "Ukryto"}: ${name}`, () => undoing(() => hide(hidden))));
  return (
    <Place
      title={name}
      lead={joined(exerciseMeta({ ...exercise, own: false }, true), `przerwa ${timer(restOf(exercise))}`)}
      left={back}
      right={
        <Press onPress={() => openExercise({ into: null, name, group, equipment, item: exercise })}>
          <Glass radius={22} style={styles.pill}>
            <Txt variant="bodyStrong">Edytuj</Txt>
          </Glass>
        </Press>
      }
    >
      {note.trim() !== "" && (
        <Card style={styles.note}>
          <Txt variant="secondary" color={colors.secondary}>
            Notatka
          </Txt>
          <Txt>{note.trim()}</Txt>
        </Card>
      )}
      <Progress exercise={exercise} />
      <View style={styles.links}>
        <CardList>
          {canDelete ? (
            <LinkRow label="Usuń ćwiczenie" isDanger onPress={() => removeExercise(exercise) && navigation.isFocused() && router.back()} />
          ) : (
            <LinkRow label={hidden ? "Przywróć na listę" : "Ukryj z wyboru"} onPress={toggleHidden} />
          )}
        </CardList>
      </View>
    </Place>
  );
}

function Progress({ exercise }: { exercise: CatalogItem }) {
  const { data, sport, openEntry } = useSport();
  const { today } = sport.clock;
  const { weightKg } = data.profile;
  const [range, setRange] = useState<Range>("3m");
  const [chosen, setChosen] = useState<MeasureKey | null>(null);
  const [withBody, setWithBody] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [isLong, setLong] = useState(false);
  const stats = useMemo(() => exerciseStats(exercise, data, withBody), [exercise, data, withBody]);
  if (stats.sessions.length === 0)
    return (
      <Card style={styles.never}>
        <Txt style={styles.neverTitle}>Jeszcze nie ćwiczone</Txt>
        <Txt variant="secondary" color={colors.secondary}>
          Dodaj je do szablonu albo treningu.
        </Txt>
      </Card>
    );
  const { measure, points, change, shown } = chartOf(stats, chosen, range, today);
  const point = picked === null ? undefined : points[picked];
  const history = stats.history.filter(({ id }) => shown.has(id));
  const rows = isLong ? history : history.slice(0, FIRST_ROWS);
  const next = nextWith(exercise, data, sport, stats.sessions);
  const value = (point ?? points.at(-1))?.value;
  const text = value === undefined ? "–" : measure.format(value);
  const about = point ? joined(shortDay(point.day, today), history.find(({ id }) => id === point.id)?.text) : measure.caption;
  const reset = () => setPicked(null);
  return (
    <>
      <View style={styles.block}>
        <Chips label="Okres">
          {RANGES.map(([key, label]) => (
            <Chip
              key={key}
              role="radio"
              isWhite
              label={label}
              isOn={key === range}
              onPress={() => {
                setRange(key);
                reset();
              }}
            />
          ))}
        </Chips>
      </View>
      {stats.measures.length > 1 && (
        <View style={styles.block}>
          <Segments
            label="Wykres"
            options={stats.measures.map(({ key, label }) => ({ value: key, label }))}
            value={measure.key}
            onChange={(key) => {
              setChosen(key);
              reset();
            }}
          />
        </View>
      )}
      <Card style={styles.chart}>
        <Txt style={styles.value}>{text}</Txt>
        <Txt variant="secondary" color={colors.secondary}>
          {about}
        </Txt>
        {points.length > 0 && (
          <>
            <View style={styles.line}>
              <LineChart
                tops={heights(points.map((one) => one.value), measure.isLessBetter)}
                color="#334155"
                picked={picked}
                onPick={setPicked}
                label={`Wykres: ${plPlural(points.length, "trening", "treningi", "treningów")}, od ${measure.format(points[0].value)} do ${measure.format(points.at(-1)!.value)}`}
                value={`${text}, ${about}`}
              />
            </View>
            <View style={styles.dates}>
              <Txt variant="secondary" color={colors.secondary}>
                {shortDay(points[0].day, today)}
              </Txt>
              <Txt variant="secondary" color={colors.greenDark} style={styles.strong}>
                {change}
              </Txt>
              <Txt variant="secondary" color={colors.secondary}>
                {points.length > 1 ? shortDay(points.at(-1)!.day, today) : ""}
              </Txt>
            </View>
          </>
        )}
      </Card>
      {next && (
        <Card style={styles.card}>
          <Row title={next.title} detail={next.detail} trailing={<Go />} onPress={() => openEntry({ item: next.item, status: "planned" })} />
        </Card>
      )}
      {isBodyweightKind(exercise.kind) && (
        <Card style={styles.card}>
          <Toggle
            inCard
            isStrong
            label="Z masą ciała"
            detail={weightKg === null ? "Podaj wagę w Profilu, żeby ją doliczyć." : `${loadText(weightKg)} kg z Twojego profilu`}
            disabled={weightKg === null}
            isOn={withBody && weightKg !== null}
            onChange={(isOn) => {
              setWithBody(isOn);
              setChosen(null);
              reset();
            }}
          />
        </Card>
      )}
      <SectionHead title="Rekordy" />
      <RecordRows records={stats.records.map((record) => ({ ...record, day: shortDay(record.day, today) }))} />
      <SectionHead title="Historia" />
      <CardList>
        {rows.map(({ id, text: set, detail, day, isRecord }) => (
          <Row
            key={id}
            title={set}
            detail={detail || undefined}
            trailing={
              <>
                {isRecord && <RecordBadge />}
                <Txt variant="secondary" color={colors.secondary}>
                  {shortDay(day, today)}
                </Txt>
              </>
            }
          />
        ))}
        {rows.length < history.length && (
          <Press key="all" onPress={() => setLong(true)} style={styles.all}>
            <Txt color={colors.link} style={styles.medium}>{`Pokaż wszystkie ${history.length}`}</Txt>
          </Press>
        )}
      </CardList>
      {stats.hasWeights && (
        <View style={styles.hint}>
          <Note>1RM liczymy z najlepszej serii: ciężar × (1 + powtórzenia ÷ 30). Rozgrzewki pomijamy.</Note>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  strong: { fontFamily: fonts.semibold },
  medium: { fontFamily: fonts.medium },
  pill: { height: 44, justifyContent: "center", paddingHorizontal: 18 },
  note: { paddingVertical: 14, paddingHorizontal: 16, marginBottom: 12 },
  never: { paddingVertical: 18, paddingHorizontal: 20 },
  neverTitle: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.6 },
  block: { paddingBottom: 12 },
  chart: { padding: 16 },
  value: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 36, letterSpacing: -0.8, fontVariant: ["tabular-nums"] },
  line: { paddingTop: 10, paddingBottom: 4 },
  dates: { flexDirection: "row", justifyContent: "space-between" },
  card: { marginTop: 12 },
  all: { minHeight: 52, justifyContent: "center", paddingHorizontal: 16 },
  hint: { paddingTop: 10 },
  links: { marginTop: 28 },
});
