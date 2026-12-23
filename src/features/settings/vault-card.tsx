"use client";

// The vault settings tab: status bar, lock and clipboard, master password and reset.
import * as React from "react";
import Link from "next/link";
import { KeyRound, Lock, LockOpen } from "lucide-react";

import { Button } from "@/components/ui/button";
import { plPlural } from "@/features/sport/model";
import { lockTimeLabel, DEFAULT_VAULT_SETTINGS, type VaultSettings } from "@/features/vault/settings";
import { masterPasswordStrength, MASTER_MIN_STRENGTH } from "@/features/vault/strength";
import { useVault } from "@/features/vault/vault-provider";
import { VaultResetDialog } from "@/features/vault/vault-reset-dialog";
import { VaultSetup } from "@/features/vault/vault-setup";
import { cn } from "@/lib/utils";
import { useTrackSave } from "./autosave";
import { PasswordDialog } from "./password-dialog";
import { BTN_DNG, BTN_S, Foot, Pick, Pill, Row, RowError, Section, Toggle } from "./section";

const STRENGTH_LABELS = ["Za krótkie", "Słabe", "Średnie", "Mocne", "Bardzo mocne"];
const LOCK_TIMES = [1, 5, 15, 30] as const;

export function VaultCard({ passwordCount }: { passwordCount?: number }) {
  const { status, lock } = useVault();
  const [settingUp, setSettingUp] = React.useState(false);
  const [reset, setReset] = React.useState(false);
  // The dialog lies above the route, and Next hides the route with its state, so it is closed here when the screen is
  // left
  React.useLayoutEffect(() => () => setReset(false), []);

  // The setup form flag goes off when the vault is no longer "none" (after creation), so that the form does not return
  // after a reset
  if (status !== "none" && settingUp) setSettingUp(false);
  if (status === "none" && settingUp) return <VaultSetup onCancel={() => setSettingUp(false)} />;

  const exists = status === "locked" || status === "unlocked";
  const unlocked = status === "unlocked";

  return (
    <>
      <section aria-label="Stan sejfu" data-testid="vault-card" className="mb-5 flex min-h-16 items-center gap-4 rounded-[12px] border border-black/[.07] bg-white py-2.5 pr-4 pl-3 shadow-xs">
        <span aria-hidden="true" className={cn("grid size-9 flex-none place-items-center rounded-[8px] bg-[#f4f4f5] text-[#52525b]", unlocked && "bg-[#1d3527] text-[#f6e7a6]")}>
          {unlocked ? <LockOpen className="size-4" /> : <Lock className="size-4" />}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <b className="text-sm font-semibold" role={status === "loading" ? "status" : undefined}>
            {status === "loading" ? "Wczytywanie…" : status === "none" ? "Sejf nie jest ustawiony" : unlocked ? "Sejf odblokowany" : exists ? "Sejf zablokowany" : "Sejf niedostępny"}
          </b>
          {status === "unsupported" && (
            <span role="alert" className="text-[12.5px] text-[#b42318]">
              Sejf wymaga nowoczesnej przeglądarki i połączenia HTTPS.
            </span>
          )}
          {status === "none" && <span className="text-[12.5px] text-[#52525b]">Ustaw hasło główne, żeby zapisywać hasła w module Hasła.</span>}
          {exists && (
            <>
              <span className="truncate text-[12.5px] text-[#52525b]">
                {passwordCount !== undefined && `${plPlural(passwordCount, "hasło", "hasła", "haseł")} · `}
                szyfrowanie odporne na komputery kwantowe · tylko Ty znasz klucz
              </span>
              <span className="kk-12 tracking-[.05em]">AES-256-GCM · PBKDF2</span>
            </>
          )}
        </div>
        {status === "none" && (
          <Button size="sm" onClick={() => setSettingUp(true)}>
            Ustaw sejf
          </Button>
        )}
        {exists && (
          <>
            <Button asChild variant="outline" className={BTN_S}>
              <Link href="/hasla">{unlocked ? "Otwórz Hasła" : "Odblokuj"}</Link>
            </Button>
            {unlocked && (
              <Button variant="outline" className={BTN_S} onClick={lock}>
                Zablokuj teraz
              </Button>
            )}
          </>
        )}
      </section>

      {exists && (
        <div>
          <LockSettings />
          <MasterPassword />
          <Section testId="vault-reset-card" nr="04" title="Zresetuj sejf" description="Usuwa wszystkie hasła i notatki; serwisy, loginy i adresy zostają.">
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

// Lock and clipboard: every change is saved on the account at once
function LockSettings() {
  const { settings = DEFAULT_VAULT_SETTINGS, saveSettings, status, confirmReveal, cancelReveal } = useVault();
  const track = useTrackSave();
  const [error, setError] = React.useState("");

  // The question dialog lies above the route, so it is closed here when the screen is left
  React.useLayoutEffect(() => cancelReveal, [cancelReveal]);

  async function save(patch: Partial<VaultSettings>) {
    const result = await track(saveSettings(patch));
    setError(result.ok ? "" : result.message);
  }

  // The old "1 h" choice stays on the list while someone uses it
  const lockTimes = settings.lockMin === 60 ? [...LOCK_TIMES, 60 as const] : LOCK_TIMES;

  return (
    <Section testId="vault-lock-card" nr="02" title="Blokada i schowek" description="Sejf blokuje się sam. Hasło główne nigdy nie opuszcza urządzenia.">
      <Row title="Automatyczna blokada" description={`Po ${lockTimeLabel(settings.lockMin)} bez aktywności`}>
        <Pick
          label="Automatyczna blokada"
          width={150}
          value={String(settings.lockMin)}
          // A longer time needs an unlocked vault, and the password when "Pytaj o hasło przy podglądzie" is on
          onChange={async (v) => {
            const lockMin = Number(v) as VaultSettings["lockMin"];
            if (lockMin > settings.lockMin && status !== "unlocked") setError("Odblokuj sejf, żeby wydłużyć czas.");
            else if (lockMin <= settings.lockMin || (await confirmReveal())) void save({ lockMin });
          }}
          options={lockTimes.map((m) => ({ value: String(m), label: `Po ${lockTimeLabel(m)}` }))}
        />
      </Row>
      <Row title="Blokada po zamknięciu karty" description="Po powrocie trzeba wpisać hasło główne">
        <Pill tone="gray">zawsze włączona</Pill>
      </Row>
      <Row title="Czyść schowek" description="Skopiowane hasło znika ze schowka po 30 s">
        <Toggle label="Czyść schowek" checked={settings.clearClipboard} onChange={(clearClipboard) => void save({ clearClipboard })} />
      </Row>
      <Row title="Pytaj o hasło przy podglądzie" description="Także gdy sejf jest odblokowany; dotyczy też kopiowania">
        <Toggle
          label="Pytaj o hasło przy podglądzie"
          checked={settings.askOnReveal}
          // Turning it off also requires the password, otherwise anyone at an unlocked computer could remove the gate
          onChange={async (askOnReveal) => {
            if (!askOnReveal && status !== "unlocked") setError("Odblokuj sejf, żeby to wyłączyć.");
            else if (askOnReveal || (await confirmReveal())) void save({ askOnReveal });
          }}
        />
      </Row>
      <RowError>{error}</RowError>
    </Section>
  );
}

function MasterPassword() {
  const { status, changePassword } = useVault();
  const [dialogOpen, setDialogOpen] = React.useState(false);
  // Next hides a left route with its state, and the dialog lies above the route, so it is closed here when the screen
  // is left
  React.useLayoutEffect(() => () => setDialogOpen(false), []);
  const [changed, setChanged] = React.useState(false);

  return (
    <Section testId="vault-password-card" nr="03" title="Hasło główne" description="Inne niż hasło do konta. Zapisane sekrety zostają bez zmian.">
      <Row title="Hasło główne" description={changed ? "Ostatnia zmiana: przed chwilą" : "Stare kopie zapasowe nadal otwiera stare hasło"}>
        <Button
          variant="outline"
          className={BTN_S}
          onClick={() => {
            setChanged(false);
            setDialogOpen(true);
          }}
        >
          <KeyRound aria-hidden="true" className="size-3.5" />
          Zmień hasło główne…
        </Button>
      </Row>
      <Foot
        text={
          !changed
            ? "min. 12 znaków · zapomnianego hasła głównego nie da się odzyskać"
            : status === "locked"
              ? "Hasło główne zmienione. Odblokuj sejf nowym hasłem."
              : "Hasło główne zmienione."
        }
        tone={changed ? "ok" : undefined}
      />
      {dialogOpen && (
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
          strengthLabels={STRENGTH_LABELS}
          onSubmit={async (current, next) => {
            const result = await changePassword(current, next);
            return result.ok ? { ok: true } : { ok: false, message: result.message, current: result.reason === "wrong" };
          }}
          onDone={() => {
            setDialogOpen(false);
            setChanged(true);
          }}
          onClose={() => setDialogOpen(false)}
        />
      )}
    </Section>
  );
}
