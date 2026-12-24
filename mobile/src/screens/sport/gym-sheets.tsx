import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { formatVolume } from "@/features/sport/model";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { RadioMark } from "~/components/choices";
import { Press } from "~/components/press";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { useToast } from "~/components/toast";
import { useSend } from "~/data/use-send";
import { changeGym, finishGym, setGym, showSaved } from "~/data/workouts";

import { Rating, WhenDone } from "./form-parts";
import { setsText, useLastGym } from "./gym";
import { doneCount, editGym, type Gym, newTemplateName, setsOf, volumeOf, workoutOf } from "./gym-model";
import { Note } from "./look";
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

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  actions: { gap: 10 },
  template: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
});
