import Plus from "lucide-react-native/icons/plus";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { type CatalogItem, EQUIPMENT, exerciseCatalog, MUSCLE_GROUPS } from "@/features/sport/library";
import { DEFAULT_REST_S, EXERCISE_KINDS, type ExerciseKind } from "@/features/sport/model";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { CardList, Row } from "~/components/card";
import { CheckMark, Chip } from "~/components/choices";
import { Field } from "~/components/field";
import { Press } from "~/components/press";
import { SearchField } from "~/components/search-field";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { useSend } from "~/data/use-send";
import { changeGym, currentGym, setGym } from "~/data/workouts";
import { StepRow } from "~/screens/settings/rows";
import { capital } from "~/screens/today/words";
import { colors } from "~/theme";

import { EXERCISE_FILTERS, type ExerciseFilter, exerciseMeta, findExercises, groupFor, hasSets, isNameTaken, restOf } from "./exercise-model";
import { ChipLine, Chips } from "./form-parts";
import { useLastGym } from "./gym";
import { isInGym, timer, toggleExercise } from "./gym-model";
import { Go, Label, Note } from "./look";
import { ChoiceRow } from "./plan-sheet";
import { useSport } from "./provider";
import { isInTemplate, toggleInTemplate } from "./template-model";

// Where a chosen or a new exercise goes; null: only to the list
export type Into = "gym" | "template" | null;
export type ExerciseForm = { into: Into; name: string; group: string; equipment?: string; item?: CatalogItem };

export const exercisesParts = (id: number, into: Exclude<Into, null>): SheetParts => ({ title: "Dodaj ćwiczenie", isTall: "card", body: into === "gym" ? <ForGym key={id} /> : <ForTemplate key={id} /> });

function ForGym() {
  const gym = useLastGym();
  const { data } = useSport();
  return gym && <Choice into="gym" isOn={(one) => isInGym(gym, one)} onToggle={(one) => changeGym((open) => toggleExercise(open, one, data))} />;
}

function ForTemplate() {
  const { template, changeTemplate } = useSport();
  return template && <Choice into="template" isOn={(one) => isInTemplate(template, one)} onToggle={(one) => changeTemplate((draft) => toggleInTemplate(draft, one))} />;
}

function Choice({ into, isOn, onToggle }: { into: Into; isOn: (one: CatalogItem) => boolean; onToggle: (one: CatalogItem) => void }) {
  const { data, close, openExercise } = useSport();
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<ExerciseFilter>("all");
  const { found, canAdd, none } = findExercises(exerciseCatalog(data.exercises), text, filter);
  return (
    <>
      <ScrollView style={styles.grow} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <SearchField label="Szukaj ćwiczenia" placeholder="Nazwa, partia albo sprzęt" value={text} onChange={setText} />
        <View style={styles.filters}>
          <ChipLine label="Partia">
            {EXERCISE_FILTERS.map(([value, label]) => (
              <Chip key={value} role="radio" isWhite label={label} isOn={value === filter} onPress={() => setFilter(value)} />
            ))}
          </ChipLine>
        </View>
        {found.length > 0 && (
          <CardList>
            {found.map((one) => (
              <Press key={one.name} accessibilityRole="checkbox" accessibilityLabel={`${one.name}, ${exerciseMeta(one)}`} accessibilityState={{ checked: isOn(one) }} onPress={() => onToggle(one)} style={styles.exercise}>
                <View style={styles.grow}>
                  <Txt variant="bodyStrong">{one.name}</Txt>
                  <Txt variant="secondary" color={colors.secondary}>
                    {exerciseMeta(one)}
                  </Txt>
                </View>
                <CheckMark isOn={isOn(one)} />
              </Press>
            ))}
          </CardList>
        )}
        {canAdd && <AddRow text={text} onPress={() => openExercise({ into, name: text.trim(), group: groupFor(filter) })} />}
        {found.length === 0 && !canAdd && (
          <Txt color={colors.secondary} style={styles.none}>
            {none}
          </Txt>
        )}
      </ScrollView>
      <View style={styles.bottom}>
        <Button label="Gotowe" onPress={close} />
      </View>
    </>
  );
}

// A name that is not on the list yet
export const AddRow = ({ text, onPress }: { text: string; onPress: () => void }) => (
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
      onPress={onPress}
    />
  </CardList>
);

export const exerciseParts = (id: number, form: ExerciseForm): SheetParts => ({
  title: !form.item ? "Nowe ćwiczenie" : form.item.own ? "Edytuj ćwiczenie" : form.item.name,
  body: <Form key={id} sheetId={id} {...form} />,
});

const LEAST_REST_S = 15;
const MOST_REST_S = 600;
const EXAMPLES: Record<ExerciseKind, string> = { wr: "przysiad", bw: "pompki", wbw: "podciąganie z talerzem", dur: "deska", dist: "wioślarz" };
type Group = (typeof MUSCLE_GROUPS)[number];
type Equipment = "" | (typeof EQUIPMENT)[number];

export const RestRow = ({ value, onChange }: { value: number; onChange: (restS: number) => void }) => (
  <CardList>
    <StepRow title="Przerwa" value={timer(value)} canLess={value > LEAST_REST_S} canMore={value < MOST_REST_S} onLess={() => onChange(Math.max(LEAST_REST_S, value - 15))} onMore={() => onChange(Math.min(MOST_REST_S, value + 15))} />
  </CardList>
);

function Form({ sheetId, into, name, group, equipment = "", item }: ExerciseForm & { sheetId: number }) {
  const { data, refresh, flush, close, openExercises, openExercise, changeTemplate } = useSport();
  const toast = useToast();
  const { submit, undoing } = useSend(refresh, "Nie wiadomo, czy ćwiczenie się zapisało. Poszukaj go na liście.");
  const [draft, setDraft] = useState({ name: capital(name), group: group as Group, equipment: equipment as Equipment, kind: item?.kind ?? ("wr" as ExerciseKind), restS: item ? item.restS : DEFAULT_REST_S, note: item?.note ?? "" });
  const change = (next: Partial<typeof draft>) => setDraft((now) => ({ ...now, ...next }));
  const isBuiltIn = item !== undefined && !item.own;
  const isLocked = item !== undefined && (hasSets(data, item.id) || (currentGym()?.exercises.some(({ id }) => id !== null && id === item.id) ?? false));
  const isTaken = !isBuiltIn && draft.name.trim() !== "" && isNameTaken(exerciseCatalog(data.exercises).filter(({ id }) => !item || id !== item.id), draft.name);

  const save = () => {
    const saved = { ...draft, name: draft.name.trim() };
    void submit(
      async () => {
        // One deleted a moment ago still has its name
        if (!item) await flush();
        return run("saveExercise", { ...(item?.id && { id: item.id }), ...saved });
      },
      ({ id, targets }) => {
        if (item) {
          close();
          const old = { id, name: item.name, group: item.group as Group, equipment: item.equipment as Equipment, kind: item.kind, restS: item.restS, note: item.note };
          return toast(`Zapisano: ${saved.name}`, () => undoing(() => run("saveExercise", { ...old, ...(targets && { targets }) })));
        }
        const made: CatalogItem = { ...saved, id, own: true, hidden: false };
        const open = currentGym();
        if (into === "gym" && open) setGym(toggleExercise(open, made, data));
        if (into === "template") changeTemplate((template) => toggleInTemplate(template, made));
        if (into) openExercises(into, sheetId);
        else close();
        toast(`Dodano ćwiczenie: ${saved.name}`, into ? undefined : () => undoing(() => run("deleteExercise", id)));
      },
      { once: !item },
    );
  };
  return (
    <>
      {!isBuiltIn && (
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
          {isLocked ? (
            <>
              <Note>Masz już zapisane serie tego ćwiczenia, więc sposobu mierzenia nie zmienisz.</Note>
              <Button kind="quiet" label="Utwórz nowe" onPress={() => openExercise({ into: null, name: "", group: draft.group, equipment: draft.equipment })} />
            </>
          ) : (
            <View>
              <Label>Jak mierzysz serię</Label>
              <CardList>
                {(Object.keys(EXERCISE_KINDS) as ExerciseKind[]).map((kind) => (
                  <ChoiceRow key={kind} title={EXERCISE_KINDS[kind].label} detail={`np. ${EXAMPLES[kind]}`} isOn={kind === draft.kind} onPress={() => change({ kind })} />
                ))}
              </CardList>
            </View>
          )}
        </>
      )}
      {isBuiltIn && <Note>W gotowym ćwiczeniu zmienisz przerwę i notatkę.</Note>}
      <RestRow value={restOf(draft)} onChange={(restS) => change({ restS })} />
      <Field label="Notatka do ćwiczenia" placeholder="Notatka, np. ławka na 3. otworze" maxLength={500} value={draft.note} onChange={(note) => change({ note })} />
      {isLocked && !isBuiltIn && <Note>Zmiana obejmie wszystkie szablony i treningi, także stare.</Note>}
      <Button label={item ? "Zapisz ćwiczenie" : into === "gym" ? "Dodaj do treningu" : into === "template" ? "Dodaj do szablonu" : "Dodaj ćwiczenie"} disabled={isTaken || draft.name.trim() === ""} onPress={save} />
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  list: { paddingHorizontal: 16, paddingBottom: 12 },
  filters: { paddingTop: 10, paddingBottom: 12 },
  exercise: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  plus: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#e4efe6" },
  none: { paddingHorizontal: 4 },
  bottom: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 20 },
});
