import Trash2 from "lucide-react-native/icons/trash-2";
import Trophy from "lucide-react-native/icons/trophy";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";

import { formatDuration, formatKm, formatPace, formatSet, formatVolume, kindOf, plPlural, SET_TYPES, sessionVolume, type SportItem, sportStatus } from "@/features/sport/model";
import { sessionBurn } from "@/features/sport/kcal";
import { runContext } from "@/features/sport/overview-model";

import { Card, CardList, Row } from "~/components/card";
import { Glass } from "~/components/glass";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { BackPill, RoundButtons } from "~/components/round-buttons";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { Numbers } from "~/screens/habits";
import { clockText, joined, weekdayName } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { EFFORTS, planDraft } from "./form-model";
import { EffortBars, Go, LinkRow, Note } from "./look";
import { dayWord, lengthText, monthGenitive, paceOf, secondsOf, type Sport } from "./model";
import { useSport } from "./provider";

export function WorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, sport } = useSport();
  const router = useRouter();
  const item = data.items.find(({ key }) => key === id);
  const back = <BackPill label="Sport" accessibilityLabel="Wróć: Sport" onPress={() => (router.canGoBack() ? router.back() : router.dismissTo("/moduly/sport"))} />;
  if (!item) return <Place title="Trening" lead="Tego treningu już tu nie ma." left={back} />;
  return <Details item={item} back={back} isMissed={sportStatus(item, sport.clock) === "missed"} />;
}

function Details({ item, back, isMissed }: { item: SportItem; back: React.ReactNode; isMissed: boolean }) {
  const { data, sport, actions, remove, openRun, openActivity, openResult, openNext, openPlan, openEntry, notYet } = useSport();
  const router = useRouter();
  const { today } = sport.clock;
  const { clock } = data.profile;
  const navigation = useNavigation();
  // A late answer must not close the screen after this one
  const leave = () => navigation.isFocused() && router.back();
  const edit = () => (item.kind === "gym" ? notYet("Edycja serii") : item.kind === "run" ? openRun(item) : openActivity(item));
  const record = isMissed ? undefined : sport.records.find(({ itemKey }) => itemKey === item.key);
  const next = isMissed ? undefined : sport.visible.find((other) => other.title === item.title && other.date >= today && sportStatus(other, sport.clock) === "planned");
  return (
    <Place
      title={item.title}
      lead={`${weekdayName(item.date)}, ${Number(item.date.slice(8))} ${monthGenitive(item.date)}, ${clockText(item.startMin, clock)}`}
      left={back}
      right={
        <View style={styles.actions}>
          <RoundButtons actions={[{ Icon: Trash2, label: "Usuń", onPress: () => remove([item], `Usunięto trening: ${item.title}`) && leave() }]} />
          {!isMissed && (
            <Press onPress={edit}>
              <Glass radius={22} style={styles.pill}>
                <Txt variant="bodyStrong">Edytuj</Txt>
              </Glass>
            </Press>
          )}
        </View>
      }
    >
      {record && (
        <View style={styles.record}>
          <View style={styles.badge}>
            <Trophy size={13} color="#76510a" />
            <Txt variant="caption" color="#76510a" style={styles.strong}>
              rekord
            </Txt>
          </View>
          <Txt variant="secondary" color={colors.secondary} style={styles.grow}>
            {record.kind === "gym" ? `${record.value}, ${record.label.replace(" · ", ", ")}` : record.label.toLowerCase()}
          </Txt>
        </View>
      )}
      {isMissed ? (
        <Card style={styles.missed}>
          <Txt variant="bodyStrong">Niezrobiony</Txt>
          <Txt variant="secondary" color={colors.secondary}>
            Nie liczy się do celu tygodnia.
          </Txt>
        </Card>
      ) : (
        <Result item={item} />
      )}
      {item.note?.trim() && (
        <>
          <SectionHead title="Notatka" />
          <Card style={styles.note}>
            <Txt>{item.note.trim()}</Txt>
          </Card>
        </>
      )}
      {next && (
        <Card style={styles.next}>
          <Row title={`Następny ${next.title}`} detail={joined(dayWord(next.date, today), clockText(next.startMin, clock))} trailing={<Go />} onPress={() => openEntry({ item: next, status: "planned" })} />
        </Card>
      )}
      <View style={styles.links}>
        <CardList>
          {isMissed && item.date >= today && item.skippedAt && <LinkRow key="restore" label="Przywróć do planu" onPress={() => void actions.restore(item, leave)} />}
          {isMissed && <LinkRow key="move" label="Przenieś na inny dzień" onPress={() => openNext(item, true, leave)} />}
          {isMissed && item.date <= today && <LinkRow key="result" label="Zapisz wynik" onPress={() => openResult(item)} />}
          {!isMissed && <LinkRow key="copy" label="Duplikuj na inny dzień" onPress={() => openPlan(planDraft(sport, { copyOf: item }))} />}
          {!isMissed && item.kind === "gym" && <LinkRow key="template" label="Zapisz jako szablon" onPress={() => notYet("Szablony")} />}
        </CardList>
      </View>
    </Place>
  );
}

const bodyweightOf = (sport: Sport) => new Set(sport.details.exercises.filter(({ bodyweight }) => bodyweight).map(({ id }) => id));

// The workout of the same name before this one
function previousOf(item: SportItem, sport: Sport) {
  const { setsHistory, profile } = sport.details;
  const bodyweight = bodyweightOf(sport);
  const volumeOf = (sessionId: string | null) => sessionVolume(setsHistory.find((session) => session.sessionId === sessionId)?.sets ?? [], bodyweight, profile.weightKg);
  const previous = sport.visible.findLast((other) => other.kind === "gym" && !other.planned && other.title === item.title && (other.date < item.date || (other.date === item.date && other.startMin < item.startMin)));
  return { volume: volumeOf(item.sessionId), previous: previous && { date: previous.date, volume: volumeOf(previous.sessionId) } };
}

function Result({ item }: { item: SportItem }) {
  const { data, sport, notYet } = useSport();
  const sets = data.setsHistory.find(({ sessionId }) => sessionId === item.sessionId)?.sets.toSorted((a, b) => a.exercise_position - b.exercise_position || a.set_no - b.set_no) ?? [];
  const { volume, previous } = previousOf(item, sport);
  const { kcal, missing } = sessionBurn(item, sport.clock, item.weightKg ?? data.profile.weightKg, data.activityKinds);
  const burn = { label: "Kalorie", value: missing ? "–" : `≈ ${kcal}`, note: missing === "weight" ? "podaj wagę w Profilu" : missing ? "brak czasu" : "ponad spoczynek" };
  const kg = (value: number) => `${formatVolume(value)} kg`;

  const cells = () => {
    if (item.kind === "run") {
      const pace = paceOf(item);
      const { avgPaceS } = runContext(sport.visible, data.profile, sport.clock.today, item.key);
      const faster = pace === null || avgPaceS === null ? 0 : Math.round(avgPaceS - pace);
      return [
        { label: "Dystans", value: item.distanceKm === null ? "–" : `${formatKm(item.distanceKm)} km`, note: "" },
        { label: "Czas", value: item.durationS === null ? "–" : formatDuration(item.durationS), note: "" },
        { label: "Tempo", value: pace === null ? "–" : `${formatPace(pace)} /km`, note: pace === null || avgPaceS === null ? "" : faster === 0 ? "jak średnio" : `${Math.abs(faster)} s ${faster > 0 ? "szybciej" : "wolniej"} niż średnio` },
        burn,
      ];
    }
    if (item.kind === "gym") {
      const difference = previous ? volume - previous.volume : 0;
      return [
        volume > 0 ? { label: "Objętość", value: kg(volume), note: previous ? `${difference >= 0 ? "+" : "−"}${kg(Math.abs(difference))}` : "pierwszy raz" } : { label: "Ćwiczenia", value: String(new Set(sets.map(({ exercise_position }) => exercise_position)).size), note: "" },
        { label: "Serie", value: String(sets.length), note: "" },
        { label: "Czas", value: item.endLocal === null ? "–" : lengthText(item.durationMin * 60), note: "" },
        burn,
      ];
    }
    return [{ label: "Czas", value: lengthText(secondsOf(item)), note: "" }, burn, ...(item.distanceKm === null ? [] : [{ label: "Dystans", value: `${formatKm(item.distanceKm)} km`, note: "" }])];
  };
  const most = Math.max(volume, previous?.volume ?? 0);
  return (
    <>
      <Card style={styles.clipped}>
        <Numbers cells={cells()} />
      </Card>
      {sets.length > 0 && (
        <>
          <SectionHead title="Ćwiczenia" />
          <CardList>
            {[...new Set(sets.map(({ exercise_position }) => exercise_position))].map((position) => {
              const own = sets.filter(({ exercise_position }) => exercise_position === position);
              const exercise = data.exercises.find(({ id }) => id === own[0].exercise_id);
              if (!exercise) return null;
              return (
                <Press key={position} accessibilityLabel={`Ćwiczenie: ${exercise.name}, ${plPlural(own.length, "seria", "serie", "serii")}`} onPress={() => notYet("Ćwiczenia")} style={styles.exercise}>
                  <View style={styles.grow}>
                    <Txt variant="bodyStrong">{exercise.name}</Txt>
                    <View style={styles.sets}>
                      {own.map((set) => {
                        const mark = SET_TYPES.find(({ value }) => value === set.set_type)?.label;
                        return (
                          <View key={set.id} style={styles.set}>
                            {mark && (
                              <Txt variant="secondary" color="#8a5a0c" style={styles.bold}>
                                {mark}
                              </Txt>
                            )}
                            <Txt variant="secondary" style={styles.numeric}>
                              {formatSet(set, kindOf(exercise)) ?? "–"}
                            </Txt>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                  <Go />
                </Press>
              );
            })}
          </CardList>
          {sets.some(({ set_type }) => set_type === "W" || set_type === "D") && (
            <View style={styles.hint}>
              <Note>R to rozgrzewka, nie liczy się do objętości. D to drop set.</Note>
            </View>
          )}
        </>
      )}
      {previous && most > 0 && (
        <>
          <SectionHead title="Objętość" />
          <Card style={styles.volumes}>
            <Volume text={kg(volume)} part={volume / most} color="#8a99ad" />
            <Volume text={kg(previous.volume)} part={previous.volume / most} color="#d3dae3" />
            <Txt variant="secondary" color={colors.secondary}>{`poprzednio, ${dayWord(previous.date, sport.clock.today)}`}</Txt>
          </Card>
        </>
      )}
      {item.difficulty !== null && (
        <>
          <SectionHead title="Wysiłek" />
          <Card style={styles.effort}>
            <View>
              <Txt variant="heading">{item.difficulty} z 10</Txt>
              <Txt variant="secondary" color={colors.secondary}>
                {EFFORTS[item.difficulty]}
              </Txt>
            </View>
            <EffortBars value={item.difficulty} />
          </Card>
        </>
      )}
    </>
  );
}

const Volume = ({ text, part, color }: { text: string; part: number; color: string }) => (
  <View style={styles.volume}>
    <View style={styles.grow}>
      <View style={[styles.bar, { width: `${part * 100}%`, backgroundColor: color }]} />
    </View>
    <Txt variant="bodyStrong" style={styles.numeric}>
      {text}
    </Txt>
  </View>
);

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  strong: { fontFamily: fonts.semibold },
  bold: { fontFamily: fonts.bold },
  numeric: { fontVariant: ["tabular-nums"] },
  actions: { flexDirection: "row", gap: 8 },
  pill: { height: 44, justifyContent: "center", paddingHorizontal: 18 },
  clipped: { overflow: "hidden" },
  record: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 4, paddingBottom: 14 },
  badge: { height: 22, borderRadius: 11, flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 7, paddingRight: 9, backgroundColor: "#fbf0d3" },
  missed: { paddingVertical: 18, paddingHorizontal: 20, gap: 2 },
  note: { paddingVertical: 14, paddingHorizontal: 16 },
  next: { marginTop: 28 },
  links: { marginTop: 28 },
  exercise: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingTop: 13, paddingRight: 12, paddingBottom: 14, paddingLeft: 16 },
  sets: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingTop: 8 },
  set: { height: 30, borderRadius: 10, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#f2f2f1" },
  hint: { paddingTop: 10 },
  volumes: { padding: 16, gap: 8 },
  volume: { flexDirection: "row", alignItems: "center", gap: 12 },
  bar: { height: 14, borderRadius: 7 },
  effort: { padding: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});
