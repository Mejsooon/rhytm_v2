"use client";

// The passwords live only in the state of the fields: they are gone after sending and after leaving the screen.
import { useId, useLayoutEffect, useState, type CSSProperties, type FormEvent } from "react";
import { ShieldIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { score, SCORE_COLORS, SCORE_LABELS } from "@/features/passwords/model";
import { LABEL, FERR, FLD, INPUT } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { masterPasswordStrength, MASTER_MIN_STRENGTH } from "./strength";
import { useVault } from "./vault-provider";
import { CARD, CARD_ICON, CARD_LINK, CARD_TEXT, CARD_FOOTER, CARD_TITLE, DOT } from "./vault-unlock-card";

const EMPTY = { password: "", repeated: "", consent: false, tried: false };

// Without `onCancel` there is no "Anuluj". `simplified`: the layout of the mockups of 21.12 (passwords screen), without the icon and
// with text of at least 12 px; Settings keeps the old one until its own redesign.
export function VaultSetup({ onCancel, simplified = false }: { onCancel?: () => void; simplified?: boolean }) {
  const { setup } = useVault();
  const [form, setForm] = useState(EMPTY);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const { password, repeated, consent, tried } = form;

  // Next (cacheComponents) hides a left route in <Activity> and keeps its state
  useLayoutEffect(
    () => () => {
      setForm(EMPTY);
      setError(null);
    },
    [],
  );

  // Polish letters are letters, not symbols
  const requirements = [
    { text: "min. 12 znaków", ok: [...password].length >= 12 },
    { text: "małe i wielkie litery", ok: /\p{Ll}/u.test(password) && /\p{Lu}/u.test(password) },
    { text: "cyfra i symbol", ok: /\d/.test(password) && /[^\p{L}\p{N}]/u.test(password) },
  ];
  const strongEnough = requirements.every((r) => r.ok) && masterPasswordStrength(password) >= MASTER_MIN_STRENGTH;
  const repeatError = repeated === "" ? tried && "Powtórz hasło." : repeated !== password && "Hasła się różnią.";
  const canSubmit = strongEnough && password === repeated && consent && !pending;
  const strength = score(password);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    if (!canSubmit) return setForm({ ...form, tried: true });
    setForm({ ...EMPTY, consent });
    setError(null);
    setPending(true);
    const result = await setup(password);
    setPending(false);
    if (result.ok) toast("Sejf utworzony · hasła i notatki szyfrujemy w tej przeglądarce");
    // The card is already gone, and the unlock card is in its place
    else if (result.reason === "exists") toast(result.message);
    else setError(result.message);
  }

  return (
    <form role="dialog" aria-labelledby={`${id}-t`} onSubmit={(e) => void submit(e)} className={cn(CARD, "mx-auto max-w-[480px]")}>
      {/* A hidden user name: a password manager saves the master password under a separate entry, not under the account */}
      <input type="text" autoComplete="username" value="Sejf rhytm (hasło główne)" readOnly hidden aria-hidden="true" tabIndex={-1} />
      <div className="flex items-center gap-3">
        {!simplified && (
          <span aria-hidden="true" className={CARD_ICON}>
            <ShieldIcon className="size-5" />
          </span>
        )}
        <div>
          <span className={cn(simplified ? "kk-12" : "kk", "block leading-5")}>:: sejf · nowy</span>
          <h2 id={`${id}-t`} className={CARD_TITLE}>
            Ustaw hasło główne sejfu
          </h2>
        </div>
      </div>
      <p className={CARD_TEXT}>Szyfruje hasła i notatki w tej przeglądarce. Nie znamy go i nie widzimy Twoich sekretów.</p>
      <div className="flex flex-col gap-0.5 rounded-[6px] border border-[#fbd9bd] bg-[#fff7ed] px-3 py-2.5 text-[#7c2d12]">
        <b className="text-[13px] leading-[18px]">Użyj innego hasła niż do konta.</b>
        <span className="text-xs leading-4">Zapomnianego hasła głównego nie da się odzyskać — można tylko zresetować sejf i stracić zapisane hasła.</span>
      </div>
      <div className={FLD}>
        <label htmlFor={`${id}-password`} className={cn(LABEL, "leading-5", simplified && "text-xs")}>
          Hasło główne
        </label>
        <Input
          id={`${id}-password`}
          type="password"
          autoFocus
          autoComplete="new-password"
          value={password}
          aria-invalid={tried && !strongEnough}
          aria-describedby={`${id}-strength ${id}-requirements`}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          className={cn(INPUT, "font-sans")}
        />
        <div className="mt-0.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5">
          <Progress
            aria-hidden="true"
            value={strength * 25}
            style={{ "--strength": SCORE_COLORS[strength] } as CSSProperties}
            className="bg-black/[.06] *:data-[slot=progress-indicator]:rounded-full *:data-[slot=progress-indicator]:bg-(--strength) *:data-[slot=progress-indicator]:duration-500 *:data-[slot=progress-indicator]:ease-[cubic-bezier(.16,1,.3,1)]"
          />
          <span
            id={`${id}-strength`}
            aria-live="polite"
            className={cn("font-mono text-[11.5px] leading-4 text-muted-foreground", simplified && "text-xs", strength >= 3 ? "text-[#2f5239]" : strength === 2 ? "text-[#c2410c]" : strength === 1 && "text-[#b42318]")}
          >
            {password ? `siła: ${SCORE_LABELS[strength]}` : "siła hasła"}
          </span>
        </div>
      </div>
      <div className={FLD}>
        <label htmlFor={`${id}-repeat`} className={cn(LABEL, "leading-5", simplified && "text-xs")}>
          Powtórz hasło
        </label>
        <Input
          id={`${id}-repeat`}
          type="password"
          autoComplete="new-password"
          value={repeated}
          aria-invalid={!!repeatError}
          aria-describedby={`${id}-repeat-error`}
          onChange={(e) => setForm({ ...form, repeated: e.target.value })}
          className={cn(INPUT, "font-sans")}
        />
        {repeatError && (
          <span id={`${id}-repeat-error`} role={tried ? "alert" : undefined} className={FERR}>
            {repeatError}
          </span>
        )}
      </div>
      <ul id={`${id}-requirements`} className={cn("m-0 flex list-none flex-wrap gap-x-3.5 gap-y-1.5 p-0 font-mono text-[11px] leading-5 tracking-[.03em] text-muted-foreground", simplified && "gap-x-3 text-xs tracking-normal")}>
        {requirements.map((r) => (
          <li key={r.text} className={cn("inline-flex items-center gap-1.5", r.ok && "text-[#2f5239]")}>
            <i aria-hidden="true" className={cn("size-2 rounded-[2px] bg-[#d4d4d8] transition-colors duration-200", r.ok && "bg-[#3f7350]")} />
            {r.text}
            <span className="sr-only">{r.ok ? "— spełnione" : "— brakuje"}</span>
          </li>
        ))}
      </ul>
      <label className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-[18px]">
        <Checkbox
          checked={consent}
          aria-invalid={tried && !consent}
          aria-describedby={`${id}-consent-error`}
          onCheckedChange={(v) => setForm({ ...form, consent: v === true })}
          className="mt-px shadow-[0_1px_2px_rgba(0,0,0,.05)] data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350]"
        />
        Rozumiem, że zapomnianego hasła głównego nie da się odzyskać.
      </label>
      {tried && !consent && (
        <span id={`${id}-consent-error`} role="alert" className={cn(FERR, "-mt-1.5")}>
          Zaznacz, że rozumiesz.
        </span>
      )}
      {error && (
        <p role="alert" className={FERR}>
          {error}
        </p>
      )}
      <Button type="submit" aria-disabled={!canSubmit} className="w-full rounded-[6px] aria-disabled:cursor-not-allowed aria-disabled:opacity-45 aria-disabled:hover:bg-primary">
        Utwórz sejf
      </Button>
      <div className={cn(CARD_FOOTER, simplified && "text-xs")}>
        <span>AES-256 · odporne kwantowo</span>
        {DOT}
        <span>klucz nie opuszcza przeglądarki</span>
      </div>
      {onCancel && (
        <button type="button" className={CARD_LINK} onClick={onCancel}>
          Anuluj
        </button>
      )}
    </form>
  );
}
