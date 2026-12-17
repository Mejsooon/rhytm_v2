"use client";

// The master password lives only in the state of the field: it is gone after sending and after leaving the screen.
import { useEffect, useId, useLayoutEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { plPlural } from "@/features/sport/model";
import { ETYKIETA, FERR, FLD, POLE } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { MAX_TRIES } from "./attempts";
import { lockTimeLabel } from "./settings";
import { useVault } from "./vault-provider";
import { VaultResetDialog } from "./vault-reset-dialog";

// Shared with the card that creates the vault
export const CARD =
  "flex w-full animate-in flex-col gap-3 rounded-[12px] border border-black/[.07] bg-white px-7 pt-7 pb-5 text-sm text-[#18181b] shadow-[0_1px_2px_rgba(0,0,0,.05),0_24px_60px_rgba(16,24,40,.14)] duration-[450ms] ease-[cubic-bezier(.16,1,.3,1)] fade-in-0 zoom-in-98 slide-in-from-bottom-2.5";
export const CARD_ICON = "grid size-10 flex-none place-items-center rounded-lg bg-[#1d3527] text-[#f6e7a6]";
export const CARD_TITLE = "m-0 mt-0.5 font-[family-name:var(--font-dm-sans)] text-xl leading-[26px] font-medium tracking-[-.02em]";
export const CARD_TEXT = "m-0 text-[13px] leading-[18px] text-[#52525b]";
export const CARD_FOOTER = "flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 font-mono text-[11px] leading-5 tracking-[.04em] whitespace-nowrap text-muted-foreground tabular-nums";
export const DOT = <i aria-hidden="true" className="size-[3px] rounded-[1px] bg-[#c4c4cc]" />;
export const CARD_LINK =
  "cursor-pointer self-center rounded-sm border-0 bg-transparent p-0 text-sm leading-5 font-medium text-[#3f7350] outline-none hover:underline focus-visible:shadow-focus";

export function VaultUnlockCard({ count }: { count?: number }) {
  const { unlock, settings, attempts } = useVault();
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [reset, setReset] = useState(false);
  const id = useId();
  const locked = attempts.until !== null;

  // After 5 minutes the message "Sejf zablokowany na 5 min." is no longer true
  const [previouslyLocked, setPreviouslyLocked] = useState(locked);
  if (previouslyLocked !== locked) {
    setPreviouslyLocked(locked);
    if (!locked) setError(null);
  }

  // Next (cacheComponents) hides a left route in <Activity> and keeps its state
  useLayoutEffect(
    () => () => {
      setPassword("");
      setVisible(false);
      setError(null);
      setReset(false);
    },
    [],
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    if (password === "") return setError("Wpisz hasło główne.");
    setPassword("");
    setVisible(false);
    setError(null);
    setPending(true);
    const result = await unlock(password);
    setPending(false);
    if (result.ok) toast(`Sejf odblokowany · blokada po ${lockTimeLabel(settings.lockMin)} bezczynności`);
    else setError(result.message);
  }

  return (
    <>
      <form role="dialog" aria-labelledby={`${id}-t`} onSubmit={(e) => void submit(e)} className={CARD}>
        {/* A hidden user name: a password manager saves the master password under a separate entry, not under the account */}
        <input type="text" autoComplete="username" value="Sejf rhytm (hasło główne)" readOnly hidden aria-hidden="true" tabIndex={-1} />
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className={CARD_ICON}>
            <Lock className="size-5" />
          </span>
          <div>
            <span className="kk block leading-5">:: sejf · zablokowany</span>
            <h2 id={`${id}-t`} className={CARD_TITLE}>
              Sejf jest zablokowany
            </h2>
          </div>
        </div>
        <p className={CARD_TEXT}>Wpisz hasło główne sejfu, żeby zobaczyć hasła i notatki. To nie jest hasło do konta.</p>
        <div className={FLD}>
          <label htmlFor={`${id}-password`} className={cn(ETYKIETA, "leading-5")}>
            Hasło główne
          </label>
          <div className="flex items-center gap-1.5">
            <Input
              id={`${id}-password`}
              type={visible ? "text" : "password"}
              autoFocus
              autoComplete="current-password"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="••••••••••"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(null);
              }}
              aria-invalid={error !== null}
              aria-describedby={`${id}-error ${id}-attempts`}
              className={cn(POLE, "notranslate flex-1 font-sans")}
            />
            <Button
              variant="outline"
              size="icon"
              type="button"
              aria-label={visible ? "Ukryj hasło" : "Pokaż hasło"}
              className="size-9 flex-none rounded-[6px] border-black/10 bg-white hover:bg-[#f6f6f6]"
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff aria-hidden="true" className="size-[15px]" /> : <Eye aria-hidden="true" className="size-[15px]" />}
            </Button>
          </div>
          {error && (
            <span id={`${id}-error`} role="alert" className={FERR}>
              {error}
            </span>
          )}
        </div>
        <Button type="submit" disabled={pending || locked} className="w-full rounded-[6px]">
          Odblokuj sejf
        </Button>
        <div className={CARD_FOOTER}>
          {count !== undefined && (
            <>
              <span>
                <b className="font-medium text-[#18181b]">{count}</b>
                {plPlural(count, "wpis", "wpisy", "wpisów").slice(String(count).length)}
              </span>
              {DOT}
            </>
          )}
          <span>AES-256 · odporne kwantowo</span>
          {DOT}
          <span id={`${id}-attempts`} className={cn(attempts.left < MAX_TRIES && "text-[#b42318]")}>
            {attempts.until !== null ? (
              <Countdown until={attempts.until} />
            ) : attempts.left < MAX_TRIES ? (
              `${plPlural(attempts.left, "próba", "próby", "prób")} do blokady`
            ) : (
              `blokada po ${lockTimeLabel(settings.lockMin)}`
            )}
          </span>
        </div>
        <button type="button" className={CARD_LINK} onClick={() => setReset(true)}>
          Nie pamiętasz hasła głównego?
        </button>
      </form>
      <VaultResetDialog open={reset} onOpenChange={setReset} />
    </>
  );
}

// The provider announces the end of the lock; until then at least "0:01"
function Countdown({ until }: { until: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const s = Math.max(1, Math.ceil((until - now) / 1000));
  return `Spróbuj za ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
