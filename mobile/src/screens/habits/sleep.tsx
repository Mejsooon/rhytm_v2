import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import HeartPulse from "lucide-react-native/icons/heart-pulse";
import Plus from "lucide-react-native/icons/plus";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { insightBars, MIN_NIGHTS, sleepInsight } from "@/features/habits/insight";
import { eveningReminder, type HabitRange, nightDates, nightLog, nightTitle, nightToLog, sleepWindow, TAG_LABELS } from "@/features/habits/sleep";
import { formatDuration } from "@/features/habits/text";
import { CONSENT_TEXT } from "@/features/health/consent";
import type { PhoneSleep } from "@/features/phone/contract";
import { plPlural } from "@/features/sport/model";
import { dm, hoursText } from "@/features/travel/model";

import { Button } from "~/components/button";
import { Card, CardList, Dot } from "~/components/card";
import { Segments } from "~/components/choices";
import { NETWORK_BAR_SPACE } from "~/components/network-bar";
import { Landscape, Place } from "~/components/place";
import { Press } from "~/components/press";
import { RoundButtons } from "~/components/round-buttons";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { useNetworkNotice } from "~/data/network";
import { capital, clockText } from "~/screens/today/words";
import { colors, fonts, topEdge } from "~/theme";

import { CHART_NIGHTS, goalText, lastNight, NIGHT, nightsIn, readNights, timeMin, type View as ChartView } from "./night-model";
import { feelingText } from "./night-sheet";
import { Failed, useHabits } from "./provider";
import { SleepChart } from "./sleep-chart";

const NIGHT_SKY = require("../../../assets/today/night.png");

export function SleepScreen({ left }: { left: React.ReactNode }) {
  const { data, habits, openNight, retry } = useHabits();
  const { sleep } = data;
  const { today } = habits;
  if (!sleep) {
    return (
      <Place title="Sen" left={left}>
        {retry ? <Failed what="snu" onRetry={retry} /> : <Txt color={colors.secondary}>Wczytuję sen.</Txt>}
      </Place>
    );
  }
  if (!sleep.hasHealth) {
    return (
      <Place title="Sen" left={left}>
        <Consent />
      </Place>
    );
  }
  const add = () => openNight(nightToLog(sleep.logs, today));
  const right = <RoundButtons actions={[{ Icon: Plus, label: "Zapisz noc", onPress: add }]} />;
  if (sleep.logs.length === 0) {
    return (
      <Place title="Sen" left={left} right={right}>
        <Card style={styles.first}>
          <View style={styles.firstSky}>
            <Landscape source={NIGHT_SKY} ratio={804 / 600} />
          </View>
          <View style={styles.firstBody}>
            <Txt variant="sheetTitle">Zapisz pierwszą noc</Txt>
            <Txt color={colors.secondary} style={styles.firstText}>
              Wystarczą godziny zaśnięcia i pobudki. Wykres pojawi się po trzech nocach.
            </Txt>
            <Button label="Zapisz noc" onPress={add} />
          </View>
        </Card>
      </Place>
    );
  }

  const count = nightsIn(sleep.logs, today, 30);
  const last = lastNight(sleep.logs, today);
  const rest = (
    <>
      <View style={styles.nightsHead}>
        <SectionHead title="Noce" />
      </View>
      {count < CHART_NIGHTS ? <Collecting title="Wykres pojawi się po trzech nocach" count={count} of={CHART_NIGHTS} /> : <Nights sleep={sleep} />}
      <SectionHead title="Co pomaga spać" />
      {count < MIN_NIGHTS ? <Collecting title="Pojawi się po 10 nocach z wpisem snu" count={count} of={MIN_NIGHTS} /> : <Insight sleep={sleep} />}
    </>
  );
  if (!last) {
    return (
      <Place title="Sen" left={left} right={right}>
        <Card style={styles.missing}>
          <Txt variant="heading">Brakuje ostatniej nocy</Txt>
          <Txt color={colors.secondary} style={styles.missingText}>{`${capital(nightTitle(today).replace("Noc ", ""))} ${dm(today)}.`}</Txt>
          <Button label="Zapisz noc" onPress={() => openNight(today)} />
        </Card>
        {rest}
      </Place>
    );
  }
  return (
    <Place left={left} right={right} shortTitle="" cover={<LastNight sleep={sleep} last={last} />}>
      {rest}
    </Place>
  );
}

function LastNight({ sleep, last: { log, minutes } }: { sleep: PhoneSleep; last: NonNullable<ReturnType<typeof lastNight>> }) {
  const { data, habits, openNight } = useHabits();
  const { clock } = data.profile;
  const insets = useSafeAreaInsets();
  const barSpace = useNetworkNotice() ? NETWORK_BAR_SPACE : 0;
  const startMin = (timeMin(log.sleptAt) + 720) % 1440;
  const { from, to } = sleepWindow(sleep.bedtime, [{ startMin, minutes }]);
  const pills = [
    log.feeling && feelingText(log.feeling),
    log.wakeups !== null && (log.wakeups === 0 ? "bez pobudek" : plPlural(log.wakeups, "pobudka", "pobudki", "pobudek")),
    ...log.tags.map((tag) => (TAG_LABELS[tag as keyof typeof TAG_LABELS] ?? tag).toLowerCase()),
  ].filter((text) => typeof text === "string");
  return (
    <View style={[styles.hero, { paddingTop: topEdge(insets.top) + 64 + barSpace }]}>
      <Landscape source={NIGHT_SKY} ratio={804 / 600} />
      <LinearGradient colors={["rgba(10,14,34,0.5)", "rgba(10,14,34,0.62)", "rgba(10,14,34,0.2)"]} locations={[0, 0.62, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.between}>
        <Txt color="#ffffff" accessibilityRole="header" style={styles.heroTitle}>{`Ostatnia noc ${nightDates(log.date)}`}</Txt>
        <Press accessibilityLabel="Edytuj ostatnią noc" onPress={() => openNight(habits.today)} style={styles.edit}>
          <Txt variant="bodyStrong" color="#ffffff">
            Edytuj
          </Txt>
        </Press>
      </View>
      <Txt color="#ffffff" style={styles.long}>
        {formatDuration(minutes)}
        <Txt color="#ffffff" style={styles.unit}>{" h"}</Txt>
      </Txt>
      <Txt color="#ffffff" style={styles.goal}>
        {goalText(minutes, sleep.goalMin)}
      </Txt>
      <View style={styles.track}>
        <View style={[styles.asleep, { left: `${((startMin - from) / (to - from)) * 100}%`, width: `${(minutes / (to - from)) * 100}%` }]} />
      </View>
      <View style={[styles.between, styles.times]}>
        {(
          [
            ["zaśnięcie", log.sleptAt],
            ["pobudka", log.wokeAt],
          ] as const
        ).map(([label, time]) => (
          <Txt key={label} color="#ffffff" style={styles.time}>
            {`${label} `}
            <Txt color="#ffffff" style={styles.clock}>
              {clockText(timeMin(time), clock)}
            </Txt>
          </Txt>
        ))}
      </View>
      <View style={styles.pills}>
        {pills.slice(0, 4).map((text) => (
          <View key={text} style={styles.pill}>
            <Txt color="#ffffff" style={styles.pillText}>
              {text}
            </Txt>
          </View>
        ))}
      </View>
    </View>
  );
}

const RANGES = [
  { value: "7", label: "7 dni" },
  { value: "14", label: "14 dni" },
  { value: "30", label: "30 dni" },
] as const;
const VIEWS = [
  { value: "length", label: "Długość" },
  { value: "time", label: "Pora" },
] as const;

function Nights({ sleep }: { sleep: PhoneSleep }) {
  const { data, habits, openNight } = useHabits();
  const { today } = habits;
  const { clock } = data.profile;
  const [range, setRange] = useState<(typeof RANGES)[number]["value"]>("14");
  const [view, setView] = useState<ChartView>("length");
  const [chosen, setChosen] = useState<IsoDate | null>(null);
  const days = Number(range) as HabitRange;
  // After midnight the first night leaves the chart
  const picked = chosen && chosen > addDays(today, -days) ? chosen : null;
  const { bars, line, rows, head } = useMemo(() => readNights(sleep, { today, days, view, picked, clock }), [sleep, today, days, view, picked, clock]);
  const action = picked && (nightLog(sleep.logs, picked) ? "Edytuj" : "Zapisz tę noc");
  return (
    <>
      <Card style={styles.chart}>
        <Segments
          options={[...RANGES]}
          value={range}
          onChange={(next) => {
            setRange(next);
            setChosen(null);
          }}
          label="Zakres"
        />
        <View style={styles.chartHead}>
          <View style={styles.grow} accessibilityLiveRegion="polite">
            <Txt variant="secondary" color={colors.secondary}>
              {head.label}
            </Txt>
            <Txt style={styles.value}>{head.value}</Txt>
            <Txt variant="secondary" color={colors.secondary}>
              {head.note}
            </Txt>
          </View>
          {action && (
            <Press accessibilityLabel={`${action}: noc na ${dm(picked)}`} onPress={() => openNight(picked)} style={styles.action}>
              <Txt variant="bodyStrong" style={styles.actionText}>
                {action}
              </Txt>
            </Press>
          )}
        </View>
        <SleepChart bars={bars} line={line} picked={picked} label={`Sen, ostatnie ${days} nocy`} value={[head.label, head.value, head.note].filter(Boolean).join(", ")} onPick={setChosen} />
        <View style={[styles.between, styles.axis]}>
          <Txt variant="caption" color={colors.secondary}>
            {dm(bars[0].date)}
          </Txt>
          <Txt variant="caption" color={colors.secondary}>
            dziś
          </Txt>
        </View>
        <Segments
          options={[...VIEWS]}
          value={view}
          onChange={(next) => {
            setView(next);
            setChosen(null);
          }}
          label="Widok wykresu"
        />
      </Card>
      <View style={styles.rows}>
        <CardList>
          {rows.map(({ label, value, color }) => (
            <View key={label} style={styles.row} accessible>
              {color && <Dot color={color} />}
              <Txt style={styles.grow}>{label}</Txt>
              <Txt variant="bodyStrong" style={styles.numbers}>
                {value}
              </Txt>
            </View>
          ))}
        </CardList>
      </View>
    </>
  );
}

function Insight({ sleep }: { sleep: PhoneSleep }) {
  const { data, habits, actions } = useHabits();
  const [isOpen, setOpen] = useState(false);
  const { today } = habits;
  const insight = useMemo(() => sleepInsight(data.habits, data.checks, sleep.logs, today), [data, sleep, today]);
  if (insight.state !== "ready") {
    return (
      <Card style={styles.card}>
        <Txt variant="bodyStrong">Nie widać związku między nawykami a snem</Txt>
        <Txt variant="secondary" color={colors.secondary} style={styles.after}>
          Sprawdzamy, czy po wieczorach z odhaczonym nawykiem śpisz dłużej.
        </Txt>
      </Card>
    );
  }
  const { habit, withMin, withoutMin, withN, withoutN, diffMin } = insight;
  const widths = insightBars(sleep.goalMin, withMin, withoutMin);
  const remindAt = eveningReminder(sleep.bedtime);
  const isSet = habit.remindAt === remindAt;
  return (
    <Card style={styles.card}>
      <Txt style={styles.sentence}>{`Gdy odhaczasz „${habit.name}”, śpisz o\u00a0${hoursText(diffMin).replaceAll(" ", "\u00a0")} dłużej`}</Txt>
      {(
        [
          [habit.name, withMin, widths.with, colors.green],
          ["Bez tego nawyku", withoutMin, widths.without, "#b9b9be"],
        ] as const
      ).map(([label, minutes, width, color]) => (
        <View key={color} style={styles.compared} accessible accessibilityLabel={`${label}: ${formatDuration(minutes)} h`}>
          <View style={styles.between}>
            <Txt variant="secondary" color={colors.secondary} numberOfLines={1} style={styles.grow}>
              {label}
            </Txt>
            <Txt variant="mono" style={styles.minutes}>
              {formatDuration(minutes)}
            </Txt>
          </View>
          <View style={[styles.bar, styles.thick]}>
            <View style={[styles.fill, { width: `${width}%`, backgroundColor: color }]} />
          </View>
        </View>
      ))}
      {isOpen && (
        <Txt variant="secondary" color={colors.secondary} style={styles.why}>
          {`Noce z ostatniego miesiąca: ${withN} po odhaczonym nawyku i ${withoutN} bez niego. Liczymy tylko noce z wpisem snu.`}
        </Txt>
      )}
      <View style={styles.buttons}>
        <Button isNarrow label={`${isSet ? "Przypomnę" : "Przypomnij"} o ${clockText(timeMin(remindAt), data.profile.clock)}`} onPress={() => void actions.remind(habit, sleep)} containerStyle={styles.wide} />
        <Button isNarrow kind="quiet" label="Skąd to wiem" isExpanded={isOpen} onPress={() => setOpen(!isOpen)} containerStyle={styles.grow} />
      </View>
    </Card>
  );
}

function Collecting({ title, count, of }: { title: string; count: number; of: number }) {
  return (
    <Card style={styles.card}>
      <Txt variant="bodyStrong">{title}</Txt>
      <Txt variant="secondary" color={colors.secondary} style={styles.few}>{`Masz ${count} z ${of}.`}</Txt>
      <View style={styles.bar}>
        <View style={[styles.fill, { width: `${(count / of) * 100}%`, backgroundColor: NIGHT }]} />
      </View>
    </Card>
  );
}

function Consent() {
  const { actions } = useHabits();
  const router = useRouter();
  return (
    <Card style={styles.consent}>
      <View style={styles.heart}>
        <HeartPulse size={26} color={colors.danger} />
      </View>
      <Txt variant="sheetTitle" style={styles.consentTitle}>
        Sen: potrzebna Twoja zgoda
      </Txt>
      <Txt color={colors.closeIcon} style={styles.consentText}>{`To dane o zdrowiu. Dotykając „Włącz”, potwierdzasz: ${CONSENT_TEXT} Zgodę cofniesz w Ustawieniach, w zakładce Konto.`}</Txt>
      <Button kind="green" label="Włącz" onPress={() => void actions.allowHealth()} />
      <Button kind="quiet" label="Wróć do Dziś" onPress={() => router.dismissTo("/dzis")} containerStyle={styles.back} />
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  wide: { flex: 1.35 },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 },
  numbers: { fontVariant: ["tabular-nums"] },
  first: { overflow: "hidden", borderRadius: 28 },
  firstSky: { height: 150, overflow: "hidden", backgroundColor: "#101736" },
  firstBody: { padding: 20 },
  firstText: { paddingTop: 4, paddingBottom: 16 },
  missing: { paddingTop: 18, paddingHorizontal: 16, paddingBottom: 16 },
  missingText: { paddingTop: 4, paddingBottom: 14 },
  hero: { paddingHorizontal: 20, paddingBottom: 58, backgroundColor: "#101736" },
  heroTitle: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22 },
  edit: { height: 44, paddingLeft: 16, justifyContent: "center" },
  long: { fontFamily: fonts.bold, fontSize: 68, lineHeight: 72, letterSpacing: -3.06, fontVariant: ["tabular-nums"] },
  unit: { fontFamily: fonts.semibold, fontSize: 26, letterSpacing: -0.5 },
  goal: { paddingTop: 2 },
  track: { height: 8, borderRadius: 4, marginTop: 18, backgroundColor: "rgba(255,255,255,0.22)" },
  asleep: { position: "absolute", top: 0, height: 8, borderRadius: 4, backgroundColor: "#ffffff" },
  times: { paddingTop: 8, paddingBottom: 14 },
  time: { fontSize: 15, lineHeight: 20 },
  clock: { fontFamily: fonts.monoStrong, fontSize: 15, lineHeight: 20 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 6, minHeight: 32 },
  pill: { height: 32, borderRadius: 16, paddingHorizontal: 12, justifyContent: "center", backgroundColor: "rgba(255,255,255,0.17)" },
  pillText: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 19 },
  nightsHead: { marginTop: -6 },
  chart: { paddingTop: 12, paddingHorizontal: 16, paddingBottom: 16 },
  chartHead: { flexDirection: "row", alignItems: "flex-start", minHeight: 112, paddingTop: 14, paddingBottom: 26 },
  value: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 34, letterSpacing: -0.78, fontVariant: ["tabular-nums"] },
  action: { height: 44, borderRadius: 22, paddingHorizontal: 16, justifyContent: "center", backgroundColor: colors.quiet },
  actionText: { fontSize: 15 },
  axis: { paddingTop: 8, paddingBottom: 12 },
  rows: { paddingTop: 12 },
  row: { minHeight: 50, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  card: { padding: 18 },
  after: { paddingTop: 2 },
  few: { paddingTop: 2, paddingBottom: 12 },
  bar: { height: 6, borderRadius: 3, backgroundColor: "#e9e9e8", overflow: "hidden" },
  thick: { height: 10, borderRadius: 5, marginTop: 5 },
  fill: { height: "100%", borderRadius: 5 },
  sentence: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 24, letterSpacing: -0.27, paddingBottom: 4 },
  compared: { paddingTop: 10 },
  minutes: { fontFamily: fonts.monoStrong },
  why: { paddingTop: 14 },
  buttons: { flexDirection: "row", gap: 10, paddingTop: 16 },
  consent: { paddingVertical: 24, paddingHorizontal: 20 },
  heart: { width: 52, height: 52, borderRadius: 14, backgroundColor: "#fdecea", alignItems: "center", justifyContent: "center" },
  consentTitle: { paddingTop: 14, paddingBottom: 6 },
  consentText: { lineHeight: 23, paddingBottom: 18 },
  back: { marginTop: 8 },
});
