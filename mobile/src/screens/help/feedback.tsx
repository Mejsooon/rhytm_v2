import Check from "lucide-react-native/icons/check";
import { useState, useSyncExternalStore } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FEEDBACK_MAX, type FeedbackInput } from "@/features/help/feedback-schema";
import { plPlural } from "@/features/sport/model";

import { accountOwner, currentAccount, run, useAccount } from "~/auth/session";
import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Chip, Segments } from "~/components/choices";
import { Expandable } from "~/components/form-rows";
import { Sheet } from "~/components/sheet";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { bottomEdge, colors, fonts, GUTTER } from "~/theme";

import { APP_VERSION, phoneModel } from "./device";

type Kind = FeedbackInput["kind"];
const KINDS: Record<Kind, { name: string; label: string; placeholder: string }> = {
  idea: { name: "Pomysł", label: "Co by Ci pomogło?", placeholder: "Np. widok tablicy w Projektach" },
  bug: { name: "Błąd", label: "Co się stało?", placeholder: "Co miało się stać, a co się stało?" },
  other: { name: "Inne", label: "Wiadomość", placeholder: "Napisz, o co chodzi" },
};
const SEGMENTS = (Object.keys(KINDS) as Kind[]).map((value) => ({ value, label: KINDS[value].name }));
const SCREENS = ["Kalendarz", "Dziś", "Nawyki i sen", "Sport", "Pieniądze", "Nauka", "Projekty", "Podróże", "Odżywianie", "Strony", "Hasła", "Asystent", "Ustawienia"];
const COUNT_FROM = FEEDBACK_MAX - 500;
const FAILED = "Sprawdź połączenie. Wiadomość została tutaj.";

type Draft = { kind: Kind; text: string; screen: string; canReply: boolean };
const EMPTY: Draft = { kind: "idea", text: "", screen: SCREENS[0], canReply: true };
// Survives closing the window, but not the app, and never goes to another account on this phone
type Kept = { owner: string | null; draft: Draft; isSending: boolean };
let kept: Kept = { owner: null, draft: EMPTY, isSending: false };
const listeners = new Set<() => void>();
const keep = (draft: Draft, isSending = false) => {
  kept = { owner: accountOwner(currentAccount()), draft, isSending };
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const current = () => kept;

type Status = { name: "writing" | "sent" } | { name: "failed"; why: string };

// `error`: from the screen of an error, which knows where it happened
export function useFeedback(error?: { code: string; screen: string }) {
  const insets = useSafeAreaInsets();
  const account = useAccount();
  const email = account.status === "in" ? account.email : "";
  const own = useSyncExternalStore(subscribe, current, current);
  const { draft, isSending } = own.owner === accountOwner(account) ? own : { draft: EMPTY, isSending: false };
  const [isOpen, setOpen] = useState(false);
  const [isPicking, setPicking] = useState(false);
  const [status, setStatus] = useState<Status>({ name: "writing" });
  const { kind, text, screen, canReply } = draft;

  const change = (part: Partial<Draft>) => {
    keep({ ...draft, ...part });
    if (status.name === "failed") setStatus({ name: "writing" });
  };
  const write = (next: Kind) => {
    if (!isSending) {
      keep({ ...draft, kind: next });
      setStatus({ name: "writing" });
    }
    setPicking(false);
    setOpen(true);
  };

  async function send() {
    const owner = accountOwner(currentAccount());
    setStatus({ name: "writing" });
    keep(draft, true);
    const context = kind === "bug" ? { screen: error?.screen ?? screen, browser: phoneModel(), version: APP_VERSION, ...(error && { code: error.code }) } : {};
    const answer = await run("sendFeedback", { kind, message: text, contact: canReply, context }).catch(() => ({ ok: false }) as const);
    const result = answer.ok && "result" in answer ? answer.result : null;
    // Meanwhile another account on this phone can have a draft of its own
    if (kept.owner === owner) keep(result?.ok ? { ...draft, text: "" } : draft);
    if (result?.ok) return setStatus({ name: "sent" });
    // Other reasons say only that it failed, as the title does
    setStatus({ name: "failed", why: result && !result.message.startsWith("Nie udało się") ? result.message : FAILED });
  }

  const isSent = status.name === "sent";
  const left = FEEDBACK_MAX - text.length;
  const attached = "model telefonu, wersję systemu i wersję aplikacji.";
  const sheet = (
    <Sheet open={isOpen} onClose={() => setOpen(false)} title={isSent ? "" : kind === "bug" ? "Zgłoś błąd" : "Wyślij opinię"} subtitle={isSent ? undefined : "Odpowiadamy z kontakt@humaday.com."} isTall={!isSent}>
      {isSent ? (
        <>
          <View style={styles.sent}>
            <View style={styles.mark}>
              <Check size={32} color="#ffffff" strokeWidth={2.5} />
            </View>
            <Txt variant="sheetTitle" accessibilityRole="header" style={styles.thanks}>
              Dzięki, mamy to
            </Txt>
            <Txt color={colors.secondary} accessibilityLiveRegion="polite" style={styles.reply}>
              {canReply ? `Jeśli będziemy mieć pytanie, odpiszemy na ${email}.` : "Przeczytamy to, ale nie będziemy odpisywać."}
            </Txt>
          </View>
          <Button label="Gotowe" onPress={() => setOpen(false)} />
        </>
      ) : (
        <>
          <ScrollView style={styles.fill} contentContainerStyle={styles.form} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Segments label="Rodzaj wiadomości" options={SEGMENTS} value={kind} onChange={(next) => !isSending && change({ kind: next })} />
            {status.name === "failed" && (
              <View accessibilityRole="alert" style={styles.failed}>
                <Txt variant="bodyStrong" color="#7d1f15">
                  Nie udało się wysłać
                </Txt>
                <Txt color="#7d1f15" style={styles.why}>
                  {status.why}
                </Txt>
              </View>
            )}
            <Card style={styles.message}>
              <Txt variant="secondary" color={colors.secondary}>
                {KINDS[kind].label}
              </Txt>
              <TextInput value={text} onChangeText={(next) => change({ text: next })} editable={!isSending} accessibilityLabel={KINDS[kind].label} placeholder={KINDS[kind].placeholder} placeholderTextColor="#75757c" multiline style={styles.input} />
              {text.length > COUNT_FROM && (
                <Txt variant="secondary" color={left < 0 ? "#a3271b" : colors.secondary} accessibilityLiveRegion="polite" style={styles.count}>
                  {left < 0 ? `Za długie o ${plPlural(-left, "znak", "znaki", "znaków")}` : `Zostało ${plPlural(left, "znak", "znaki", "znaków")}`}
                </Txt>
              )}
            </Card>
            {kind === "bug" && !error && (
              <Card>
                <Expandable label="Na którym ekranie" value={screen} isOpen={isPicking} onToggle={() => setPicking(!isPicking)}>
                  <View style={styles.screens} accessibilityRole="radiogroup" accessibilityLabel="Na którym ekranie">
                    {SCREENS.map((name) => (
                      <Chip
                        key={name}
                        role="radio"
                        label={name}
                        isOn={name === screen}
                        onPress={() => {
                          if (!isSending) change({ screen: name });
                          setPicking(false);
                        }}
                      />
                    ))}
                  </View>
                </Expandable>
              </Card>
            )}
            {kind === "bug" && (
              <Txt variant="secondary" color={colors.secondary} style={styles.attached}>
                {error ? `Dołączymy kod ${error.code}, ekran „${error.screen}”, ${attached}` : `Dołączymy ${attached}`}
              </Txt>
            )}
            <Card>
              <Toggle inCard label="Możecie mi odpisać" detail={canReply ? `odpiszemy na ${email}` : "nie odpiszemy na tę wiadomość"} isOn={canReply} disabled={isSending} onChange={(next) => change({ canReply: next })} />
            </Card>
          </ScrollView>
          <View style={[styles.footer, { paddingBottom: bottomEdge(insets.bottom, 18) }]}>
            <Button label={isSending ? "Wysyłam…" : status.name === "failed" ? "Spróbuj ponownie" : "Wyślij"} disabled={isSending || text.trim() === "" || left < 0} onPress={() => void send()} />
          </View>
        </>
      )}
    </Sheet>
  );
  return { draft: text.trim() === "" ? null : kind, write, sheet };
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  form: { paddingHorizontal: GUTTER, paddingBottom: 20, gap: 14 },
  failed: { borderRadius: 24, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: "#fbe9e7" },
  why: { fontSize: 15, lineHeight: 21 },
  message: { paddingTop: 14, paddingHorizontal: 18 },
  input: { height: 162, padding: 0, paddingTop: 6, paddingBottom: 14, textAlignVertical: "top", fontFamily: fonts.regular, fontSize: 17, lineHeight: 24, color: colors.text, outlineWidth: 0 },
  count: { paddingBottom: 12, fontVariant: ["tabular-nums"] },
  screens: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingTop: 4, paddingHorizontal: 16, paddingBottom: 16 },
  attached: { paddingHorizontal: 4 },
  footer: { paddingTop: 4, paddingHorizontal: GUTTER },
  sent: { alignItems: "center", paddingHorizontal: 12, paddingBottom: 8 },
  mark: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.green, alignItems: "center", justifyContent: "center" },
  thanks: { paddingTop: 14, paddingBottom: 4, textAlign: "center" },
  reply: { lineHeight: 23, textAlign: "center" },
});
