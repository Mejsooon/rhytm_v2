import { useEffect, useRef, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import type { PasswordsData } from "@/features/passwords/model";
import { attemptsAt } from "@/features/vault/attempts";

import { Button } from "~/components/button";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { Confirm } from "~/screens/settings/sheets";
import { colors, fonts } from "~/theme";
import { useOnLeave } from "~/utils/use-on-leave";
import { resetVault, touchVault, useVault, type VaultResult } from "~/vault/vault";
import { waitText } from "~/vault/wait-text";

import { ErrorText, SECRET_INPUT } from "./look";
import { passwordsText } from "./model";

// How long the five minutes after too many wrong passwords still last, or 0
export function useWait(): number {
  const { until } = useVault().attempts;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until === null) return;
    const tick = () => setNow(Date.now());
    tick();
    // Every second instead of one timer, which stops while the phone sleeps
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);
  return Math.max(0, (attemptsAt({ until }, now).until ?? now) - now);
}
export const waitNote = (wait: number) => `Spróbuj ponownie za ${waitText(wait)}. Twoje dane są bezpieczne.`;

// `onSubmit` checks the typed password. After "ok" this form is gone.
export function MasterPasswordForm({ label, onSubmit, children }: { label: string; onSubmit: (password: string) => Promise<VaultResult>; children?: React.ReactNode }) {
  const [password, setPassword] = useState("");
  const [isShown, setShown] = useState(false);
  const [error, setError] = useState("");
  const [isBusy, setBusy] = useState(false);
  // Whoever opens the app next must not find it here
  useOnLeave(() => setPassword(""));
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  const submit = async () => {
    if (isBusy) return;
    if (!password) return setError("Wpisz hasło główne.");
    setBusy(true);
    const result = await onSubmit(password);
    if (!isHere.current) return;
    setBusy(false);
    setPassword("");
    setError(result.ok ? "" : result.message);
  };
  return (
    <View>
      <TextInput
        accessibilityLabel="Hasło główne"
        placeholder="Hasło główne"
        placeholderTextColor="#75757c"
        {...SECRET_INPUT}
        secureTextEntry={!isShown}
        value={password}
        onChangeText={(text) => {
          touchVault();
          setPassword(text);
          setError("");
        }}
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
        style={styles.input}
      />
      {error !== "" && (
        <View style={styles.error}>
          <ErrorText>{error}</ErrorText>
        </View>
      )}
      <View style={styles.toggle}>
        <Toggle label="Pokaż hasło" isOn={isShown} onChange={setShown} />
      </View>
      <View style={styles.buttons}>
        <Button label={isBusy ? "Sprawdzam…" : label} disabled={isBusy} onPress={() => void submit()} />
        {children}
      </View>
    </View>
  );
}

function SheetForm(props: Parameters<typeof MasterPasswordForm>[0]) {
  const wait = useWait();
  return wait > 0 ? <Txt color={colors.secondary}>{`Za dużo prób. ${waitNote(wait)}`}</Txt> : <MasterPasswordForm {...props} />;
}
export const masterPasswordParts = ({ title = "Hasło główne", subtitle = "To nie jest hasło do konta.", ...props }: { title?: string; subtitle?: string } & Parameters<typeof MasterPasswordForm>[0]): SheetParts => ({ title, subtitle, body: <SheetForm {...props} /> });

// `isShort`: in the settings, where the rest is already said
export const resetParts = ({ data, isShort, onDone, onFailed }: { data: Pick<PasswordsData, "entries">; isShort?: boolean; onDone: () => void; onFailed: (message: string) => void }): SheetParts => {
  const count = data.entries.length;
  return {
    title: "Zresetować sejf?",
    subtitle: isShort
      ? `Hasła i notatki z ${count} ${count === 1 ? "wpisu" : "wpisów"} znikną na stałe. Nazwy serwisów, loginy i adresy zostaną.`
      : `Znikną ${passwordsText(count)} i notatki. Zostaną nazwy serwisów, loginy, adresy i kategorie. Tego nie da się cofnąć.`,
    body: <Reset onDone={onDone} onFailed={onFailed} />,
  };
};
function Reset({ onDone, onFailed }: { onDone: () => void; onFailed: (message: string) => void }) {
  const isBusy = useRef(false);
  const reset = async () => {
    if (isBusy.current) return;
    isBusy.current = true;
    const result = await resetVault();
    isBusy.current = false;
    if (result.ok) onDone();
    else onFailed(result.message);
  };
  return <Confirm label="Zresetuj sejf" word="RESETUJ" onConfirm={() => void reset()} />;
}

const styles = StyleSheet.create({
  input: { minHeight: 56, borderRadius: 20, backgroundColor: colors.background, paddingVertical: 0, paddingHorizontal: 18, fontFamily: fonts.regular, fontSize: 17, color: colors.text, outlineWidth: 0 },
  error: { paddingTop: 8 },
  toggle: { marginHorizontal: -14, paddingVertical: 3 },
  buttons: { gap: 8, paddingTop: 8 },
});
