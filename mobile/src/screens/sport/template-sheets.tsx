import { StyleSheet, View } from "react-native";

import { plPlural } from "@/features/sport/model";

import { Button } from "~/components/button";
import { CardList, Row } from "~/components/card";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { colors } from "~/theme";

import { RestRow } from "./exercise-sheets";
import { BigField } from "./look";
import { useSport } from "./provider";
import { changeInTemplate, targetText, TEMPLATE_LIMIT, type TemplateDraft } from "./template-model";

export const limitParts = (onPlans: () => void, onClose: () => void): SheetParts => ({
  title: `Masz już ${TEMPLATE_LIMIT} z ${TEMPLATE_LIMIT} szablonów`,
  subtitle: "Tyle mieści plan Free.",
  body: (
    <>
      <CardList>
        <Row isPlain title="Free" trailing={<Txt variant="bodyStrong">{plPlural(TEMPLATE_LIMIT, "szablon", "szablony", "szablonów")}</Txt>} />
        <Row isPlain title="Pro" trailing={<Txt variant="bodyStrong">bez limitu</Txt>} />
      </CardList>
      <Txt variant="secondary" color={colors.secondary} style={styles.text}>
        Możesz też zwolnić miejsce: usuń szablon, którego nie używasz. Zapisane treningi zostaną.
      </Txt>
      <View style={styles.buttons}>
        <Button label="Porównaj plany" onPress={onPlans} />
        <Button kind="quiet" label="Wróć" onPress={onClose} />
      </View>
    </>
  ),
});

// Changes stay only in the draft, so leaving it asks first when it cannot be saved
export const dropParts = (id: string | null, missing: string, onDrop: () => void, onClose: () => void): SheetParts => ({
  title: id ? "Odrzucić zmiany?" : "Odrzucić szablon?",
  subtitle: `Nie da się go tak zapisać. ${missing}`,
  body: (
    <View style={styles.buttons}>
      <Button isDanger label={id ? "Odrzuć zmiany" : "Odrzuć szablon"} onPress={onDrop} />
      <Button kind="quiet" label="Wróć" onPress={onClose} />
    </View>
  ),
});

const EXAMPLES = { wr: "Powtórzenia, np. 8–10", bw: "Powtórzenia, np. 8–10", wbw: "Powtórzenia, np. 8–10", dur: "Cel serii, np. 45 s albo 1:30", dist: "Cel, np. 2 km" };

export const targetParts = (id: number, key: string, template: TemplateDraft | null): SheetParts => ({
  title: template?.exercises.find((one) => one.key === key)?.name ?? "Ćwiczenie",
  subtitle: `Szablon: ${template?.name.trim() || "bez nazwy"}`,
  body: <Target key={id} name={key} />,
});

function Target({ name }: { name: string }) {
  const { template, changeTemplate, close } = useSport();
  const exercise = template?.exercises.find(({ key }) => key === name);
  if (!exercise) return null;
  const change = (next: { repsText?: string; restS?: number }) => changeTemplate((draft) => changeInTemplate(draft, name, next));
  return (
    <>
      <BigField label={EXAMPLES[exercise.kind]} value={exercise.repsText} maxLength={20} onChange={(text) => change({ repsText: targetText(text) })} />
      <RestRow value={exercise.restS} onChange={(restS) => change({ restS })} />
      <Button label="Gotowe" onPress={close} />
    </>
  );
}

const styles = StyleSheet.create({ text: { paddingHorizontal: 4 }, buttons: { gap: 10 } });
