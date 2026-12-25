import Check from "lucide-react-native/icons/check";
import ExternalLink from "lucide-react-native/icons/external-link";
import Globe from "lucide-react-native/icons/globe";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useState } from "react";
import { Linking, StyleSheet, View } from "react-native";

import type { Access } from "@/features/assistant/access";
import { onDay } from "@/features/assistant/chat-texts";
import type { ChatMessage } from "@/features/assistant/chat-core";
import { ASSISTANT_LIMITS } from "@/features/assistant/limits";
import type { AssistantUsage } from "@/features/assistant/load-conversations";
import { DESTINATION_PARTS, NEWS_PARTS, offeredModules, SOURCES, type SourceKey, WEB_SEARCH } from "@/features/assistant/sources";
import { siteName } from "@/features/assistant/web-source";

import { Button } from "~/components/button";
import { CardList, Row } from "~/components/card";
import { Chip } from "~/components/choices";
import { Press } from "~/components/press";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";
import { SettingRow } from "~/screens/settings/rows";

import { pagesOf } from "./answer";
import { Bar, Gray, PLAIN_LOOK, SOURCE_LOOKS, Tile } from "./look";

export function sourcesSheet(message: ChatMessage): SheetParts {
  const { details } = message;
  const { pages, isCited } = pagesOf(message.text, details);
  const steps = details?.steps ?? [];
  const counts = (details?.counts ?? []).filter(([source]) => source in SOURCES);
  return {
    title: "Skąd ta odpowiedź",
    body: (
      <>
        {steps.length > 0 && (
          <View style={styles.steps}>
            {steps.map(({ text }, i) => (
              <View key={i} style={styles.step}>
                <Check size={16} color={colors.text} strokeWidth={2.25} />
                <Txt style={styles.grow}>{text}</Txt>
              </View>
            ))}
          </View>
        )}
        {counts.length > 0 && (
          <CardList inset={66}>
            {counts.map(([source, count]) => (
              <Row key={source} leading={<Tile look={SOURCE_LOOKS[source]} />} title={SOURCES[source].short} detail={count} />
            ))}
          </CardList>
        )}
        {pages.length > 0 && !isCited && (
          <View>
            <Txt variant="bodyStrong" style={styles.text}>
              Znalezione strony
            </Txt>
            <Gray>Asystent nie wskazał, co pochodzi z której strony. Warto to sprawdzić.</Gray>
          </View>
        )}
        {pages.length > 0 && (
          <CardList inset={66}>
            {pages.map(({ url, title }) => (
              <Row
                key={url}
                accessibilityRole="link"
                accessibilityLabel={`${title}, ${siteName(url)}, otwiera się w przeglądarce`}
                leading={<Tile look={{ ...PLAIN_LOOK, Icon: Globe, color: colors.text }} />}
                title={title}
                detail={siteName(url)}
                trailing={<ExternalLink size={16} color={colors.text} />}
                onPress={() => void Linking.openURL(url)}
              />
            ))}
          </CardList>
        )}
        <Gray>Hasła nigdy nie trafiają do asystenta.</Gray>
      </>
    ),
  };
}

type AddProps = { access: Access; hasHealth: boolean; usage: AssistantUsage; chosen: SourceKey[]; onChange: (sources: SourceKey[]) => void; onSettings: () => void; onClose: () => void };
export const addSheet = (props: AddProps): SheetParts => ({ title: "Dodaj do rozmowy", body: <Add {...props} /> });

function Add({ access, hasHealth, usage, chosen: before, onChange, onSettings, onClose }: AddProps) {
  const [chosen, setChosen] = useState(before);
  const modules = offeredModules(access.accountModules);
  const offered = (Object.keys(SOURCES) as SourceKey[]).filter((key) => modules.includes(SOURCES[key].module) && (hasHealth || (key !== "sport" && key !== "sleep" && key !== "food")));
  const allowed = offered.filter((key) => access.sources.includes(key));
  const toggle = (key: SourceKey) => {
    const next = chosen.includes(key) ? chosen.filter((other) => other !== key) : [...chosen, key];
    setChosen(next);
    onChange(next);
  };
  const max = ASSISTANT_LIMITS[access.plan].question;
  return (
    <>
      <Txt variant="heading" accessibilityRole="header" style={styles.heading}>
        Zawsze uwzględnij
      </Txt>
      <View style={styles.chips}>
        {allowed.map((key) => (
          <Chip key={key} label={SOURCES[key].short} isOn={chosen.includes(key)} onPress={() => toggle(key)} />
        ))}
        {offered
          .filter((key) => !allowed.includes(key))
          .map((key) => (
            <Press key={key} onPress={onSettings} style={styles.locked}>
              <Txt color={colors.secondary} style={styles.lockedText}>{`${SOURCES[key].short}, włącz w Ustawieniach`}</Txt>
            </Press>
          ))}
      </View>
      <Gray>Bez wyboru asystent sam dobiera dane do pytania.</Gray>
      <View style={styles.usage}>
        <View style={styles.usageText}>
          <Txt variant="bodyStrong">{`${usage.question} z ${max} pytań`}</Txt>
          <Txt variant="secondary" color={colors.secondary}>{`od nowa ${onDay(usage.resetsOn)}`}</Txt>
        </View>
        <Bar part={usage.question / max} />
      </View>
      {chosen.length > 0 && <Button label="Gotowe" onPress={onClose} />}
    </>
  );
}

export const optionsSheet = ({ title, onSettings, onDelete }: { title: string; onSettings: () => void; onDelete: () => void }): SheetParts => ({
  title,
  body: (
    <>
      <CardList>
        <SettingRow title="Zgody i pamięć" detail="w Ustawieniach" onPress={onSettings} />
      </CardList>
      <CardList>
        <SettingRow title="Usuń rozmowę" titleColor={colors.danger} trailing={<Trash2 size={20} color={colors.danger} />} onPress={onDelete} />
      </CardList>
    </>
  ),
});

export const deleteSheet = (onDelete: () => void): SheetParts => ({
  title: "Usunąć rozmowę?",
  body: (
    <>
      <Txt color={colors.secondary} style={styles.long}>
        Zniknie na zawsze razem z ustaleniami i nie trafi do Kosza. Zapamiętane rzeczy zostają w Ustawieniach.
      </Txt>
      <Press onPress={onDelete} style={styles.delete}>
        <Txt variant="bodyStrong" color="#a3271b">
          Usuń rozmowę
        </Txt>
      </Press>
    </>
  ),
});

const Part = ({ title, text }: { title: string; text: string }) => (
  <View>
    <Txt variant="bodyStrong" accessibilityRole="header" style={styles.text}>
      {title}
    </Txt>
    <Txt color={colors.closeIcon} style={styles.long}>
      {text}
    </Txt>
  </View>
);

export const destinationSheet = (hasHealth: boolean): SheetParts => ({
  title: "Co trafia i dokąd",
  body: (
    <>
      {DESTINATION_PARTS.map(({ title, text }) => (
        <Part key={title} title={title} text={title === "Pamięć" && !hasHealth ? "Wyłączona, dopóki nie ma zgody na dane o zdrowiu." : text} />
      ))}
      <Part title="Internet" text={WEB_SEARCH.description} />
    </>
  ),
});

export const newsSheet = (): SheetParts => ({
  title: "Co jeszcze się zmieniło",
  body: NEWS_PARTS.slice(1).map((text) => (
    <Txt key={text} color={colors.closeIcon} style={styles.long}>
      {text}
    </Txt>
  )),
});

const styles = StyleSheet.create({
  grow: { flex: 1 },
  text: { paddingHorizontal: 4 },
  long: { lineHeight: 23, paddingHorizontal: 4 },
  steps: { paddingHorizontal: 4 },
  step: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 34 },
  heading: { fontSize: 17, lineHeight: 22, paddingHorizontal: 4, fontFamily: fonts.bold },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  delete: { height: 50, borderRadius: 25, backgroundColor: "#fbe9e7", alignItems: "center", justifyContent: "center" },
  locked: { height: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: colors.quiet, justifyContent: "center" },
  lockedText: { fontFamily: fonts.medium, fontSize: 15 },
  usage: { gap: 8, paddingTop: 6, paddingHorizontal: 4 },
  usageText: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
});
