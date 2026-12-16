"use client";

// Karta „Urządzenia” (Ustawienia → Powiadomienia, CMSettingsNotifications): urządzenia z push,
// plakietka „TO” przy tej przeglądarce, „Wyłącz” / „Włącz” per urządzenie.
import * as React from "react";
import { Monitor, Smartphone } from "lucide-react";

import { Button } from "@/components/ui/button";
import { BTN_S, Pill, Row, RowError, RowIcon, Section } from "@/features/settings/section";
import { useTrackSave } from "@/features/settings/autosave";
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
}: {
  devices: Omit<DeviceItem, "createdAt">[];
  currentEndpoint: string | null;
  loadError: boolean;
  timeZone: string;
}) {
  // Przełączenia z tej wizyty (zanim serwer odświeży listę); błąd zapisu cofa wpis
  const [zmiany, setZmiany] = React.useState<Record<string, boolean>>({});
  const [blad, setBlad] = React.useState<string | null>(null);
  const track = useTrackSave();

  // „ostatnio: teraz | dziś 08:02 | wczoraj 21:14 | 12.11 08:02” w strefie z profilu
  const dzien = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const godzina = new Intl.DateTimeFormat("pl-PL", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const teraz = new Date();
  const dzis = dzien.format(teraz);
  const [r, m, d] = dzis.split("-").map(Number);
  const wczoraj = new Date(Date.UTC(r, m - 1, d - 1))
    .toISOString()
    .slice(0, 10);

  async function przelacz(id: string, enabled: boolean) {
    setBlad(null);
    setZmiany((z) => ({ ...z, [id]: enabled }));
    let wynik: Awaited<ReturnType<typeof setDeviceEnabled>>;
    try {
      wynik = await track(setDeviceEnabled(id, enabled));
    } catch {
      wynik = { ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." };
    }
    if (!wynik.ok) {
      setZmiany((z) => {
        const reszta = { ...z };
        delete reszta[id];
        return reszta;
      });
      setBlad(wynik.message);
    }
  }

  const pusto = (tekst: string, zle = false) => (
    <p className={cn("m-0 border-t border-black/[.07] px-6 py-4 text-[13px] text-muted-foreground", zle && "text-[#b42318]")}>{tekst}</p>
  );
  return (
    <Section testId="karta-urzadzenia" nr="05" title="Urządzenia" description="Push trafia na urządzenia, na których zezwolisz w przeglądarce albo aplikacji.">
      {loadError
        ? pusto("Nie udało się wczytać urządzeń.", true)
        : devices.length === 0
          ? pusto("Brak urządzeń. Włącz push na tym urządzeniu w sekcji Kanały.")
          : devices.map((u) => {
              const wlaczone = zmiany[u.id] ?? u.enabled;
              const to = currentEndpoint !== null && u.endpoint === currentEndpoint;
              let podpis = "powiadomienia wyłączone";
              if (wlaczone) {
                const kiedy = new Date(u.lastSeenAt);
                // Ta przeglądarka odświeża wpis przy każdym wejściu; inne: „teraz” do 5 min
                if (to || teraz.getTime() - kiedy.getTime() < 5 * 60_000) podpis = "Push włączony · ostatnio teraz";
                else if (!Number.isNaN(kiedy.getTime())) {
                  const dzienU = dzien.format(kiedy);
                  const hh = godzina.format(kiedy);
                  podpis = `Push włączony · ostatnio ${dzienU === dzis ? "dziś" : dzienU === wczoraj ? "wczoraj" : `${dzienU.slice(8, 10)}.${dzienU.slice(5, 7)}`} ${hh}`;
                }
              }
              return (
                <Row key={u.id} title={u.label} description={podpis} icon={<RowIcon>{u.mobile ? <Smartphone /> : <Monitor />}</RowIcon>}>
                  {to && <Pill tone="ok">To urządzenie</Pill>}
                  <Button variant="outline" className={BTN_S} aria-label={`${wlaczone ? "Wyłącz" : "Włącz"}: ${u.label}`} onClick={() => void przelacz(u.id, !wlaczone)}>
                    {wlaczone ? "Wyłącz" : "Włącz"}
                  </Button>
                </Row>
              );
            })}
      <RowError>{blad}</RowError>
    </Section>
  );
}
