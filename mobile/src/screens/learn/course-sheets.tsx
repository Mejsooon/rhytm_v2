import { useState } from "react";
import { Keyboard, StyleSheet, View } from "react-native";

import { addDays } from "@/features/calendar/view-range";
import type { BusySlot } from "@/features/learn/course-model";
import { type BlockPlan, type LearnData, PLATFORMS } from "@/features/learn/model";
import { BLOCK_MINUTES } from "@/features/learn/schemas";

import { Card, CardList } from "~/components/card";
import { Chip, ChipLine, Segments, TimeWheel } from "~/components/choices";
import { Field } from "~/components/field";
import { Expandable } from "~/components/form-rows";
import { Press } from "~/components/press";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { MonthPicker } from "~/screens/calendar/month-picker";
import { dayName } from "~/screens/money/model";
import { BigField } from "~/screens/sport/look";
import { capital, clockText, weekdayShortOf } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { type CourseDraft, type ListDraft, listText, MAX_DAYS_AHEAD, planOf, planProblem, readCourse, readList, readTerm, TERM_START, type TermDraft } from "./form-model";
import { DeleteButton, Form, LinkText, Quiet, TextArea } from "./look";
import { clashText, planSpan, platformColor } from "./model";
import { type BlockDraft, type LessonDraft, useLearn } from "./provider";
import { useStudyBusy } from "./use-study-busy";

type Props<Draft> = { draft: Draft; change: (next: Partial<Draft>) => void; close: () => void };

const NEW_STATES = [{ value: "plan" as const, label: "Na później" }, { value: "active" as const, label: "Zaczynam teraz" }];
const STATES = [{ value: "active" as const, label: "W trakcie" }, { value: "plan" as const, label: "Planowany" }, { value: "fin" as const, label: "Ukończony" }];

// Only one row is open, and the keyboard gives way to it
export function useFold() {
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (row: string) => () => {
    Keyboard.dismiss();
    setOpen(open === row ? null : row);
  };
  return { open, setOpen, toggle };
}

export const courseParts = (props: Props<CourseDraft> & { onRemoved: () => void }): SheetParts => ({ title: props.draft.edit ? "Zmień kurs" : "Nowy kurs", isTall: "fit", body: <CourseForm {...props} /> });

function CourseForm({ draft, change, close, onRemoved }: Props<CourseDraft> & { onRemoved: () => void }) {
  const { data, actions } = useLearn();
  const { edit, raw, due, hasPlan } = draft;
  const { open, setOpen, toggle } = useFold();
  const { busy, hasFailed } = useStudyBusy(null, hasPlan);
  const plan = planOf(draft.plan, busy, data.today);
  const read = readCourse(draft, plan);
  const save = () => void (edit ? actions.editCourse(draft, read.input, close) : actions.addCourse(read.input, close));
  return (
    <Form problem={read.problem} label={edit ? "Zapisz zmiany" : "Dodaj kurs"} onSave={save}>
      <Field isTitle label="Nazwa kursu" placeholder="Nazwa kursu" value={draft.title} onChange={(title) => change({ title })} maxLength={120} returnKeyType="done" />
      <ChipLine label="Platforma" first={PLATFORMS.indexOf(draft.platform)}>
        {PLATFORMS.map((platform) => (
          <Chip key={platform} role="radio" isWhite label={platform} dot={platformColor(platform)} isOn={platform === draft.platform} onPress={() => change({ platform })} />
        ))}
      </ChipLine>
      <Segments label="Status" options={edit ? STATES : NEW_STATES} value={draft.status} onChange={(status) => change({ status })} />
      <View style={styles.pair}>
        {raw === null && (
          <View style={styles.grow}>
            <BigField label="Liczba lekcji" placeholder="20" value={draft.count} onChange={(count) => change({ count })} inputMode="numeric" maxLength={3} />
          </View>
        )}
        <View style={styles.grow}>
          <BigField label="Lekcja trwa, min" placeholder="30" value={draft.minutes} isWrong={read.badMinutes} onChange={(minutes) => change({ minutes })} inputMode="numeric" maxLength={3} />
        </View>
      </View>
      {!edit && raw === null && <LinkText label="Wklej listę lekcji" onPress={() => change({ raw: "" })} />}
      {raw !== null && (
        <>
          <TextArea label="Lista lekcji" placeholder="Jedna linia to jedna lekcja" rows={6} value={raw} onChange={(next) => change({ raw: next })} />
          <Quiet style={styles.under}>{listText(read.lessons)}</Quiet>
          <LinkText label="Wpisz samą liczbę" onPress={() => change({ raw: null, ...(read.count > 0 && { count: String(read.count) }) })} />
        </>
      )}
      <CardList>
        <Expandable label="Ukończ do" value={due ? capital(dayName(due, data.today)) : "Bez terminu"} isOpen={open === "due"} onToggle={toggle("due")}>
          <MonthPicker
            value={due}
            today={data.today}
            weekStart={data.weekStart}
            from={data.today}
            to={addDays(data.today, MAX_DAYS_AHEAD)}
            onChange={(day) => change({ due: day })}
          />
          {due && (
            <View style={styles.clear}>
              <LinkText
                label="Usuń termin"
                onPress={() => {
                  change({ due: null });
                  setOpen(null);
                }}
              />
            </View>
          )}
        </Expandable>
        {!edit && <Toggle inCard label="Blok nauki" detail={hasPlan ? "w Kalendarzu" : "zaplanuj stałą godzinę"} isOn={hasPlan} onChange={(isOn) => change({ hasPlan: isOn })} />}
      </CardList>
      {!edit && hasPlan && <PlanFields plan={plan} busy={busy} hasFailed={hasFailed} data={data} isActive={draft.status === "active"} isOpen={open === "hour"} onToggle={toggle("hour")} onChange={(next) => change({ plan: next })} />}
      {edit && <DeleteButton label="Usuń kurs" onPress={() => void actions.removeCourse(edit, onRemoved)} />}
    </Form>
  );
}

const DAYS = [1, 2, 3, 4, 5, 6, 7];
const LETTERS = ["Pn", "Wt", "Śr", "Cz", "Pt", "Sb", "Nd"];
type PlanProps = { plan: BlockPlan | null; busy: BusySlot[] | null; hasFailed: boolean; data: LearnData; isActive: boolean; isOpen: boolean; onToggle: () => void; onChange: (plan: BlockPlan) => void };
function PlanFields({ plan, busy, hasFailed, data, isActive, isOpen, onToggle, onChange }: PlanProps) {
  if (!plan) return <Quiet>Sprawdzam, co masz w Kalendarzu.</Quiet>;
  const { days, startMin, durationMin } = plan;
  const clash = busy && clashText(plan, busy, data);
  // Changed in the calendar, it can have another length
  const lengths = [...new Set([...BLOCK_MINUTES, durationMin])].sort((a, b) => a - b);
  return (
    <>
      <Card style={styles.week}>
        {DAYS.map((day) => {
          const isOn = days.includes(day);
          return (
            <Press key={day} accessibilityRole="checkbox" accessibilityLabel={weekdayShortOf(day)} accessibilityState={{ checked: isOn }} onPress={() => onChange({ ...plan, days: isOn ? days.filter((one) => one !== day) : [...days, day].sort() })} containerStyle={styles.grow} style={[styles.day, isOn && styles.dayOn]}>
              <Txt color={isOn ? "#ffffff" : colors.text} style={[styles.dayText, isOn && styles.strong]}>
                {LETTERS[day - 1]}
              </Txt>
            </Press>
          );
        })}
      </Card>
      <CardList>
        <Expandable label="Godzina" value={clockText(startMin, data.clock)} isOpen={isOpen} onToggle={onToggle}>
          <TimeWheel value={startMin} onChange={(next) => onChange({ ...plan, startMin: next })} />
        </Expandable>
      </CardList>
      <ChipLine label="Długość bloku">
        {lengths.map((minutes) => (
          <Chip key={minutes} role="radio" isWhite label={`${minutes} min`} isOn={minutes === durationMin} onPress={() => onChange({ ...plan, durationMin: minutes })} />
        ))}
      </ChipLine>
      {planProblem(plan) === "" && (
        <View accessibilityLiveRegion="polite" style={styles.summary}>
          <Txt style={styles.medium}>{planSpan(plan, data, isActive)}</Txt>
          <Txt variant="secondary" color={hasFailed ? colors.secondary : clash ? colors.warningText : colors.link}>
            {hasFailed ? "Nie wiadomo, czy ta godzina jest wolna." : (clash ?? "Ta godzina jest wolna w Kalendarzu.")}
          </Txt>
        </View>
      )}
    </>
  );
}

export const blockParts = (props: Props<BlockDraft>): SheetParts => ({ title: "Blok nauki", subtitle: props.draft.course.title, isTall: "fit", body: <BlockForm {...props} /> });
function BlockForm({ draft: { course, plan: chosen }, change, close }: Props<BlockDraft>) {
  const { data, actions } = useLearn();
  const { open, toggle } = useFold();
  const { busy, hasFailed } = useStudyBusy(course.id, true);
  const plan = planOf(chosen, busy, data.today);
  return (
    <Form problem={planProblem(plan)} label="Zapisz blok" onSave={() => void actions.savePlan(course, plan, close)}>
      <PlanFields plan={plan} busy={busy} hasFailed={hasFailed} data={data} isActive={course.status === "active"} isOpen={open === "hour"} onToggle={toggle("hour")} onChange={(next) => change({ plan: next })} />
      {course.plan && <DeleteButton label="Usuń blok" onPress={() => void actions.savePlan(course, null, close)} />}
    </Form>
  );
}

export const termParts = (props: Props<TermDraft>): SheetParts => ({ title: props.draft.edit ? "Zmień termin" : "Nowy termin", isTall: "fit", body: <TermForm {...props} /> });
function TermForm({ draft, change, close }: Props<TermDraft>) {
  const { data, actions } = useLearn();
  const { edit, courseId, date, startMin } = draft;
  const { open, setOpen, toggle } = useFold();
  const read = readTerm(draft);
  // The server keeps a term with its course
  const courses = data.courses.filter(({ id, status }) => (edit ? id === edit.courseId : status !== "fin"));
  return (
    <Form problem={read.problem} label={edit ? "Zapisz zmiany" : "Dodaj termin"} onSave={() => void actions.saveTerm(read.input, close)}>
      <Field isTitle label="Nazwa terminu" placeholder="Nazwa, np. Test modułu 8" value={draft.name} onChange={(name) => change({ name })} maxLength={80} returnKeyType="done" />
      <ChipLine label="Kurs" first={courses.findIndex(({ id }) => id === courseId)}>
        {courses.map(({ id, title, platform }) => (
          <Chip key={id} role="radio" isWhite label={title} dot={platformColor(platform)} isOn={id === courseId} onPress={() => change({ courseId: id })} />
        ))}
      </ChipLine>
      <CardList>
        <Expandable label="Dzień" value={capital(dayName(date, data.today))} isOpen={open === "day"} onToggle={toggle("day")}>
          <MonthPicker value={date} today={data.today} weekStart={data.weekStart} from={data.today} to={addDays(data.today, MAX_DAYS_AHEAD)} onChange={(day) => change({ date: day })} />
        </Expandable>
        <Toggle
          inCard
          label="O godzinie"
          detail={startMin === null ? "cały dzień" : `od ${clockText(startMin, data.clock)}`}
          isOn={startMin !== null}
          onChange={(isOn) => {
            Keyboard.dismiss();
            change({ startMin: isOn ? TERM_START : null });
            setOpen(isOn ? "hour" : null);
          }}
        />
        {startMin !== null && (
          <Expandable label="Godzina" value={clockText(startMin, data.clock)} isOpen={open === "hour"} onToggle={toggle("hour")}>
            <TimeWheel value={startMin} onChange={(next) => change({ startMin: next })} />
          </Expandable>
        )}
      </CardList>
      <Quiet>W Kalendarzu będzie na górze dnia. Nie zajmuje czasu w planie.</Quiet>
      {edit && <DeleteButton label="Usuń termin" onPress={() => void actions.removeTerm(edit, close)} />}
    </Form>
  );
}

export const lessonParts = (props: Props<LessonDraft>): SheetParts => ({ title: `Lekcja ${props.draft.index + 1}`, subtitle: props.draft.course.title, isTall: "fit", body: <LessonForm {...props} /> });
function LessonForm({ draft: { course, index, name }, change, close }: Props<LessonDraft>) {
  const { actions } = useLearn();
  return (
    <Form problem="" label="Zapisz nazwę" onSave={() => void actions.renameLesson(course, index, name.trim(), close)}>
      <Field isTitle label="Nazwa lekcji" placeholder={`Lekcja ${index + 1}`} value={name} onChange={(next) => change({ name: next })} maxLength={200} returnKeyType="done" />
      {course.lessons.length > 1 && <DeleteButton label="Usuń lekcję" onPress={() => void actions.removeLesson(course, index, close)} />}
    </Form>
  );
}

export const listParts = (props: Props<ListDraft>): SheetParts => ({ title: "Lista lekcji", subtitle: "Jedna linia to jedna lekcja. Numery i czasy usuniemy.", isTall: "fit", body: <ListForm {...props} /> });
function ListForm({ draft, change, close }: Props<ListDraft>) {
  const { actions } = useLearn();
  const { problem, input, warning } = readList(draft);
  return (
    <Form problem={problem} label="Zapisz listę" onSave={() => void actions.saveList(draft.course, input, close)}>
      <TextArea label="Lista lekcji" placeholder="Jedna linia to jedna lekcja" rows={12} value={draft.raw} onChange={(raw) => change({ raw })} />
      <Quiet style={styles.under}>{listText(input)}</Quiet>
      {warning && (
        <Txt variant="secondary" color={colors.warningText} accessibilityRole="alert" style={styles.warning}>
          {warning}
        </Txt>
      )}
    </Form>
  );
}


const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  strong: { fontFamily: fonts.semibold },
  medium: { fontFamily: fonts.medium },
  pair: { flexDirection: "row", gap: 10 },
  under: { marginTop: -6 },
  clear: { paddingHorizontal: 12, paddingBottom: 14 },
  week: { flexDirection: "row", padding: 8 },
  day: { height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  dayOn: { backgroundColor: colors.text },
  dayText: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
  summary: { paddingHorizontal: 4, gap: 6 },
  warning: { fontFamily: fonts.semibold, paddingHorizontal: 4 },
});
