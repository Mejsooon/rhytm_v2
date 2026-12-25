import Lock from "lucide-react-native/icons/lock";
import LockOpen from "lucide-react-native/icons/lock-open";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";

import { masterPasswordStrength } from "@/features/vault/strength";
import type { VaultSettings } from "@/features/vault/settings";

import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { useToast } from "~/components/toast";
import { useNetworkNotice } from "~/data/network";
import { useScreen } from "~/data/screens";
import { Failed } from "~/screens/habits/provider";
import { Unsupported } from "~/screens/passwords/locked";
import { FACE } from "~/screens/passwords/look";
import { masterPasswordParts, resetParts } from "~/screens/passwords/master-password";
import { idleText, passwordsText } from "~/screens/passwords/model";
import { useVaultMessages } from "~/screens/passwords/provider";
import { colors } from "~/theme";
import { useScreenPrivacy } from "~/vault/use-screen-privacy";
import { changeMasterPassword, checkPassword, isUnlocked, lockVault, receiveVault, saveVaultSettings, touchVault, turnOffFace, turnOnFace, unlockVault, unlockWithFace, useVault } from "~/vault/vault";

import { PasswordForm } from "./account";
import { Page } from "./provider";
import { ButtonRow, Group, IconTile, SettingRow, TextAction } from "./rows";
import { Pick, useSheet } from "./sheets";

const MONTHS = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];
const monthText = (iso: string) => {
  const date = new Date(iso);
  return `${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
};
const LOCK_TIMES = [1, 5, 15, 30, 60] as const;
const lockText = (minutes: number) => `po ${idleText(minutes)}`;

export function VaultSettingsScreen() {
  const router = useRouter();
  const toast = useToast();
  const { data, loadedAt, hasFailed, refresh } = useScreen("passwords");
  const { status, settings, face, updatedAt } = useVault();
  const isOffline = useNetworkNotice() === "offline";
  const tell = () => toast("Do tego potrzebujesz internetu.");
  const { show, close, sheet } = useSheet();
  useScreenPrivacy();
  useVaultMessages();
  useEffect(() => {
    if (data) void receiveVault(data.vault, loadedAt);
  }, [data, loadedAt]);
  // What was typed does not wait for whoever opens the app next
  const isOpen = status === "unlocked";
  useEffect(() => {
    if (!isOpen) close();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a lock closes it
  }, [isOpen]);

  if (!data || status === "loading" || status === "none" || status === "unsupported")
    return (
      <Page title="Sejf">
        {status === "unsupported" ? (
          <Unsupported />
        ) : data && status === "none" ? (
          <Group note="Zaszyfruje hasła i notatki na tym telefonie.">
            <SettingRow title="Ustaw hasło główne" onPress={() => router.navigate("/moduly/hasla")} />
          </Group>
        ) : hasFailed ? (
          <Failed what="sejfu" onRetry={() => void refresh()} />
        ) : (
          <Txt color={colors.secondary}>Wczytuję sejf.</Txt>
        )}
      </Page>
    );

  const save = async (patch: Partial<VaultSettings>) => {
    if (isOffline) return tell();
    const result = await saveVaultSettings(patch);
    if (!result.ok) toast(result.message);
  };
  const askPassword = (label: string, check: typeof checkPassword, onDone: () => void) =>
    show(
      masterPasswordParts({
        label,
        onSubmit: async (password) => {
          const result = await check(password);
          if (result.ok) {
            close();
            onDone();
          }
          return result;
        },
      }),
    );
  const unlock = async () => {
    if (face.isReady && (await unlockWithFace()) !== "password") return;
    if (!isUnlocked()) askPassword("Odblokuj", unlockVault, () => {});
  };
  // Whoever found the phone must not make the vault easier to read
  const guard = (weaken: () => void) => {
    if (isOffline) return tell();
    if (!isOpen) return askPassword("Odblokuj", unlockVault, weaken);
    if (settings.askOnReveal) return askPassword("Potwierdź", checkPassword, weaken);
    weaken();
  };
  const pickLockTime = () =>
    show({
      title: "Automatyczna blokada",
      body: (
        <Pick
          options={LOCK_TIMES.filter((minutes) => minutes !== 60 || settings.lockMin === 60).map((value) => ({ value, label: `Po ${idleText(value)}` }))}
          value={settings.lockMin}
          onPick={(lockMin) => {
            close();
            if (lockMin > settings.lockMin) guard(() => void save({ lockMin }));
            else if (lockMin < settings.lockMin) void save({ lockMin });
          }}
        />
      ),
    });
  const changePassword = () =>
    isOffline
      ? tell()
      : show({
          title: "Hasło główne",
          subtitle: "Zapomnianego nie da się odzyskać. Stare kopie zapasowe nadal otwiera stare hasło.",
          body: (
            <PasswordForm
              isMaster
              scoreOf={masterPasswordStrength}
              onSave={async ({ current, next }) => {
                const result = await changeMasterPassword(current, next);
                if (!result.ok) {
                  // A lock has closed this form, and it has to be known which password is valid
                  if (!isUnlocked()) toast(result.message);
                  return result.message;
                }
                close();
                toast("Hasło główne zmienione");
                return null;
              }}
            />
          ),
        });
  const askReset = () =>
    isOffline
      ? tell()
      : show(
          resetParts({
            data: data.data,
            isShort: true,
            onDone: () => {
              close();
              toast("Sejf zresetowany");
              void refresh();
            },
            onFailed: toast,
          }),
        );

  return (
    <View style={styles.fill} onTouchStart={touchVault}>
      <Page title="Sejf">
        <Group>
          <SettingRow
            title={isOpen ? "Odblokowany" : "Zablokowany"}
            detail={`${passwordsText(data.data.entries.length)}, klucz znasz tylko Ty`}
            leading={<IconTile Icon={isOpen ? LockOpen : Lock} tint={isOpen ? "green" : "gray"} />}
            trailing={isOpen ? <TextAction label="Zablokuj" about="sejf" onPress={() => (lockVault("button"), toast("Sejf zablokowany"))} /> : <TextAction label="Odblokuj" about="sejf" onPress={() => void unlock()} />}
          />
        </Group>
        <Group title="Blokada">
          <Toggle inCard label={FACE.name} detail={face.canUse ? "hasło główne wpiszesz raz na 14 dni" : "najpierw włącz w ustawieniach telefonu"} disabled={!face.canUse} isOn={face.isOn && face.canUse} onChange={(isOn) => (isOn ? askPassword("Włącz", turnOnFace, () => {}) : turnOffFace())} />
          <SettingRow title="Automatyczna blokada" value={lockText(settings.lockMin)} onPress={pickLockTime} />
          <SettingRow title="Po zamknięciu aplikacji" value="zawsze" />
        </Group>
        <Group title="Hasła">
          <Toggle inCard label="Czyść schowek" detail="skopiowane hasło znika po 30 s" isOn={settings.clearClipboard} onChange={(clearClipboard) => void save({ clearClipboard })} />
          <Toggle inCard label="Pytaj przy podglądzie" detail="także przy kopiowaniu" isOn={settings.askOnReveal} onChange={(askOnReveal) => (askOnReveal ? void save({ askOnReveal }) : guard(() => void save({ askOnReveal })))} />
        </Group>
        <Group note="Zapomnianego hasła głównego nie da się odzyskać. Reset usuwa hasła i notatki, a zostawia nazwy serwisów i loginy.">
          <SettingRow title="Hasło główne" detail={updatedAt ? `zmienione: ${monthText(updatedAt)}` : undefined} onPress={changePassword} />
          <ButtonRow isDanger label="Zresetuj sejf" onPress={askReset} />
        </Group>
      </Page>
      {sheet}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
