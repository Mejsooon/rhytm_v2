import Plus from "lucide-react-native/icons/plus";
import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import type { AccountModule, TileKey } from "@/features/modules/model";
import type { PhoneFunctions } from "@/features/phone/contract";
import { PRICE } from "@/features/plan/limits";

import { Button } from "~/components/button";
import { Card, CardList, Row } from "~/components/card";
import { RadioMark } from "~/components/choices";
import { Press } from "~/components/press";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { aboutOf, isFull, labelOf, LIMIT, missingFrom, modulesText } from "./model";
import { ModuleOrder } from "./order-list";
import { ModuleIcon } from "./tile";

type Plan = Parameters<typeof isFull>[0];

type EditProps = Plan & { keys: TileKey[]; refusals: number; onMove: (key: TileKey, to: number) => void; onRemove: (key: TileKey) => void; onAdd: (key: AccountModule) => void };
export function editParts({ keys, refusals, onMove, onRemove, onAdd, ...account }: EditProps): SheetParts {
  const { plan, modules } = account;
  const isLimited = plan === "free";
  const missing = missingFrom(modules);
  return {
    title: "Moduły",
    subtitle: !isLimited ? undefined : modules.length > LIMIT ? `Plan Free mieści ${LIMIT}. Twoje ${modules.length} zostaje, nowych nie dodasz.` : `Plan Free, ${modules.length} z ${LIMIT}`,
    body: (
      <View>
        <ModuleOrder keys={keys} refusals={refusals} onMove={onMove} onRemove={onRemove} />
        <Note>Sport i Hasła masz na każdym koncie.</Note>
        {missing.length > 0 && (
          <>
            <Txt accessibilityRole="header" style={styles.group}>
              Do dodania
            </Txt>
            <CardList inset={66}>
              {missing.map((key) => (
                <Row
                  key={key}
                  title={labelOf(key)}
                  detail={aboutOf(key)}
                  accessibilityLabel={`Dodaj do konta: ${labelOf(key)}`}
                  leading={<ModuleIcon tileKey={key} />}
                  trailing={
                    <View style={styles.plus}>
                      <Plus size={16} color="#ffffff" strokeWidth={3.25} />
                    </View>
                  }
                  onPress={() => onAdd(key)}
                />
              ))}
            </CardList>
          </>
        )}
      </View>
    ),
  };
}

export function removeParts({ tileKey, plan, modules, onRemove, onKeep }: Plan & { tileKey: TileKey; onRemove: () => void; onKeep: () => void }): SheetParts {
  return {
    title: `Usunąć moduł „${labelOf(tileKey)}”?`,
    body: (
      <>
        <Txt style={styles.text}>Zniknie z Modułów, szukania, Dziś i Kalendarza, a jego powiadomienia ucichną. Dane zostają i wrócą, gdy dodasz moduł ponownie.</Txt>
        {plan === "free" && modules.length > LIMIT && (
          <Txt color={colors.secondary} style={[styles.text, styles.small]}>
            {`Masz teraz ${modulesText(modules.length)}, a plan Free mieści ${LIMIT}. Wróci dopiero wtedy, gdy będziesz mieć ich mniej niż ${LIMIT}.`}
          </Txt>
        )}
        <View style={styles.buttons}>
          <Button kind="quiet" isDanger label="Usuń z konta" onPress={onRemove} />
          <Button kind="quiet" label="Zostaw" onPress={onKeep} />
        </View>
      </>
    ),
  };
}

export function limitParts({ modules, onPlans, onFree }: Plan & { onPlans: () => void; onFree: () => void }): SheetParts {
  return {
    title: `Masz już ${modules.length} z ${LIMIT} modułów`,
    subtitle: "Tyle mieści plan Free.",
    body: (
      <>
        <CardList>
          <Row isPlain title="Free" trailing={<Txt variant="bodyStrong">{modulesText(LIMIT)}</Txt>} />
          <Row isPlain title="Pro" detail={`${PRICE.pro.month} / mies.`} trailing={<Txt variant="bodyStrong">bez limitu</Txt>} />
        </CardList>
        <Txt color={colors.secondary} style={[styles.text, styles.small]}>
          Możesz też zwolnić miejsce: usuń z konta moduł, którego nie używasz. Jego dane zostaną.
        </Txt>
        <View style={styles.buttons}>
          <Button label="Porównaj plany" onPress={onPlans} />
          <Button kind="quiet" label="Zwolnij miejsce" onPress={onFree} />
        </View>
      </>
    ),
  };
}

type NewPage = Parameters<PhoneFunctions["createPage"]>[0];
const EMOJI = ["📄", "💡", "🎯", "🎬", "🍜", "🧳", "🎧", "🌱", "🛠️", "📷"];
const KINDS: { kind: NewPage["kind"]; label: string; detail: string }[] = [
  { kind: "blank", label: "Pusta strona", detail: "piszesz od razu" },
  { kind: "tasks", label: "Lista zadań", detail: "pola do odhaczania" },
  { kind: "database", label: "Baza danych", detail: "tabela, tablica albo karty" },
];

export function PageForm({ onCreate }: { onCreate: (page: NewPage) => void }) {
  const [title, setTitle] = useState("");
  const [emoji, setEmoji] = useState(EMOJI[0]);
  const [kind, setKind] = useState<NewPage["kind"]>("blank");
  const name = title.trim();
  const create = () => name && onCreate({ title: name, icon: `emoji:${emoji}`, kind });
  return (
    <>
      <Card style={styles.name}>
        <Emoji emoji={emoji} />
        <TextInput value={title} onChangeText={setTitle} onSubmitEditing={create} accessibilityLabel="Nazwa strony" placeholder="Nazwa, np. Filmy na zimę" placeholderTextColor="#75757c" autoComplete="off" returnKeyType="done" maxLength={200} style={styles.input} />
      </Card>
      <Card style={styles.icons} accessibilityRole="radiogroup" accessibilityLabel="Ikona">
        {EMOJI.map((choice) => (
          <Press key={choice} accessibilityRole="radio" accessibilityLabel={`Ikona ${choice}`} accessibilityState={{ checked: choice === emoji }} onPress={() => setEmoji(choice)} containerStyle={styles.iconPlace} style={[styles.icon, choice === emoji && styles.iconOn]}>
            <Txt style={styles.iconText}>{choice}</Txt>
          </Press>
        ))}
      </Card>
      <CardList>
        {KINDS.map((choice) => (
          <Row key={choice.kind} title={choice.label} detail={choice.detail} accessibilityRole="radio" accessibilityState={{ checked: choice.kind === kind }} trailing={<RadioMark isOn={choice.kind === kind} />} onPress={() => setKind(choice.kind)} />
        ))}
      </CardList>
      <Button label="Utwórz stronę" disabled={!name} onPress={create} />
    </>
  );
}

export const Emoji = ({ emoji }: { emoji: string }) => (
  <View style={styles.emoji} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
    <Txt style={styles.emojiText}>{emoji}</Txt>
  </View>
);

export const Note = ({ children }: { children: string }) => (
  <Txt variant="secondary" color={colors.secondary} style={styles.note}>
    {children}
  </Txt>
);

const styles = StyleSheet.create({
  note: { paddingTop: 10, paddingHorizontal: 4 },
  group: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 26, letterSpacing: -0.34, paddingTop: 20, paddingHorizontal: 4, paddingBottom: 10 },
  plus: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: colors.green },
  text: { paddingHorizontal: 4 },
  small: { fontSize: 15, lineHeight: 21 },
  buttons: { gap: 10 },
  name: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 12, paddingRight: 18 },
  input: { flex: 1, minWidth: 0, minHeight: 56, padding: 0, fontFamily: fonts.semibold, fontSize: 18, color: colors.text, outlineWidth: 0 },
  icons: { flexDirection: "row", flexWrap: "wrap", padding: 9 },
  iconPlace: { width: "20%", padding: 3 },
  icon: { height: 52, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: colors.background, borderWidth: 2, borderColor: colors.background },
  iconOn: { backgroundColor: colors.card, borderColor: colors.text },
  iconText: { fontSize: 23, lineHeight: 30 },
  emoji: { width: 38, height: 38, borderRadius: 12, backgroundColor: "#f0f0ef", alignItems: "center", justifyContent: "center" },
  emojiText: { fontSize: 21, lineHeight: 28 },
});
