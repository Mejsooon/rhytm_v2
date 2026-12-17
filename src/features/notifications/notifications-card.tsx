"use client";

// Zakładka Ustawienia → Powiadomienia (CMSettingsNotifications): Kanały (push, cicha noc, test), Rodzaje według modułów,
// „Przypomnienia nawyków” i „Urządzenia”. usePushDevice działa raz, w NotificationsTab.
import * as React from "react";

import { Button } from "@/components/ui/button";
import { ACCOUNT_MODULES } from "@/features/modules/model";
import { useAccountModules } from "@/features/modules/modules-context";
import { useAutosave } from "@/features/settings/autosave";
import { BTN_S, Foot, hourOptions, Pick, Row, RowError, Section, Toggle } from "@/features/settings/section";
import { plPlural } from "@/features/sport/model";
import { describeUserAgent } from "@/lib/user-agent";
import { saveNotificationSettings, sendTestPush } from "./actions";
import { DevicesCard, type DeviceItem } from "./devices-card";
import { HabitRemindersCard, type HabitReminderItem } from "./habit-reminders-card";
import { KIND_GROUPS, type KindKey } from "./kinds";
import { usePushDevice, type PushStan } from "./use-push-device";

export type NotificationSettings = Record<KindKey, boolean> & {
  quiet: boolean;
  quietFrom: string; // 'HH:MM'
  quietTo: string; // 'HH:MM'
};

export function NotificationsTab({
  settings,
  devices,
  devicesLoadError,
  habits,
  timeZone,
}: {
  settings: NotificationSettings;
  devices: DeviceItem[];
  devicesLoadError: boolean;
  habits: HabitReminderItem[];
  timeZone: string;
}) {
  const push = usePushDevice();
  const { value, set, error } = useAutosave(settings, ({ quiet, quietFrom, quietTo, habits: nawyki, block, renewals, ...reszta }) =>
    saveNotificationSettings({
      ...(quiet !== undefined && { quiet_enabled: quiet }),
      ...(quietFrom !== undefined && { quiet_from: quietFrom }),
      ...(quietTo !== undefined && { quiet_to: quietTo }),
      ...(nawyki !== undefined && { habits_enabled: nawyki }),
      ...(block !== undefined && { before_block_min: block ? 5 : null }),
      ...(renewals !== undefined && { renewals_enabled: renewals }),
      ...Object.fromEntries(Object.entries(reszta).map(([k, v]) => [`${k}_enabled`, v])),
    }),
  );
  const wlaczone = (klucze: readonly KindKey[]) => klucze.filter((k) => value[k]).length;
  // Powiadomienia z modułu spoza konta nie przychodzą, więc ich nie pokazujemy; ustawienia wracają razem z modułem
  const moduly = useAccountModules();
  const grupy = KIND_GROUPS.filter((g) => {
    const modul = ACCOUNT_MODULES.find((m) => m.label === g.module);
    return !modul || moduly.includes(modul.key);
  });
  const rodzaje: KindKey[] = grupy.flatMap((g) => g.kinds.map((k) => k.key));

  return (
    <>
      <Channels push={push} value={value} set={set} devices={devices} timeZone={timeZone} />
      <Section
        testId="karta-rodzaje"
        nr="03"
        title="Rodzaje"
        description="Wybierz, o czym chcesz wiedzieć. Bez pusha wybrane powiadomienia i tak znajdziesz pod dzwonkiem."
        meta={`${wlaczone(rodzaje)} z ${rodzaje.length} wł.`}
      >
        <RowError>{error}</RowError>
        {grupy.map((g) => (
          <div key={g.module} role="group" aria-label={g.module}>
            <div className="flex h-9 items-center justify-between border-t border-black/[.07] bg-[#fafafa] px-6">
              <span className="kk">
                <b>{g.module}</b>
              </span>
              <span className="kk">
                {wlaczone(g.kinds.map((k) => k.key))}/{g.kinds.length}
              </span>
            </div>
            {g.kinds.map((k) => (
              <Row key={k.key} title={k.title} description={k.description}>
                <Toggle label={k.title} checked={value[k.key]} onChange={(v) => set({ [k.key]: v })} />
              </Row>
            ))}
          </div>
        ))}
      </Section>
      <HabitRemindersCard habits={habits} disabled={!value.habits} />
      <DevicesCard devices={devices} currentEndpoint={push.endpoint} loadError={devicesLoadError} timeZone={timeZone} />
    </>
  );
}

// Podpis przełącznika push dla stanów innych niż „włączony”
const PODPISY: Record<Exclude<PushStan, "wlaczony">, string> = {
  ladowanie: "Sprawdzam to urządzenie…",
  wylaczony: "Wyłączone. Przypomnienia zobaczysz tylko pod dzwonkiem",
  nieskonfigurowany: "Push nie jest jeszcze skonfigurowany",
  nieobslugiwany: "Ta przeglądarka nie obsługuje powiadomień push",
  "ios-instalacja": "Na iPhonie push działa po dodaniu rhytm do ekranu głównego",
  zablokowany: "Zablokowane w przeglądarce. Kliknij kłódkę obok adresu i zezwól na powiadomienia",
};

function Channels({
  push,
  value,
  set,
  devices,
  timeZone,
}: {
  push: ReturnType<typeof usePushDevice>;
  value: NotificationSettings;
  set: (patch: Partial<NotificationSettings>) => void;
  devices: DeviceItem[];
  timeZone: string;
}) {
  const [test, setTest] = React.useState<{ ok: boolean; tekst: string } | null>(null);
  const [wysylam, setWysylam] = React.useState(false);
  const wlaczony = push.stan === "wlaczony";
  const mozeTest = wlaczony && devices.some((d) => d.enabled);
  const rowne = value.quietFrom === value.quietTo;

  // „Chrome · Linux · włączone 12.11.2026”. Urządzenie włączone przed chwilą może jeszcze nie być na liście z serwera.
  let podpis = push.stan === "wlaczony" ? "" : PODPISY[push.stan];
  if (wlaczony) {
    const to = devices.find((d) => d.endpoint === push.endpoint);
    const data = new Intl.DateTimeFormat("pl-PL", { timeZone, day: "2-digit", month: "2-digit", year: "numeric" }).format(to ? new Date(to.createdAt) : new Date());
    podpis = `${to?.label ?? describeUserAgent(typeof navigator === "undefined" ? null : navigator.userAgent).label} · włączone ${data}`;
  }

  // Równych godzin baza nie przyjmie, więc druga przesuwa się o godzinę
  const zmien = (pole: "quietFrom" | "quietTo", v: string) => {
    const drugie = pole === "quietFrom" ? "quietTo" : "quietFrom";
    const przesun = `${String((Number(v.slice(0, 2)) + (pole === "quietFrom" ? 1 : 23)) % 24).padStart(2, "0")}:${v.slice(3)}`;
    set(v === value[drugie] ? { [pole]: v, [drugie]: przesun } : { quietFrom: value.quietFrom, quietTo: value.quietTo, [pole]: v });
  };

  async function wyslijTest() {
    setWysylam(true);
    setTest(null);
    const w = await sendTestPush().catch(() => ({ ok: false as const, message: "Nie udało się wysłać testowego powiadomienia. Spróbuj ponownie." }));
    setTest(w.ok ? { ok: true, tekst: `wysłano na ${plPlural(w.sent, "urządzenie", "urządzenia", "urządzeń")}` } : { ok: false, tekst: w.message });
    setWysylam(false);
  }

  return (
    <Section testId="karta-powiadomienia" nr="02" title="Kanały" description="Gdzie i kiedy mają do Ciebie docierać powiadomienia.">
      <Row title="Push na tym urządzeniu" description={podpis}>
        <Toggle
          label="Push na tym urządzeniu"
          checked={wlaczony}
          disabled={push.zajety || (push.stan !== "wlaczony" && push.stan !== "wylaczony")}
          onChange={(v) => {
            setTest(null);
            void (v ? push.wlacz() : push.wylacz());
          }}
        />
      </Row>
      <RowError>{push.blad}</RowError>
      <Row
        label="Cicha noc"
        title="Cicha noc"
        description={
          value.quiet && !rowne
            ? `Od ${value.quietFrom} do ${value.quietTo} bez pusha. Wylot i pora snu przychodzą zawsze`
            : "Wyłączona. Powiadomienia przychodzą o każdej porze"
        }
      >
        <Toggle label="Cicha noc" checked={value.quiet} onChange={(quiet) => set({ quiet })} />
        <Pick
          label="Cicha noc od"
          mono
          width={92}
          disabled={!value.quiet}
          value={value.quietFrom}
          onChange={(v) => zmien("quietFrom", v)}
          options={hourOptions(20 * 60, 26 * 60, 30, value.quietFrom)}
        />
        <span aria-hidden="true" className="font-mono text-muted-foreground">
          –
        </span>
        <Pick
          label="Cicha noc do"
          mono
          width={92}
          disabled={!value.quiet}
          value={value.quietTo}
          onChange={(v) => zmien("quietTo", v)}
          options={hourOptions(5 * 60, 10 * 60, 30, value.quietTo)}
        />
      </Row>
      <Foot
        text={test?.tekst ?? (mozeTest ? "sprawdź, czy powiadomienia docierają" : "włącz push, żeby wysłać test")}
        tone={test ? (test.ok ? "ok" : "bad") : undefined}
      >
        <Button variant="outline" className={BTN_S} disabled={!mozeTest || wysylam} onClick={() => void wyslijTest()}>
          Wyślij testowe
        </Button>
      </Foot>
    </Section>
  );
}
