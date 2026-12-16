"use client";

// Karta „Sesje” (Ustawienia → Konto i bezpieczeństwo): bieżąca sesja z plakietką, inne z „Wyloguj”,
// w stopce „Wyloguj wszystkie inne”.
import * as React from "react";
import { Monitor, Smartphone } from "lucide-react";

import { Button } from "@/components/ui/button";
import { plPlural } from "@/features/sport/model";
import { revokeSession, signOutOtherSessions } from "./account-actions";
import { BTN_S, Foot, Pill, Row, RowIcon, Section } from "./section";

export type SessionItem = {
  id: string;
  label: string;
  mobile: boolean;
  lastActiveAt: string;
  current: boolean;
};

export function SessionsCard({
  sessions,
  loadError,
  currentLabel,
  currentMobile,
  timeZone,
}: {
  sessions: SessionItem[];
  loadError: boolean;
  currentLabel: string;
  currentMobile: boolean;
  timeZone: string;
}) {
  // Sesje wylogowane w tej wizycie (zanim serwer odświeży listę)
  const [usuniete, setUsuniete] = React.useState<string[]>([]);
  const [wszystkieInne, setWszystkieInne] = React.useState(false);
  const [komunikat, setKomunikat] = React.useState<{
    ok: boolean;
    tekst: string;
  } | null>(null);
  const [pracuje, setPracuje] = React.useState(false);

  // Bieżąca: z listy z bazy, a gdy jej tam nie ma (błąd odczytu) — z nagłówka user-agent
  const biezaca = sessions.find((s) => s.current) ?? {
    id: "biezaca",
    label: currentLabel,
    mobile: currentMobile,
    lastActiveAt: "",
    current: true,
  };
  const inne = wszystkieInne
    ? []
    : sessions.filter((s) => !s.current && !usuniete.includes(s.id));
  // Lista bez bieżącej (JWT bez session_id): nie wiadomo, który wiersz to ta przeglądarka,
  // więc żaden wiersz nie dostaje „Wyloguj” (baza i tak odmówi: brak_sesji)
  const bezRozpoznania =
    sessions.length > 0 && !sessions.some((s) => s.current);
  // Przy błędzie odczytu nie wiemy, czy są inne sesje — przycisk zostaje aktywny
  const brakInnych = inne.length === 0 && (!loadError || wszystkieInne);

  // Odmiana: 1 aktywna sesja, 2–4 aktywne sesje (bez 12–14), reszta aktywnych sesji.
  // Bez rozpoznania bieżąca jest jednym z wierszy listy — nie liczymy jej drugi raz
  const n = bezRozpoznania ? Math.max(1, inne.length) : inne.length + 1;
  const liczba =
    n === 1
      ? "1 aktywna sesja"
      : `${n}${
          n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)
            ? " aktywne sesje"
            : " aktywnych sesji"
        }`;

  // Ostatnia aktywność w strefie z profilu: „dziś 08:02”, „wczoraj 21:14”, „12.11 08:02”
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
  const dzis = dzien.format(new Date());
  const [r, m, d] = dzis.split("-").map(Number);
  const wczoraj = new Date(Date.UTC(r, m - 1, d - 1))
    .toISOString()
    .slice(0, 10);

  async function wylogujWszystkie() {
    if (brakInnych || pracuje) return;
    setPracuje(true);
    try {
      const wynik = await signOutOtherSessions();
      if (wynik.ok) {
        setWszystkieInne(true);
        setKomunikat({
          ok: true,
          tekst: "Wylogowano wszystkie inne urządzenia",
        });
      } else {
        setKomunikat({
          ok: false,
          tekst: "Nie udało się wylogować innych sesji. Spróbuj ponownie.",
        });
      }
    } catch {
      setKomunikat({
        ok: false,
        tekst: "Nie udało się wylogować innych sesji. Spróbuj ponownie.",
      });
    } finally {
      setPracuje(false);
    }
  }

  async function wyloguj(sesja: SessionItem) {
    if (pracuje) return;
    setPracuje(true);
    try {
      const wynik = await revokeSession(sesja.id);
      if (wynik.ok) {
        setUsuniete((u) => [...u, sesja.id]);
        setKomunikat({ ok: true, tekst: `Wylogowano: ${sesja.label}` });
      } else {
        // Wygasła sesja i tak znika z listy
        if (wynik.message === "Ta sesja już wygasła.")
          setUsuniete((u) => [...u, sesja.id]);
        setKomunikat({ ok: false, tekst: wynik.message });
      }
    } catch {
      setKomunikat({
        ok: false,
        tekst: "Nie udało się wylogować sesji. Spróbuj ponownie.",
      });
    } finally {
      setPracuje(false);
    }
  }

  const ikona = (mobile: boolean) => <RowIcon>{mobile ? <Smartphone /> : <Monitor />}</RowIcon>;
  const ile = inne.length;
  return (
    <Section testId="karta-sesje" nr="04" title="Sesje" description="Urządzenia i przeglądarki, na których jesteś zalogowany." meta={liczba}>
      <Row title={biezaca.label} description="teraz" icon={ikona(biezaca.mobile)}>
        <Pill tone="ok" dot>
          Ta sesja
        </Pill>
      </Row>
      {inne.map((s) => {
        const kiedy = new Date(s.lastActiveAt);
        let podpis = "";
        if (!Number.isNaN(kiedy.getTime())) {
          const dzienSesji = dzien.format(kiedy);
          const hh = godzina.format(kiedy);
          if (dzienSesji === dzis) podpis = `dziś ${hh}`;
          else if (dzienSesji === wczoraj) podpis = `wczoraj ${hh}`;
          else podpis = `${dzienSesji.slice(8, 10)}.${dzienSesji.slice(5, 7)} ${hh}`;
        }
        return (
          <Row key={s.id} title={s.label} description={podpis} icon={ikona(s.mobile)}>
            {!bezRozpoznania && (
              <Button variant="outline" className={BTN_S} aria-label={`Wyloguj: ${s.label}`} disabled={pracuje} onClick={() => void wyloguj(s)}>
                Wyloguj
              </Button>
            )}
          </Row>
        );
      })}
      <Foot
        text={
          komunikat?.tekst ??
          (loadError ? "Nie udało się wczytać listy sesji." : ile === 0 ? "brak innych sesji" : plPlural(ile, "inna sesja", "inne sesje", "innych sesji"))
        }
        tone={komunikat ? (komunikat.ok ? "ok" : "bad") : loadError ? "bad" : undefined}
      >
        <Button variant="outline" className={BTN_S} disabled={brakInnych || pracuje} onClick={() => void wylogujWszystkie()}>
          Wyloguj wszystkie inne
        </Button>
      </Foot>
    </Section>
  );
}
