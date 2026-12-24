"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import { ACCOUNT_MODULES } from "@/features/modules/model";
import { useAccountModules } from "@/features/modules/modules-context";
import { useAutosave } from "@/features/settings/autosave";
import { BTN_S, Foot, hourOptions, Pick, Row, RowError, Section, Toggle } from "@/features/settings/section";
import { useHealthConsent } from "@/features/health/health-gate";
import { plPlural } from "@/features/sport/model";
import { describeUserAgent } from "@/lib/user-agent";
import { saveNotificationSettings, sendTestPush } from "./actions";
import { DesktopChannels } from "./desktop-channels";
import { DevicesCard, type DeviceItem } from "./devices-card";
import { HabitRemindersCard, type HabitReminderItem } from "./habit-reminders-card";
import { KIND_GROUPS, type KindKey } from "./kinds";
import { usePushDevice, type PushStatus } from "./use-push-device";

export type NotificationSettings = Record<KindKey, boolean> & {
  quiet: boolean;
  quietFrom: string; // HH:MM
  quietTo: string; // HH:MM
};

const HEALTH_KINDS: readonly KindKey[] = ["sport", "week", "records", "bedtime", "meal"];

export function NotificationsTab({
  settings,
  devices,
  devicesLoadError,
  habits,
  timeZone,
  desktop = false,
}: {
  settings: NotificationSettings;
  devices: DeviceItem[];
  devicesLoadError: boolean;
  habits: HabitReminderItem[];
  timeZone: string;
  desktop?: boolean;
}) {
  const push = usePushDevice();
  const { value, set, error } = useAutosave(settings, ({ quiet, quietFrom, quietTo, habits, block, renewals, ...rest }) =>
    saveNotificationSettings({
      ...(quiet !== undefined && { quiet_enabled: quiet }),
      ...(quietFrom !== undefined && { quiet_from: quietFrom }),
      ...(quietTo !== undefined && { quiet_to: quietTo }),
      ...(habits !== undefined && { habits_enabled: habits }),
      ...(block !== undefined && { before_block_min: block ? 5 : null }),
      ...(renewals !== undefined && { renewals_enabled: renewals }),
      ...Object.fromEntries(Object.entries(rest).map(([k, v]) => [`${k}_enabled`, v])),
    }),
  );
  const countEnabled = (keys: readonly KindKey[]) => keys.filter((k) => value[k]).length;
  // Removed modules send no notifications, so their kinds are hidden; the settings come back with the module
  const modules = useAccountModules();
  // The same for health data without the consent
  const health = useHealthConsent();
  const groups = KIND_GROUPS.filter((g) => {
    const accountModule = ACCOUNT_MODULES.find((m) => m.label === g.module);
    return !accountModule || modules.includes(accountModule.key);
  })
    .map((g) => ({ ...g, kinds: g.kinds.filter((k) => health || !HEALTH_KINDS.includes(k.key)) }))
    .filter((g) => g.kinds.length > 0);
  const kinds: KindKey[] = groups.flatMap((g) => g.kinds.map((k) => k.key));

  return (
    <>
      {desktop ? (
        <DesktopChannels>
          <QuietHours value={value} set={set} without="powiadomień" later="" />
        </DesktopChannels>
      ) : (
        <Channels push={push} devices={devices} timeZone={timeZone}>
          <QuietHours value={value} set={set} without="pusha" later=", a reszta rano w jednym powiadomieniu" />
        </Channels>
      )}
      <Section
        testId="notification-kinds-card"
        nr="03"
        title="Rodzaje"
        description={`Wybierz, o czym chcesz wiedzieć. ${desktop ? "Wybrane powiadomienia znajdziesz też pod dzwonkiem." : "Bez pusha wybrane powiadomienia i tak znajdziesz pod dzwonkiem."}`}
        meta={`${countEnabled(kinds)} z ${kinds.length} wł.`}
      >
        <RowError>{error}</RowError>
        {groups.map((g) => (
          <div key={g.module} role="group" aria-label={g.module}>
            <div className="flex h-9 items-center justify-between border-t border-black/[.07] bg-[#fafafa] px-6">
              <span className="kk-12">
                <b>{g.module}</b>
              </span>
              <span className="kk-12">
                {countEnabled(g.kinds.map((k) => k.key))}/{g.kinds.length}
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
      <DevicesCard devices={devices} currentEndpoint={push.endpoint} loadError={devicesLoadError} timeZone={timeZone} desktop={desktop} />
    </>
  );
}

const CAPTIONS: Record<Exclude<PushStatus, "on">, string> = {
  loading: "Sprawdzam to urządzenie…",
  off: "Wyłączone. Przypomnienia zobaczysz tylko pod dzwonkiem",
  unconfigured: "Push nie jest jeszcze skonfigurowany",
  unsupported: "Ta przeglądarka nie obsługuje powiadomień push",
  "ios-install": "Na iPhonie push działa po dodaniu rhytm do ekranu głównego",
  blocked: "Zablokowane w przeglądarce. Kliknij kłódkę obok adresu i zezwól na powiadomienia",
};

function Channels({
  push,
  devices,
  timeZone,
  children,
}: {
  push: ReturnType<typeof usePushDevice>;
  devices: DeviceItem[];
  timeZone: string;
  children: React.ReactNode;
}) {
  const [test, setTest] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [sending, setSending] = React.useState(false);
  const isOn = push.status === "on";
  const canTest = isOn && devices.some((d) => d.enabled);

  // A device enabled a moment ago may not be in the server list yet
  let caption = push.status === "on" ? "" : CAPTIONS[push.status];
  if (isOn) {
    const current = devices.find((d) => d.endpoint === push.endpoint);
    const enabledOn = new Intl.DateTimeFormat("pl-PL", { timeZone, day: "2-digit", month: "2-digit", year: "numeric" }).format(current ? new Date(current.createdAt) : new Date());
    caption = `${current?.label ?? describeUserAgent(typeof navigator === "undefined" ? null : navigator.userAgent).label} · włączone ${enabledOn}`;
  }

  async function sendTest() {
    setSending(true);
    setTest(null);
    const result = await sendTestPush().catch(() => ({ ok: false as const, message: "Nie udało się wysłać testowego powiadomienia. Spróbuj ponownie." }));
    setTest(result.ok ? { ok: true, text: `wysłano na ${plPlural(result.sent, "urządzenie", "urządzenia", "urządzeń")}` } : { ok: false, text: result.message });
    setSending(false);
  }

  return (
    <Section testId="notification-channels-card" nr="02" title="Kanały" description="Gdzie i kiedy mają do Ciebie docierać powiadomienia.">
      <Row title="Push na tym urządzeniu" description={caption}>
        <Toggle
          label="Push na tym urządzeniu"
          checked={isOn}
          disabled={push.busy || (push.status !== "on" && push.status !== "off")}
          onChange={(v) => {
            setTest(null);
            void (v ? push.enable() : push.disable());
          }}
        />
      </Row>
      <RowError>{push.error}</RowError>
      {children}
      <Foot
        text={test?.text ?? (canTest ? "sprawdź, czy powiadomienia docierają" : "włącz push, żeby wysłać test")}
        tone={test ? (test.ok ? "ok" : "bad") : undefined}
      >
        <Button variant="outline" className={BTN_S} disabled={!canTest || sending} onClick={() => void sendTest()}>
          Wyślij testowe
        </Button>
      </Foot>
    </Section>
  );
}

function QuietHours({
  value,
  set,
  without,
  later,
}: {
  value: NotificationSettings;
  set: (patch: Partial<NotificationSettings>) => void;
  without: string;
  later: string;
}) {
  const equalHours = value.quietFrom === value.quietTo;
  // The database rejects equal hours, so the other one moves by an hour
  const change = (field: "quietFrom" | "quietTo", v: string) => {
    const other = field === "quietFrom" ? "quietTo" : "quietFrom";
    const shifted = `${String((Number(v.slice(0, 2)) + (field === "quietFrom" ? 1 : 23)) % 24).padStart(2, "0")}:${v.slice(3)}`;
    set(v === value[other] ? { [field]: v, [other]: shifted } : { quietFrom: value.quietFrom, quietTo: value.quietTo, [field]: v });
  };

  return (
    <Row
      label="Cicha noc"
      title="Cicha noc"
      description={
        value.quiet && !equalHours
          ? `Od ${value.quietFrom} do ${value.quietTo} bez ${without}. Nawyki z godziną, wylot i pora snu przychodzą zawsze${later}`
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
        onChange={(v) => change("quietFrom", v)}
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
        onChange={(v) => change("quietTo", v)}
        options={hourOptions(5 * 60, 10 * 60, 30, value.quietTo)}
      />
    </Row>
  );
}
