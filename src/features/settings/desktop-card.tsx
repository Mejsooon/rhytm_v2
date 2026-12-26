"use client";

import * as React from "react";

import { APP_NAME } from "@/lib/brand";
import { desktopBridge } from "@/lib/desktop";
import { Row, RowError, Section, Toggle } from "./section";

const SYSTEMS: Record<string, string> = { win32: "Windows", darwin: "macOS" };

// Only in the desktop app. The setting belongs to this computer, not to the account
export function DesktopCard({ nr }: { nr: string }) {
  const [info, setInfo] = React.useState<{ version: string; startWithSystem: boolean; system: string } | null>(null);
  const [error, setError] = React.useState(false);

  React.useEffect(() => {
    const bridge = desktopBridge();
    // The first versions had no bridge
    void bridge?.getInfo().then((loaded) => setInfo({ ...loaded, system: SYSTEMS[bridge.platform] ?? "komputer" }));
  }, []);

  async function change(on: boolean) {
    setInfo((current) => current && { ...current, startWithSystem: on });
    const result = await desktopBridge()!.setStartWithSystem(on).catch(() => !on);
    setInfo((current) => current && { ...current, startWithSystem: result });
    setError(result !== on);
  }

  return (
    <Section testId="desktop-card" nr={nr} title="Aplikacja" description="Ustawienia programu na tym komputerze." meta={info ? `${info.version} · ${info.system}` : undefined}>
      <Row title="Start z systemem" description={`Po włączeniu komputera ${APP_NAME} czeka przy zegarze, bez otwierania okna`}>
        <Toggle label="Start z systemem" checked={info?.startWithSystem ?? false} disabled={!info} onChange={(on) => void change(on)} />
      </Row>
      <RowError>{error && "System nie pozwolił na tę zmianę. Sprawdź ustawienia autostartu."}</RowError>
    </Section>
  );
}
