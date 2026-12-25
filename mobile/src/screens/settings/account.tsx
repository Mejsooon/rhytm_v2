import Monitor from "lucide-react-native/icons/monitor";
import Smartphone from "lucide-react-native/icons/smartphone";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import { CONSENT_TEXT } from "@/features/health/consent";
import type { PhoneAccountSettings } from "@/features/phone/contract";
import { deletionDate } from "@/features/settings/deletion-date";
import { MASTER_MIN_STRENGTH } from "@/features/vault/strength";
import { PASSWORD_MIN_LENGTH, passwordStrength } from "@/lib/auth/password-rules";

import { run, signOut } from "~/auth/session";
import { removeExport } from "~/auth/storage";
import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { Field } from "~/components/field";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { useToast } from "~/components/toast";
import { useNeedsInternet } from "~/data/network";
import { useScreen } from "~/data/screens";
import { SAVE_ERROR, useSend } from "~/data/use-send";
import { prepareExport, shareExport } from "~/screens/account/export";
import { Failed } from "~/screens/habits/provider";
import { colors, fonts } from "~/theme";
import { useOnLeave } from "~/utils/use-on-leave";
import { touchVault } from "~/vault/vault";

import { agoText, dayText, emailProblem, monthText, sizeText } from "./model";
import { Page, useSettings } from "./provider";
import { ButtonRow, Group, IconTile, SettingRow, TextAction } from "./rows";
import { Confirm, useSheet } from "./sheets";

const LOST = "Nie wiadomo, czy się udało. Sprawdź, gdy wróci internet.";
const noPassword = (hasGoogle: boolean) => `Logujesz się przez ${hasGoogle ? "Google" : "Apple"}. Hasło ustawisz w przeglądarce.`;

export function AccountSettingsScreen() {
  const { data: account, hasFailed, refresh } = useScreen("accountSettings");
  return (
    <Page title="Konto i bezpieczeństwo" shortTitle="Konto">
      {account ? <Account account={account} refresh={refresh} /> : hasFailed ? <Failed what="ustawień konta" onRetry={() => void refresh()} /> : <Txt color={colors.secondary}>Wczytuję konto.</Txt>}
    </Page>
  );
}

// The file is made for the first press, and the second one hands it over
function useExport() {
  const toast = useToast();
  const needsInternet = useNeedsInternet();
  const [state, setState] = useState<"none" | "working" | number>("none");
  const isReady = typeof state === "number";
  // Everything the account holds, in plain text: it must not stay behind when nobody took it
  const isLeft = useRef(false);
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
      if (isLeft.current) removeExport();
    };
  }, []);
  const next = async () => {
    if (state === "working") return;
    if (isReady) {
      // The file is gone after it was handed over
      isLeft.current = false;
      if (!(await shareExport())) toast("Nie udało się otworzyć pliku. Przygotuj go jeszcze raz.");
      return setState("none");
    }
    setState("working");
    const size = await prepareExport();
    if (!isHere.current) return removeExport();
    isLeft.current = size !== null;
    setState(size ?? "none");
    if (size === null) toast("Nie udało się przygotować eksportu. Spróbuj ponownie.");
  };
  return {
    detail: isReady ? `gotowy, ${sizeText(state)}` : state === "working" ? "przygotowuję" : null,
    action: isReady ? "Pobierz" : "Przygotuj",
    isWorking: state === "working",
    onPress: () => needsInternet(next)(),
  };
}

function ExportRow({ title, detail }: { title: string; detail: string }) {
  const file = useExport();
  return <SettingRow title={title} detail={file.detail ?? detail} trailing={<TextAction label={file.action} about={title} disabled={file.isWorking} onPress={file.onPress} />} />;
}

function Account({ account, refresh }: { account: PhoneAccountSettings; refresh: () => Promise<void> }) {
  const toast = useToast();
  const { now, refresh: refreshSettings } = useSettings();
  const { show, close, sheet } = useSheet();
  const { send, submit } = useSend(refresh, LOST);
  const { sessions, health } = account;
  const day = (iso: string | number) => dayText(new Date(iso), account.timeZone);
  // Without the current one nobody knows which row is this phone
  const current = sessions.find((session) => session.current);
  const others = sessions.filter((session) => !session.current);

  const askEmail = () =>
    show({
      title: "Nowy e-mail",
      subtitle: "Wyślemy link na obecny i na nowy adres. Kliknij oba, a adres się zmieni.",
      body: (
        <EmailForm
          current={account.email}
          onSave={(email) => {
            close();
            void submit(() => run("changeEmail", email), () => toast("Linki wysłane na oba adresy"), { once: true });
          }}
        />
      ),
    });
  const askPassword = () =>
    show({
      title: "Hasło do konta",
      subtitle: "Nie otwiera sejfu. Po zmianie wylogujemy inne urządzenia.",
      body: <PasswordForm scoreOf={(next) => passwordStrength(next, account.email)} onSave={async (input) => {
        // The sheet stays open after a wrong password, so nothing has to be typed again
        const answer = await run("changePassword", input).catch(() => null);
        if (!answer || (!answer.ok && answer.code === "offline")) return LOST;
        if (!answer.ok || !("result" in answer)) return SAVE_ERROR;
        if (!answer.result.ok) return answer.result.message;
        close();
        toast("Hasło zmienione, inne urządzenia wylogowane");
        void refresh();
        return null;
      }} />,
    });
  const setConsent = (isOn: boolean) =>
    void submit(
      () => run("setHealthConsent", isOn),
      () => {
        toast(isOn ? "Dane o zdrowiu włączone" : "Zgoda cofnięta. Dane o zdrowiu ukryte.");
        void refreshSettings();
      },
    );
  const askConsent = () =>
    show({
      title: "Cofnąć zgodę na dane o zdrowiu?",
      subtitle:
        "Sport, sen, Odżywianie, waga i wzrost znikną od razu, a po 30 dniach skasujemy je na stałe. Do tego czasu możesz je pobrać w eksporcie danych albo włączyć zgodę i wrócą. Asystent przestanie korzystać z pamięci. Rozmowy z nim zostają, usuniesz je osobno.",
      body: <Confirm label="Cofnij zgodę" onConfirm={() => (close(), setConsent(false))} />,
    });
  const deleteAccount = async () => {
    close();
    const answer = await run("deleteAccount", "USUŃ").catch(() => null);
    if (answer?.ok && "redirect" in answer) {
      toast("Konto wyłączone, masz 30 dni na powrót");
      // The account may come back, and with it the changes that were not sent yet
      return void signOut({ keepChanges: true });
    }
    toast(answer?.ok && !answer.result.ok ? answer.result.message : LOST);
    void refresh();
  };
  const askDelete = () =>
    show({
      title: "Usunąć konto?",
      subtitle: "Konto wyłączy się od razu, wylogujemy Cię wszędzie i usuniemy zdjęcie profilowe. Przez 30 dni wróci, gdy się zalogujesz. Potem dane znikną na stałe.",
      body: (
        <Confirm label="Usuń konto" word="USUŃ" onConfirm={() => void deleteAccount()}>
          <CardList>
            <ExportRow title="Najpierw pobierz dane" detail="wszystko w jednym pliku" />
          </CardList>
        </Confirm>
      ),
    });

  const deletedOn = health && !health.consent && health.isWaiting && health.decidedAt ? deletionDate(health.decidedAt) : null;
  const healthNote = deletedOn
    ? `Wcześniejsze zapisy skasujemy ${day(deletedOn)}. Włącz zgodę przed tym dniem, a wrócą na swoje miejsce. Są też w eksporcie danych.`
    : "Zapisujemy je tylko za Twoją zgodą.";
  return (
    <>
      <Group title="Logowanie" note={account.newEmail ? `Czeka na potwierdzenie: ${account.newEmail}. Kliknij link w obu wiadomościach: na obecnym adresie i na nowym.` : undefined}>
        <SettingRow title="E-mail" detail={account.email} onPress={askEmail} />
        {account.hasPassword ? (
          <SettingRow title="Hasło" detail={account.passwordChangedAt ? `zmienione: ${monthText(new Date(account.passwordChangedAt), account.timeZone)}` : undefined} onPress={askPassword} />
        ) : (
          <SettingRow title="Hasło" detail={noPassword(account.hasGoogle)} />
        )}
      </Group>
      <Group title="Urządzenia z dostępem" inset={66}>
        <SettingRow title="Ten telefon" detail="teraz" leading={<IconTile Icon={Smartphone} tint="green" />} />
        {account.sessionsLoadError && <SettingRow title="Nie udało się wczytać urządzeń" />}
        {others.map(({ id, label, mobile, lastActiveAt }) => (
          <SettingRow
            key={id}
            title={label}
            detail={agoText(lastActiveAt, now)}
            leading={<IconTile Icon={mobile ? Smartphone : Monitor} tint="gray" />}
            trailing={current && <TextAction label="Wyloguj" about={label} onPress={() => void send(() => run("revokeSession", id), () => toast(`Wylogowano: ${label}`), { waits: true })} />}
          />
        ))}
        {(others.length > 0 || account.sessionsLoadError) && <ButtonRow isDanger label="Wyloguj wszystkie inne" onPress={() => void send(() => run("signOutOthers"), () => toast("Wylogowano inne urządzenia"), { waits: true })} />}
      </Group>
      <Group title="Twoje dane" note="Hasła z sejfu zostają w nim zaszyfrowane.">
        <ExportRow title="Eksport" detail="wszystko w jednym pliku JSON" />
      </Group>
      {health && (
        <Group title="Dane o zdrowiu" note={healthNote}>
          <SettingRow
            title={health.consent ? "Zgoda udzielona" : "Bez zgody"}
            detail={health.decidedAt ? `${health.consent ? "zgoda od" : "wyłączone od"} ${day(health.decidedAt)}` : undefined}
          />
          <View style={styles.consent}>
            <Txt variant="secondary" color={colors.secondary}>
              {CONSENT_TEXT}
            </Txt>
          </View>
          {health.consent ? <ButtonRow isDanger label="Cofnij zgodę" onPress={askConsent} /> : <ButtonRow label="Włącz" onPress={() => setConsent(true)} />}
        </Group>
      )}
      <Group note="Masz 30 dni na zmianę decyzji.">
        <ButtonRow isDanger label="Usuń konto" onPress={askDelete} />
      </Group>
      {sheet}
    </>
  );
}

function EmailForm({ current, onSave }: { current: string; onSave: (email: string) => void }) {
  const [email, setEmail] = useState("");
  const problem = emailProblem(email, current);
  return (
    <>
      <Field autoFocus label="Nowy e-mail" placeholder="nowy@example.com" value={email} onChange={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" maxLength={254} />
      <Button label={problem ?? "Wyślij linki"} disabled={problem !== null} onPress={() => onSave(email.trim())} />
    </>
  );
}

const STRENGTH = [
  { label: "", color: "#e4e4e3" },
  { label: "słabe", color: "#b42318" },
  { label: "średnie", color: "#d97706" },
  { label: "dobre", color: "#65a30d" },
  { label: "silne", color: "#3f7350" },
];
type Passwords = { current: string; next: string; repeat: string };

const MASTER_MIN_LENGTH = 12;
const MASTER_LABELS = ["", "średnie", "średnie", "mocne", "bardzo mocne"];

// `isMaster`: the one that opens the vault
export function PasswordForm({ isMaster, scoreOf, onSave }: { isMaster?: boolean; scoreOf: (password: string) => 0 | 1 | 2 | 3 | 4; onSave: (input: Passwords) => Promise<string | null> }) {
  const min = isMaster ? MASTER_MIN_LENGTH : PASSWORD_MIN_LENGTH;
  const [input, setInput] = useState<Passwords>({ current: "", next: "", repeat: "" });
  useOnLeave(() => isMaster && setInput({ current: "", next: "", repeat: "" }));
  const [isShown, setShown] = useState(false);
  const [isSaving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const missing = min - input.next.length;
  const score = missing > 0 ? (input.next ? 1 : 0) : Math.max(1, scoreOf(input.next));
  const hint = !input.next ? `co najmniej ${min} znaków` : missing > 0 ? `za krótkie, brakuje ${missing} ${missing === 1 ? "znaku" : "znaków"}` : isMaster ? MASTER_LABELS[score] : STRENGTH[score].label;
  const problem = !input.current ? "Wpisz obecne hasło" : missing > 0 ? `Nowe hasło: co najmniej ${min} znaków` : input.next === input.current ? "Nowe hasło musi być inne" : isMaster && score < MASTER_MIN_STRENGTH ? "Za słabe, potrzebne „mocne”" : input.repeat !== input.next ? "Powtórz nowe hasło" : null;

  const field = (key: keyof Passwords, label: string) => (
    <TextInput
      accessibilityLabel={label}
      placeholder={label}
      placeholderTextColor="#75757c"
      value={input[key]}
      onChangeText={(text) => {
        setError(null);
        touchVault();
        setInput({ ...input, [key]: text });
      }}
      secureTextEntry={!isShown}
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete={isMaster ? "off" : key === "current" ? "current-password" : "new-password"}
      importantForAutofill={isMaster ? "no" : "auto"}
      maxLength={isMaster ? undefined : 200}
      style={styles.input}
    />
  );
  const save = async () => {
    setSaving(true);
    const message = await onSave(input);
    if (message === null) return;
    setSaving(false);
    setError(message);
  };
  return (
    <>
      <Card style={styles.field}>{field("current", "Obecne hasło")}</Card>
      <Card style={styles.field}>{field("next", "Nowe hasło")}</Card>
      <View style={styles.strength}>
        <View style={styles.bars}>
          {[1, 2, 3, 4].map((step) => (
            <View key={step} style={[styles.bar, { backgroundColor: STRENGTH[step <= score ? score : 0].color }]} />
          ))}
        </View>
        <Txt variant="secondary" color={colors.secondary} accessibilityLiveRegion="polite" style={styles.hint}>
          {hint}
        </Txt>
      </View>
      <Card style={styles.field}>{field("repeat", "Powtórz nowe")}</Card>
      <CardList>
        <Toggle inCard label="Pokaż hasła" isOn={isShown} onChange={setShown} />
      </CardList>
      {error && (
        <Txt accessibilityRole="alert" variant="secondary" color={colors.danger} style={styles.error}>
          {error}
        </Txt>
      )}
      <Button label={isSaving ? "Zmieniam hasło" : (problem ?? "Zmień hasło")} disabled={isSaving || problem !== null} onPress={() => void save()} />
    </>
  );
}

const styles = StyleSheet.create({
  consent: { paddingHorizontal: 16, paddingVertical: 12 },
  field: { paddingHorizontal: 18 },
  input: { minHeight: 56, padding: 0, fontFamily: fonts.regular, fontSize: 17, color: colors.text, outlineWidth: 0 },
  bars: { flexDirection: "row", gap: 4 },
  bar: { flex: 1, height: 5, borderRadius: 3 },
  strength: { paddingHorizontal: 4, marginTop: -4 },
  hint: { paddingTop: 6 },
  error: { paddingHorizontal: 4 },
});
