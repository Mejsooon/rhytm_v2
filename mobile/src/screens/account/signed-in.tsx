import { File } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { Platform, StyleSheet, View } from "react-native";

import { CONSENT_TEXT } from "@/features/health/consent";
import { deletionDate } from "@/features/settings/deletion-date";

import { APP_HEADERS, ORIGIN } from "~/api/call";
import { type Account, finishGreeting, getAccessToken, type Greeting, refreshAccount, run } from "~/auth/session";
import { exportFile, removeExport } from "~/auth/storage";
import { Card } from "~/components/card";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { canAskForPush } from "~/push/register";
import { useSignOut } from "~/screens/changes/sign-out";
import { StartScreen } from "~/screens/start";
import { colors } from "~/theme";

import { AccountFrame, useScene } from "./frame";
import { Notify } from "./notify";
import { BigButton, CheckMark, ErrorLine, Head, PrivacyNote, Strong, TextButton } from "./parts";

const NO_ANSWER = "Nie udało się zapisać. Sprawdź internet i spróbuj ponownie.";

// What a signed-in user sees before the app opens
export function SignedIn({ account }: { account: Extract<Account, { status: "in" | "unknown" }> }) {
  const name = account.status === "unknown" ? "unknown" : (account.greeting ?? account.stage);
  const isTall = name === "start" || name === "deleting";
  const { signOut, question } = useSignOut();
  const [isSettingUp, setSettingUp] = useState(false);
  if (name === "onboarding" && isSettingUp) return <StartScreen />;
  if (name === "notify") return <Notify />;
  // The account works: nothing to run away from
  const isWelcome = account.status === "in" && (account.greeting !== null || account.stage === "onboarding");
  return (
    <AccountFrame name={name} top={isTall ? 206 : 226} onSignOut={isWelcome ? undefined : signOut} isJoyful={isWelcome}>
      {account.status === "unknown" ? (
        <NoAnswer />
      ) : account.greeting && account.greeting !== "notify" ? (
        <Welcomed greeting={account.greeting} />
      ) : account.stage === "start" ? (
        <Start isOnboarded={account.isOnboarded} />
      ) : account.stage === "deleting" ? (
        <Deleting email={account.email} requestedAt={account.deletionRequestedAt ?? ""} />
      ) : (
        <Ready onNext={() => setSettingUp(true)} />
      )}
      {question}
    </AccountFrame>
  );
}

function useBusy(): [boolean, (work: () => Promise<unknown>) => Promise<void>] {
  const [isBusy, setBusy] = useState(false);
  return [
    isBusy,
    async (work) => {
      setBusy(true);
      await work();
      setBusy(false);
    },
  ];
}

function NoAnswer() {
  const [isBusy, during] = useBusy();
  useScene(0.3, "sleep");
  return (
    <>
      <Head title="Brak połączenia">Nie możemy połączyć się z rhytm. Sprawdź internet i spróbuj ponownie. Twoje konto dalej jest zalogowane.</Head>
      <BigButton label="Spróbuj ponownie" onPress={() => during(refreshAccount)} disabled={isBusy} style={styles.first} />
    </>
  );
}

const GREETINGS: Record<Exclude<Greeting, "notify">, { title: string; text: string }> = {
  today: { title: "Dzień dobry", text: "Twój dzień już czeka. Plan, trening i sen są tam, gdzie były." },
  noHealth: { title: "Dzień dobry", text: "Twój dzień już czeka. Sport, sen i Odżywianie włączysz w Ustawieniach, w zakładce Konto." },
  restored: { title: "Konto przywrócone", text: "Usunięcie anulowane. Strony, treningi, nawyki i sejf są na miejscu." },
};

function Welcomed({ greeting }: { greeting: keyof typeof GREETINGS }) {
  const { title, text } = GREETINGS[greeting];
  useScene(1, "wave");
  return (
    <>
      <Head title={title}>{text}</Head>
      <View style={styles.space} />
      <BigButton label="Przejdź do Dziś" onPress={async () => finishGreeting((await canAskForPush()) ? "notify" : null)} style={styles.last} />
    </>
  );
}

function Start({ isOnboarded }: { isOnboarded: boolean }) {
  const [isOldEnough, setOldEnough] = useState(false);
  const [healthConsent, setHealthConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, during] = useBusy();
  useScene(isOldEnough ? 1 : 0.7, error ? "sad" : isOldEnough ? "wave" : "watch", error !== null);

  async function confirm() {
    if (!isOldEnough) return setError("Potwierdź, że masz ukończone 16 lat.");
    const answer = await run("confirmStart", { isOldEnough, healthConsent });
    if (!answer.ok) return setError(NO_ANSWER);
    if ("result" in answer && !answer.result.ok) return setError(answer.result.message);
    await refreshAccount(healthConsent ? "today" : "noHealth");
  }

  const rows = [
    { text: "Mam ukończone 16 lat", label: "Mam ukończone 16 lat", on: isOldEnough, toggle: () => setOldEnough(!isOldEnough) },
    { text: CONSENT_TEXT, label: "Zgoda na dane o zdrowiu", on: healthConsent, toggle: () => setHealthConsent(!healthConsent) },
  ];
  return (
    <>
      <Head title="Zanim zaczniesz">Dwie krótkie sprawy. Pytamy o nie tylko raz.</Head>
      <Card style={styles.first}>
        {rows.map(({ text, label, on, toggle }, i) => (
          <View key={label}>
            {i > 0 && <View style={styles.line} />}
            <Press
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={label}
              accessibilityHint={i > 0 ? text : undefined}
              onPress={() => {
                toggle();
                setError(null);
              }}
              style={styles.row}
            >
              <CheckMark on={on} />
              <Txt style={styles.rowText}>{text}</Txt>
            </Press>
          </View>
        ))}
      </Card>
      {error && <ErrorLine>{error}</ErrorLine>}
      <Txt variant="secondary" color={colors.secondary} style={styles.note}>
        Dobrowolnie. Bez zgody Sport, sen i Odżywianie są zamknięte, a reszta działa normalnie. Zgodę dasz albo cofniesz w każdej chwili w Ustawieniach, w zakładce Konto.
        {isOnboarded && " Jeśli jej nie zaznaczysz, zapisane już dane o zdrowiu znikną, a po 30 dniach skasujemy je na stałe."}
      </Txt>
      <View style={styles.space} />
      <BigButton label="Dalej" onPress={() => during(confirm)} disabled={isBusy} />
      <PrivacyNote style={styles.privacy} />
    </>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");

// The export the web gives, handed to the system: save it to Files or send it on
async function shareExport(): Promise<boolean> {
  const token = await getAccessToken();
  if (!token) return false;
  const target = exportFile();
  try {
    removeExport();
    await File.downloadFileAsync(`${ORIGIN}/api/eksport`, target, { headers: { ...APP_HEADERS, Authorization: `Bearer ${token}` } });
    await Sharing.shareAsync(target.uri, { mimeType: "application/json", UTI: "public.json" });
    return true;
  } catch {
    return false;
  } finally {
    // On Android the other app may still be reading it. It goes at the next start or sign-out.
    if (Platform.OS !== "android") removeExport();
  }
}

function Deleting({ email, requestedAt }: { email: string; requestedAt: string }) {
  const toast = useToast();
  const [isBusy, during] = useBusy();
  const [error, setError] = useState<string | null>(null);
  useScene(0.4, "sad");
  const time = deletionDate(requestedAt);
  const date = time === null ? null : new Date(time);
  const day = date && `${pad(date.getDate())}.${pad(date.getMonth() + 1)}`;

  async function restore() {
    const answer = await run("restoreAccount");
    if (!answer.ok) return setError(NO_ANSWER);
    if ("result" in answer && !answer.result.ok) return setError(answer.result.message);
    await refreshAccount("restored");
  }

  return (
    <>
      <Head title={"Konto zaplanowane\ndo usunięcia"}>
        Konto {email} zostanie usunięte na stałe{" "}
        {date && (
          <Strong>
            {day}.{date.getFullYear()}
          </Strong>
        )}
        . Do tego czasu nic nie znika i możesz je przywrócić.
      </Head>
      <Card style={styles.kept}>
        {["Strony, kalendarz, sport, nawyki", "Sejf z hasłami"].map((title, i) => (
          <View key={title} style={styles.keptRow}>
            {i > 0 && <View style={styles.line} />}
            <Txt style={styles.fill}>{title}</Txt>
            {day && (
              <Txt variant="secondary" color={colors.secondary}>
                do {day}
              </Txt>
            )}
          </View>
        ))}
      </Card>
      <BigButton label="Przywróć konto" onPress={() => during(restore)} disabled={isBusy} />
      {error && <ErrorLine>{error}</ErrorLine>}
      <TextButton
        label="Eksportuj dane (JSON)"
        disabled={isBusy}
        onPress={() =>
          during(async () => {
            if (!(await shareExport())) toast("Nie udało się pobrać danych. Spróbuj ponownie.");
          })
        }
        style={styles.export}
      />
    </>
  );
}

function Ready({ onNext }: { onNext: () => void }) {
  useScene(1, "wave");
  return (
    <>
      <Head title="Dzień dobry">Konto działa. Zostały 2 minuty: cele, plan dnia i jeden nawyk.</Head>
      <View style={styles.space} />
      <BigButton label="Dalej" onPress={onNext} style={styles.last} />
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  first: { marginTop: 16 },
  last: { marginBottom: 34 },
  space: { flex: 1, minHeight: 16 },
  line: { position: "absolute", top: 0, left: 16, right: 16, height: StyleSheet.hairlineWidth, backgroundColor: colors.line, zIndex: 1 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, minHeight: 56, paddingHorizontal: 16, paddingVertical: 14 },
  rowText: { flex: 1, paddingTop: 2 },
  note: { paddingTop: 12, paddingHorizontal: 4 },
  privacy: { paddingTop: 12 },
  kept: { marginTop: 18, marginBottom: 16 },
  keptRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 50, paddingHorizontal: 16 },
  export: { marginTop: 6 },
});
