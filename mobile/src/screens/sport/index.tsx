import ArrowRight from "lucide-react-native/icons/arrow-right";
import Check from "lucide-react-native/icons/check";
import ClipboardList from "lucide-react-native/icons/clipboard-list";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import ChartLine from "lucide-react-native/icons/chart-line";
import Minus from "lucide-react-native/icons/minus";
import Plus from "lucide-react-native/icons/plus";
import Trophy from "lucide-react-native/icons/trophy";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useEffectEvent, useRef, useId } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, Pattern, Rect } from "react-native-svg";

import type { IsoDate } from "@/components/controls/calendar-math";
import { exerciseCatalog } from "@/features/sport/library";
import { formatPace, sportStatus } from "@/features/sport/model";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { Card, CardList, Row } from "~/components/card";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { BackPill, RoundButtons } from "~/components/round-buttons";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { useSend } from "~/data/use-send";
import { Numbers } from "~/screens/habits";
import { StepRow } from "~/screens/settings/rows";
import { dayRange, joined } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { WeeksChart } from "./chart";
import { planDraft } from "./form-model";
import { Go, GOLD, KindIcon, KindTile, LinkRow, WorkoutRow } from "./look";
import { current, dayWord, type Entry, gapText, goalText, kmText, latest, lengthText, letterOf, monthGenitive, monthNumbers, monthRecords, monthTitle, plannedPace, rowText, upcoming } from "./model";
import { useSport } from "./provider";

const STATUS_WORD = { done: "zrobiony", live: "trwa", toConfirm: "do potwierdzenia", missed: "niezrobiony", planned: "w planie" };

export function SportScreen() {
  const { data, sport, openAdd, openEntry, openPlan } = useSport();
  const router = useRouter();
  const { clock, own, week } = sport;
  const now = current(sport);
  const isEmpty = data.items.length === 0;

  // From another module: a planned workout opens over its week
  const { workout, link } = useLocalSearchParams<{ workout?: string; link?: string }>();
  const opened = useRef<string>(undefined);
  const openLinked = useEffectEvent(() => {
    const item = data.items.find(({ key }) => key === workout);
    if (!item || opened.current === link) return;
    opened.current = link;
    openEntry({ item, status: sportStatus(item, clock) });
  });
  // The saved copy may be older than the workout, so it waits for the new one
  useEffect(() => {
    if (link) openLinked();
  }, [link, data.items]);

  return (
    <Place
      title="Sport"
      lead={dayRange(week.from, week.to)}
      left={<BackPill label="Moduły" accessibilityLabel="Wróć do modułów" onPress={() => router.dismissTo("/moduly")} />}
      right={<RoundButtons actions={[{ Icon: Plus, label: "Dodaj trening", onPress: openAdd }]} />}
    >
      {isEmpty ? (
        <Empty />
      ) : (
        <>
          {now && <Now entry={now} />}
          <Week />
          <SectionHead title="Nadchodzące" link="Zaplanuj" onLink={() => openPlan()} />
          <Entries entries={upcoming(sport).slice(0, 4)} none="Nic w planie. Zaplanuj trening, a pojawi się też w Kalendarzu." />
          <Records />
          <SectionHead title={monthTitle(clock.today)} />
          <Card style={styles.clipped}>
            <Numbers cells={monthNumbers(sport)} />
          </Card>
          <WeeksChart />
          <Latest />
        </>
      )}
      {own ? (
        <Txt variant="secondary" color={colors.secondary} style={styles.ownNote}>
          Bieg i siłownia są ukryte, bo nie zaznaczono ich w „Twój sport”. Zmienisz to w Ustawieniach.
        </Txt>
      ) : (
        <>
          <SectionHead title="Więcej" />
          <CardList inset={48}>
            <LinkRow key="templates" label="Szablony" value={data.templates.length ? String(data.templates.length) : undefined} leading={<ClipboardList size={20} color={colors.text} />} onPress={() => router.push("/moduly/sport/szablony")} />
            <LinkRow key="exercises" label="Ćwiczenia" value={String(exerciseCatalog(data.exercises).length)} leading={<Dumbbell size={20} color={colors.text} />} onPress={() => router.push("/moduly/sport/cwiczenia")} />
            {data.items.some(({ kind, planned }) => kind === "run" && !planned) && <LinkRow key="runs" label="Statystyki biegu" leading={<ChartLine size={20} color={colors.text} />} onPress={() => router.push("/moduly/sport/bieg")} />}
          </CardList>
        </>
      )}
    </Place>
  );
}

function Entries({ entries, none }: { entries: Entry[]; none?: string }) {
  const { sport, openEntry } = useSport();
  if (entries.length === 0)
    return (
      <Txt color={colors.secondary} style={styles.none}>
        {none}
      </Txt>
    );
  return (
    <CardList inset={66}>
      {entries.map((entry) => (
        <WorkoutRow key={entry.item.key} entry={entry} sport={sport} onPress={() => openEntry(entry)} />
      ))}
    </CardList>
  );
}

function Latest() {
  const { sport } = useSport();
  const router = useRouter();
  const entries = latest(sport, 3);
  if (entries.length === 0) return null;
  return (
    <>
      <SectionHead title="Ostatnie treningi" link="Wszystkie" onLink={() => router.push("/moduly/sport/treningi")} />
      <Entries entries={entries} />
    </>
  );
}

// The workout that goes on now, or has just ended without an answer
function Now({ entry }: { entry: Entry }) {
  const { sport, openResult, openNext } = useSport();
  const { item, status } = entry;
  const { clock, details } = sport;
  // A workout from yesterday evening may still go on
  const left = item.startMin + item.durationMin - clock.nowMin - (item.date < clock.today ? 1440 : 0);
  const pace = plannedPace(item);
  const plan = joined(item.distanceKm !== null && `plan ${kmText(item.distanceKm)}`, pace ? `${formatPace(pace)} /km` : false) || `plan ${lengthText(item.durationMin * 60)}`;
  return (
    <Card style={styles.now}>
      <View style={styles.nowHead}>
        <KindTile item={item} isLarge />
        <View style={styles.grow}>
          <Txt variant="heading">{item.title}</Txt>
          <Txt variant="secondary" color={colors.now} style={styles.strong}>
            {rowText(entry, clock.today, details.profile.clock)}
          </Txt>
        </View>
      </View>
      {status === "live" && (
        <View style={styles.progress}>
          <View style={[styles.passed, { width: `${Math.min(100, Math.max(0, 100 - (left / item.durationMin) * 100))}%` }]} />
        </View>
      )}
      <View style={[styles.between, status !== "live" && styles.planOnly]}>
        <Txt variant="secondary" color={colors.secondary}>
          {plan}
        </Txt>
        {status === "live" && (
          <Txt variant="secondary" color={colors.secondary}>
            zostało {lengthText(left * 60)}
          </Txt>
        )}
      </View>
      <View style={styles.buttons}>
        <Button label="Zapisz wynik" isNarrow containerStyle={styles.grow} onPress={() => openResult(item)} />
        <Button kind="quiet" label="Niezrobiony" isNarrow containerStyle={styles.grow} onPress={() => openNext(item, false)} />
      </View>
    </Card>
  );
}

function Week() {
  const { sport, actions, openPlan } = useSport();
  const { goals, days, gap } = sport.week;
  const hint = gapText(sport);
  return (
    <Card style={styles.week}>
      <View style={styles.days}>
        {days.map(({ date, items }) => (
          <DayCircle key={date} date={date} entries={items} />
        ))}
      </View>
      {goals.map((goal) => {
        const { label, value, note, done, planned } = goalText(goal);
        return (
          <View key={goal.key} accessible>
            <View style={styles.between}>
              <Txt variant="bodyStrong">{label}</Txt>
              <Txt variant="bodyStrong" style={styles.numeric}>
                {value}
              </Txt>
            </View>
            <GoalBar done={done} planned={planned} />
            <Txt variant="secondary" color={colors.secondary}>
              {note}
            </Txt>
          </View>
        );
      })}
      {hint && gap && (
        <View style={styles.hint}>
          <Txt variant="secondary" color={colors.secondary}>
            {hint.text}
          </Txt>
          <Press
            onPress={() => {
              if (gap.action.kind === "extend") actions.extend(gap.action.item, gap.action.toKm);
              else openPlan({ ...planDraft(sport), kind: gap.action.what });
            }}
            style={styles.hintLink}
          >
            <Txt variant="bodyStrong" color={colors.link}>
              {hint.label}
            </Txt>
            <ArrowRight size={18} color={colors.link} strokeWidth={2.25} />
          </Press>
        </View>
      )}
    </Card>
  );
}

function DayCircle({ date, entries }: { date: IsoDate; entries: Entry[] }) {
  const { sport, openEntry, openPlan } = useSport();
  const { today } = sport.clock;
  const all = [...entries].sort((a, b) => Number(a.status === "missed") - Number(b.status === "missed"));
  const first = all.at(0);
  const isNow = first?.status === "live" || first?.status === "toConfirm";
  const look = !first ? null : first.status === "done" ? styles.done : isNow ? styles.live : first.status === "missed" ? styles.missed : styles.planned;
  const label = joined(dayWord(date, today), all.map(({ item, status }) => `${item.title} ${STATUS_WORD[status]}`).join(", ") || "wolne");
  return (
    <Press accessibilityLabel={label} onPress={() => (first ? openEntry(first) : openPlan({ ...planDraft(sport, { day: date > today ? date : today }) }))} containerStyle={styles.grow} style={styles.day}>
      <Txt variant="caption" color={date === today ? colors.now : colors.secondary} style={date === today && styles.bold}>
        {letterOf(date)}
      </Txt>
      <View style={[styles.circle, look]}>
        {!first ? <Minus size={16} color="#b4b4ba" /> : first.status === "done" ? <Check size={20} color="#ffffff" strokeWidth={2.75} /> : <KindIcon kind={first.item.kind} color={isNow ? "#8a3f16" : first.status === "missed" ? colors.chevron : colors.tabLabel} size={19} />}
      </View>
    </Press>
  );
}

// Done in green, and planned after it in stripes
function GoalBar({ done, planned }: { done: number; planned: number }) {
  const id = useId();
  return (
    <View style={styles.goal}>
      <Svg width="100%" height={10}>
        <Defs>
          <Pattern id={id} width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <Rect width={8} height={8} fill="#d9e6dd" />
            <Rect width={4} height={8} fill="#bcd3c3" />
          </Pattern>
        </Defs>
        <Rect x={`${done}%`} width={`${planned}%`} height={10} fill={`url(#${id})`} />
        <Rect width={`${done}%`} height={10} fill={colors.green} />
      </Svg>
    </View>
  );
}

function Records() {
  const { sport } = useSport();
  const router = useRouter();
  const records = monthRecords(sport);
  if (records.length === 0) return null;
  return (
    <>
      <SectionHead title={`Rekordy ${monthGenitive(sport.clock.today)}`} />
      <CardList inset={46}>
        {records.map(({ key, label, value, date, itemKey }) => (
          <Row key={key} title={value} detail={`${label.replace(" · ", ", ")}, ${dayWord(date, sport.clock.today)}`} leading={<Trophy size={18} color={GOLD} />} trailing={itemKey ? <Go /> : undefined} onPress={itemKey ? () => router.push({ pathname: "/moduly/sport/[id]", params: { id: itemKey } }) : undefined} />
        ))}
      </CardList>
    </>
  );
}

function Empty() {
  const { data, refresh, openAdd, openRun, openActivity } = useSport();
  const { submit } = useSend(refresh, "Nie wiadomo, czy cel się zapisał. Sprawdź w Celach.");
  const { kmGoalOn, weeklyKmGoal: km, workoutsGoalOn, weeklyWorkoutsGoal: workouts } = data.profile;
  const save = (patch: Parameters<typeof goalCall>[0]) => void submit(() => goalCall(patch));
  const setKm = (next: number) => save({ weekly_km_goal: Math.min(150, Math.max(5, next)), km_goal_on: true });
  const setWorkouts = (next: number) => save({ weekly_workouts_goal: next, workouts_goal_on: true });
  return (
    <>
      <Card style={styles.empty}>
        <View style={styles.emptyHead}>
          <Txt variant="sheetTitle">Zapisz pierwszy trening</Txt>
          <Txt color={colors.secondary}>Potem zobaczysz tu cele tygodnia, liczby i rekordy.</Txt>
        </View>
        {[
          { title: "Siłownia", detail: "serie zapisujesz w trakcie", kind: "gym" as const, onPress: openAdd },
          { title: "Bieg", detail: "dystans i czas", kind: "run" as const, onPress: () => openRun(null) },
          { title: "Inny sport", detail: "tenis, rower, joga", kind: "other" as const, onPress: () => openActivity(null) },
        ].map(({ title, detail, kind, onPress }, i) => (
          <View key={kind}>
            {i > 0 && <View style={styles.divider} />}
            <Row title={title} detail={detail} leading={<KindTile item={{ kind }} />} trailing={<Go />} onPress={onPress} />
          </View>
        ))}
      </Card>
      <SectionHead title="Cele tygodnia" />
      <CardList>
        <StepRow title="Bieg" value={kmGoalOn ? kmText(km) : "bez celu"} canLess={kmGoalOn && km > 5} canMore={!kmGoalOn || km < 150} onLess={() => setKm(km - 5)} onMore={() => setKm(kmGoalOn ? km + 5 : km)} />
        <StepRow title="Treningi" value={workoutsGoalOn ? String(workouts) : "bez celu"} canLess={workoutsGoalOn && workouts > 1} canMore={!workoutsGoalOn || workouts < 14} onLess={() => setWorkouts(workouts - 1)} onMore={() => setWorkouts(workoutsGoalOn ? workouts + 1 : workouts)} />
      </CardList>
    </>
  );
}
const goalCall = (patch: { weekly_km_goal?: number; km_goal_on?: boolean; weekly_workouts_goal?: number; workouts_goal_on?: boolean }) => run("saveGoals", patch);

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  strong: { fontFamily: fonts.semibold },
  bold: { fontFamily: fonts.bold },
  numeric: { fontVariant: ["tabular-nums"] },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  clipped: { overflow: "hidden" },
  none: { paddingHorizontal: 4 },
  ownNote: { paddingTop: 24, paddingHorizontal: 4 },
  now: { borderRadius: 28, paddingTop: 18, paddingHorizontal: 16, paddingBottom: 16, marginBottom: 12 },
  nowHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  progress: { height: 8, borderRadius: 4, backgroundColor: "#f3e3d8", overflow: "hidden", marginTop: 16, marginBottom: 8 },
  passed: { height: 8, borderRadius: 4, backgroundColor: "#dd7a3c" },
  planOnly: { paddingTop: 12 },
  buttons: { flexDirection: "row", gap: 8, paddingTop: 14 },
  week: { borderRadius: 28, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 16, gap: 14 },
  days: { flexDirection: "row", marginHorizontal: -4, marginBottom: -2 },
  day: { height: 72, alignItems: "center", justifyContent: "center", gap: 6 },
  circle: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  done: { backgroundColor: colors.green },
  live: { backgroundColor: "#fbe9df", borderWidth: 2.5, borderColor: "#dd7a3c" },
  planned: { backgroundColor: colors.quiet },
  missed: { borderWidth: 1.75, borderColor: "#c4c4c8" },
  goal: { height: 10, borderRadius: 5, backgroundColor: colors.close, overflow: "hidden", marginTop: 8, marginBottom: 6 },
  hint: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line, paddingTop: 12 },
  hintLink: { height: 44, marginBottom: -10, flexDirection: "row", alignItems: "center", gap: 6 },
  empty: { borderRadius: 28, paddingTop: 22, paddingHorizontal: 4, paddingBottom: 8 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 66, marginRight: 16, backgroundColor: colors.line },
  emptyHead: { paddingHorizontal: 16, paddingBottom: 10, gap: 4 },
});
