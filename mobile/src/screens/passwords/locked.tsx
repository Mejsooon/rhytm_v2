import Check from "lucide-react-native/icons/check";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";

import type { PasswordsData } from "@/features/passwords/model";
import { MASTER_MIN_STRENGTH, masterPasswordStrength } from "@/features/vault/strength";

import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { Field } from "~/components/field";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { useToast } from "~/components/toast";
import { useNetworkNotice } from "~/data/network";
import { useSheet } from "~/screens/settings/sheets";
import { colors, fonts } from "~/theme";
import { motion } from "~/utils/motion";
import { useOnLeave } from "~/utils/use-on-leave";
import { setUpVault, unlockVault, unlockWithFace, useVault } from "~/vault/vault";

import { Bars, BigCard, ErrorText, FACE, SECRET_INPUT } from "./look";
import { MasterPasswordForm, resetParts, useWait, waitNote } from "./master-password";

export function Locked({ data, onReset }: { data: Pick<PasswordsData, "entries">; onReset: () => void }) {
  const toast = useToast();
  const { face } = useVault();
  const isOffline = useNetworkNotice() === "offline";
  const wait = useWait();
  const { show, close, sheet } = useSheet();
  const [isTyping, setTyping] = useState(false);
  const [isAsking, setAsking] = useState(false);
  const openWithFace = async () => {
    setTyping(false);
    setAsking(true);
    const result = await unlockWithFace();
    setAsking(false);
    if (result === "password") setTyping(true);
  };
  if (face.isReady && !isTyping)
    return (
      <>
        <BigCard>
          <View style={styles.middle}>
            <Animated.View style={[styles.face, isAsking && pulse]}>
              <FACE.Icon size={64} color={colors.greenDark} />
            </Animated.View>
            <Txt variant="sheetTitle" accessibilityRole="header" style={styles.title}>
              Sejf jest zablokowany
            </Txt>
            <Txt color={colors.secondary} style={styles.lead}>
              Hasła i notatki odszyfrujemy dopiero na tym telefonie.
            </Txt>
          </View>
          <View style={styles.buttons}>
            <Button label={isAsking ? "Patrz na telefon…" : FACE.unlock} disabled={isAsking} onPress={() => void openWithFace()} />
            <Button kind="quiet" label="Wpisz hasło główne" onPress={() => setTyping(true)} />
          </View>
        </BigCard>
        <Txt variant="secondary" color={colors.secondary} style={styles.note}>
          Co 14 dni poprosimy o hasło główne, żeby trudniej było je zapomnieć.
        </Txt>
      </>
    );
  const askReset = () =>
    show(
      resetParts({
        data,
        onDone: () => {
          close();
          toast("Sejf zresetowany");
          onReset();
        },
        onFailed: toast,
      }),
    );
  return (
    <>
      {wait > 0 ? (
        <BigCard title="Za dużo prób" text={waitNote(wait)} />
      ) : (
        <BigCard title="Hasło główne" text="To nie jest hasło do konta.">
          <View style={styles.form}>
            <MasterPasswordForm label="Odblokuj sejf" onSubmit={unlockVault}>
              {face.isReady && <Button kind="quiet" label={FACE.use} onPress={() => void openWithFace()} />}
            </MasterPasswordForm>
          </View>
        </BigCard>
      )}
      {!isOffline && (
        <Press onPress={askReset} style={styles.forgot}>
          <Txt color={colors.link} style={styles.link}>
            Nie pamiętasz hasła głównego?
          </Txt>
        </Press>
      )}
      {sheet}
    </>
  );
}

export function rulesOf(password: string): { text: string; isMet: boolean }[] {
  const isLong = [...password].length >= 12;
  return [
    { text: "co najmniej 12 znaków", isMet: isLong },
    { text: "małe i wielkie litery", isMet: /\p{Lu}/u.test(password) && /\p{Ll}/u.test(password) },
    { text: "bez łatwych wzorów", isMet: isLong && masterPasswordStrength(password) > 1 },
    { text: "cyfra i symbol", isMet: /\d/.test(password) && /[^\p{L}\d]/u.test(password) },
  ];
}
export const isStrongMaster = (password: string) => rulesOf(password).every(({ isMet }) => isMet) && masterPasswordStrength(password) >= MASTER_MIN_STRENGTH;

export const Rules = ({ password }: { password: string }) => (
  <View style={styles.rules}>
    {rulesOf(password).map(({ text, isMet }) => (
      <View key={text} accessible accessibilityLabel={`${text}: ${isMet ? "jest" : "brakuje"}`} style={styles.rule}>
        <View style={styles.mark}>{isMet ? <Check size={16} color={colors.greenDark} strokeWidth={2.75} /> : <View style={styles.dot} />}</View>
        <Txt color={isMet ? colors.greenDark : colors.secondary} style={styles.ruleText}>
          {text}
        </Txt>
      </View>
    ))}
  </View>
);

export function Setup() {
  const toast = useToast();
  const isOffline = useNetworkNotice() === "offline";
  const { face } = useVault();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  useOnLeave(() => {
    setPassword("");
    setAgain("");
  });
  const [isShown, setShown] = useState(false);
  const [withFace, setWithFace] = useState(true);
  const [isSure, setSure] = useState(false);
  const [isBusy, setBusy] = useState(false);
  const problem = isOffline ? "Wróci z internetem" : !isStrongMaster(password) ? "Wpisz mocniejsze hasło" : password !== again ? "Powtórz hasło" : !isSure ? "Potwierdź, że je zapamiętasz" : "";
  const create = async () => {
    if (isBusy) return;
    setBusy(true);
    const result = await setUpVault(password, withFace && face.canUse);
    setBusy(false);
    toast(result.ok ? "Sejf utworzony" : result.message);
  };
  const input = { ...SECRET_INPUT, secureTextEntry: !isShown };
  return (
    <>
      <Txt variant="sheetTitle" accessibilityRole="header" style={styles.side}>
        Ustaw hasło główne
      </Txt>
      <Txt color={colors.secondary} style={styles.intro}>
        Zaszyfruje hasła i notatki na tym telefonie. Znasz je tylko Ty. Wybierz inne niż do konta.
      </Txt>
      <View style={styles.fields}>
        <Field {...input} label="Hasło główne" placeholder="Hasło główne" value={password} onChange={setPassword} />
        <Bars password={password} />
        <Rules password={password} />
        <Field {...input} label="Powtórz hasło" placeholder="Powtórz hasło" value={again} onChange={setAgain} />
        {again !== "" && password !== again && <ErrorText>Hasła się różnią.</ErrorText>}
        <CardList>
          {[
            <Toggle key="show" inCard label="Pokaż hasła" isOn={isShown} onChange={setShown} />,
            ...(face.canUse ? [<Toggle key="face" inCard label={FACE.name} detail="zamiast wpisywania za każdym razem" isOn={withFace} onChange={setWithFace} />] : []),
            <Toggle key="sure" inCard label="Zapamiętam to hasło" detail="nie da się go odzyskać, można tylko zresetować sejf" isOn={isSure} onChange={setSure} />,
          ]}
        </CardList>
        <Button label={isBusy ? "Tworzę sejf…" : problem || "Utwórz sejf"} disabled={isBusy || problem !== ""} onPress={() => void create()} />
      </View>
    </>
  );
}

// Expo Go and a browser on a computer have no part of the app that encrypts
export const Unsupported = () => (
  <Card style={styles.unsupported}>
    <Txt variant="bodyStrong">Tylko w pełnej wersji</Txt>
    <Txt color={colors.secondary}>Sejf działa tylko w pełnej wersji aplikacji.</Txt>
  </Card>
);

const pulse = motion({ animationName: { from: { opacity: 1, transform: [{ scale: 1 }] }, to: { opacity: 0.45, transform: [{ scale: 0.94 }] } }, animationDuration: "450ms", animationDirection: "alternate", animationIterationCount: "infinite" });

const styles = StyleSheet.create({
  middle: { alignItems: "center", paddingTop: 14, paddingHorizontal: 4, paddingBottom: 20 },
  face: { width: 84, height: 84, alignItems: "center", justifyContent: "center" },
  title: { paddingTop: 12, textAlign: "center" },
  lead: { paddingTop: 4, textAlign: "center" },
  buttons: { gap: 8 },
  note: { paddingHorizontal: 4, lineHeight: 20, marginTop: -10 },
  form: { paddingTop: 14 },
  forgot: { minHeight: 44, paddingHorizontal: 4, marginTop: -12, justifyContent: "center", alignSelf: "flex-start" },
  link: { fontFamily: fonts.medium },
  side: { paddingHorizontal: 4 },
  intro: { paddingTop: 4, paddingHorizontal: 4, paddingBottom: 16 },
  fields: { gap: 12 },
  rules: { gap: 4, paddingHorizontal: 4 },
  rule: { flexDirection: "row", alignItems: "center", gap: 8 },
  mark: { width: 16, alignItems: "center" },
  dot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: colors.secondary },
  ruleText: { fontSize: 15 },
  unsupported: { paddingVertical: 16, paddingHorizontal: 18, gap: 4 },
});
