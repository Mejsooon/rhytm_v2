import Minus from "lucide-react-native/icons/minus";
import Plus from "lucide-react-native/icons/plus";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useLocalSearchParams, useNavigation, useNavigationContainerRef, usePreventRemove, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";

import { WEEKDAYS } from "@/features/calendar/pl";
import type { TemplateWithItems } from "@/features/sport/load-sport";

import { Button } from "~/components/button";
import { Card, CardList, Row } from "~/components/card";
import { Field } from "~/components/field";
import { ValueRow } from "~/components/form-rows";
import { Glass } from "~/components/glass";
import { OrderList } from "~/components/order-list";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { RemoveMark } from "~/components/remove-mark";
import { BackPill, RoundButtons } from "~/components/round-buttons";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { isOnline } from "~/data/network";
import { clockText } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { exerciseRoute, findExercise } from "./exercise-model";
import { usePickers } from "./form-parts";
import { timer } from "./gym-model";
import { Go, Label, LinkRow, Note } from "./look";
import { useSport } from "./provider";
import { changeInTemplate, goalOf, isFull, isSameTemplate, itemLead, missingIn, MOST_SETS, moveInTemplate, planOf, type TemplateDraft, templateDraft, templateLead } from "./template-model";

const NEW = "nowy";
const ROW = 68;
const DAYS = ["Pn", "Wt", "Śr", "Cz", "Pt", "Sb", "Nd"];

export function TemplateScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, template: draft, setTemplate, templates, removeTemplate, openDrop, openLimit } = useSport();
  const router = useRouter();
  const root = useNavigationContainerRef();
  const navigation = useNavigation<{ setParams: (params: { id: string }) => void }>();
  const toast = useToast();
  const saved = data.templates.find((template) => template.id === id);
  const edited = draft && (draft.id ?? NEW) === id ? draft : null;

  const sent = useRef<TemplateDraft | null>(null);
  const latest = useRef(edited);
  useEffect(() => {
    latest.current = edited;
  });
  // `onDone`: where the screen was going when the changes were still to be saved
  const send = (draft: TemplateDraft, onDone?: () => void) => {
    const isStill = (now: TemplateDraft | null) => now?.key === draft.key && isSameTemplate(now, draft);
    sent.current = draft;
    void templates
      .save(
        draft,
        (newId) => {
          sent.current = null;
          if (onDone && isStill(latest.current)) return onDone();
          if (draft.id) return;
          setTemplate((now) => (now?.key === draft.key ? { ...now, id: newId } : now));
          navigation.setParams({ id: newId });
        },
        // Changed again in the meantime, it stays open
        () => setTemplate((now) => (isStill(now) ? null : now)),
      )
      .finally(() => {
        sent.current = null;
      });
  };
  const isSaving = () => {
    if (sent.current) toast("Poczekaj, szablon się zapisuje.");
    return sent.current !== null;
  };
  const save = () => {
    if (!edited || isSaving()) return;
    const missing = missingIn(edited);
    if (missing) return toast(missing);
    if (saved && isSameTemplate(edited, templateDraft(saved, data))) return setTemplate(null);
    if (!edited.id && isFull(data)) return openLimit();
    send(edited);
  };
  // The screen can go only after the editing has ended
  const next = useRef<(() => void) | null>(null);
  const closeAnd = (go: () => void) => {
    next.current = go;
    setTemplate(null);
  };
  useEffect(() => {
    if (edited) return;
    next.current?.();
    next.current = null;
  }, [edited]);
  // Every way out of here, also the tab bar and a swipe: the changes are saved first, and a failure keeps them open
  usePreventRemove(edited !== null, ({ data: { action }, repeat }) => {
    if (!edited || isSaving()) return;
    // `repeat` does nothing for an action of a navigator above this one (expo/expo issue 55712)
    const drop = () => closeAnd(action.target ? () => root.dispatch(action) : repeat);
    const isUntouched = saved ? isSameTemplate(edited, templateDraft(saved, data)) : edited.name.trim() === "" && edited.exercises.length === 0;
    if (isUntouched) return drop();
    const missing = missingIn(edited) ?? (isOnline() ? null : "Do tego potrzebujesz internetu.");
    if (missing) return openDrop(edited.id, missing, drop);
    if (!edited.id && isFull(data)) return openLimit();
    send(edited, drop);
  });

  const leave = () => (router.canGoBack() ? router.back() : router.dismissTo("/moduly/sport/szablony"));
  const back = <BackPill label="Szablony" accessibilityLabel="Wróć: Szablony" onPress={leave} />;
  if (edited) {
    const remove = () => {
      if (isSaving() || (saved && !removeTemplate(saved))) return;
      closeAnd(leave);
    };
    return (
      <Place title="Szablon" left={back} right={<Actions label="Gotowe" onPress={save} onRemove={remove} />}>
        <Edit draft={edited} />
      </Place>
    );
  }
  if (!saved) return <Place title="Szablon" lead="Tego szablonu już tu nie ma." left={back} />;
  return (
    <Place title={saved.name} lead={templateLead(saved, data.profile.clock)} left={back} right={<Actions label="Edytuj" onPress={() => setTemplate(templateDraft(saved, data))} />}>
      <Overview template={saved} />
    </Place>
  );
}

const Actions = ({ label, onPress, onRemove }: { label: string; onPress: () => void; onRemove?: () => void }) => (
  <View style={styles.actions}>
    {onRemove && <RoundButtons actions={[{ Icon: Trash2, label: "Usuń", onPress: onRemove }]} />}
    <Press onPress={onPress}>
      <Glass radius={22} style={styles.pill}>
        <Txt variant="bodyStrong">{label}</Txt>
      </Glass>
    </Press>
  </View>
);

function Overview({ template }: { template: TemplateWithItems }) {
  const { data, sport, startGym, openPlan, templates } = useSport();
  const router = useRouter();
  const isEmpty = template.items.length === 0;
  return (
    <>
      {!isEmpty && (
        <CardList>
          {template.items.map((item) => {
            const exercise = findExercise(data, item.exercise_id);
            return <Row key={item.id} title={item.exerciseName} detail={itemLead(item, exercise?.kind ?? "wr")} trailing={<Go />} onPress={() => router.push(exerciseRoute({ id: item.exercise_id, name: item.exerciseName }, template.name))} />;
          })}
        </CardList>
      )}
      <View style={styles.buttons}>
        <Button label="Zacznij trening" disabled={isEmpty} onPress={() => startGym({ template })} />
        <Button kind="quiet" label="Zaplanuj" disabled={isEmpty} onPress={() => openPlan(planOf(template, sport))} />
      </View>
      <CardList>
        <LinkRow label="Duplikuj szablon" onPress={() => templates.copy(template)} />
      </CardList>
    </>
  );
}

function Edit({ draft }: { draft: TemplateDraft }) {
  const { data, changeTemplate, openTarget, openExercises } = useSport();
  const toast = useToast();
  const { pickTime } = usePickers();
  const { name, weekdays, startMin, exercises } = draft;
  const latest = useRef<TemplateDraft | null>(null);
  useEffect(() => {
    latest.current = draft;
    return () => {
      latest.current = null;
    };
  }, [draft]);
  const byKey = (key: string) => exercises.find((one) => one.key === key)!;
  const remove = (key: string) => {
    const index = exercises.findIndex((one) => one.key === key);
    const removed = exercises[index];
    changeTemplate((now) => ({ ...now, exercises: now.exercises.filter((one) => one.key !== key) }));
    toast(`Usunięto z szablonu: ${removed.name}`, () => {
      if (!latest.current) return toast("Tego już nie można cofnąć.");
      changeTemplate((now) => (now.exercises.some(({ name: other }) => other === removed.name) ? now : { ...now, exercises: now.exercises.toSpliced(index, 0, removed) }));
    });
  };
  return (
    <>
      <Field isTitle label="Nazwa szablonu" placeholder="Nazwa, np. Góra" maxLength={60} value={name} onChange={(next) => changeTemplate((now) => ({ ...now, name: next }))} />
      <View style={styles.section}>
        <Label>Dni w tygodniu</Label>
        <View style={styles.days}>
          {DAYS.map((label, i) => {
            const isOn = weekdays.includes(i + 1);
            const toggle = () => changeTemplate((now) => ({ ...now, weekdays: isOn ? now.weekdays.filter((day) => day !== i + 1) : [...now.weekdays, i + 1].sort((a, b) => a - b) }));
            return (
              <Press key={label} accessibilityRole="checkbox" accessibilityLabel={WEEKDAYS[i + 1]} accessibilityState={{ checked: isOn }} onPress={toggle} containerStyle={styles.grow} style={[styles.day, isOn && styles.dayOn]}>
                <Txt color={isOn ? "#ffffff" : colors.text} style={styles.dayText}>
                  {label}
                </Txt>
              </Press>
            );
          })}
        </View>
      </View>
      {weekdays.length > 0 && (
        <Card style={styles.time}>
          <ValueRow label="Start o" value={clockText(startMin, data.profile.clock)} isOpen={false} onPress={() => pickTime(startMin, (min) => changeTemplate((now) => ({ ...now, startMin: min })))} />
        </Card>
      )}
      <View style={styles.exercises}>
        <Label>Ćwiczenia</Label>
        {exercises.length > 0 && (
          <OrderList
            keys={exercises.map(({ key }) => key)}
            rowHeight={ROW}
            inset={50}
            handleWidth={48}
            labelOf={(key) => byKey(key).name}
            onMove={(key, to) => changeTemplate((now) => moveInTemplate(now, key, to))}
            row={(key) => {
              const exercise = byKey(key);
              const setCount = (by: number) => changeTemplate((now) => changeInTemplate(now, key, { setsCount: exercise.setsCount + by }));
              return (
                <>
                  <Press accessibilityLabel={`Usuń z szablonu: ${exercise.name}`} onPress={() => remove(key)} style={styles.remove}>
                    <RemoveMark />
                  </Press>
                  <Press accessibilityLabel={`Cel i przerwa: ${exercise.name}`} onPress={() => openTarget(key)} containerStyle={styles.grow} style={styles.goal}>
                    <Txt numberOfLines={2} style={styles.name}>
                      {exercise.name}
                    </Txt>
                    <Txt variant="secondary" color={colors.secondary} numberOfLines={1}>{`cel ${goalOf(exercise)}, ${timer(exercise.restS)}`}</Txt>
                  </Press>
                  <Press accessibilityLabel={`Mniej serii: ${exercise.name}`} disabled={exercise.setsCount <= 1} onPress={() => setCount(-1)} style={styles.step}>
                    <Minus size={18} color={colors.text} strokeWidth={2.5} />
                  </Press>
                  <Txt accessibilityLiveRegion="polite" style={styles.count}>
                    {exercise.setsCount}
                  </Txt>
                  <Press accessibilityLabel={`Więcej serii: ${exercise.name}`} disabled={exercise.setsCount >= MOST_SETS} onPress={() => setCount(1)} style={styles.step}>
                    <Plus size={18} color={colors.text} strokeWidth={2.5} />
                  </Press>
                </>
              );
            }}
          />
        )}
      </View>
      <View style={styles.hint}>
        <Note>Liczba przy ćwiczeniu to serie. Dotknij nazwy, żeby zmienić cel i przerwę.</Note>
      </View>
      <Button kind="quiet" Icon={Plus} label="Dodaj ćwiczenie" onPress={() => openExercises("template")} />
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  actions: { flexDirection: "row", gap: 8 },
  pill: { height: 44, justifyContent: "center", paddingHorizontal: 18 },
  buttons: { gap: 10, paddingVertical: 16 },
  section: { paddingTop: 20 },
  days: { flexDirection: "row", gap: 5 },
  day: { height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.quiet },
  dayOn: { backgroundColor: colors.text },
  dayText: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
  time: { marginTop: 10 },
  exercises: { paddingTop: 20 },
  remove: { width: 50, height: ROW, alignItems: "center", justifyContent: "center" },
  goal: { minHeight: 60, justifyContent: "center" },
  name: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 19 },
  step: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  count: { width: 18, textAlign: "center", fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22, fontVariant: ["tabular-nums"] },
  hint: { paddingTop: 10, paddingBottom: 14 },
});
