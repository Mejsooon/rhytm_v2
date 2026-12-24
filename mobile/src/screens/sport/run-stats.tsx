import Plus from "lucide-react-native/icons/plus";
import { useRouter } from "expo-router";
import { useId, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Defs, Line, Pattern, Rect } from "react-native-svg";

import { formatKm, formatPace, sportStatus } from "@/features/sport/model";
import { runStats } from "@/features/sport/run-stats-model";
import { inMonthOf } from "@/features/sport/stats-model";
import { formatNumber } from "@/features/sport/week-model";

import { Card, CardList, Row } from "~/components/card";
import { Chip } from "~/components/choices";
import { heights, LabeledLine } from "~/components/line-chart";
import { Place } from "~/components/place";
import { BackPill, RoundButtons } from "~/components/round-buttons";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { Numbers } from "~/screens/habits";
import { capital, clockText, joined } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { Chips } from "./form-parts";
import { Go, Note, RecordRows, WorkoutRow } from "./look";
import { dayWord, kmText, monthTitle } from "./model";
import { useSport } from "./provider";
import { runNumbers } from "./run-numbers";

const LAST = 7;
const RUN = "#dd9468";
const RECORDS = ["Najwięcej w tygodniu", "Najszybsze 10 km"];
// More labels would run into each other
const MOST_LABELS = 7;

export function RunScreen() {
  const { data, sport, openRun, openEntry } = useSport();
  const router = useRouter();
  const [isEasy, setEasy] = useState(false);
  const { clock, visible } = sport;
  const { today } = clock;
  const stats = runStats(visible, data.profile, clock, false);
  const { points } = isEasy ? runStats(visible, data.profile, clock, true).pace : stats.pace;
  const { next, weeks, kinds } = stats;
  const records = stats.records.filter(({ label }) => RECORDS.includes(label)).map(({ label, value, when }) => ({ label, value, day: when }));
  const runs = stats.rows.map((item) => ({ item, status: sportStatus(item, clock) })).filter(({ status }) => status === "done");
  const most = Math.max(...kinds.map(({ km }) => km));
  const isLabeled = (i: number) => points.length <= MOST_LABELS || points[i].best || i === 0 || i === points.length - 1;
  return (
    <Place
      title="Bieg"
      lead={`${monthTitle(today).toLowerCase()} ${today.slice(0, 4)}`}
      left={<BackPill label="Sport" accessibilityLabel="Wróć: Sport" onPress={() => router.dismissTo("/moduly/sport")} />}
      right={<RoundButtons actions={[{ Icon: Plus, label: "Zapisz bieg", onPress: () => openRun(null) }]} />}
    >
      <Card style={styles.clipped}>
        <Numbers cells={runNumbers(sport, stats.pace.avgS)} />
      </Card>
      {next && (
        <Card style={styles.next}>
          <Row title={`Następny bieg: ${next.title}`} detail={joined(dayWord(next.date, today), clockText(next.startMin, data.profile.clock), next.distanceKm !== null && `plan ${kmText(next.distanceKm)}`)} trailing={<Go />} onPress={() => openEntry({ item: next, status: "planned" })} />
        </Card>
      )}
      <SectionHead title="Kilometry w tygodniu" />
      <Weeks weeks={weeks} goal={data.profile.kmGoalOn && data.profile.weeklyKmGoal > 0 ? data.profile.weeklyKmGoal : null} />
      {stats.pace.points.length > 0 && (
        <>
          <SectionHead title="Tempo" />
          <View style={styles.filters}>
            <Chips label="Które biegi">
              <Chip role="radio" isWhite label="Wszystkie" isOn={!isEasy} onPress={() => setEasy(false)} />
              <Chip role="radio" isWhite label="Spokojne" isOn={isEasy} onPress={() => setEasy(true)} />
            </Chips>
          </View>
          {points.length > 0 ? (
            <>
              <Card style={styles.pace}>
                <LabeledLine
                  tops={heights(points.map(({ paceS }) => paceS), true)}
                  labels={points.map(({ paceS }, i) => (isLabeled(i) ? formatPace(paceS) : ""))}
                  line="#eab999"
                  dot={RUN}
                  about={`Tempo kolejnych biegów: ${points.map(({ paceS }) => formatPace(paceS)).join(", ")}`}
                />
                <View style={styles.dates}>
                  {points.map(({ item }, i) => (
                    <Txt key={item.key} variant="secondary" color={colors.secondary} numberOfLines={1} style={styles.date}>
                      {points.length <= MOST_LABELS || i === 0 || i === points.length - 1 ? `${Number(item.date.slice(8))}.${item.date.slice(5, 7)}` : ""}
                    </Txt>
                  ))}
                </View>
              </Card>
              <View style={styles.hint}>
                <Note>Wyżej znaczy szybciej, w minutach na kilometr.</Note>
              </View>
            </>
          ) : (
            <Txt color={colors.secondary} style={styles.none}>
              {`${capital(inMonthOf(today))} nie ma jeszcze spokojnych biegów.`}
            </Txt>
          )}
        </>
      )}
      {kinds.length > 0 && (
        <>
          <SectionHead title="Rodzaje biegów" />
          <Card style={styles.kinds}>
            {kinds.map(({ label, km }) => (
              <View key={label} accessible>
                <View style={styles.between}>
                  <Txt>{label}</Txt>
                  <Txt variant="bodyStrong" style={styles.numeric}>{`${formatKm(km)} km`}</Txt>
                </View>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${(km / most) * 100}%` }]} />
                </View>
              </View>
            ))}
          </Card>
        </>
      )}
      {records.length > 0 && (
        <>
          <SectionHead title="Rekordy" />
          <RecordRows records={records} />
        </>
      )}
      {runs.length > 0 && (
        <>
          <SectionHead title="Biegi" />
          <CardList inset={66}>
            {runs.map((entry) => (
              <WorkoutRow key={entry.item.key} entry={entry} sport={sport} onPress={() => openEntry(entry)} />
            ))}
          </CardList>
        </>
      )}
    </Place>
  );
}

const CHART = 140;

// Eight weeks: done in full color, still in the plan in stripes. A tap or a sideways move shows one of them.
function Weeks({ weeks, goal }: { weeks: ReturnType<typeof runStats>["weeks"]; goal: number | null }) {
  const id = useId();
  const [picked, setPicked] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const now = weeks[LAST];
  const most = Math.max(goal === null ? 1 : goal + 3, ...weeks.map(({ km, plannedKm }) => km + plannedKm));
  const at = (x: number) => Math.min(LAST, Math.max(0, Math.floor((x / width) * 8)));
  const drag = Gesture.Pan().runOnJS(true).activeOffsetX([-6, 6]).failOffsetY([-10, 10]).onUpdate(({ x }) => setPicked(at(x)));
  const tap = Gesture.Tap().runOnJS(true).withTestId("run-weeks").onEnd(({ x }) => setPicked((shown) => (shown === at(x) ? null : at(x))));
  const week = picked === null ? null : weeks[picked];
  const total = week ? `${formatKm(week.km)} km` : goal === null ? `${formatKm(now.km)} km` : `${formatNumber(now.km)} z ${formatNumber(goal)} km`;
  const what = week && picked !== LAST ? `tydzień od ${week.label}` : `w tym tygodniu${!week && now.plannedKm > 0 ? `, w planie ${kmText(now.plannedKm)}` : ""}`;
  return (
    <Card style={styles.weeks}>
      <Txt style={styles.total}>{total}</Txt>
      <Txt variant="secondary" color={colors.secondary}>
        {what}
      </Txt>
      <GestureDetector gesture={Gesture.Race(drag, tap)}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Kilometry w ostatnich 8 tygodniach"
          accessibilityValue={{ text: `${total} ${what}` }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) => setPicked((shown) => Math.min(LAST, Math.max(0, shown === null ? LAST : shown + (e.nativeEvent.actionName === "increment" ? 1 : -1))))}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          style={styles.chart}
        >
          {weeks.map(({ label, km, plannedKm }, i) => (
            <View key={label} style={styles.column}>
              {plannedKm > 0 && (
                <View style={[styles.planned, { bottom: `${(km / most) * 100}%`, height: `${(plannedKm / most) * 100}%` }]}>
                  <Svg width="100%" height="100%">
                    <Defs>
                      <Pattern id={id} width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                        <Rect width={8} height={8} fill="#fbece3" />
                        <Rect width={4} height={8} fill="#f3d5c3" />
                      </Pattern>
                    </Defs>
                    <Rect width="100%" height="100%" fill={`url(#${id})`} />
                  </Svg>
                </View>
              )}
              <View style={[styles.bar, { height: `${(km / most) * 100}%`, backgroundColor: picked === null || picked === i ? RUN : "#f3d5c3" }]} />
            </View>
          ))}
          {goal !== null && (
            <View pointerEvents="none" style={[styles.goal, { bottom: `${(goal / most) * 100}%` }]}>
              <Svg width="100%" height={2}>
                <Line x1="0" y1="1" x2="100%" y2="1" stroke={colors.chevron} strokeWidth={1.5} strokeDasharray="4 3" />
              </Svg>
              <Txt variant="caption" color={colors.closeIcon} style={styles.goalLabel}>
                {`cel ${kmText(goal)}`}
              </Txt>
            </View>
          )}
        </View>
      </GestureDetector>
      <View style={styles.ends}>
        <Txt variant="secondary" color={colors.secondary}>
          {weeks[0].label}
        </Txt>
        <Txt variant="secondary" color={colors.secondary}>
          ten tydzień
        </Txt>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  numeric: { fontVariant: ["tabular-nums"] },
  clipped: { overflow: "hidden" },
  next: { marginTop: 12 },
  filters: { paddingBottom: 12 },
  pace: { paddingTop: 24, paddingHorizontal: 16, paddingBottom: 14 },
  dates: { flexDirection: "row", paddingTop: 10 },
  date: { flex: 1, textAlign: "center" },
  hint: { paddingTop: 10 },
  none: { paddingHorizontal: 4 },
  kinds: { paddingVertical: 14, paddingHorizontal: 16, gap: 12 },
  between: { flexDirection: "row", justifyContent: "space-between", paddingBottom: 6 },
  track: { height: 6, borderRadius: 3, backgroundColor: "#e9e9e8", overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: RUN },
  weeks: { padding: 16 },
  total: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.6, fontVariant: ["tabular-nums"] },
  chart: { height: CHART, flexDirection: "row", gap: 8, marginTop: 14 },
  column: { flex: 1 },
  bar: { position: "absolute", left: 0, right: 0, bottom: 0, borderRadius: 6 },
  planned: { position: "absolute", left: 0, right: 0, borderRadius: 6, overflow: "hidden" },
  goal: { position: "absolute", left: 0, right: 0, marginBottom: -1 },
  goalLabel: { position: "absolute", left: 0, top: -18, paddingHorizontal: 4, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.86)" },
  ends: { flexDirection: "row", justifyContent: "space-between", paddingTop: 8 },
});
