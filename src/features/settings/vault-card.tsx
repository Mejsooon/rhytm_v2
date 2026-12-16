"use client";

// Zakładka Ustawienia → Sejf (CMSettingsVault): pasek stanu, blokada i schowek, hasło główne i reset.
import * as React from "react";
import Link from "next/link";
import { KeyRound, Lock, LockOpen } from "lucide-react";

import { Button } from "@/components/ui/button";
import { plPlural } from "@/features/sport/model";
import { czasBlokady, DOMYSLNE_USTAWIENIA, type VaultSettings } from "@/features/vault/settings";
import { masterPasswordStrength, MASTER_MIN_STRENGTH } from "@/features/vault/strength";
import { useVault } from "@/features/vault/vault-provider";
import { VaultResetDialog } from "@/features/vault/vault-reset-dialog";
import { VaultSetup } from "@/features/vault/vault-setup";
import { cn } from "@/lib/utils";
import { useTrackSave } from "./autosave";
import { PasswordDialog } from "./password-dialog";
import { BTN_DNG, BTN_S, Foot, Pick, Pill, Row, RowError, Section, Toggle } from "./section";

const SILA = ["Za krótkie", "Słabe", "Średnie", "Mocne", "Bardzo mocne"];
const CZASY = [1, 5, 15, 30] as const;

export function VaultCard({ liczbaHasel }: { liczbaHasel?: number }) {
  const { status, lock } = useVault();
  const [ustawianie, setUstawianie] = React.useState(false);
  const [reset, setReset] = React.useState(false);
  // Okno leży nad trasą, a Next chowa trasę razem ze stanem, więc przy wyjściu zamykamy je sami
  React.useLayoutEffect(() => () => setReset(false), []);

  // Flaga formularza ustawiania gaśnie, gdy sejf przestaje być „brak” (po utworzeniu), żeby po resecie nie wracał formularz
  if (status !== "brak" && ustawianie) setUstawianie(false);
  if (status === "brak" && ustawianie) return <VaultSetup onCancel={() => setUstawianie(false)} />;

  const istnieje = status === "zablokowany" || status === "odblokowany";
  const otwarty = status === "odblokowany";

  return (
    <>
      <section aria-label="Stan sejfu" data-testid="karta-sejf" className="mb-5 flex min-h-16 items-center gap-4 rounded-[12px] border border-black/[.07] bg-white py-2.5 pr-4 pl-3 shadow-xs">
        <span aria-hidden="true" className={cn("grid size-9 flex-none place-items-center rounded-[8px] bg-[#f4f4f5] text-[#52525b]", otwarty && "bg-[#1d3527] text-[#f6e7a6]")}>
          {otwarty ? <LockOpen className="size-4" /> : <Lock className="size-4" />}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <b className="text-sm font-semibold" role={status === "ladowanie" ? "status" : undefined}>
            {status === "ladowanie" ? "Wczytywanie…" : status === "brak" ? "Sejf nie jest ustawiony" : otwarty ? "Sejf odblokowany" : istnieje ? "Sejf zablokowany" : "Sejf niedostępny"}
          </b>
          {status === "nieobslugiwany" && (
            <span role="alert" className="text-[12.5px] text-[#b42318]">
              Sejf wymaga nowoczesnej przeglądarki i połączenia HTTPS.
            </span>
          )}
          {status === "brak" && <span className="text-[12.5px] text-[#52525b]">Ustaw hasło główne, żeby zapisywać hasła w module Hasła.</span>}
          {istnieje && (
            <>
              <span className="truncate text-[12.5px] text-[#52525b]">
                {liczbaHasel !== undefined && `${plPlural(liczbaHasel, "hasło", "hasła", "haseł")} · `}
                szyfrowanie odporne na komputery kwantowe · tylko Ty znasz klucz
              </span>
              <span className="kk tracking-[.05em]">AES-256-GCM · PBKDF2</span>
            </>
          )}
        </div>
        {status === "brak" && (
          <Button size="sm" onClick={() => setUstawianie(true)}>
            Ustaw sejf
          </Button>
        )}
        {istnieje && (
          <>
            <Button asChild variant="outline" className={BTN_S}>
              <Link href="/hasla">{otwarty ? "Otwórz Hasła" : "Odblokuj"}</Link>
            </Button>
            {otwarty && (
              <Button variant="outline" className={BTN_S} onClick={lock}>
                Zablokuj teraz
              </Button>
            )}
          </>
        )}
      </section>

      {istnieje && (
        <div>
          <Blokada />
          <HasloGlowne />
          <Section testId="karta-sejf-strefa" nr="04" title="Zresetuj sejf" description="Usuwa wszystkie hasła i notatki; serwisy, loginy i adresy zostają.">
            <Row title="Reset sejfu" description="Potrzebny, gdy nie pamiętasz hasła głównego">
              <Button variant="outline" className={BTN_DNG} onClick={() => setReset(true)}>
                Zresetuj sejf…
              </Button>
            </Row>
          </Section>
        </div>
      )}
      <VaultResetDialog open={reset} onOpenChange={setReset} />
    </>
  );
}

// „Blokada i schowek”: każda zmiana zapisuje się od razu na koncie
function Blokada() {
  const { settings = DOMYSLNE_USTAWIENIA, saveSettings, status, confirmReveal, cancelReveal } = useVault();
  const track = useTrackSave();
  const [blad, setBlad] = React.useState("");

  // Okno z pytaniem leży nad trasą, więc przy wyjściu z ekranu zamykamy je sami
  React.useLayoutEffect(() => cancelReveal, [cancelReveal]);

  async function zapisz(patch: Partial<VaultSettings>) {
    const wynik = await track(saveSettings(patch));
    setBlad(wynik.ok ? "" : wynik.message);
  }

  // Dawny wybór „1 h” zostaje na liście, dopóki ktoś go używa
  const czasy = settings.lockMin === 60 ? [...CZASY, 60 as const] : CZASY;

  return (
    <Section testId="karta-sejf-blokada" nr="02" title="Blokada i schowek" description="Sejf blokuje się sam. Hasło główne nigdy nie opuszcza urządzenia.">
      <Row title="Automatyczna blokada" description={`Po ${czasBlokady(settings.lockMin)} bez aktywności`}>
        <Pick
          label="Automatyczna blokada"
          width={150}
          value={String(settings.lockMin)}
          onChange={(v) => void zapisz({ lockMin: Number(v) as VaultSettings["lockMin"] })}
          options={czasy.map((m) => ({ value: String(m), label: `Po ${czasBlokady(m)}` }))}
        />
      </Row>
      <Row title="Blokada po zamknięciu karty" description="Po powrocie trzeba wpisać hasło główne">
        <Pill tone="gray">zawsze włączona</Pill>
      </Row>
      <Row title="Czyść schowek" description="Skopiowane hasło znika ze schowka po 30 s">
        <Toggle label="Czyść schowek" checked={settings.clearClipboard} onChange={(clearClipboard) => void zapisz({ clearClipboard })} />
      </Row>
      <Row title="Pytaj o hasło przy podglądzie" description="Także gdy sejf jest odblokowany; dotyczy też kopiowania">
        <Toggle
          label="Pytaj o hasło przy podglądzie"
          checked={settings.askOnReveal}
          // Wyłączenie też wymaga hasła, inaczej bramkę zdejmie każdy przy odblokowanym komputerze
          onChange={async (askOnReveal) => {
            if (!askOnReveal && status !== "odblokowany") setBlad("Odblokuj sejf, żeby to wyłączyć.");
            else if (askOnReveal || (await confirmReveal())) void zapisz({ askOnReveal });
          }}
        />
      </Row>
      <RowError>{blad}</RowError>
    </Section>
  );
}

function HasloGlowne() {
  const { status, changePassword } = useVault();
  const [okno, setOkno] = React.useState(false);
  // Next chowa opuszczoną trasę razem ze stanem, a okno leży nad trasą, więc przy wyjściu zamykamy je sami
  React.useLayoutEffect(() => () => setOkno(false), []);
  const [zmieniono, setZmieniono] = React.useState(false);

  return (
    <Section testId="karta-sejf-haslo" nr="03" title="Hasło główne" description="Inne niż hasło do konta. Zapisane sekrety zostają bez zmian.">
      <Row title="Hasło główne" description={zmieniono ? "Ostatnia zmiana: przed chwilą" : "Stare kopie zapasowe nadal otwiera stare hasło"}>
        <Button
          variant="outline"
          className={BTN_S}
          onClick={() => {
            setZmieniono(false);
            setOkno(true);
          }}
        >
          <KeyRound aria-hidden="true" className="size-3.5" />
          Zmień hasło główne…
        </Button>
      </Row>
      <Foot
        text={
          !zmieniono
            ? "min. 12 znaków · zapomnianego hasła głównego nie da się odzyskać"
            : status === "zablokowany"
              ? "Hasło główne zmienione. Odblokuj sejf nowym hasłem."
              : "Hasło główne zmienione."
        }
        tone={zmieniono ? "ok" : undefined}
      />
      {okno && (
        <PasswordDialog
          texts={{
            kk: ":: Sejf · hasło główne",
            title: "Zmień hasło główne",
            description: "Zapomnianego hasła głównego nie da się odzyskać. Zapisz je w bezpiecznym miejscu.",
            current: "Obecne hasło główne",
            next: "Nowe hasło główne",
            repeat: "Powtórz",
            submit: "Zmień hasło główne",
            username: "Sejf rhytm (hasło główne)",
          }}
          min={12}
          minStrength={MASTER_MIN_STRENGTH}
          strength={masterPasswordStrength}
          strengthLabels={SILA}
          onSubmit={async (current, next) => {
            const w = await changePassword(current, next);
            return w.ok ? { ok: true } : { ok: false, message: w.message, current: w.reason === "wrong" };
          }}
          onDone={() => {
            setOkno(false);
            setZmieniono(true);
          }}
          onClose={() => setOkno(false)}
        />
      )}
    </Section>
  );
}
