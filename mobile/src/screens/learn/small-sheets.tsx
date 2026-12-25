import Award from "lucide-react-native/icons/award";
import BookOpen from "lucide-react-native/icons/book-open";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import GraduationCap from "lucide-react-native/icons/graduation-cap";
import type { LucideIcon } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import { Card, CardList, Row } from "~/components/card";
import { RadioMark, TimeWheel } from "~/components/choices";
import { Field } from "~/components/field";
import { Expandable } from "~/components/form-rows";
import { Press } from "~/components/press";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { StepRow } from "~/screens/settings/rows";
import { BigField } from "~/screens/sport/look";
import { clockText } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { useFold } from "./course-sheets";
import { type HabitDraft, readHabit } from "./form-model";
import { CourseTile, Form, Go, Quiet } from "./look";
import { certificates, dateText, type Sort, SORTS } from "./model";
import { useLearn } from "./provider";

export const AddRow = ({ Icon, title, detail, background, color, onPress }: { Icon: LucideIcon; title: string; detail: string; background: string; color: string; onPress: () => void }) => (
  <Row
    title={title}
    detail={detail}
    leading={
      <View style={[styles.icon, { backgroundColor: background }]}>
        <Icon size={20} color={color} />
      </View>
    }
    trailing={<Go />}
    onPress={onPress}
  />
);
// `isFirst`: nothing is there yet
export const AddCourse = ({ isFirst, onPress }: { isFirst?: boolean; onPress: () => void }) => <AddRow Icon={GraduationCap} title="Kurs" detail={isFirst ? "lekcje, terminy i bloki w Kalendarzu" : "lekcje i bloki w Kalendarzu"} background="#e2e8f7" color="#2b437f" onPress={onPress} />;
export const AddBook = ({ isFirst, onPress }: { isFirst?: boolean; onPress: () => void }) => <AddRow Icon={BookOpen} title="Książka" detail={isFirst ? "strony, ocena i wyzwanie na rok" : "strony i ocena"} background="#e4efe6" color={colors.greenDark} onPress={onPress} />;

export const addParts = ({ hasTerms, onCourse, onBook, onTerm }: { hasTerms: boolean; onCourse: () => void; onBook: () => void; onTerm: () => void }): SheetParts => ({
  title: "Dodaj",
  body: (
    <CardList inset={66}>
      <AddCourse onPress={onCourse} />
      <AddBook onPress={onBook} />
      {hasTerms && <AddRow Icon={CalendarDays} title="Termin" detail="test, egzamin, oddanie projektu" background="#fbe9df" color="#8a3f16" onPress={onTerm} />}
    </CardList>
  ),
});

const MAX_GOAL = 40;
export function GoalStepper({ title }: { title: string }) {
  const { data, setLearnGoal } = useLearn();
  const { goalHours } = data;
  return <StepRow title={title} value={`${goalHours} h`} canLess={goalHours > 1} canMore={goalHours < MAX_GOAL} onLess={() => setLearnGoal(goalHours - 1)} onMore={() => setLearnGoal(goalHours + 1)} />;
}
export const goalParts = (): SheetParts => ({ title: "Cel nauki", subtitle: "Kursy i czytanie razem, na 7 dni.", body: <Goal /> });
function Goal() {
  const { data, openHabit } = useLearn();
  const habits = data.readingHabits.map((name) => `„${name}”`).join(", ");
  const reading = habits ? `Czytanie ${data.readingHabits.length > 1 ? "doliczają nawyki" : "dolicza nawyk"} ${habits}. ` : "";
  return (
    <>
      <Card>
        <GoalStepper title="Nauka w tygodniu" />
      </Card>
      <Quiet>{`Lekcja dolicza tyle minut, ile ustawisz w kursie. ${reading}Bloki „Kursy” dolicza Kalendarz.`}</Quiet>
      {!habits && (
        <Card>
          <Row
            isPlain
            title="Brak nawyku czytania"
            accessibilityLabel="Brak nawyku czytania. Dodaj nawyk"
            trailing={
              <Txt color={colors.link} style={styles.link}>
                Dodaj nawyk
              </Txt>
            }
            onPress={openHabit}
          />
        </Card>
      )}
    </>
  );
}

type HabitProps = { draft: HabitDraft; change: (next: Partial<HabitDraft>) => void; close: () => void };
export const habitParts = (props: HabitProps): SheetParts => ({ title: "Nawyk czytania", isTall: "fit", body: <HabitForm {...props} /> });
function HabitForm({ draft, change, close }: HabitProps) {
  const { data, actions } = useLearn();
  const { open, toggle } = useFold();
  const { problem, input } = readHabit(draft);
  return (
    <Form problem={problem} label="Dodaj nawyk" onSave={() => void actions.addReadingHabit(input, draft.remindMin, close)}>
      <Field isTitle label="Nazwa nawyku" placeholder="Nazwa nawyku" value={draft.name} onChange={(name) => change({ name })} maxLength={60} returnKeyType="done" />
      <BigField label="Minut dziennie" placeholder="20" value={draft.minutes} onChange={(minutes) => change({ minutes })} inputMode="numeric" maxLength={3} />
      <CardList>
        <Expandable label="Godzina" value={clockText(draft.remindMin, data.clock)} isOpen={open !== null} onToggle={toggle("hour")}>
          <TimeWheel value={draft.remindMin} onChange={(remindMin) => change({ remindMin })} />
        </Expandable>
        <Toggle inCard label="Licz jako czytanie" detail="minuty dodają się do czasu w Nauce" isOn={draft.counts} onChange={(counts) => change({ counts })} />
      </CardList>
    </Form>
  );
}

export const sortParts = ({ value, onPick }: { value: Sort; onPick: (sort: Sort) => void }): SheetParts => ({
  title: "Sortowanie",
  body: (
    <View accessibilityRole="radiogroup" accessibilityLabel="Sortowanie">
      <CardList>
        {SORTS.map(([sort, label]) => (
          <Press key={sort} accessibilityRole="radio" accessibilityState={{ checked: sort === value }} onPress={() => onPick(sort)} style={styles.option}>
            <Txt style={styles.grow}>{label}</Txt>
            <RadioMark isOn={sort === value} />
          </Press>
        ))}
      </CardList>
    </View>
  ),
});

export const certificateParts = (props: { onOpen: (courseId: string) => void }): SheetParts => ({ title: "Certyfikaty", subtitle: "Za każdy ukończony kurs.", body: <Certificates {...props} /> });
function Certificates({ onOpen }: { onOpen: (courseId: string) => void }) {
  const { data } = useLearn();
  return (
    <CardList inset={72}>
      {certificates(data).map((course) => (
        <Row
          key={course.id}
          title={course.title}
          detail={`${course.platform}, ukończony${course.finishedOn ? ` ${dateText(course.finishedOn, data.today)}` : ""}`}
          accessibilityLabel={`Otwórz kurs: ${course.title}`}
          leading={<CourseTile course={course} />}
          trailing={<Award size={22} color={colors.green} />}
          onPress={() => onOpen(course.id)}
        />
      ))}
    </CardList>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  link: { fontFamily: fonts.medium },
  option: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
});
