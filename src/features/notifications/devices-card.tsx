"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import { BTN_S, Pill, Row, RowError, RowIcon, Section } from "@/features/settings/section";
import { useTrackSave } from "@/features/settings/autosave";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";
import { setDeviceEnabled } from "./push-actions";

export type DeviceItem = {
  id: string;
  endpoint: string;
  label: string;
  mobile: boolean;
  enabled: boolean;
  lastSeenAt: string;
  createdAt: string;
};

export function DevicesCard({
  devices,
  currentEndpoint,
  loadError,
  timeZone,
  desktop = false,
}: {
  devices: Omit<DeviceItem, "createdAt">[];
  currentEndpoint: string | null;
  loadError: boolean;
  timeZone: string;
  desktop?: boolean;
}) {
  // Toggles from this visit, until the server refreshes the list
  const [changes, setChanges] = React.useState<Record<string, boolean>>({});
  const [error, setError] = React.useState<string | null>(null);
  const track = useTrackSave();

  const dayFormat = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const timeFormat = new Intl.DateTimeFormat("pl-PL", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const now = new Date();
  const today = dayFormat.format(now);
  const [year, month, dayOfMonth] = today.split("-").map(Number);
  const yesterday = new Date(Date.UTC(year, month - 1, dayOfMonth - 1))
    .toISOString()
    .slice(0, 10);

  async function toggle(id: string, enabled: boolean) {
    setError(null);
    setChanges((previous) => ({ ...previous, [id]: enabled }));
    let result: Awaited<ReturnType<typeof setDeviceEnabled>>;
    try {
      result = await track(setDeviceEnabled(id, enabled));
    } catch {
      result = { ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." };
    }
    if (!result.ok) {
      setChanges((previous) => {
        const rest = { ...previous };
        delete rest[id];
        return rest;
      });
      setError(result.message);
    }
  }

  const emptyState = (text: string, isError = false) => (
    <p className={cn("m-0 border-t border-black/[.07] px-6 py-4 text-[13px] text-muted-foreground", isError && "text-[#b42318]")}>{text}</p>
  );
  return (
    <Section testId="devices-card" nr="05" title="Urządzenia" description={
        desktop
          ? "Push w przeglądarkach. Wyłącz go w przeglądarce na tym komputerze, żeby nie dostawać powiadomień podwójnie."
          : "Push trafia na urządzenia, na których zezwolisz w przeglądarce albo aplikacji."
      }>
      {loadError
        ? emptyState("Nie udało się wczytać urządzeń.", true)
        : devices.length === 0
          ? emptyState(desktop ? `Brak urządzeń. Push włączysz w ${APP_NAME} otwartym w przeglądarce.` : "Brak urządzeń. Włącz push na tym urządzeniu w sekcji Kanały.")
          : devices.map((device) => {
              const enabled = changes[device.id] ?? device.enabled;
              const isCurrent = currentEndpoint !== null && device.endpoint === currentEndpoint;
              let caption = "powiadomienia wyłączone";
              if (enabled) {
                const lastSeen = new Date(device.lastSeenAt);
                // This browser refreshes its own entry on every visit; others count as "now" for 5 minutes
                if (isCurrent || now.getTime() - lastSeen.getTime() < 5 * 60_000) caption = "Push włączony · ostatnio teraz";
                else if (!Number.isNaN(lastSeen.getTime())) {
                  const lastSeenDay = dayFormat.format(lastSeen);
                  const time = timeFormat.format(lastSeen);
                  caption = `Push włączony · ostatnio ${lastSeenDay === today ? "dziś" : lastSeenDay === yesterday ? "wczoraj" : `${lastSeenDay.slice(8, 10)}.${lastSeenDay.slice(5, 7)}`} ${time}`;
                }
              }
              return (
                <Row key={device.id} title={device.label} description={caption} icon={<RowIcon>{device.mobile ? "TEL" : "PC"}</RowIcon>}>
                  {isCurrent && <Pill tone="ok">To urządzenie</Pill>}
                  <Button variant="outline" className={BTN_S} aria-label={`${enabled ? "Wyłącz" : "Włącz"}: ${device.label}`} onClick={() => void toggle(device.id, !enabled)}>
                    {enabled ? "Wyłącz" : "Włącz"}
                  </Button>
                </Row>
              );
            })}
      <RowError>{error}</RowError>
    </Section>
  );
}
