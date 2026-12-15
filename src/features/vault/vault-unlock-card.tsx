"use client";

// Karta „Sejf jest zablokowany” (CMVaultLocked); położenie nadaje ekran.
// Hasło główne żyje tylko w stanie pola: znika po wysłaniu i po wyjściu z ekranu.
import { useEffect, useId, useLayoutEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { plPlural } from "@/features/sport/model";
import { ETYKIETA, FERR, FLD, POLE } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { MAX_TRIES } from "./attempts";
import { czasBlokady } from "./settings";
import { useVault } from "./vault-provider";
import { VaultResetDialog } from "./vault-reset-dialog";

// .vlt, .vlt-ic, .vlt-f, .vlt-f i, .lnk: wspólne z kartą tworzenia sejfu
export const KARTA =
  "flex w-full animate-in flex-col gap-3 rounded-[12px] border border-black/[.07] bg-white px-7 pt-7 pb-5 text-sm text-[#18181b] shadow-[0_1px_2px_rgba(0,0,0,.05),0_24px_60px_rgba(16,24,40,.14)] duration-[450ms] ease-[cubic-bezier(.16,1,.3,1)] fade-in-0 zoom-in-98 slide-in-from-bottom-2.5";
export const KARTA_IKONA = "grid size-10 flex-none place-items-center rounded-lg bg-[#1d3527] text-[#f6e7a6]";
export const KARTA_TYTUL = "m-0 mt-0.5 font-[family-name:var(--font-dm-sans)] text-xl leading-[26px] font-medium tracking-[-.02em]";
export const KARTA_OPIS = "m-0 text-[13px] leading-[18px] text-[#52525b]";
export const KARTA_STOPKA = "flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 font-mono text-[11px] leading-5 tracking-[.04em] whitespace-nowrap text-muted-foreground tabular-nums";
export const KROPKA = <i aria-hidden="true" className="size-[3px] rounded-[1px] bg-[#c4c4cc]" />;
export const KARTA_LINK =
  "cursor-pointer self-center rounded-sm border-0 bg-transparent p-0 text-sm leading-5 font-medium text-[#3f7350] outline-none hover:underline focus-visible:shadow-focus";

export function VaultUnlockCard({ count }: { count?: number }) {
  const { unlock, settings, attempts } = useVault();
  const [haslo, setHaslo] = useState("");
  const [widac, setWidac] = useState(false);
  const [blad, setBlad] = useState<string | null>(null);
  const [trwa, setTrwa] = useState(false);
  const [reset, setReset] = useState(false);
  const id = useId();
  const zablokowane = attempts.until !== null;

  // Po 5 minutach komunikat „Sejf zablokowany na 5 min.” jest już nieprawdą
  const [poprzednio, setPoprzednio] = useState(zablokowane);
  if (poprzednio !== zablokowane) {
    setPoprzednio(zablokowane);
    if (!zablokowane) setBlad(null);
  }

  // Next (cacheComponents) chowa opuszczoną trasę w <Activity> i zachowuje jej stan
  useLayoutEffect(
    () => () => {
      setHaslo("");
      setWidac(false);
      setBlad(null);
      setReset(false);
    },
    [],
  );

  async function wyslij(e: FormEvent) {
    e.preventDefault();
    if (trwa) return;
    if (haslo === "") return setBlad("Wpisz hasło główne.");
    setHaslo("");
    setWidac(false);
    setBlad(null);
    setTrwa(true);
    const w = await unlock(haslo);
    setTrwa(false);
    if (w.ok) toast(`Sejf odblokowany · blokada po ${czasBlokady(settings.lockMin)} bezczynności`);
    else setBlad(w.message);
  }

  return (
    <>
      <form role="dialog" aria-labelledby={`${id}-t`} onSubmit={(e) => void wyslij(e)} className={KARTA}>
        {/* Ukryta nazwa użytkownika: menedżer haseł zapisze hasło główne pod osobnym wpisem, nie pod kontem */}
        <input type="text" autoComplete="username" value="Sejf rhytm (hasło główne)" readOnly hidden aria-hidden="true" tabIndex={-1} />
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className={KARTA_IKONA}>
            <Lock className="size-5" />
          </span>
          <div>
            <span className="kk block leading-5">:: sejf · zablokowany</span>
            <h2 id={`${id}-t`} className={KARTA_TYTUL}>
              Sejf jest zablokowany
            </h2>
          </div>
        </div>
        <p className={KARTA_OPIS}>Wpisz hasło główne sejfu, żeby zobaczyć hasła i notatki. To nie jest hasło do konta.</p>
        <div className={FLD}>
          <label htmlFor={`${id}-haslo`} className={cn(ETYKIETA, "leading-5")}>
            Hasło główne
          </label>
          <div className="flex items-center gap-1.5">
            <Input
              id={`${id}-haslo`}
              type={widac ? "text" : "password"}
              autoFocus
              autoComplete="current-password"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="••••••••••"
              value={haslo}
              onChange={(e) => {
                setHaslo(e.target.value);
                setBlad(null);
              }}
              aria-invalid={blad !== null}
              aria-describedby={`${id}-blad ${id}-proby`}
              className={cn(POLE, "notranslate flex-1 font-sans")}
            />
            <Button
              variant="outline"
              size="icon"
              type="button"
              aria-label={widac ? "Ukryj hasło" : "Pokaż hasło"}
              className="size-9 flex-none rounded-[6px] border-black/10 bg-white hover:bg-[#f6f6f6]"
              onClick={() => setWidac(!widac)}
            >
              {widac ? <EyeOff aria-hidden="true" className="size-[15px]" /> : <Eye aria-hidden="true" className="size-[15px]" />}
            </Button>
          </div>
          {blad && (
            <span id={`${id}-blad`} role="alert" className={FERR}>
              {blad}
            </span>
          )}
        </div>
        <Button type="submit" disabled={trwa || zablokowane} className="w-full rounded-[6px]">
          Odblokuj sejf
        </Button>
        <div className={KARTA_STOPKA}>
          {count !== undefined && (
            <>
              <span>
                <b className="font-medium text-[#18181b]">{count}</b>
                {plPlural(count, "wpis", "wpisy", "wpisów").slice(String(count).length)}
              </span>
              {KROPKA}
            </>
          )}
          <span>AES-256 · odporne kwantowo</span>
          {KROPKA}
          <span id={`${id}-proby`} className={cn(attempts.left < MAX_TRIES && "text-[#b42318]")}>
            {attempts.until !== null ? (
              <Odliczanie until={attempts.until} />
            ) : attempts.left < MAX_TRIES ? (
              `${plPlural(attempts.left, "próba", "próby", "prób")} do blokady`
            ) : (
              `blokada po ${czasBlokady(settings.lockMin)}`
            )}
          </span>
        </div>
        <button type="button" className={KARTA_LINK} onClick={() => setReset(true)}>
          Nie pamiętasz hasła głównego?
        </button>
      </form>
      <VaultResetDialog open={reset} onOpenChange={setReset} />
    </>
  );
}

// Koniec blokady ogłasza provider; do tej chwili najmniej „0:01”
function Odliczanie({ until }: { until: number }) {
  const [teraz, setTeraz] = useState(() => Date.now());
  useEffect(() => {
    const tik = setInterval(() => setTeraz(Date.now()), 1000);
    return () => clearInterval(tik);
  }, []);
  const s = Math.max(1, Math.ceil((until - teraz) / 1000));
  return `Spróbuj za ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
