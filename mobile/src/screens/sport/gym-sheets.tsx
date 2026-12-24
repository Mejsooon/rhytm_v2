import Plus from "lucide-react-native/icons/plus";
import Search from "lucide-react-native/icons/search";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { catalogMeta, EQUIPMENT, exerciseCatalog, MUSCLE_GROUPS } from "@/features/sport/library";
import { DEFAULT_REST_S, EXERCISE_KINDS, type ExerciseKind, formatVolume } from "@/features/sport/model";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { Card, CardList, Row } from "~/components/card";
import { CheckMark, Chip, RadioMark } from "~/components/choices";
import { Field } from "~/components/field";
import { Press } from "~/components/press";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { useToast } from "~/components/toast";
import { useSend } from "~/data/use-send";
import { changeGym, currentGym, finishGym, setGym, showSaved } from "~/data/workouts";
import { StepRow } from "~/screens/settings/rows";
import { colors, fonts } from "~/theme";

import { ChipLine, Chips, Rating, WhenDone } from "./form-parts";
import { setsText, useLastGym } from "./gym";
import { doneCount, editGym, type Gym, isInGym, newTemplateName, setsOf, timer, toggleExercise, volumeOf, workoutOf } from "./gym-model";
import { Go, Label, Note } from "./look";
import { ChoiceRow } from "./plan-sheet";
import { useSport } from "./provider";

const keyOfPlan = ({ id, mode, plan }: Gym) => (mode === "edit" ? `s:${id}` : plan && ("sessionId" in plan ? `s:${plan.sessionId}` : `t:${plan.templateId}:${plan.date}`));

export const finishParts = (id: number, gym: Gym, weightKg: number | null): SheetParts => ({
  title: gym.mode === "live" ? "Zakończyć trening?" : "Zapisać trening?",
  subtitle: `${gym.title}, ${setsText(doneCount(gym))}, ${formatVolume(volumeOf(gym, weightKg))} kg`,
  body: <Finish key={id} />,
});

function Finish() {
  const gym = useLastGym()!;
  const { data, refresh, close, openDiscard } = useSport();
  const router = useRouter();
  const toast = useToast();
  const { submit, undoing } = useSend(refresh, "Nie wiadomo, czy zmiany się zapisały. Sprawdź w Sporcie.");
  const [isTemplate, setTemplate] = useState(false);
  const { mode, title, effort, note, templateId } = gym;
  const template = data.templates.find(({ id }) => id === templateId);
  const empty = setsOf(gym).length - doneCount(gym);
  const hasLostNote = gym.exercises.some((exercise) => exercise.note !== exercise.savedNote && !exercise.sets.some(({ isDone }) => isDone));
  const key = keyOfPlan(gym);
  const change = (next: Partial<Gym>) => changeGym((open) => ({ ...open, ...next }));

  const openPage = () => router.dismissTo({ pathname: "/moduly/sport/[id]", params: { id: `s:${gym.id}` } });
  const save = () => {
    // A template deleted meanwhile cannot be updated
    const workout = workoutOf({ ...gym, templateId: template?.id ?? (mode === "edit" ? templateId : null) }, Date.now(), { effort, note, isTemplate });
    if (mode === "edit") {
      const item = data.items.find(({ sessionId }) => sessionId === gym.id);
      const old = item && editGym(item, data, 0);
      const before = old && workoutOf(old, 0, { effort: old.effort, note: old.note, isTemplate: false });
      // A note is sent only when changed, so the undo has to send the old one
      before?.exercises.forEach((exercise) => {
        if (workout.exercises.some(({ id, note }) => id === exercise.id && note !== undefined)) exercise.note = old!.exercises.find(({ id }) => id === exercise.id)!.savedNote;
      });
      return void submit(
        () => run("saveWorkout", workout),
        () => {
          showSaved(workout);
          close();
          openPage();
          toast("Zapisano zmiany", before && before.exercises.length > 0 ? () => undoing(() => run("saveWorkout", before), () => showSaved(before)) : undefined);
        },
      );
    }
    const undo = finishGym(workout);
    close();
    openPage();
    toast(`Zapisano trening: ${title}${isTemplate ? (template ? ". Szablon zaktualizowany" : " i szablon") : ""}`, () => {
      if (undo()) router.dismissTo("/moduly/sport/trwa");
      else toast("Tego już nie można cofnąć.");
    });
  };
  return (
    <>
      {mode !== "live" && <WhenDone draft={{ item: key ? { key } : null, day: gym.day, startMin: gym.startMin }} minutes={gym.minutes} onLength={(minutes) => change({ minutes })} onChange={change} />}
      {empty > 0 && <Note>{`Pustych serii: ${empty}. Nie zapiszemy ich.${hasLostNote ? " Notatki do ćwiczenia bez zrobionej serii też nie." : ""}`}</Note>}
      <Rating draft={{ effort, note }} onChange={change} />
      {mode !== "edit" && (
        <Card>
          <Toggle
            inCard
            isStrong
            label={template ? `Zaktualizuj szablon ${template.name}` : "Zapisz jako szablon"}
            detail={template ? "Ćwiczenia i liczba serii z tego treningu będą planem na następny raz." : `Ćwiczenia i liczba serii trafią do szablonu „${newTemplateName(gym)}”.`}
            isOn={isTemplate}
            onChange={setTemplate}
          />
        </Card>
      )}
      <View style={styles.actions}>
        <Button label={mode === "edit" ? "Zapisz zmiany" : mode === "later" ? "Zapisz trening" : "Zakończ i zapisz"} onPress={save} />
        <Button label={mode === "edit" ? "Porzuć zmiany" : "Porzuć trening"} kind="quiet" isDanger onPress={openDiscard} />
      </View>
    </>
  );
}

export const discardParts = (id: number, gym: Gym): SheetParts => ({
  title: gym.mode === "edit" ? "Odrzucić zmiany?" : "Odrzucić trening?",
  subtitle: gym.mode === "edit" ? "Trening zostanie taki jak przed edycją." : `${doneCount(gym) > 0 ? `Wpisane serie (${doneCount(gym)})` : "Wpisane liczby i notatki"} nie zostaną zapisane.${gym.plan ? " Trening zostanie w planie." : ""}`,
  body: <Discard key={id} isEdit={gym.mode === "edit"} />,
});

function Discard({ isEdit }: { isEdit: boolean }) {
  const { close } = useSport();
  const router = useRouter();
  const toast = useToast();
  const discard = () => {
    setGym(null);
    close();
    if (router.canGoBack()) router.back();
    else router.dismissTo("/moduly/sport");
    if (!isEdit) toast("Odrzucono trening");
  };
  return (
    <View style={styles.actions}>
      <Button label={isEdit ? "Odrzuć zmiany" : "Odrzuć trening"} isDanger onPress={discard} />
      <Button label="Wróć" kind="quiet" onPress={close} />
    </View>
  );
}

export const pastParts = (id: number): SheetParts => ({ title: "Zapisz siłownię", subtitle: "Serie wpiszesz w następnym kroku.", body: <Past key={id} /> });

function Past() {
  const { data, sport, startGym } = useSport();
  const templates = data.templates.filter(({ items }) => items.length > 0);
  const [draft, setDraft] = useState<{ templateId: string | null; day: IsoDate; startMin: number; minutes: number }>({ templateId: templates[0]?.id ?? null, day: addDays(sport.clock.today, -1), startMin: 960, minutes: 60 });
  const change = (next: Partial<typeof draft>) => setDraft((now) => ({ ...now, ...next }));
  return (
    <>
      <CardList>
        {[...templates.map(({ id, name }) => ({ id: id as string | null, name })), { id: null, name: "Bez szablonu" }].map(({ id, name }) => (
          <Press key={id ?? "none"} accessibilityRole="radio" accessibilityLabel={name} accessibilityState={{ checked: id === draft.templateId }} onPress={() => change({ templateId: id })} style={styles.template}>
            <Txt style={styles.grow}>{name}</Txt>
            <RadioMark isOn={id === draft.templateId} />
          </Press>
        ))}
      </CardList>
      <WhenDone draft={{ item: null, day: draft.day, startMin: draft.startMin }} minutes={draft.minutes} onLength={(minutes) => change({ minutes })} onChange={change} />
      <Button label="Dalej: serie" onPress={() => startGym({ template: templates.find(({ id }) => id === draft.templateId) ?? null, later: draft })} />
    </>
  );
}

const plain = (text: string) => text.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ł", "l");
type Filter = "all" | "own" | (typeof MUSCLE_GROUPS)[number];

export const exercisesParts = (id: number): SheetParts => ({ title: "Dodaj ćwiczenie", isTall: "card", body: <Exercises key={id} /> });

function Exercises() {
  const gym = useLastGym();
  const { data, close, openNewExercise } = useSport();
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  if (!gym) return null;
  const query = plain(text);
  const all = exerciseCatalog(data.exercises);
  const found = all.filter((one) => !one.hidden && (filter === "all" || (filter === "own" ? one.own : one.group === filter)) && [one.name, one.group, one.equipment].some((part) => plain(part).includes(query)));
  const namesake = query !== "" && all.find(({ name }) => plain(name) === query);
  const canAdd = query !== "" && !namesake;
  return (
    <>
      <ScrollView style={styles.grow} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Card style={styles.search}>
          <Search size={18} color={colors.secondary} />
          <TextInput accessibilityLabel="Szukaj ćwiczenia" placeholder="Nazwa, partia albo sprzęt" placeholderTextColor="#75757c" autoCorrect={false} autoComplete="off" returnKeyType="search" value={text} onChangeText={setText} style={styles.input} />
        </Card>
        <View style={styles.filters}>
          <ChipLine label="Partia">
            {[["all", "Wszystkie"] as const, ["own", "Własne"] as const, ...MUSCLE_GROUPS.filter((group) => group !== "Inne").map((group) => [group, group] as const)].map(([value, label]) => (
              <Chip key={value} role="radio" isWhite label={label} isOn={value === filter} onPress={() => setFilter(value)} />
            ))}
          </ChipLine>
        </View>
        {found.length > 0 && (
          <CardList>
            {found.map((one) => (
              <Press key={one.name} accessibilityRole="checkbox" accessibilityLabel={`${one.name}, ${catalogMeta(one)}`} accessibilityState={{ checked: isInGym(gym, one) }} onPress={() => changeGym((open) => toggleExercise(open, one, data))} style={styles.exercise}>
                <View style={styles.grow}>
                  <Txt variant="bodyStrong">{one.name}</Txt>
                  <Txt variant="secondary" color={colors.secondary}>
                    {catalogMeta(one)}
                  </Txt>
                </View>
                <CheckMark isOn={isInGym(gym, one)} />
              </Press>
            ))}
          </CardList>
        )}
        {canAdd && (
          <CardList>
            <Row
              title={`Dodaj „${text.trim()}”`}
              detail="nowe ćwiczenie"
              leading={
                <View style={styles.plus}>
                  <Plus size={20} color={colors.greenDark} strokeWidth={2.5} />
                </View>
              }
              trailing={<Go />}
              onPress={() => openNewExercise(text.trim(), filter === "all" || filter === "own" ? "Klatka" : filter)}
            />
          </CardList>
        )}
        {found.length === 0 && !canAdd && (
          <Txt color={colors.secondary} style={styles.none}>
            {!namesake ? "Nie ma jeszcze ćwiczeń w tej grupie." : namesake.hidden ? "To ćwiczenie jest ukryte albo w innej partii." : "To ćwiczenie jest w innej partii."}
          </Txt>
        )}
      </ScrollView>
      <View style={styles.bottom}>
        <Button label="Gotowe" onPress={close} />
      </View>
    </>
  );
}

export const newExerciseParts = (id: number, name: string, group: string): SheetParts => ({ title: "Nowe ćwiczenie", body: <NewExercise key={id} name={name} group={group} /> });

const MOST_REST_S = 600;
const EXAMPLES: Record<ExerciseKind, string> = { wr: "przysiad", bw: "pompki", wbw: "podciąganie z talerzem", dur: "deska", dist: "wioślarz" };

function NewExercise({ name, group }: { name: string; group: string }) {
  const { data, refresh, openExercises } = useSport();
  const toast = useToast();
  const { submit } = useSend(refresh, "Nie wiadomo, czy ćwiczenie się zapisało. Poszukaj go na liście.");
  const [draft, setDraft] = useState({ name: name.charAt(0).toUpperCase() + name.slice(1), group: group as (typeof MUSCLE_GROUPS)[number], equipment: "" as "" | (typeof EQUIPMENT)[number], kind: "wr" as ExerciseKind, restS: DEFAULT_REST_S, note: "" });
  const change = (next: Partial<typeof draft>) => setDraft((now) => ({ ...now, ...next }));
  const isTaken = exerciseCatalog(data.exercises).some((one) => plain(one.name) === plain(draft.name));
  const save = () =>
    void submit(
      () => run("saveExercise", { ...draft, name: draft.name.trim() }),
      ({ id }) => {
        const open = currentGym();
        if (open) setGym(toggleExercise(open, { ...draft, id, name: draft.name.trim(), own: true, hidden: false }, data));
        openExercises();
        toast(`Dodano ćwiczenie: ${draft.name.trim()}`);
      },
    );
  return (
    <>
      <Field isTitle label="Nazwa ćwiczenia" placeholder="Nazwa, np. Face pull" maxLength={60} value={draft.name} onChange={(next) => change({ name: next })} />
      {isTaken && <Note isError>Takie ćwiczenie już jest.</Note>}
      <View>
        <Label>Partia</Label>
        <Chips label="Partia">
          {MUSCLE_GROUPS.map((value) => (
            <Chip key={value} role="radio" isWhite label={value} isOn={value === draft.group} onPress={() => change({ group: value })} />
          ))}
        </Chips>
      </View>
      <View>
        <Label>Sprzęt</Label>
        <ChipLine label="Sprzęt">
          {EQUIPMENT.map((value) => (
            <Chip key={value} role="radio" isWhite label={value} isOn={value === draft.equipment} onPress={() => change({ equipment: value === draft.equipment ? "" : value })} />
          ))}
        </ChipLine>
      </View>
      <View>
        <Label>Jak mierzysz serię</Label>
        <CardList>
          {(Object.keys(EXERCISE_KINDS) as ExerciseKind[]).map((kind) => (
            <ChoiceRow key={kind} title={EXERCISE_KINDS[kind].label} detail={`np. ${EXAMPLES[kind]}`} isOn={kind === draft.kind} onPress={() => change({ kind })} />
          ))}
        </CardList>
      </View>
      <CardList>
        <StepRow title="Przerwa" value={timer(draft.restS)} canLess={draft.restS > 15} canMore={draft.restS < MOST_REST_S} onLess={() => change({ restS: draft.restS - 15 })} onMore={() => change({ restS: draft.restS + 15 })} />
      </CardList>
      <Field label="Notatka do ćwiczenia" placeholder="Notatka, np. ławka na 3. otworze" maxLength={500} value={draft.note} onChange={(note) => change({ note })} />
      <Button label="Dodaj do treningu" disabled={isTaken || draft.name.trim() === ""} onPress={save} />
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  actions: { gap: 10 },
  template: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  list: { paddingHorizontal: 16, paddingBottom: 12 },
  search: { height: 48, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16 },
  input: { flex: 1, minWidth: 0, height: 46, padding: 0, fontFamily: fonts.regular, fontSize: 17, color: colors.text, outlineWidth: 0 },
  filters: { paddingTop: 10, paddingBottom: 12 },
  exercise: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  plus: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#e4efe6" },
  none: { paddingHorizontal: 4 },
  bottom: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 20 },
});
