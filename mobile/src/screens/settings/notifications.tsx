import { useRouter } from "expo-router";
import { Linking, StyleSheet } from "react-native";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { useToast } from "~/components/toast";
import { isOnline } from "~/data/network";
import { askForPush } from "~/push/register";
import { colors } from "~/theme";

import { agoText, clockOf, kindGroups } from "./model";
import { Page, useSettings } from "./provider";
import { ButtonRow, Group, SettingRow, TextAction } from "./rows";
import { TwoTimes, useSheet } from "./sheets";
import { useThisPhone } from "./this-phone";

const openPhoneSettings = () => void Linking.openSettings().catch(() => {});

export function NotificationSettingsScreen() {
  const router = useRouter();
  const toast = useToast();
  const { data, now, set, send, refresh } = useSettings();
  const { show, close, sheet } = useSheet();
  const { settings, habits, devices } = data.notifications;
  const { status, device: own, check } = useThisPhone(devices);
  const kinds = kindGroups(data).flatMap((group) => group.kinds);
  const others = devices?.filter(({ id }) => id !== own?.id) ?? [];

  async function setHere(isOn: boolean) {
    if (!isOnline()) return toast("Do tego potrzebujesz internetu.");
    if (!isOn && !own) return toast("Na tym telefonie wyłączysz je w ustawieniach telefonu.", openPhoneSettings, "Otwórz");
    if (own && own.enabled !== isOn) await send(() => run("setDeviceEnabled", own.id, isOn), undefined, { waits: true });
    if (!isOn) return;
    const answer = await askForPush();
    if (answer === "failed") toast("Nie udało się włączyć powiadomień. Spróbuj ponownie.");
    await Promise.all([check(), refresh()]);
  }
  const askHours = () =>
    show({
      title: "Cicha noc",
      subtitle: data.hasHealth ? "Dzwonią tylko nawyki z własną godziną, wylot i pora snu. Reszta poczeka do rana." : "Dzwonią tylko nawyki z własną godziną i wylot. Reszta poczeka do rana.",
      body: (
        <TwoTimes
          from={settings.quietFrom}
          to={settings.quietTo}
          clock={data.clock}
          onSave={(quietFrom, quietTo) => {
            set("notifications", { quietFrom, quietTo });
            close();
          }}
        />
      ),
    });

  return (
    <>
      <Page title="Powiadomienia">
        {status === "blocked" ? (
          <Card style={styles.blocked}>
            <Txt variant="sheetTitle">Powiadomienia są zablokowane</Txt>
            <Txt color={colors.secondary}>
              Zezwól na nie w ustawieniach telefonu. Do tego czasu przypomnienia zobaczysz tylko w aplikacji.
            </Txt>
            <Button label="Otwórz ustawienia telefonu" onPress={openPhoneSettings} containerStyle={styles.open} />
          </Card>
        ) : (
          <Group>
            <Toggle inCard label="Na tym telefonie" detail={status === "off" ? "przypomnienia zobaczysz tylko w aplikacji" : undefined} isOn={status === "on"} disabled={status === "unknown"} onChange={(isOn) => void setHere(isOn)} />
          </Group>
        )}
        <Group>
          <Toggle inCard label="Cicha noc" detail={data.hasHealth ? "dzwonią nawyki z godziną, wylot i pora snu, reszta czeka do rana" : "dzwonią nawyki z godziną i wylot, reszta czeka do rana"} isOn={settings.quiet} onChange={(quiet) => set("notifications", { quiet })} />
          {settings.quiet && <SettingRow title="Godziny" value={`${clockOf(settings.quietFrom, data.clock)}–${clockOf(settings.quietTo, data.clock)}`} onPress={askHours} />}
        </Group>
        <Group title="O czym">
          <SettingRow title="Rodzaje" value={`${kinds.filter(({ key }) => settings[key]).length} z ${kinds.length}`} onPress={() => router.navigate("/moduly/ustawienia/rodzaje")} />
          <SettingRow title="Nawyki" value={`${habits.filter(({ remindAt }) => remindAt).length} z ${habits.length}`} onPress={() => router.navigate("/moduly/ustawienia/przypomnienia")} />
        </Group>
        <Group title="Inne urządzenia">
          {devices === null ? (
            <SettingRow title="Nie udało się wczytać urządzeń" />
          ) : others.length === 0 ? (
            <SettingRow title="Brak innych urządzeń" />
          ) : (
            others.map(({ id, label, enabled, lastSeenAt }) => (
              <SettingRow
                key={id}
                title={label}
                detail={enabled ? `włączone, ostatnio ${agoText(lastSeenAt, now)}` : "powiadomienia wyłączone"}
                trailing={<TextAction label={enabled ? "Wyłącz" : "Włącz"} about={label} onPress={() => void send(() => run("setDeviceEnabled", id, !enabled), undefined, { waits: true })} />}
              />
            ))
          )}
        </Group>
        <Group>
          <ButtonRow label="Wyślij testowe powiadomienie" onPress={() => void send(() => run("sendTestPush"), () => toast("Wysłane, sprawdź górę ekranu"), { once: true })} />
        </Group>
      </Page>
      {sheet}
    </>
  );
}

const styles = StyleSheet.create({
  blocked: { padding: 16, gap: 4, marginBottom: 24 },
  open: { marginTop: 12 },
});
