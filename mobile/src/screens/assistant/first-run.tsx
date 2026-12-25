// The consent: nothing is chosen in advance
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CONSENT_VERSION } from "@/features/assistant/access";
import type { AddressForm } from "@/features/assistant/instructions";
import { changeableModules, MODULES, NEWS_PARTS, offeredModules, type ReadModule, WEB_SEARCH } from "@/features/assistant/sources";
import type { PhoneAssistant } from "@/features/phone/contract";

import { run } from "~/auth/session";
import { AssistantFace } from "~/components/assistant-face";
import { Button } from "~/components/button";
import { CardList } from "~/components/card";
import { Segments } from "~/components/choices";
import { Press } from "~/components/press";
import { SectionHead } from "~/components/section-head";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { Toggle } from "~/components/toggle";
import { isOnline } from "~/data/network";
import { SAVE_ERROR } from "~/data/use-send";
import { SettingRow } from "~/screens/settings/rows";
import { bottomEdge, colors, fonts, GUTTER, topEdge } from "~/theme";

import { Gray, SOURCE_LOOKS, Tile } from "./look";
import { destinationSheet, newsSheet } from "./sheets";

const FORMS: { value: AddressForm; label: string }[] = [
  { value: "neutral", label: "Bez form" },
  { value: "m", label: "Zrobiłeś" },
  { value: "f", label: "Zrobiłaś" },
];

type Props = { data: PhoneAssistant; isRenewed: boolean; canRead: boolean; onSheet: (parts: SheetParts) => void; onStarted: () => Promise<void>; onLater: () => void };

export function FirstRun({ data: { access, hasHealth }, isRenewed, canRead, onSheet, onStarted, onLater }: Props) {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [chosen, setChosen] = useState<ReadModule[]>([]);
  const [canChange, setCanChange] = useState(false);
  const [canSearch, setCanSearch] = useState(false);
  const [form, setForm] = useState<AddressForm>(access.addressForm);
  const [isSaving, setSaving] = useState(false);
  const offered = offeredModules(access.accountModules).filter((key) => hasHealth || (key !== "sport" && key !== "food"));
  const isAll = chosen.length === offered.length;
  // Without anything left to change the permission ends, and choosing a module again does not bring it back
  const choose = (next: ReadModule[]) => {
    setChosen(next);
    if (changeableModules(next).length === 0) setCanChange(false);
  };

  async function start() {
    if (!isOnline()) return toast("Do tego potrzebujesz internetu.");
    setSaving(true);
    const named = form === access.addressForm ? null : await run("saveAddressForm", form);
    const isNamed = named === null || (named.ok && "result" in named && named.result.ok);
    const saved = isNamed ? await run("saveConsent", chosen, null, CONSENT_VERSION, canChange, canSearch) : named;
    const result = saved?.ok && "result" in saved ? saved.result : null;
    if (!result?.ok) toast(result?.message ?? SAVE_ERROR);
    // Also after a failure: the reply could have been lost, or the consent was given elsewhere
    await onStarted();
    setSaving(false);
  }

  return (
    <View style={styles.screen}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: GUTTER, paddingTop: topEdge(insets.top), paddingBottom: bottomEdge(insets.bottom) + 150 }}>
        <View style={styles.intro}>
          <AssistantFace width={60} />
          <Txt variant="screenTitle" accessibilityRole="header" style={styles.title}>
            {isRenewed ? "Zgoda ma nową treść" : "Zanim zaczniemy"}
          </Txt>
          <Txt color={colors.secondary} style={styles.lead}>
            {isRenewed ? `${NEWS_PARTS[0]} Dlatego wybierz wszystko jeszcze raz. Rozmowy i zmiany w planie zostają.` : "Asystent odpowiada na pytania o Twój tydzień i zmienia plan na prośbę. Ty decydujesz, co zobaczy."}
          </Txt>
        </View>
        <CardList>
          <SettingRow key="who" isStrong title="Kto odpowiada: model rhytm" detail="Pytania trafiają do firmy Anthropic, a głosówki do Microsoft, także poza Unię Europejską. Przeczytaj, co dokładnie i na jak długo." onPress={() => onSheet(destinationSheet(hasHealth))} />
          {isRenewed && <SettingRow key="news" isStrong title="Co jeszcze się zmieniło" onPress={() => onSheet(newsSheet())} />}
        </CardList>
        {!hasHealth && (
          <View style={styles.health}>
            <Gray>Bez zgody na dane o zdrowiu asystent nie czyta Sportu, snu i Odżywiania ani nie prowadzi pamięci. Włączysz ją w Ustawieniach: Konto i bezpieczeństwo.</Gray>
          </View>
        )}
        <SectionHead title="Co może czytać" note={chosen.length > 0 ? `${chosen.length} z ${offered.length}` : "nic nie zaznaczone"} />
        <CardList inset={66}>
          {offered.map((key) => (
            <Toggle
              key={key}
              inCard
              isStrong
              leading={<Tile look={SOURCE_LOOKS[key === "habits" && hasHealth ? "sleep" : key]} />}
              label={key === "habits" && !hasHealth ? "Nawyki" : MODULES[key].label}
              detail={key === "habits" && !hasHealth ? "Odhaczenia i serie" : MODULES[key].description}
              isOn={chosen.includes(key)}
              onChange={(isOn) => choose(offered.filter((other) => (other === key ? isOn : chosen.includes(other))))}
            />
          ))}
        </CardList>
        <Press onPress={() => choose(isAll ? [] : offered)} style={styles.all}>
          <Txt color={colors.link} style={styles.medium}>
            {isAll ? "Odznacz wszystkie" : "Zaznacz wszystkie"}
          </Txt>
        </Press>
        <SectionHead title="Co może robić" />
        <CardList>
          <Toggle key="change" inCard isStrong label="Zmieniaj plan na moją prośbę" detail="Każdą zmianę cofniesz. Własne pomysły tylko proponuje." disabled={changeableModules(chosen).length === 0} isOn={canChange} onChange={setCanChange} />
          <Toggle key="web" inCard isStrong label={WEB_SEARCH.label} detail={WEB_SEARCH.description} isOn={canSearch} onChange={setCanSearch} />
        </CardList>
        <SectionHead title="Jak się zwracać" />
        <Segments label="Jak się do Ciebie zwracać" options={FORMS} value={form} onChange={setForm} />
        <View style={styles.last}>
          <Gray>Hasła nigdy nie trafiają do asystenta. Wszystkie zgody zmienisz w Ustawieniach.</Gray>
        </View>
      </ScrollView>
      <LinearGradient colors={["rgba(244,244,243,0)", colors.background]} locations={[0, 0.26]} style={[styles.bottom, { paddingBottom: bottomEdge(insets.bottom) }]}>
        <Button label={chosen.length > 0 ? "Zacznij" : "Zacznij bez danych"} disabled={isSaving} onPress={() => void start()} />
        <Press onPress={onLater} style={styles.later}>
          <Txt style={styles.medium}>{canRead ? "Na razie tylko czytaj rozmowy" : "Nie teraz"}</Txt>
        </Press>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, backgroundColor: colors.background },
  intro: { paddingTop: 26, paddingHorizontal: 4, paddingBottom: 18 },
  title: { fontSize: 32, lineHeight: 38, paddingTop: 24 },
  lead: { lineHeight: 23, paddingTop: 6 },
  health: { paddingTop: 10 },
  all: { height: 44, paddingHorizontal: 16, justifyContent: "center", alignSelf: "flex-start" },
  medium: { fontFamily: fonts.medium },
  last: { paddingTop: 18 },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, paddingTop: 30, paddingHorizontal: GUTTER },
  later: { height: 44, marginTop: 4, alignItems: "center", justifyContent: "center" },
});
