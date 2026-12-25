import Check from "lucide-react-native/icons/check";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import type { Course } from "@/features/learn/model";

import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { CheckMark } from "~/components/choices";
import { Press } from "~/components/press";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { Bar, BigCount, COURSES, Empty, Go, LinkRow, Quiet } from "./look";
import { courseText, dateText, lessonRows, planText, termText } from "./model";
import { LearnPage } from "./page";
import { useLearn } from "./provider";

const FEW = 7;

export function CourseScreen() {
  const { data, openCourse } = useLearn();
  const { id } = useLocalSearchParams<{ id: string }>();
  const course = data.courses.find((one) => one.id === id);
  if (!course)
    return (
      <LearnPage title="Kurs">
        <Empty>Tego kursu już nie ma.</Empty>
      </LearnPage>
    );
  return (
    <LearnPage title={course.title} lead={`${course.platform}, ${courseText(course, data).status}`} onEdit={() => openCourse(course)}>
      <Progress course={course} />
      {course.status !== "fin" && <Plans course={course} />}
      <Lessons course={course} />
    </LearnPage>
  );
}

function Progress({ course }: { course: Course }) {
  const { data, actions } = useLearn();
  const { part, step, next } = courseText(course, data);
  const { done, lessons, status } = course;
  return (
    <Card style={styles.progress}>
      <BigCount value={String(done)} unit={`z ${lessons.length} lekcji`} percent={`${Math.round(part * 100)}%`} />
      <Bar part={part} color={COURSES} isLarge style={styles.bar} />
      {status !== "fin" && (
        <>
          <View style={styles.next}>
            <Txt variant="secondary" color={colors.secondary}>
              {step}
            </Txt>
            <Txt style={styles.nextName}>{next}</Txt>
          </View>
          {status === "active" ? <Button Icon={Check} label="Ukończ lekcję" onPress={() => void actions.setProgress(course, done + 1)} /> : <Button label="Zacznij kurs" onPress={() => void actions.startCourse(course)} />}
        </>
      )}
    </Card>
  );
}

function Plans({ course }: { course: Course }) {
  const { data, actions, openBlock, openCourse, openTerm } = useLearn();
  const { plan, due } = course;
  const terms = [...course.terms].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <>
      <View style={styles.plans}>
        <CardList>
          <PlanRow label="Blok w Kalendarzu" value={plan ? planText(plan, data.clock) : "brak"} onPress={() => openBlock(course)} />
          <PlanRow label="Ukończ do" value={due ? dateText(due, data.today) : "bez terminu"} onPress={() => openCourse(course)} />
        </CardList>
      </View>
      <SectionHead title="Terminy" link="Dodaj" linkLabel="Dodaj termin" onLink={() => openTerm(null, course.id)} />
      {terms.length === 0 ? (
        <Txt color={colors.secondary} style={styles.none}>
          Test, egzamin albo oddanie projektu. Zobaczysz go też w Kalendarzu.
        </Txt>
      ) : (
        <CardList inset={58}>
          {terms.map((term) => {
            const { when, color, isUrgent } = termText(term, data);
            return (
              <CheckRow key={term.id} isOn={term.done} checkLabel={`${term.done ? "Cofnij odhaczenie" : "Odhacz"}: ${term.name}`} label={`Zmień termin: ${term.name}, ${when}`} onCheck={() => void actions.checkTerm(term)} onOpen={() => openTerm(term)}>
                <Txt style={styles.grow}>{term.name}</Txt>
                <Txt variant="secondary" color={color} style={isUrgent && styles.strong}>
                  {when}
                </Txt>
              </CheckRow>
            );
          })}
        </CardList>
      )}
    </>
  );
}

const PlanRow = ({ label, value, onPress }: { label: string; value: string; onPress: () => void }) => (
  <Press accessibilityLabel={`${label}: ${value}`} onPress={onPress} style={styles.plan}>
    <Txt style={styles.grow}>{label}</Txt>
    <Txt color={colors.secondary}>{value}</Txt>
    <Go />
  </Press>
);

function Lessons({ course }: { course: Course }) {
  const { actions, openLesson, openList } = useLearn();
  const [hasAll, setAll] = useState(false);
  const count = course.lessons.length;
  return (
    <>
      <SectionHead title="Lekcje" />
      <CardList inset={58}>
        {lessonRows(course, hasAll).map(({ index, name, isDone, isNext }) => (
          <CheckRow key={index} isOn={isDone} checkLabel={`Lekcja ${index + 1}: ${name}`} label={`Zmień lekcję ${index + 1}`} onCheck={() => void actions.setProgress(course, isDone ? index : index + 1)} onOpen={() => openLesson(course, index)}>
            <View style={styles.grow}>
              <Txt color={isDone ? colors.secondary : colors.text} style={isNext && styles.strong}>
                {name}
              </Txt>
              {isNext && (
                <Txt variant="secondary" color={colors.secondary}>
                  następna
                </Txt>
              )}
            </View>
            <Txt variant="secondary" color={colors.secondary} style={styles.number}>
              {index + 1}
            </Txt>
          </CheckRow>
        ))}
        {count > FEW && <LinkRow label={hasAll ? "Pokaż mniej" : `Pokaż wszystkie ${count}`} onPress={() => setAll(!hasAll)} />}
      </CardList>
      <Quiet style={styles.hint}>Zaznaczenie lekcji kończy też wszystkie wcześniejsze.</Quiet>
      <View style={styles.buttons}>
        <View style={styles.grow}>
          <Button kind="quiet" isGray label="Dodaj lekcję" onPress={() => actions.addLesson(course)} />
        </View>
        <View style={styles.grow}>
          <Button kind="quiet" isGray label="Wklej listę" onPress={() => openList(course)} />
        </View>
      </View>
    </>
  );
}

type CheckRowProps = { isOn: boolean; checkLabel: string; label: string; onCheck: () => void; onOpen: () => void; children: React.ReactNode };
const CheckRow = ({ isOn, checkLabel, label, onCheck, onOpen, children }: CheckRowProps) => (
  <View style={styles.row}>
    <Press accessibilityRole="checkbox" accessibilityLabel={checkLabel} accessibilityState={{ checked: isOn }} onPress={onCheck} style={styles.check}>
      <CheckMark isOn={isOn} size={28} />
    </Press>
    <Press accessibilityLabel={label} onPress={onOpen} containerStyle={styles.grow} style={styles.name}>
      {children}
    </Press>
  </View>
);

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  strong: { fontFamily: fonts.semibold },
  progress: { paddingTop: 18, paddingHorizontal: 16, paddingBottom: 16, borderRadius: 28 },
  bar: { marginTop: 10 },
  next: { paddingTop: 16, paddingBottom: 14 },
  nextName: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, letterSpacing: -0.4 },
  plans: { marginTop: 12 },
  plan: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  none: { paddingHorizontal: 4 },
  row: { flexDirection: "row", alignItems: "center" },
  check: { width: 58, height: 54, alignItems: "center", justifyContent: "center" },
  name: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingRight: 16 },
  number: { fontVariant: ["tabular-nums"] },
  hint: { paddingTop: 10, paddingBottom: 14 },
  buttons: { flexDirection: "row", gap: 8 },
});
