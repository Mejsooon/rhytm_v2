import Archive from "lucide-react-native/icons/archive";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import MessageCircle from "lucide-react-native/icons/message-circle";
import Trash2 from "lucide-react-native/icons/trash-2";
import X from "lucide-react-native/icons/x";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import { activeVersion, type Habit, weeklyRates } from "@/features/habits/model";
import { plPlural } from "@/features/sport/model";
import { dm } from "@/features/travel/model";

import { Card, CardList, Row } from "~/components/card";
import { Segments } from "~/components/choices";
import { Glass } from "~/components/glass";
import { Menu } from "~/components/menu";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { capital, clockText, decimal, joined } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { Numbers } from "./index";
import { HabitTile } from "./look";
import { amountOn, amountText, dayName, firstDayOf, isDone, minutesOf, readNumbers, readPlan, scheduleText, type StatsRange, statusOn } from "./model";
import { MonthCard } from "./month";
import { useHabits } from "./provider";

const RANGES: { value: StatsRange; label: string }[] = [
  { value: "7", label: "7 dni" },
  { value: "30", label: "30 dni" },
  { value: "all", label: "Od początku" },
];

export function BackButton({ onPress }: { onPress: () => void }) {
  return (
    <Press accessibilityLabel="Wróć do nawyków" onPress={onPress}>
      <Glass radius={22} style={styles.back}>
        <ChevronLeft size={22} color={colors.text} strokeWidth={2.25} />
        <Txt variant="bodyStrong">Nawyki</Txt>
      </Glass>
    </Press>
  );
}

export function HabitScreen({ id }: { id: string }) {
  const { habits, leavingId, goToList } = useHabits();
  const habit = habits.active.find((other) => other.id === id);
  // Deleted or archived here: it stays while the screen slides away. On another device: nothing works on it any more.
  const [last, setLast] = useState(habit);
  if (habit && habit !== last) setLast(habit);
  if (!last || (!habit && leavingId !== id)) {
    return (
      <Place title="Nawyk" left={<BackButton onPress={goToList} />}>
        <Txt color={colors.secondary}>Tego nawyku nie ma już na liście. Zarchiwizowane znajdziesz w Archiwum.</Txt>
      </Place>
    );
  }
  return <Details habit={last} />;
}

function Details({ habit }: { habit: Habit }) {
  const { data, habits, editHabit, askDelete, archive, goToList } = useHabits();
  const router = useRouter();
  const { today } = habits;
  const { clock, weekStart } = data.profile;
  const [isMenuOpen, setMenuOpen] = useState(false);
  const [range, setRange] = useState<StatsRange>("30");
  // null: today, also after midnight
  const [chosen, setChosen] = useState<IsoDate | null>(null);
  const day = chosen ?? today;
  const [month, setMonth] = useState<IsoDate | null>(null);
  const pick = (next: IsoDate) => {
    setChosen(next === today ? null : next);
    setMonth(next);
  };

  const numbers = useMemo(() => readNumbers(data, habit, range, today), [data, habit, range, today]);
  const weeks = useMemo(() => weeklyRates(habit, data.checks, today, weekStart, 8), [habit, data.checks, today, weekStart]);
  const plan = readPlan(data, habit, today);
  const notes = data.notes.filter(({ habitId }) => habitId === habit.id);
  const version = activeVersion(habit, today);
  const goal = weeks[weeks.length - 1].target;
  const schedule = joined(version && capital(scheduleText(version)), habit.goalQty ? `${decimal(habit.goalQty)} ${habit.goalUnit ?? ""}` : null, habit.remindAt && `przypomnienie ${clockText(minutesOf(habit.remindAt), clock)}`);

  return (
    <Place
      shortTitle=""
      left={<BackButton onPress={goToList} />}
      right={
        <Glass radius={22} style={styles.actions}>
          <Press onPress={() => editHabit(habit)} style={styles.edit}>
            <Txt variant="bodyStrong">Edytuj</Txt>
          </Press>
          <Press accessibilityLabel="Więcej" accessibilityState={{ expanded: isMenuOpen }} onPress={() => setMenuOpen(true)} style={styles.more}>
            <Ellipsis size={21} color={colors.text} />
          </Press>
        </Glass>
      }
      overlay={
        isMenuOpen && (
          <Menu
            label="Więcej"
            width={268}
            onClose={() => setMenuOpen(false)}
            items={[
              { label: "Zapytaj o ten nawyk", Icon: MessageCircle, onPress: () => router.push("/asystent") },
              { label: "Archiwizuj", Icon: Archive, onPress: () => archive(habit) },
              { label: "Usuń nawyk", Icon: Trash2, isDanger: true, onPress: () => askDelete(habit, false) },
            ]}
          />
        )
      }
    >
      <View style={styles.header}>
        <HabitTile habit={habit} size={56} />
        <View style={styles.grow}>
          <Txt accessibilityRole="header" style={styles.name}>
            {habit.name}
          </Txt>
          <Txt color={colors.secondary} style={styles.schedule}>
            {schedule}
          </Txt>
        </View>
      </View>
      <Card style={styles.numbers}>
        <View style={styles.ranges}>
          <Segments options={RANGES} value={range} onChange={setRange} label="Zakres skuteczności" />
        </View>
        <Numbers cells={numbers} />
      </Card>
      <MonthCard data={data} habit={habit} today={today} month={month ?? today} day={day} onMonth={setMonth} onDay={pick} />
      <DayCard key={day} habit={habit} day={day} />

      <SectionHead title="Tygodnie" note={`cel ${plPlural(goal, "raz", "razy", "razy")} w tygodniu`} />
      <Card style={styles.weeks}>
        {weeks.map(({ from, done, target }, i) => {
          const isNow = i === weeks.length - 1;
          const isMet = done > 0 && done >= target;
          return (
            <View key={from} style={styles.week} accessible accessibilityLabel={`Tydzień od ${dm(from)}: ${done} z ${target}`}>
              <Txt style={styles.count}>{done}</Txt>
              <View style={styles.column}>
                <View style={[styles.bar, { height: `${Math.max(5, target ? Math.min(1, done / target) * 100 : done ? 100 : 0)}%`, backgroundColor: isNow ? "#a3c8ad" : isMet ? colors.green : colors.grabber }]} />
              </View>
              <Txt color={isNow ? colors.text : colors.secondary} numberOfLines={1} adjustsFontSizeToFit style={styles.from}>
                {dm(from)}
              </Txt>
            </View>
          );
        })}
      </Card>

      {notes.length > 0 && (
        <>
          <SectionHead title="Notatki" />
          <CardList>
            {notes.map((note) => (
              <Press key={note.id} accessibilityLabel={`${dm(note.date)}: ${note.text}`} onPress={() => pick(note.date)} style={styles.note}>
                <Txt variant="mono" style={styles.noteDate}>
                  {dm(note.date)}
                </Txt>
                <Txt style={styles.grow}>{note.text}</Txt>
              </Press>
            ))}
          </CardList>
        </>
      )}

      <SectionHead title="Harmonogram" />
      <CardList>
        {plan.map(({ title, detail }, i) => (
          <Row key={i} title={title} detail={detail} />
        ))}
      </CardList>
      <Txt variant="secondary" color={colors.secondary} style={styles.footnote}>
        Zmiana harmonogramu i celu nie przelicza przeszłych dni.
      </Txt>
    </Place>
  );
}

const HINTS: Partial<Record<ReturnType<typeof statusOn>, string>> = { "przed Tobą": "Odhaczysz go tego dnia.", "poza planem": "Nie było go w planie, więc nie wpływa na serię." };

function DayCard({ habit, day }: { habit: Habit; day: IsoDate }) {
  const { data, habits, actions, askAmount } = useHabits();
  const { today } = habits;
  const [text, setText] = useState("");
  const status = statusOn(data, habit, day, today);
  const amount = amountOn(data, habit, day, today);
  const notes = data.notes.filter((note) => note.habitId === habit.id && note.date === day);
  const add = () => text.trim() && void actions.addNote(habit, day, text.trim(), () => setText(""));
  const hint = HINTS[status];
  return (
    <>
      <Card style={styles.dayCard}>
        <View style={styles.dayHead}>
          <Txt style={styles.dayTitle}>{`${dayName(day, today)} ${dm(day)}`}</Txt>
          <Txt variant="secondary" color={colors.secondary}>
            {status}
          </Txt>
        </View>
        {!hint && (
          <View style={styles.status}>
            <Segments
              label="Status dnia"
              options={[
                { value: "yes", label: "Zrobione" },
                { value: "no", label: "Niezrobione" },
              ]}
              value={isDone(data, habit, day) ? "yes" : "no"}
              onChange={(value) => actions.setDone(habit, day, value === "yes")}
            />
          </View>
        )}
        {amount && (
          <Press accessibilityLabel={`Wpisz ilość: ${amountText(amount)}`} onPress={() => askAmount(habit, day)} style={styles.amount}>
            <Txt style={styles.grow}>Ilość</Txt>
            <View style={styles.amountValue}>
              <Txt style={styles.tabular}>{amountText(amount)}</Txt>
            </View>
          </Press>
        )}
        {hint && (
          <Txt variant="secondary" color={colors.secondary} style={styles.hint}>
            {hint}
          </Txt>
        )}
        {notes.map((note) => (
          <View key={note.id} style={styles.dayNote}>
            <Txt style={styles.grow}>{`„${note.text}”`}</Txt>
            <Press accessibilityLabel="Usuń notatkę" onPress={() => void actions.deleteNote(note)} style={styles.remove}>
              <X size={18} color="#6b6b73" />
            </Press>
          </View>
        ))}
      </Card>
      {notes.length === 0 && day <= today && day >= firstDayOf(habit, today) && (
        <Card style={styles.newNote}>
          <TextInput value={text} onChangeText={setText} onSubmitEditing={add} accessibilityLabel="Notatka do dnia" placeholder="Notatka do tego dnia" placeholderTextColor="#75757c" maxLength={500} returnKeyType="done" style={styles.input} />
          {text.trim() !== "" && (
            <Press onPress={add} style={styles.add}>
              <Txt variant="bodyStrong" color={colors.link}>
                Dodaj
              </Txt>
            </Press>
          )}
        </Card>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  tabular: { fontVariant: ["tabular-nums"] },
  back: { height: 44, flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 10, paddingRight: 18 },
  actions: { flexDirection: "row", paddingHorizontal: 2 },
  edit: { height: 44, justifyContent: "center", paddingLeft: 16, paddingRight: 6 },
  more: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  header: { flexDirection: "row", alignItems: "center", gap: 14, paddingTop: 4, paddingHorizontal: 4, paddingBottom: 18 },
  name: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 31, letterSpacing: -0.68 },
  schedule: { fontSize: 15, lineHeight: 20, paddingTop: 2 },
  numbers: { overflow: "hidden" },
  ranges: { paddingTop: 12, paddingHorizontal: 12, paddingBottom: 8 },
  dayCard: { marginTop: 12, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 16 },
  dayHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  dayTitle: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22 },
  status: { marginTop: 12 },
  amount: { flexDirection: "row", alignItems: "center", minHeight: 44, marginTop: 8 },
  amountValue: { height: 36, borderRadius: 12, backgroundColor: colors.quiet, paddingHorizontal: 12, justifyContent: "center" },
  hint: { paddingTop: 6 },
  dayNote: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10, marginBottom: -8 },
  remove: { width: 44, height: 44, marginRight: -10, alignItems: "center", justifyContent: "center" },
  newNote: { marginTop: 12, paddingLeft: 18, paddingRight: 8, flexDirection: "row", alignItems: "center" },
  input: { flex: 1, minWidth: 0, minHeight: 54, padding: 0, fontFamily: fonts.regular, fontSize: 16, color: colors.text, outlineWidth: 0 },
  add: { height: 44, paddingHorizontal: 12, justifyContent: "center" },
  weeks: { padding: 16, flexDirection: "row", gap: 8 },
  week: { flex: 1, minWidth: 0, alignItems: "center", gap: 6 },
  count: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 18, fontVariant: ["tabular-nums"] },
  column: { height: 84, width: "100%", justifyContent: "flex-end" },
  bar: { width: "100%", borderRadius: 6 },
  from: { fontSize: 11, lineHeight: 14, letterSpacing: -0.1 },
  note: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 9 },
  noteDate: { width: 48 },
  footnote: { paddingTop: 10, paddingHorizontal: 4 },
});
