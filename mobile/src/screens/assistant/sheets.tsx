import Check from "lucide-react-native/icons/check";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import ExternalLink from "lucide-react-native/icons/external-link";
import Globe from "lucide-react-native/icons/globe";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useState } from "react";
import { Linking, StyleSheet, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { Access } from "@/features/assistant/access";
import { onDay } from "@/features/assistant/chat-texts";
import type { ChatMessage } from "@/features/assistant/chat-core";
import { ASSISTANT_LIMITS } from "@/features/assistant/limits";
import type { AssistantUsage } from "@/features/assistant/load-conversations";
import { PLANS } from "@/features/assistant/made-plans";
import { type ChangeModule, DESTINATION_PARTS, NEWS_PARTS, offeredModules, SOURCES, type SourceKey, WEB_SEARCH } from "@/features/assistant/sources";
import { returnChoices, type ReturnDay } from "@/features/assistant/returns/return-dates";
import { siteName } from "@/features/assistant/web-source";
import { shortDay } from "@/features/sport/week-model";

import { Button } from "~/components/button";
import { CardList, Row } from "~/components/card";
import { Chip, RadioMark } from "~/components/choices";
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

// `onPlan`: null while an answer is being written
type AddProps = { access: Access; hasHealth: boolean; usage: AssistantUsage; chosen: SourceKey[]; onChange: (sources: SourceKey[]) => void; onSettings: () => void; onPlan: ((text: string, sources: SourceKey[]) => void) | null; onClose: () => void };
export const addSheet = (props: AddProps): SheetParts => ({ title: "Dodaj do rozmowy", body: <Add {...props} /> });

const PLAN_DETAILS: Partial<Record<ChangeModule, string>> = { calendar: "bloki w wolnych godzinach", sport: "4 tygodnie biegania albo siłowni", food: "7 dni z Twoich przepisów" };

function Add({ access, hasHealth, usage, chosen: before, onChange, onSettings, onPlan, onClose }: AddProps) {
  const [chosen, setChosen] = useState(before);
  const modules = offeredModules(access.accountModules);
  const offered = (Object.keys(SOURCES) as SourceKey[]).filter((key) => modules.includes(SOURCES[key].module) && (hasHealth || (key !== "sport" && key !== "sleep" && key !== "food")));
  const allowed = offered.filter((key) => access.sources.includes(key));
  const toggle = (key: SourceKey) => {
    const next = chosen.includes(key) ? chosen.filter((other) => other !== key) : [...chosen, key];
    setChosen(next);
    onChange(next);
  };
  const { question: max, plan: maxPlans } = ASSISTANT_LIMITS[access.plan];
  const left = Math.max(0, maxPlans - usage.plan);
  const plans = PLANS.filter(({ module }) => modules.includes(module) && (hasHealth || module === "calendar"));
  return (
    <>
      <View style={styles.headingRow}>
        <Txt variant="heading" accessibilityRole="header" style={styles.heading}>
          Ułóż plan
        </Txt>
        <Txt variant="secondary" color={colors.secondary}>{`zostało ${left} z ${maxPlans}`}</Txt>
      </View>
      <CardList inset={66}>
        {plans.map(({ module, name, text, sources }) => {
          const canChange = access.changeModules.includes(module);
          const isOff = canChange && (left === 0 || !onPlan);
          return (
            <Row
              key={module}
              accessibilityState={{ disabled: isOff }}
              disabled={isOff}
              leading={<Tile look={SOURCE_LOOKS[module]} />}
              title={name}
              detail={canChange ? PLAN_DETAILS[module] : "Włącz zmiany w Ustawieniach"}
              trailing={<ChevronRight size={18} color={colors.chevron} />}
              onPress={() => (canChange ? onPlan?.(text, sources.filter((key) => access.sources.includes(key))) : onSettings())}
            />
          );
        })}
      </CardList>
      {left === 0 && <Gray>{`Limit na ten miesiąc wykorzystany, od nowa ${onDay(usage.resetsOn)}.`}</Gray>}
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

// `returnsOn`: null when the assistant may not come back
export const optionsSheet = ({ title, returnsOn, onReturn, onSettings, onDelete }: { title: string; returnsOn: ReturnDay | "never" | null; onReturn: () => void; onSettings: () => void; onDelete: () => void }): SheetParts => ({
  title,
  body: (
    <>
      <CardList>
        {returnsOn && <SettingRow title="Kiedy wrócić" value={returnsOn === "never" ? "nie wraca" : returnsOn === "data" ? "gdy się uzbiera" : shortDay(returnsOn)} onPress={onReturn} />}
        <SettingRow title="Zgody i pamięć" detail="w Ustawieniach" onPress={onSettings} />
      </CardList>
      <CardList>
        <SettingRow title="Usuń rozmowę" titleColor={colors.danger} trailing={<Trash2 size={20} color={colors.danger} />} onPress={onDelete} />
      </CardList>
    </>
  ),
});

export const returnSheet = ({ today, returnsOn, onPick, onDrop }: { today: IsoDate; returnsOn: ReturnDay | undefined; onPick: (date: IsoDate) => void; onDrop: () => void }): SheetParts => ({
  title: "Kiedy mam wrócić?",
  subtitle: "Zapytam wtedy, jak poszło.",
  body: (
    <>
      <View accessibilityRole="radiogroup">
        <CardList>
          {returnChoices(today).map(({ date, label, note }) => (
            <Row key={date} accessibilityRole="radio" accessibilityState={{ checked: date === returnsOn }} title={label} detail={note} trailing={<RadioMark isOn={date === returnsOn} />} onPress={() => onPick(date)} />
          ))}
        </CardList>
      </View>
      {returnsOn && <Button kind="quiet" isGray label="Nie wracaj do tego" onPress={onDrop} />}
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
  headingRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingRight: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  delete: { height: 50, borderRadius: 25, backgroundColor: "#fbe9e7", alignItems: "center", justifyContent: "center" },
  locked: { height: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: colors.quiet, justifyContent: "center" },
  lockedText: { fontFamily: fonts.medium, fontSize: 15 },
  usage: { gap: 8, paddingTop: 6, paddingHorizontal: 4 },
  usageText: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
});
