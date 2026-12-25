import Plus from "lucide-react-native/icons/plus";
import { StyleSheet, View } from "react-native";

import type { Area } from "@/features/projects/model";

import { Button } from "~/components/button";
import { CardList, Row } from "~/components/card";
import { RadioMark } from "~/components/choices";
import { Field } from "~/components/field";
import { Press } from "~/components/press";
import { RemoveMark } from "~/components/remove-mark";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { Form, Go } from "~/screens/learn/look";
import { colors } from "~/theme";

import { type AreaDraft, areaProblem } from "./form-model";
import { projectsText } from "./model";
import { useProjects } from "./provider";

export const areasParts = (): SheetParts => ({ title: "Obszary", subtitle: "Każdy projekt ma jeden obszar.", body: <Areas /> });
function Areas() {
  const { data, openArea, removeArea } = useProjects();
  const isLast = data.areas.length === 1;
  return (
    <>
      <CardList inset={50}>
        {data.areas.map((area) => {
          const count = data.projects.filter(({ areaId }) => areaId === area.id).length;
          return (
            <View key={area.id} style={styles.row}>
              <Press accessibilityLabel={isLast ? `Nie można usunąć ostatniego obszaru: ${area.name}` : `Usuń obszar: ${area.name}`} disabled={isLast} onPress={() => removeArea(area)} style={[styles.remove, isLast && styles.off]}>
                <RemoveMark />
              </Press>
              <Press accessibilityLabel={`Zmień obszar: ${area.name}`} onPress={() => openArea(area)} containerStyle={styles.grow} style={styles.area}>
                <Txt style={styles.grow}>{area.name}</Txt>
                {count > 0 && (
                  <Txt variant="secondary" color={colors.secondary}>
                    {projectsText(count)}
                  </Txt>
                )}
                <Go />
              </Press>
            </View>
          );
        })}
      </CardList>
      <Button kind="quiet" Icon={Plus} label="Nowy obszar" onPress={() => openArea(null)} />
    </>
  );
}

type AreaProps = { draft: AreaDraft; change: (next: Partial<AreaDraft>) => void; onSaved: (id: string) => void };
export const areaParts = (props: AreaProps): SheetParts => ({ title: props.draft.edit ? "Zmień obszar" : "Nowy obszar", isTall: "fit", body: <AreaForm {...props} /> });
function AreaForm({ draft, change, onSaved }: AreaProps) {
  const { data, actions } = useProjects();
  return (
    <Form problem={areaProblem(draft, data.areas)} label={draft.edit ? "Zapisz obszar" : "Dodaj obszar"} onSave={() => void actions.saveArea({ id: draft.edit?.id ?? null, name: draft.name.trim() }, onSaved)}>
      <Field isTitle label="Nazwa obszaru" placeholder="Nazwa, np. Dom" value={draft.name} onChange={(name) => change({ name })} maxLength={30} returnKeyType="done" />
    </Form>
  );
}

type MoveDraft = { area: Area; to: string };
type MoveProps = { draft: MoveDraft; count: number; change: (next: Partial<MoveDraft>) => void; onSave: () => void };
export const moveParts = (props: MoveProps): SheetParts => ({ title: `Usunąć „${props.draft.area.name}”?`, subtitle: `Wybierz, dokąd przenieść ${projectsText(props.count)}.`, isTall: "fit", body: <Move {...props} /> });
function Move({ draft: { area, to }, change, onSave }: MoveProps) {
  const { data } = useProjects();
  const countOf = (id: string) => projectsText(data.projects.filter(({ areaId }) => areaId === id).length);
  return (
    <Form problem="" label="Przenieś i usuń obszar" onSave={onSave}>
      <CardList>
        {data.areas
          .filter(({ id }) => id !== area.id)
          .map(({ id, name }) => (
            <Row key={id} title={name} detail={countOf(id)} accessibilityRole="radio" accessibilityState={{ checked: id === to }} trailing={<RadioMark isOn={id === to} />} onPress={() => change({ to: id })} />
          ))}
      </CardList>
    </Form>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", alignItems: "center" },
  remove: { width: 50, height: 54, alignItems: "center", justifyContent: "center" },
  off: { opacity: 0.35 },
  area: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 10, paddingRight: 14 },
});
