"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import { BTN_S, Foot, Row, RowError, Section, Toggle } from "@/features/settings/section";
import { APP_NAME } from "@/lib/brand";
import { desktopBridge } from "@/lib/desktop";
import { forgetShownNotifications } from "./desktop-notifications";

const CAPTIONS = {
  loading: "Sprawdzam ten komputer…",
  outdated: `Zainstaluj nowszą wersję ${APP_NAME}, żeby je dostawać`,
  on: `Przychodzą także przy schowanym oknie, dopóki ${APP_NAME} działa przy zegarze`,
  off: "Wyłączone. Przypomnienia zobaczysz tylko pod dzwonkiem",
};

// "Kanały" in the desktop app, which has no push. The setting belongs to this computer, not to the account
export function DesktopChannels({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<keyof typeof CAPTIONS>("loading");
  const [error, setError] = React.useState(false);
  const [test, setTest] = React.useState<{ ok: boolean; text: string } | null>(null);

  React.useEffect(() => {
    void Promise.resolve(desktopBridge()?.getInfo())
      .catch(() => undefined)
      .then((info) => setState(info?.notifications === undefined ? "outdated" : info.notifications ? "on" : "off"));
  }, []);

  async function change(on: boolean) {
    setTest(null);
    setError(false);
    setState(on ? "on" : "off");
    if (on) forgetShownNotifications();
    try {
      await desktopBridge()!.setNotifications!(on);
    } catch {
      setState(on ? "off" : "on");
      setError(true);
    }
  }

  async function sendTest() {
    try {
      await desktopBridge()!.notify!({ title: "Testowe powiadomienie", body: `Tak będą wyglądać powiadomienia z ${APP_NAME}.`, url: "/ustawienia/powiadomienia" });
      setTest({ ok: true, text: `wysłano. Nie widać go? Zezwól na powiadomienia ${APP_NAME} w ustawieniach systemu` });
    } catch {
      setTest({ ok: false, text: "Nie udało się wysłać. Spróbuj ponownie." });
    }
  }

  return (
    <Section testId="notification-channels-card" nr="02" title="Kanały" description="Gdzie i kiedy mają do Ciebie docierać powiadomienia.">
      <Row title="Powiadomienia na tym komputerze" description={CAPTIONS[state]}>
        <Toggle label="Powiadomienia na tym komputerze" checked={state === "on"} disabled={state === "loading" || state === "outdated"} onChange={(on) => void change(on)} />
      </Row>
      <RowError>{error && "Nie udało się zapisać. Spróbuj ponownie."}</RowError>
      {children}
      <Foot
        text={test?.text ?? (state === "on" ? "sprawdź, czy powiadomienia docierają" : "włącz powiadomienia, żeby wysłać test")}
        tone={test ? (test.ok ? "ok" : "bad") : undefined}
      >
        <Button variant="outline" className={BTN_S} disabled={state !== "on"} onClick={() => void sendTest()}>
          Wyślij testowe
        </Button>
      </Foot>
    </Section>
  );
}
