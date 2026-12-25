import X from "lucide-react-native/icons/x";
import { useEffect, useRef, useState } from "react";
import { BackHandler, Keyboard, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CAPTCHA_PATH, type CaptchaMessage } from "@/features/phone/contract";

import { ORIGIN } from "~/api/call";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { bottomEdge, colors, radius, shadow } from "~/theme";

import { CaptchaFrame } from "./captcha-frame";

const TIMEOUT_MS = 20_000;

// ask() gets a token of Turnstile from a small page of rhytm. The page stays invisible unless Cloudflare wants an
// answer. Null = no token: no connection, a refusal or a closed question. Render `view` last, above everything.
export function useCaptcha(): { ask: () => Promise<string | null>; cancel: () => void; view: React.ReactNode } {
  const insets = useSafeAreaInsets();
  const [request, setRequest] = useState<{ id: number; isQuestion: boolean } | null>(null);
  const waiting = useRef<{ id: number; finish: (token: string | null) => void } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const nextId = useRef(0);

  function finish(token: string | null) {
    clearTimeout(timer.current);
    waiting.current?.finish(token);
    waiting.current = null;
    setRequest(null);
  }

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      waiting.current?.finish(null);
    },
    [],
  );

  const isQuestion = request?.isQuestion ?? false;
  useEffect(() => {
    if (!isQuestion) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      finish(null);
      return true;
    });
    return () => subscription.remove();
  }, [isQuestion]);

  const ask = () =>
    new Promise<string | null>((resolve) => {
      finish(null);
      nextId.current += 1;
      waiting.current = { id: nextId.current, finish: resolve };
      setRequest({ id: nextId.current, isQuestion: false });
      timer.current = setTimeout(() => finish(null), TIMEOUT_MS);
    });

  function hear(text: string) {
    let message: CaptchaMessage;
    try {
      message = JSON.parse(text);
    } catch {
      return;
    }
    if (message.type === "token" && typeof message.token === "string") finish(message.token);
    if (message.type === "error") finish(null);
    if (message.type === "question") {
      clearTimeout(timer.current);
      // It would cover the question
      Keyboard.dismiss();
      setRequest((now) => now && { ...now, isQuestion: true });
    }
  }

  const view = request && (
    <View key={request.id} style={[StyleSheet.absoluteFill, styles.layer, isQuestion ? styles.shade : styles.hidden]} pointerEvents={isQuestion ? "auto" : "none"} accessibilityElementsHidden={!isQuestion} importantForAccessibility={isQuestion ? "yes" : "no-hide-descendants"}>
      <View style={[styles.sheet, { bottom: bottomEdge(insets.bottom, 8) }]} accessibilityViewIsModal={isQuestion}>
        <View style={styles.header}>
          <Txt variant="sheetTitle" style={styles.title} accessibilityRole="header">
            Potwierdź, że nie jesteś botem
          </Txt>
          <Press onPress={() => finish(null)} accessibilityLabel="Zamknij" style={styles.close}>
            <X size={20} color={colors.closeIcon} />
          </Press>
        </View>
        <Txt color={colors.closeIcon} style={styles.text}>
          Zaznacz pole, a dokończymy za Ciebie.
        </Txt>
        <View style={styles.page}>
          <CaptchaFrame uri={`${ORIGIN}${CAPTCHA_PATH}`} onMessage={hear} onFail={() => finish(null)} />
        </View>
      </View>
    </View>
  );
  return { ask, cancel: () => finish(null), view };
}

const styles = StyleSheet.create({
  layer: { zIndex: 10 },
  hidden: { opacity: 0 },
  shade: { backgroundColor: colors.shade },
  sheet: { position: "absolute", left: 8, right: 8, backgroundColor: colors.sheet, borderRadius: radius.sheet, boxShadow: shadow.sheet, paddingTop: 20, paddingBottom: 24, overflow: "hidden" },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingRight: 12, paddingLeft: 20 },
  title: { flex: 1, paddingTop: 8 },
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.close, alignItems: "center", justifyContent: "center" },
  text: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 14 },
  page: { height: 82, marginHorizontal: 12 },
});
