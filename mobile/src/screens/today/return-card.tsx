import { useRouter } from "expo-router";
import { type RefObject, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import type { DailyCard } from "@/features/assistant/returns/shown-card";
import type { PhoneFunctions } from "@/features/phone/contract";
import type { ReturnCardData } from "@/features/today/load-return-card";

import { request, run } from "~/auth/session";
import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { useNeedsInternet } from "~/data/network";
import { colors, fonts } from "~/theme";

// The card pushes the day down, so it waits until nobody is touching it
const QUIET_MS = 1000;
const LOOK_MS = 200;

type Props = { data: ReturnCardData; touchedAt: RefObject<number>; refresh: () => Promise<void> };

// The assistant comes back to something: at most one card a day. With the day as the key, because a card put off until
// tomorrow keeps its id.
export function ReturnCard({ data, touchedAt, refresh }: Props) {
  const router = useRouter();
  const toast = useToast();
  const needsInternet = useNeedsInternet();
  const [fetched, setFetched] = useState<DailyCard | null>(null);
  const [closedId, setClosedId] = useState<string | null>(null);
  const [seen, setSeen] = useState(data);
  // Newer data knows the card too, and also that it was closed elsewhere. While it still says that a card may be
  // prepared, it was read before the fetched one was there.
  if (seen !== data) {
    setSeen(data);
    if (data.card || !data.mayPrepare) setFetched(null);
  }
  const current = data.card ?? fetched;
  const card = current?.id === closedId ? null : current;

  const isAsked = useRef(false);
  useEffect(() => {
    if (!data.mayPrepare || data.card || isAsked.current) return;
    isAsked.current = true;
    void (async () => {
      try {
        const response = await request("/api/rozmowy/powrot", {});
        const prepared = response.ok ? ((await response.json()) as { card: DailyCard | null }).card : null;
        while (prepared && Date.now() - touchedAt.current < QUIET_MS) await new Promise((resolve) => setTimeout(resolve, LOOK_MS));
        setFetched(prepared);
      } catch {
        // Without the internet: asked again with the next data
        isAsked.current = false;
      }
    })();
  }, [data, touchedAt]);

  if (!card) return null;
  async function close(name: "answerReturn" | "postponeReturn" | "endReturn", { id }: DailyCard, said?: string) {
    setClosedId(id);
    const answer = await run(name, id).catch(() => null);
    const result = answer?.ok && "result" in answer ? (answer.result as ReturnType<PhoneFunctions[typeof name]>) : null;
    if (result?.ok) {
      if (said) toast(said);
    } else {
      setClosedId(null);
      toast(result?.message ?? "Nie udało się zapisać. Spróbuj ponownie.");
    }
    // The saved copy of the day still has the card, or it was closed on another device
    void refresh();
  }
  return (
    <Card style={styles.card}>
      <View style={styles.text}>
        <Txt variant="secondary" color={colors.link} style={styles.kicker}>
          Asystent wraca do rozmowy
        </Txt>
        <Txt variant="heading" accessibilityRole="header">
          {card.lead}
        </Txt>
        <Txt color={colors.secondary}>{[card.body, card.question].filter(Boolean).join(" ")}</Txt>
      </View>
      <View style={styles.buttons}>
        <Button
          label="Odpowiedz"
          containerStyle={styles.grow}
          onPress={needsInternet(() => {
            void close("answerReturn", card);
            router.navigate({ pathname: "/asystent", params: { conversation: card.conversationId } });
          })}
        />
        <Button kind="quiet" label="Jutro" containerStyle={styles.grow} onPress={needsInternet(() => void close("postponeReturn", card, "Wrócę do tego jutro"))} />
      </View>
      <Press onPress={needsInternet(() => void close("endReturn", card, "Nie będę do tego wracać"))} style={styles.never}>
        <Txt color={colors.secondary} style={styles.neverText}>
          Nie wracaj do tego
        </Txt>
      </Press>
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  card: { marginTop: 12, paddingTop: 18, paddingHorizontal: 16, paddingBottom: 10 },
  text: { gap: 4, paddingHorizontal: 4 },
  kicker: { fontFamily: fonts.semibold },
  buttons: { flexDirection: "row", gap: 10, paddingTop: 14 },
  never: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  neverText: { fontFamily: fonts.medium, fontSize: 15 },
});
