import HeartPulse from "lucide-react-native/icons/heart-pulse";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";

import { CONSENT_TEXT } from "@/features/health/consent";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Place } from "~/components/place";
import { BackPill } from "~/components/round-buttons";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { useSend } from "~/data/use-send";

import { labelOf } from "./model";

const settled = async () => {};

// Sport asks in its own place
export function ConsentScreen() {
  const router = useRouter();
  return <Consent label={labelOf("odzywianie")} onAllowed={() => router.dismissTo("/moduly")} />;
}

export function Consent({ label, onAllowed }: { label: string; onAllowed: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const { submit } = useSend(settled, "Nie wiadomo, czy zgoda się zapisała. Sprawdź w Modułach.");
  const allow = () =>
    submit(
      () => run("setHealthConsent", true),
      () => {
        toast("Dane o zdrowiu włączone");
        onAllowed();
      },
    );
  return (
    <Place title={label} left={<BackPill label="Moduły" accessibilityLabel="Wróć do modułów" onPress={() => router.dismissTo("/moduly")} />}>
      <Card style={styles.card}>
        <View style={styles.icon}>
          <HeartPulse size={26} color="#b42318" />
        </View>
        <Txt variant="sheetTitle" accessibilityRole="header" style={styles.title}>
          {`${label}: potrzebna Twoja zgoda`}
        </Txt>
        <Txt color="#4b4b52" style={styles.text}>
          {`To dane o zdrowiu. Dotykając „Włącz”, potwierdzasz: ${CONSENT_TEXT} Zgodę cofniesz w Ustawieniach, w zakładce Konto.`}
        </Txt>
        <View style={styles.buttons}>
          <Button label="Włącz" onPress={() => void allow()} />
          <Button kind="quiet" label="Wróć do Dziś" onPress={() => router.navigate("/dzis")} />
        </View>
      </Card>
    </Place>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 24, paddingHorizontal: 20 },
  icon: { width: 52, height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#fdecea" },
  title: { paddingTop: 16 },
  text: { lineHeight: 23, paddingTop: 8, paddingBottom: 20 },
  buttons: { gap: 10 },
});
