import * as Clipboard from "expo-clipboard";
import { type ErrorBoundaryProps, usePathname, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { useAccount } from "~/auth/session";
import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { codeOf, screenOf } from "./error-code";
import { useFeedback } from "./feedback";

const CHECK_MS = 900;
// A failed retry draws this screen anew, so the count of tries stands outside of it
let tries = { code: "", count: 0, at: 0 };
const SAME_MS = 5000;

export function ErrorScreen({ error, retry }: ErrorBoundaryProps) {
  const router = useRouter();
  const pathname = usePathname();
  const account = useAccount();
  // "Dziś" opens only after the greeting
  const hasToday = account.status === "in" && account.greeting === null;
  const isIn = account.status === "in" && account.stage === "active";
  const code = codeOf(error);
  const [tried] = useState(() => (tries.code === code && Date.now() - tries.at < SAME_MS ? tries.count : 0));
  const [isChecking, setChecking] = useState(false);
  const [isCopied, setCopied] = useState(false);
  const { write, sheet } = useFeedback({ code, screen: screenOf(pathname) });

  useEffect(() => console.error(code, error), [code, error]);
  useEffect(() => {
    if (!isChecking) return;
    const timer = setTimeout(() => {
      tries = { code, count: tried + 1, at: Date.now() };
      void retry();
    }, CHECK_MS);
    return () => clearTimeout(timer);
  }, [isChecking, code, tried, retry]);

  const goToday = () => {
    // The assistant lies over the tabs
    if (pathname.startsWith("/asystent") && router.canGoBack()) router.back();
    router.navigate("/dzis");
    // Otherwise the tab would still show this screen after coming back
    void retry();
  };
  return (
    <>
      <Place shortTitle="Błąd">
        <Txt variant="screenTitle" accessibilityRole="header" style={styles.title}>
          {"Coś poszło nie tak\npo naszej stronie"}
        </Txt>
        <Txt color={colors.closeIcon} style={styles.lead}>
          Twoje dane są bezpieczne. Odśwież za chwilę. Jeśli błąd wróci, zgłoś go, a dołączymy kod błędu.
        </Txt>
        <Card style={styles.code}>
          <View style={styles.grow}>
            <Txt variant="secondary" color={colors.secondary}>
              Kod błędu
            </Txt>
            <Txt selectable style={styles.mono}>
              {code}
            </Txt>
          </View>
          <Press accessibilityLabel="Kopiuj kod błędu" onPress={() => void Clipboard.setStringAsync(code).then(() => setCopied(true), () => {})} style={styles.copy}>
            <Txt color={colors.link} accessibilityLiveRegion="polite" style={styles.copyText}>
              {isCopied ? "Skopiowano" : "Kopiuj"}
            </Txt>
          </Press>
        </Card>
        {tried > 0 && !isChecking && (
          <Txt variant="secondary" color={colors.secondary} accessibilityLiveRegion="polite" style={styles.tried}>
            {`Nadal nie działa (próba ${tried}). Spróbuj za chwilę.`}
          </Txt>
        )}
        <Button label={isChecking ? "Sprawdzam…" : "Odśwież"} disabled={isChecking} onPress={() => setChecking(true)} containerStyle={styles.refresh} />
        {isIn && <View style={styles.buttons}>
          {hasToday && <Button kind="quiet" isNarrow label="Wróć do Dziś" onPress={goToday} containerStyle={styles.grow} />}
          <Button kind="quiet" isNarrow label="Zgłoś błąd" onPress={() => write("bug")} containerStyle={styles.grow} />
        </View>}
        <Txt variant="secondary" color={colors.secondary} style={styles.note}>
          To, co zostało zapisane przed błędem, jest bezpieczne. Niezapisane zmiany z tego ekranu mogły przepaść.
        </Txt>
      </Place>
      {sheet}
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  title: { paddingTop: 6, paddingHorizontal: 4, paddingBottom: 8 },
  lead: { paddingHorizontal: 4, paddingBottom: 20, lineHeight: 23 },
  code: { minHeight: 60, flexDirection: "row", alignItems: "center", paddingVertical: 4, paddingLeft: 18, paddingRight: 4 },
  mono: { fontFamily: fonts.monoStrong, letterSpacing: -0.32 },
  copy: { height: 44, paddingHorizontal: 14, justifyContent: "center" },
  copyText: { fontFamily: fonts.medium },
  tried: { paddingTop: 12, paddingHorizontal: 4 },
  refresh: { marginTop: 20 },
  buttons: { flexDirection: "row", gap: 10, paddingTop: 10 },
  note: { paddingTop: 20, paddingHorizontal: 4 },
});
