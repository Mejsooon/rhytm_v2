"use client";

// Karta „Ustaw hasło główne sejfu” (CMVaultSetup), w Hasłach i w Ustawieniach; położenie nadaje rodzic.
// Hasła żyją tylko w stanie pól: znikają po wysłaniu i po wyjściu z ekranu.
import { useId, useLayoutEffect, useState, type CSSProperties, type FormEvent } from "react";
import { ShieldIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { score, SCORE_COLORS, SCORE_LABELS } from "@/features/passwords/model";
import { ETYKIETA, FERR, FLD, POLE } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { masterPasswordStrength, MASTER_MIN_STRENGTH } from "./strength";
import { useVault } from "./vault-provider";
import { KARTA, KARTA_IKONA, KARTA_LINK, KARTA_OPIS, KARTA_STOPKA, KARTA_TYTUL, KROPKA } from "./vault-unlock-card";

const PUSTE = { haslo: "", powtorz: "", zgoda: false, proba: false };

// Bez `onCancel` nie ma „Anuluj”
export function VaultSetup({ onCancel }: { onCancel?: () => void }) {
  const { setup } = useVault();
  const [form, setForm] = useState(PUSTE);
  const [trwa, setTrwa] = useState(false);
  const [blad, setBlad] = useState<string | null>(null);
  const id = useId();
  const { haslo, powtorz, zgoda, proba } = form;

  // Next (cacheComponents) chowa opuszczoną trasę w <Activity> i zachowuje jej stan
  useLayoutEffect(
    () => () => {
      setForm(PUSTE);
      setBlad(null);
    },
    [],
  );

  // Polskie litery to litery, nie symbole
  const wymagania = [
    { tekst: "min. 12 znaków", ok: [...haslo].length >= 12 },
    { tekst: "małe i wielkie litery", ok: /\p{Ll}/u.test(haslo) && /\p{Lu}/u.test(haslo) },
    { tekst: "cyfra i symbol", ok: /\d/.test(haslo) && /[^\p{L}\p{N}]/u.test(haslo) },
  ];
  const dobre = wymagania.every((w) => w.ok) && masterPasswordStrength(haslo) >= MASTER_MIN_STRENGTH;
  const bladPowtorzenia = powtorz === "" ? proba && "Powtórz hasło." : powtorz !== haslo && "Hasła się różnią.";
  const mozna = dobre && haslo === powtorz && zgoda && !trwa;
  const sila = score(haslo);

  async function wyslij(e: FormEvent) {
    e.preventDefault();
    if (trwa) return;
    if (!mozna) return setForm({ ...form, proba: true });
    setForm({ ...PUSTE, zgoda });
    setBlad(null);
    setTrwa(true);
    const w = await setup(haslo);
    setTrwa(false);
    if (w.ok) toast("Sejf utworzony · hasła i notatki szyfrujemy w tej przeglądarce");
    // Karta już zniknęła, a w jej miejscu jest odblokowanie
    else if (w.reason === "exists") toast(w.message);
    else setBlad(w.message);
  }

  return (
    <form role="dialog" aria-labelledby={`${id}-t`} onSubmit={(e) => void wyslij(e)} className={cn(KARTA, "mx-auto max-w-[480px]")}>
      {/* Ukryta nazwa użytkownika: menedżer haseł zapisze hasło główne pod osobnym wpisem, nie pod kontem */}
      <input type="text" autoComplete="username" value="Sejf rhytm (hasło główne)" readOnly hidden aria-hidden="true" tabIndex={-1} />
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className={KARTA_IKONA}>
          <ShieldIcon className="size-5" />
        </span>
        <div>
          <span className="kk block leading-5">:: sejf · nowy</span>
          <h2 id={`${id}-t`} className={KARTA_TYTUL}>
            Ustaw hasło główne sejfu
          </h2>
        </div>
      </div>
      <p className={KARTA_OPIS}>Szyfruje hasła i notatki w tej przeglądarce. Nie znamy go i nie widzimy Twoich sekretów.</p>
      <div className="flex flex-col gap-0.5 rounded-[6px] border border-[#fbd9bd] bg-[#fff7ed] px-3 py-2.5 text-[#7c2d12]">
        <b className="text-[13px] leading-[18px]">Użyj innego hasła niż do konta.</b>
        <span className="text-xs leading-4">Zapomnianego hasła głównego nie da się odzyskać — można tylko zresetować sejf i stracić zapisane hasła.</span>
      </div>
      <div className={FLD}>
        <label htmlFor={`${id}-haslo`} className={cn(ETYKIETA, "leading-5")}>
          Hasło główne
        </label>
        <Input
          id={`${id}-haslo`}
          type="password"
          autoFocus
          autoComplete="new-password"
          value={haslo}
          aria-invalid={proba && !dobre}
          aria-describedby={`${id}-sila ${id}-wymagania`}
          onChange={(e) => setForm({ ...form, haslo: e.target.value })}
          className={cn(POLE, "font-sans")}
        />
        <div className="mt-0.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5">
          <Progress
            aria-hidden="true"
            value={sila * 25}
            style={{ "--sila": SCORE_COLORS[sila] } as CSSProperties}
            className="bg-black/[.06] *:data-[slot=progress-indicator]:rounded-full *:data-[slot=progress-indicator]:bg-(--sila) *:data-[slot=progress-indicator]:duration-500 *:data-[slot=progress-indicator]:ease-[cubic-bezier(.16,1,.3,1)]"
          />
          <span
            id={`${id}-sila`}
            aria-live="polite"
            className={cn("font-mono text-[11.5px] leading-4 text-[#71717a]", sila >= 3 ? "text-[#2f5239]" : sila === 2 ? "text-[#c2410c]" : sila === 1 && "text-[#b42318]")}
          >
            {haslo ? `siła: ${SCORE_LABELS[sila]}` : "siła hasła"}
          </span>
        </div>
      </div>
      <div className={FLD}>
        <label htmlFor={`${id}-powtorz`} className={cn(ETYKIETA, "leading-5")}>
          Powtórz hasło
        </label>
        <Input
          id={`${id}-powtorz`}
          type="password"
          autoComplete="new-password"
          value={powtorz}
          aria-invalid={!!bladPowtorzenia}
          aria-describedby={`${id}-powtorz-blad`}
          onChange={(e) => setForm({ ...form, powtorz: e.target.value })}
          className={cn(POLE, "font-sans")}
        />
        {bladPowtorzenia && (
          <span id={`${id}-powtorz-blad`} role={proba ? "alert" : undefined} className={FERR}>
            {bladPowtorzenia}
          </span>
        )}
      </div>
      <ul id={`${id}-wymagania`} className="m-0 flex list-none flex-wrap gap-x-3.5 gap-y-1.5 p-0 font-mono text-[11px] leading-5 tracking-[.03em] text-[#71717a]">
        {wymagania.map((w) => (
          <li key={w.tekst} className={cn("inline-flex items-center gap-1.5", w.ok && "text-[#2f5239]")}>
            <i aria-hidden="true" className={cn("size-2 rounded-[2px] bg-[#d4d4d8] transition-colors duration-200", w.ok && "bg-[#3f7350]")} />
            {w.tekst}
            <span className="sr-only">{w.ok ? "— spełnione" : "— brakuje"}</span>
          </li>
        ))}
      </ul>
      <label className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-[18px]">
        <Checkbox
          checked={zgoda}
          aria-invalid={proba && !zgoda}
          aria-describedby={`${id}-zgoda-blad`}
          onCheckedChange={(v) => setForm({ ...form, zgoda: v === true })}
          className="mt-px border-black/10 shadow-[0_1px_2px_rgba(0,0,0,.05)] data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350]"
        />
        Rozumiem, że zapomnianego hasła głównego nie da się odzyskać.
      </label>
      {proba && !zgoda && (
        <span id={`${id}-zgoda-blad`} role="alert" className={cn(FERR, "-mt-1.5")}>
          Zaznacz, że rozumiesz.
        </span>
      )}
      {blad && (
        <p role="alert" className={FERR}>
          {blad}
        </p>
      )}
      <Button type="submit" aria-disabled={!mozna} className="w-full rounded-[6px] aria-disabled:cursor-not-allowed aria-disabled:opacity-45 aria-disabled:hover:bg-primary">
        Utwórz sejf
      </Button>
      <div className={KARTA_STOPKA}>
        <span>AES-256 · odporne kwantowo</span>
        {KROPKA}
        <span>klucz nie opuszcza przeglądarki</span>
      </div>
      {onCancel && (
        <button type="button" className={KARTA_LINK} onClick={onCancel}>
          Anuluj
        </button>
      )}
    </form>
  );
}
