import MessageCircle from "lucide-react-native/icons/message-circle";
import Sparkles from "lucide-react-native/icons/sparkles";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet } from "react-native";

import { CONSENT_VERSION, hasConsent, isOutdated } from "@/features/assistant/access";
import { onDay } from "@/features/assistant/chat-texts";
import type { AddressForm } from "@/features/assistant/instructions";
import { ASSISTANT_LIMITS, COST_LIMITS, usdText } from "@/features/assistant/limits";
import { ADDRESS_FORMS, type ChangeModule, CHANGES, CONSENT_NEWS, DATA_DESTINATION, MODULES, offeredModules, type ReadModule, WEB_SEARCH } from "@/features/assistant/sources";
import { longDate } from "@/features/habits/text";
import type { PhoneAssistantSettings } from "@/features/phone/contract";
import { planLabel } from "@/features/plan/limits";
import { plPlural } from "@/features/sport/model";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { SavedToggle, Toggle } from "~/components/toggle";
import { useScreen } from "~/data/screens";
import { useSend } from "~/data/use-send";
import { forgetChats } from "~/screens/assistant/chat";
import { lower } from "~/screens/assistant/list";
import { Bar } from "~/screens/assistant/look";
import { Failed } from "~/screens/habits/provider";
import { colors, fonts } from "~/theme";

import { Page } from "./provider";
import { ButtonRow, Group, IconTile, SettingRow, TextAction } from "./rows";
import { Confirm, Pick, useSheet } from "./sheets";

const LOST = "Nie wiadomo, czy się zapisało. Sprawdź, gdy wróci internet.";
const NO_CONSENT = "najpierw daj mu dostęp do danych";

export type BodyProps = { data: PhoneAssistantSettings; loadedAt: number; refresh: () => Promise<void> };

// Each page reads the settings by itself, because a notification can open any of them
export function withAssistant(title: string, back: "settings" | "assistant", Body: (props: BodyProps) => React.ReactNode) {
  return function AssistantPage() {
    const { data, loadedAt, hasFailed, refresh } = useScreen("assistantSettings");
    if (data) return <Body data={data} loadedAt={loadedAt} refresh={refresh} />;
    return (
      <Page title={title} back={back}>
        {hasFailed ? (
          <Failed what="ustawień asystenta" onRetry={() => void refresh()} />
        ) : (
          <Txt color={colors.secondary} style={styles.none}>{loadedAt ? "Asystent nie jest włączony na tym koncie." : "Wczytuję ustawienia asystenta."}</Txt>
        )}
      </Page>
    );
  };
}

// Without the consent to health data Sport and food are not shown, but the stored list still has them
const shownModules = ({ access, hasHealth }: PhoneAssistantSettings) => offeredModules(access.accountModules).filter((key) => hasHealth || (key !== "sport" && key !== "food"));
const isChangeable = (key: ReadModule): key is ChangeModule => key in CHANGES;
const labelOf = (key: ReadModule, hasHealth: boolean) => (key === "habits" && !hasHealth ? "Nawyki" : MODULES[key].label);
const allowedOf = ({ access }: PhoneAssistantSettings) => (hasConsent(access) ? offeredModules(access.accountModules).filter((key) => access.readModules.includes(key)) : null);
const usd = (value: number) => usdText(value).replace(/,00$/, "");

function UsageCard({ access: { plan }, usage: { question, spent, resetsOn }, clock: { today } }: PhoneAssistantSettings) {
  const isSpent = spent >= COST_LIMITS[plan];
  const [used, max] = isSpent ? [spent, COST_LIMITS[plan]] : [question, ASSISTANT_LIMITS[plan].question];
  const from = longDate(resetsOn, today).replace(" ", "\u00a0");
  return (
    <Card style={styles.usage}>
      <Txt variant="secondary" color={colors.secondary}>
        {isSpent ? "Zużycie modelu w tym miesiącu" : "Pytania w tym miesiącu"}
      </Txt>
      <Txt style={styles.used}>
        {isSpent ? usd(used) : used.toLocaleString("pl-PL")}
        <Txt style={styles.max}>{`  z ${max.toLocaleString("pl-PL")}${isSpent ? " USD" : ""}`}</Txt>
      </Txt>
      <Bar part={used / max} isFull={used >= max} />
      <Txt variant="secondary" color={colors.secondary} style={styles.usageNote}>
        {isSpent ? `Zużycie się skończyło. Asystent wróci ${onDay(resetsOn).replace(/\d\S*$/, from)}.` : `Od ${from} liczą się od nowa. Poprawiona wiadomość i ponowna odpowiedź to też nowe pytanie.`}
      </Txt>
    </Card>
  );
}

function Assistant({ data, refresh }: BodyProps) {
  const router = useRouter();
  const toast = useToast();
  const { send } = useSend(refresh, LOST);
  const { show, close, sheet } = useSheet();
  const [form, setForm] = useState<AddressForm | null>(null);
  const { access, usage, history, recent, memories, clock, hasHealth } = data;
  const { plan } = access;
  const limits = ASSISTANT_LIMITS[plan];
  const isAllowed = hasConsent(access);
  const offered = shownModules(data);
  const changeable = offered.filter(isChangeable);
  const shownForm = form ?? access.addressForm;
  const go = (page: "dostawca" | "czyta" | "zmienia" | "zmiany" | "pamiec") => () => router.navigate(`/moduly/ustawienia/asystent/${page}`);

  const pickForm = () =>
    show({
      title: "Jak się do Ciebie zwracać",
      body: (
        <Pick
          options={ADDRESS_FORMS}
          value={shownForm}
          onPick={(next) => {
            close();
            setForm(next);
            void send(() => run("saveAddressForm", next), undefined, { waits: true }).finally(() => setForm(null));
          }}
        />
      ),
    });
  const askDelete = () =>
    show({
      title: "Usunąć historię rozmów?",
      subtitle: `${plPlural(history.count, "rozmowa zniknie", "rozmowy znikną", "rozmów zniknie")} od razu razem z ustaleniami, bez Kosza. Tego nie da się cofnąć. Zapamiętane rzeczy zostają w Ustawieniach.`,
      body: (
        <Confirm
          label="Usuń historię"
          onConfirm={() => {
            close();
            void send(() => run("deleteAllConversations"), () => {
              void forgetChats();
              toast("Historia usunięta");
            }, { waits: true });
          }}
        />
      ),
    });
  const askWithdraw = () =>
    show({
      title: "Wycofać zgodę?",
      subtitle: "Asystent przestanie odpowiadać i czytać Twoje dane. Historia rozmów, zapamiętane rzeczy i ustalenia zostaną, ale asystent nie będzie z nich korzystać.",
      body: (
        <Button
          label="Wycofaj zgodę"
          onPress={() => {
            close();
            void send(() => run("withdrawConsent"), () => toast("Zgoda wycofana"), { waits: true });
          }}
        />
      ),
    });
  const talkSwitch = (key: "habitReviewOn" | "returnsOn" | "memoryOn", label: string, detail: string, disabled = !isAllowed) => (
    <SavedToggle key={key} inCard label={label} detail={() => (isAllowed ? detail : NO_CONSENT)} isOn={access[key]} disabled={disabled} onSave={(isOn) => send(() => run("saveTalkSwitch", key, isOn), undefined, { waits: true })} />
  );

  return (
    <>
      <Page title="Asystent">
        <UsageCard {...data} />
        {!isAllowed && (
          <Group>
            <SettingRow title="Bez zgody" detail="Asystent nie odpowiada i nie czyta Twoich danych." trailing={<TextAction label="Włącz" about="zgoda" onPress={go("czyta")} />} />
          </Group>
        )}
        <Group
          note={`Zużycie to koszt pracy modelu, który pokrywa rhytm. Zwykła odpowiedź to około 0,03 USD${hasHealth ? ", a jadłospis na tydzień około 0,09 USD" : ""}. Gdy skończą się pytania albo zużycie, asystent wraca pierwszego dnia następnego miesiąca.`}
        >
          {usage.spent >= COST_LIMITS[plan] ? (
            <SettingRow key="usage" title="Pytania" value={`${usage.question.toLocaleString("pl-PL")} z ${limits.question.toLocaleString("pl-PL")}`} />
          ) : (
            <SettingRow key="usage" title="Zużycie modelu" value={`${usd(usage.spent)} z ${COST_LIMITS[plan]} USD`} />
          )}
          <SettingRow key="plans" title="Ułożone plany" value={`${usage.plan} z ${limits.plan}`} />
          <SettingRow key="plan" title="Plan" value={planLabel[plan]} onPress={() => toast("Plan: jeszcze nie działa w tej wersji aplikacji.")} />
        </Group>
        <Group title="Dostęp">
          <SettingRow key="provider" title="Dostawca" value="Model rhytm" onPress={go("dostawca")} />
          <SettingRow key="read" title="Co może czytać" value={`${isAllowed ? offered.filter((key) => access.readModules.includes(key)).length : 0} z ${offered.length}`} onPress={go("czyta")} />
          <SettingRow key="change" title="Co może zmieniać" value={`${changeable.filter((key) => access.changeModules.includes(key)).length} z ${changeable.length}`} onPress={go("zmienia")} />
          <SavedToggle key="web" inCard label={WEB_SEARCH.label} detail={() => (isAllowed ? WEB_SEARCH.description : NO_CONSENT)} isOn={access.webSearch} disabled={!isAllowed} onSave={(isOn) => send(() => run("saveWebSearch", isOn, access.webSearch), undefined, { waits: true })} />
          {recent.length > 0 && <SettingRow key="recent" title="Ostatnie zmiany" value={String(recent.length)} onPress={go("zmiany")} />}
        </Group>
        <Group title="Rozmowa">
          <SettingRow key="form" title="Jak się do Ciebie zwracać" detail={ADDRESS_FORMS.find(({ value }) => value === shownForm)?.label} onPress={pickForm} />
          {talkSwitch("habitReviewOn", "Przegląd nawyków co miesiąc", access.readModules.includes("habits") ? "rozmowa o tym, co nie idzie" : "asystent musi móc czytać Nawyki")}
          {talkSwitch("returnsOn", "Wracaj do ustaleń", "zapyta po kilku dniach, jak poszło")}
          {talkSwitch("memoryOn", "Pamiętaj rozmowy", hasHealth ? "może wrócić do tego, co mówisz" : "Pamięć działa tylko ze zgodą na dane o zdrowiu. Włączysz ją w zakładce Konto.", !isAllowed || !hasHealth)}
          <SettingRow key="memory" title="Co o Tobie pamięta" value={String(memories.length)} onPress={go("pamiec")} />
        </Group>
        {history.oldest !== null && (
          <Group note={`${plPlural(history.count, "rozmowa", "rozmowy", "rozmów")}, najstarsza z ${longDate(history.oldest, clock.today)}.`}>
            <ButtonRow isDanger label="Usuń historię rozmów" onPress={askDelete} />
          </Group>
        )}
        {(isAllowed || isOutdated(access)) && (
          <Group note="Bez zgody asystent nie odpowiada.">
            <ButtonRow isDanger label="Wycofaj zgodę" onPress={askWithdraw} />
          </Group>
        )}
      </Page>
      {sheet}
    </>
  );
}
export const AssistantSettingsScreen = withAssistant("Asystent", "settings", Assistant);

const PROVIDERS = [
  { name: "Model rhytm", Icon: Sparkles, tint: "gray", detail: `Free ${ASSISTANT_LIMITS.free.question} pytań w miesiącu, Pro ${ASSISTANT_LIMITS.pro.question}, Ultra ${ASSISTANT_LIMITS.ultra.question.toLocaleString("pl-PL", { useGrouping: "always" })}` },
  { name: "ChatGPT", Icon: MessageCircle, tint: "green", detail: "Pytania policzą się w Twoim planie Plus albo Pro." },
  { name: "Claude", Icon: MessageCircle, tint: "orange", detail: "Konto Claude Platform, płatne za zużycie. Plan z claude.ai tu nie zadziała." },
  { name: "Gemini", Icon: MessageCircle, tint: "blue", detail: "Klucz API z Google AI Studio, z darmowym progiem." },
] as const;

export const ProviderScreen = () => (
  <Page title="Dostawca" back="assistant" lead="Asystent zachowuje się tak samo u każdego dostawcy.">
    <Group inset={66}>
      {PROVIDERS.map(({ name, Icon, tint, detail }, i) => (
        <SettingRow key={name} title={name} detail={detail} value={i === 0 ? "używasz" : "wkrótce"} leading={<IconTile Icon={Icon} tint={tint} />} />
      ))}
    </Group>
  </Page>
);

type Allowed = { allowed: ReadModule[] | null; changes: ChangeModule[] };

// A tap shows at once and goes to the server after the ones before it. The server refuses a tap made over another state
// than the stored one, and then the screen goes back to what is saved.
function usePermissions({ data, refresh }: BodyProps) {
  const { send } = useSend(refresh, LOST);
  const [shown, setShown] = useState<Allowed | null>(null);
  const taps = useRef(0);
  const saved: Allowed = { allowed: allowedOf(data), changes: data.access.changeModules };
  const { allowed, changes } = shown ?? saved;
  function save(next: Allowed, ask: Parameters<typeof send>[0]) {
    const tap = ++taps.current;
    setShown(next);
    void send(ask, undefined, { waits: true, noRetry: true }).then((isSaved) => {
      if (!isSaved || taps.current === tap) setShown(null);
    });
  }
  const toggled = <Key extends ReadModule>(list: Key[], key: Key, isOn: boolean) => (isOn ? [...list, key] : list.filter((other) => other !== key));
  return {
    allowed,
    changes,
    allowRead: (key: ReadModule, isOn: boolean) => {
      const next = toggled(allowed ?? [], key, isOn);
      save({ allowed: next, changes: changes.filter((other) => next.includes(other)) }, () => run("saveConsent", next, allowed, CONSENT_VERSION));
    },
    allowChange: (key: ChangeModule, isOn: boolean) => {
      const next = toggled(changes, key, isOn);
      save({ allowed, changes: next }, () => run("saveChangeModules", next, changes));
    },
  };
}

function Reading(props: BodyProps) {
  const { access, hasHealth } = props.data;
  const { allowed, allowRead } = usePermissions(props);
  return (
    <Page title="Co może czytać" back="assistant" lead={`Do dostawcy trafia tylko wycinek potrzebny do pytania.${allowed ? " Wyłączenie działa od następnego pytania." : ""}`}>
      {!allowed && (
        <Group>
          <SettingRow title="Zanim włączysz" detail={`${DATA_DESTINATION} Włączając pierwszy moduł, zgadzasz się na to.${isOutdated(access) ? ` ${CONSENT_NEWS} Dlatego wszystko jest wyłączone i trzeba wybrać jeszcze raz. Rozmowy i zmiany w planie zostają.` : ""}`} />
        </Group>
      )}
      <Group>
        {shownModules(props.data).map((key) => (
          <Toggle key={key} inCard label={labelOf(key, hasHealth)} detail={key === "habits" && !hasHealth ? "odhaczenia i serie" : lower(MODULES[key].description)} isOn={allowed?.includes(key) ?? false} onChange={(isOn) => allowRead(key, isOn)} />
        ))}
      </Group>
      <Group note="Sejf jest szyfrowany na telefonie i asystent go nie widzi, nawet nazw wpisów.">
        <SettingRow key="pages" title="Strony" detail="Twoje tabele i notatki" value="wkrótce" />
        <SettingRow key="passwords" title="Hasła" value="nigdy" />
      </Group>
    </Page>
  );
}
export const ReadingScreen = withAssistant("Co może czytać", "assistant", Reading);

function Changing(props: BodyProps) {
  const { hasHealth } = props.data;
  const { allowed, changes, allowChange } = usePermissions(props);
  return (
    <Page title="Co może zmieniać" back="assistant" lead={`Gdy prosisz wprost, robi od razu i daje „Cofnij”. Na Twoje kliknięcie czeka między innymi każde usunięcie, ${hasHealth ? "jadłospis, " : ""}więcej niż 5 zmian naraz i zmiana po szukaniu w internecie.`}>
      <Group>
        {shownModules(props.data).filter(isChangeable).map((key) => {
          const canRead = allowed?.includes(key) ?? false;
          const detail = key === "habits" && !hasHealth ? "dodaje, zmienia, usuwa i odhacza nawyki" : lower(CHANGES[key]);
          return <Toggle key={key} inCard label={labelOf(key, hasHealth)} detail={canRead ? detail : "najpierw pozwól mu to czytać"} disabled={!canRead} isOn={canRead && changes.includes(key)} onChange={(isOn) => allowChange(key, isOn)} />;
        })}
      </Group>
      <Group>
        <SettingRow title="Hasła, konto i płatności" value="nigdy" />
      </Group>
    </Page>
  );
}
export const ChangingScreen = withAssistant("Co może zmieniać", "assistant", Changing);

const styles = StyleSheet.create({
  usage: { padding: 16, marginBottom: 24 },
  used: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 42, letterSpacing: -0.8, paddingTop: 2, paddingBottom: 10 },
  none: { paddingHorizontal: 4 },
  max: { fontFamily: fonts.semibold, fontSize: 20 },
  usageNote: { paddingTop: 10 },
});
